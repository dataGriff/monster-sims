/**
 * Save/load (MM-26, MM-61). A save is the seed, the options and every plan
 * applied so far; loading replays them, which is exact because the sim is
 * deterministic. Version 2 adds a name, a timestamp and a digest of the log
 * the save produced, so a loader can tell when a newer build would replay it
 * differently. Version 1 saves still load.
 */
import { createGame, runNight } from './loop.ts';
import type { GameOptions, GameState, NightPlan } from './types.ts';

export const SAVE_VERSION = 2;

export interface SaveFileV1 {
  version: 1;
  options: GameOptions;
  plans: NightPlan[];
}

export interface SaveFile {
  version: 2;
  options: GameOptions;
  plans: NightPlan[];
  /** Shown in save slots. */
  name?: string;
  /** ISO time the save was written. */
  savedAt?: string;
  /** FNV-1a of the log text the save replays to, as 8 hex digits. */
  digest?: string;
}

/** A stable fingerprint of a run's log. */
export function logDigest(state: GameState): string {
  let h = 0x811c9dc5;
  for (const ch of state.log.map((e) => e.text).join('\n')) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export function saveGame(state: GameState, meta: { name?: string; savedAt?: string } = {}): SaveFile {
  return {
    version: 2,
    options: { ...state.options },
    plans: state.planHistory.map((p) => structuredClone(p)),
    digest: logDigest(state),
    ...(meta.name ? { name: meta.name } : {}),
    ...(meta.savedAt ? { savedAt: meta.savedAt } : {}),
  };
}

/** Bring an older save up to the current version. */
export function migrateSave(save: SaveFile | SaveFileV1): SaveFile {
  if (save.version === 2) return save;
  if (save.version === 1) return { version: 2, options: save.options, plans: save.plans };
  throw new Error(`Unsupported save version ${String((save as { version: unknown }).version)}`);
}

export function loadGame(save: SaveFile | SaveFileV1): GameState {
  const s = migrateSave(save);
  const state = createGame(s.options);
  for (const plan of s.plans) runNight(state, plan);
  return state;
}

/** Load and report whether the replay still matches the digest the save recorded. */
export function loadChecked(save: SaveFile | SaveFileV1): { state: GameState; matches: boolean | null } {
  const s = migrateSave(save);
  const state = loadGame(s);
  return { state, matches: s.digest ? logDigest(state) === s.digest : null };
}

export function parseSave(raw: unknown): SaveFile {
  if (typeof raw !== 'object' || raw === null) throw new Error('save must be an object');
  const r = raw as Record<string, unknown>;
  if (r['version'] !== 1 && r['version'] !== 2) throw new Error('save.version must be 1 or 2');
  const options = r['options'];
  if (typeof options !== 'object' || options === null || typeof (options as GameOptions).seed !== 'number') {
    throw new Error('save.options.seed must be a number');
  }
  if (!Array.isArray(r['plans'])) throw new Error('save.plans must be an array');
  return migrateSave({ ...(r as unknown as SaveFile), version: r['version'], options: options as GameOptions, plans: r['plans'] as NightPlan[] } as SaveFile);
}

/** The same run without its last night (MM-61 undo). */
export function withoutLastNight(save: SaveFile): SaveFile {
  const { digest: _stale, ...rest } = save;
  return { ...rest, plans: save.plans.slice(0, -1) };
}
