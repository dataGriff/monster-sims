/**
 * The player's local record (MM-58, MM-59, MM-61): run history, personal
 * bests, achievements, daily-challenge bests, the autosave and three save
 * slots. Everything goes through a `Store` (localStorage in the browser, a
 * map in tests) and survives storage being unavailable.
 */
import { earnedAchievements } from '../sim/achievements.ts';
import type { Ending } from '../sim/endings.ts';
import { loadGame, parseSave, saveGame, type SaveFile } from '../sim/save.ts';
import { epitaph, scoreRun } from '../sim/score.ts';
import type { Difficulty, GameState } from '../sim/types.ts';

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const KEYS = { profile: 'monster-manor.profile', autosave: 'monster-manor.autosave', slot: (n: number) => `monster-manor.slot.${n}` };
export const SLOTS = 3;
export const HISTORY = 50;

export interface RunRecord {
  at: string;
  seed: number;
  difficulty: Difficulty;
  nights: number;
  ending: Ending;
  score: number;
  epitaph: string;
  daily?: string;
}

export interface Profile {
  runs: RunRecord[];
  achievements: string[];
  /** The "everything unlocked" setting. */
  everything: boolean;
  /** Best score per daily-challenge day. */
  dailyBest: Record<string, number>;
}

export const emptyProfile = (): Profile => ({ runs: [], achievements: [], everything: false, dailyBest: {} });

function read<T>(store: Store, key: string): T | null {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(store: Store, key: string, value: unknown): void {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: carry on without it */
  }
}

export function loadProfile(store: Store): Profile {
  const p = read<Partial<Profile>>(store, KEYS.profile);
  return { ...emptyProfile(), ...p, runs: p?.runs ?? [], achievements: p?.achievements ?? [], dailyBest: p?.dailyBest ?? {} };
}

export function saveProfile(store: Store, p: Profile): void {
  write(store, KEYS.profile, p);
}

/** Record a finished run; returns the record and any achievements earned for the first time. */
export function recordRun(store: Store, state: GameState, at: string, daily?: string): { record: RunRecord; fresh: string[]; profile: Profile } {
  const profile = loadProfile(store);
  const score = scoreRun(state);
  const record: RunRecord = {
    at,
    seed: state.options.seed,
    difficulty: state.options.difficulty ?? 'standard',
    nights: state.night,
    ending: score.ending,
    score: score.total,
    epitaph: epitaph(state, score),
    ...(daily ? { daily } : {}),
  };
  const fresh = earnedAchievements(state).filter((id) => !profile.achievements.includes(id));
  profile.achievements.push(...fresh);
  profile.runs = [record, ...profile.runs].slice(0, HISTORY);
  if (daily) profile.dailyBest[daily] = Math.max(profile.dailyBest[daily] ?? 0, record.score);
  saveProfile(store, profile);
  return { record, fresh, profile };
}

export function personalBests(p: Profile): { best: RunRecord | undefined; byDifficulty: Partial<Record<Difficulty, number>>; endings: Set<Ending> } {
  const byDifficulty: Partial<Record<Difficulty, number>> = {};
  for (const r of p.runs) byDifficulty[r.difficulty] = Math.max(byDifficulty[r.difficulty] ?? 0, r.score);
  const best = p.runs.reduce<RunRecord | undefined>((b, r) => (!b || r.score > b.score ? r : b), undefined);
  return { best, byDifficulty, endings: new Set(p.runs.map((r) => r.ending)) };
}

/* ---------- saves ---------- */

export function autosave(store: Store, state: GameState, at: string): void {
  write(store, KEYS.autosave, saveGame(state, { name: 'Autosave', savedAt: at }));
}

export function readSave(store: Store, key: string): SaveFile | null {
  const raw = read<unknown>(store, key);
  if (!raw) return null;
  try {
    return parseSave(raw);
  } catch {
    return null;
  }
}

/** The autosaved run, if there is one still in progress. */
export function resumable(store: Store): { save: SaveFile; state: GameState } | null {
  const save = readSave(store, KEYS.autosave);
  if (!save) return null;
  const state = loadGame(save);
  return state.status === 'running' && state.night > 0 ? { save, state } : null;
}

export function clearAutosave(store: Store): void {
  try {
    store.removeItem(KEYS.autosave);
  } catch {
    /* nothing to clear */
  }
}

export function saveToSlot(store: Store, n: number, state: GameState, name: string, at: string): void {
  write(store, KEYS.slot(n), saveGame(state, { name, savedAt: at }));
}

export interface SlotInfo {
  n: number;
  save: SaveFile | null;
  label: string;
}

export function slots(store: Store): SlotInfo[] {
  return Array.from({ length: SLOTS }, (_, i) => {
    const n = i + 1;
    const save = readSave(store, KEYS.slot(n));
    const label = save ? `${save.name ?? `Slot ${n}`}: seed ${save.options.seed}, night ${save.plans.length}${save.savedAt ? `, ${save.savedAt.slice(0, 16).replace('T', ' ')}` : ''}` : `Slot ${n}: empty`;
    return { n, save, label };
  });
}
