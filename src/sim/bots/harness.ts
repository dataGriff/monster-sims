/**
 * The balance harness (MM-51): play many seeds with a strategy and summarise
 * how the game went. Deterministic: the same arguments give the same report.
 */
import { createGame, runNight } from '../loop.ts';
import { createRng } from '../rng.ts';
import type { Archetype, Difficulty, GameState } from '../types.ts';
import { STRATEGIES, type StrategyName } from './strategies.ts';

/** Event kinds whose frequency tells us whether a system matters in play. */
export const TRACKED = [
  'hunterArrives',
  'snooping',
  'mobAttack',
  'mobAtDoor',
  'turned',
  'moveOut',
  'fight',
  'rogue',
  'outspoken',
  'curse',
  'story',
  'blackout',
  'pairEvent',
  'bondChanged',
  'arc',
  'joined',
] as const;

export interface RunSpec {
  strategy: StrategyName;
  difficulty: Difficulty;
  nights: number;
  seeds: number;
  household?: Archetype[];
  /** First seed; seeds run from here upward. */
  firstSeed?: number;
}

export interface Report extends RunSpec {
  /** 0–1 */
  winRate: number;
  avgPeak: number;
  avgFinal: number;
  /** Average night on which lost runs ended; null if none were lost. */
  avgLossNight: number | null;
  /** Share of runs (0–1) in which each tracked system fired at least once. */
  fired: Record<(typeof TRACKED)[number] | 'sacked' | 'promoted', number>;
}

export function playOne(spec: Omit<RunSpec, 'seeds'>, seed: number): GameState {
  const game = createGame({
    seed,
    difficulty: spec.difficulty,
    nightsToSurvive: spec.nights,
    stories: true,
    ...(spec.household ? { household: spec.household } : {}),
  });
  const bot = { rng: createRng(seed * 7919 + 13) };
  const strategy = STRATEGIES[spec.strategy]!;
  while (game.status === 'running') runNight(game, strategy(game, bot));
  return game;
}

export function measure(spec: RunSpec): Report {
  let wins = 0;
  let peak = 0;
  let final = 0;
  let lostNights = 0;
  let losses = 0;
  const counts: Record<string, number> = Object.fromEntries([...TRACKED, 'sacked', 'promoted'].map((k) => [k, 0]));
  const first = spec.firstSeed ?? 1;
  for (let seed = first; seed < first + spec.seeds; seed++) {
    const g = playOne(spec, seed);
    if (g.status === 'won') wins++;
    else {
      losses++;
      lostNights += g.night;
    }
    const curve = g.log.filter((e) => e.kind === 'suspicion').map((e) => Number(e.data?.['after']));
    peak += curve.length > 0 ? Math.max(...curve) : g.village.suspicion;
    final += g.village.suspicion;
    const kinds = new Set(g.log.map((e) => e.kind));
    for (const k of TRACKED) if (kinds.has(k)) counts[k]!++;
    if (g.log.some((e) => e.data?.['sacked'] === true)) counts['sacked']!++;
    if (g.log.some((e) => e.data?.['promoted'] === true)) counts['promoted']!++;
  }
  const n = spec.seeds;
  return {
    ...spec,
    winRate: wins / n,
    avgPeak: Math.round(peak / n),
    avgFinal: Math.round(final / n),
    avgLossNight: losses > 0 ? Math.round((lostNights / losses) * 10) / 10 : null,
    fired: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v / n])) as Report['fired'],
  };
}
