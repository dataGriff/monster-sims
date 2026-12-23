/**
 * Balance targets: win-rate bands each strategy must land in. Checked on a
 * sample in CI (tests/balance.spec.ts) and reported in full by `pnpm balance`.
 * Bands are set by MM-52 (short runs) and MM-53 (long runs).
 */
import type { Difficulty } from '../types.ts';
import type { StrategyName } from './strategies.ts';
import type { Report } from './harness.ts';

export interface Band {
  strategy: StrategyName;
  difficulty: Difficulty;
  nights: number;
  min?: number;
  max?: number;
  why: string;
  /** What is measured: the win rate (default) or the share of runs with a fight (MM-56). */
  metric?: 'win' | 'fight';
}

export function bandValue(b: Band, r: Report): number {
  return b.metric === 'fight' ? r.fired.fight : r.winRate;
}

export const BANDS: Band[] = [
  // MM-52: short runs. Passive play must lose; sensible play should usually win.
  { strategy: 'idle', difficulty: 'standard', nights: 7, max: 0.25, why: 'doing nothing must lose' },
  { strategy: 'allLieLow', difficulty: 'standard', nights: 7, max: 0.25, why: 'hiding every night must lose' },
  { strategy: 'idle', difficulty: 'gentle', nights: 7, max: 0.25, why: 'even gentle punishes neglect' },
  { strategy: 'random', difficulty: 'standard', nights: 7, max: 0.5, why: 'aimless play is a coin toss at best' },
  { strategy: 'reckless', difficulty: 'standard', nights: 7, max: 0.05, why: 'everyone at the inn every night is ruin' },
  { strategy: 'greedy', difficulty: 'standard', nights: 7, min: 0.7, why: 'careful play (tend, repair, shop, never hide twice) usually wins' },
  { strategy: 'default', difficulty: 'standard', nights: 7, min: 0.55, why: 'the shipped rotation is a fair example' },
  { strategy: 'greedy', difficulty: 'gentle', nights: 7, min: 0.8, why: 'gentle forgives a sensible player' },
  { strategy: 'greedy', difficulty: 'harsh', nights: 7, min: 0.4, why: 'harsh is harder but fair' },
  // MM-53: long runs. Below the issue's target (55% at 14, 40% at 28); these are floors against regression.
  { strategy: 'greedy', difficulty: 'standard', nights: 14, min: 0.3, why: 'a fortnight is survivable with care, reading the story cards (target 55%)' },
  { strategy: 'idle', difficulty: 'standard', nights: 28, max: 0.25, why: 'neglect still loses a long run' },
  { strategy: 'allLieLow', difficulty: 'standard', nights: 28, max: 0.25, why: 'hiding still loses a long run' },
  // MM-56: the household has a life of its own.
  { strategy: 'greedy', difficulty: 'standard', nights: 7, min: 0.15, max: 0.5, metric: 'fight', why: 'residents fall out in a meaningful share of runs (target 20–50%)' },
];

/** Seeds per row in CI; `pnpm balance` uses more. */
export const CI_SEEDS = 60;
