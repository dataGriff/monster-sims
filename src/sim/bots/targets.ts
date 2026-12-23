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

export const BANDS: Band[] = [];

/** Seeds per row in CI; `pnpm balance` uses more. */
export const CI_SEEDS = 60;
