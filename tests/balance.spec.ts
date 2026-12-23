import { describe, expect, it } from 'vitest';
import { measure, playOne, TRACKED } from '../src/sim/bots/harness.ts';
import { STRATEGIES, type StrategyName } from '../src/sim/bots/strategies.ts';
import { BANDS, CI_SEEDS, bandValue } from '../src/sim/bots/targets.ts';

describe('Feature: Balance harness', () => {
  it('Scenario: Every strategy plays a whole run', () => {
    for (const strategy of Object.keys(STRATEGIES) as StrategyName[]) {
      const g = playOne({ strategy, difficulty: 'standard', nights: 7 }, 1);
      expect(['won', 'lost'], strategy).toContain(g.status);
    }
  });

  it('Scenario: The harness is deterministic', () => {
    const a = measure({ strategy: 'random', difficulty: 'standard', nights: 7, seeds: 12 });
    const b = measure({ strategy: 'random', difficulty: 'standard', nights: 7, seeds: 12 });
    expect(b).toEqual(a);
  });

  it('Scenario: The report covers what matters', () => {
    const r = measure({ strategy: 'default', difficulty: 'standard', nights: 7, seeds: 5 });
    expect(r.winRate).toBeGreaterThanOrEqual(0);
    expect(r.winRate).toBeLessThanOrEqual(1);
    expect(r.avgPeak).toBeGreaterThanOrEqual(r.avgFinal - 100);
    for (const k of [...TRACKED, 'sacked', 'promoted']) expect(r.fired, k).toHaveProperty(k);
  });

  it('Scenario: Every target band holds', { timeout: 120_000 }, () => {
    const failures: string[] = [];
    for (const b of BANDS) {
      const r = measure({ strategy: b.strategy, difficulty: b.difficulty, nights: b.nights, seeds: CI_SEEDS });
      const v = bandValue(b, r);
      if ((b.min !== undefined && v < b.min) || (b.max !== undefined && v > b.max)) {
        failures.push(`${b.strategy} ${b.difficulty} ${b.nights}n: ${Math.round(v * 100)}% ${b.metric ?? 'win'} outside ${b.min ?? 0}–${b.max ?? 1} (${b.why})`);
      }
    }
    expect(failures).toEqual([]);
  });
});
