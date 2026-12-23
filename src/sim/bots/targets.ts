/**
 * Balance targets: win-rate bands each strategy must land in. Checked on a
 * sample in CI (tests/balance.spec.ts) and reported in full by `pnpm balance`.
 * Bands are set by MM-52 (short runs) and MM-53 (long runs).
 */
import type { Difficulty } from '../types.ts';
import type { StrategyName } from './strategies.ts';

export interface Band {
  strategy: StrategyName;
  difficulty: Difficulty;
  nights: number;
  min?: number;
  max?: number;
  why: string;
}

export const BANDS: Band[] = [
  // MM-52: short runs. Passive play must lose; sensible play should usually win.
  { strategy: 'idle', difficulty: 'standard', nights: 7, max: 0.25, why: 'doing nothing must lose' },
  { strategy: 'allLieLow', difficulty: 'standard', nights: 7, max: 0.25, why: 'hiding every night must lose' },
  { strategy: 'idle', difficulty: 'gentle', nights: 7, max: 0.25, why: 'even gentle punishes neglect' },
  { strategy: 'random', difficulty: 'standard', nights: 7, max: 0.5, why: 'aimless play is a coin toss at best' },
  { strategy: 'reckless', difficulty: 'standard', nights: 7, max: 0.05, why: 'everyone at the inn every night is ruin' },
  { strategy: 'greedy', difficulty: 'standard', nights: 7, min: 0.55, max: 0.85, why: 'sensible play usually wins, not always' },
  { strategy: 'default', difficulty: 'standard', nights: 7, min: 0.55, why: 'the shipped rotation is a fair example' },
  { strategy: 'greedy', difficulty: 'gentle', nights: 7, min: 0.8, why: 'gentle forgives a sensible player' },
  { strategy: 'greedy', difficulty: 'harsh', nights: 7, min: 0.4, max: 0.8, why: 'harsh is harder but fair' },
];

/** Seeds per row in CI; `pnpm balance` uses more. */
export const CI_SEEDS = 60;
