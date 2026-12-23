import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/cli/args.ts';
import { isFullMoon } from '../src/sim/context.ts';
import { DIFFICULTIES, RUN_LENGTHS } from '../src/sim/difficulty.ts';
import { createGame } from '../src/sim/loop.ts';
import { expectLogSays, fullNight, plan, suspicionAtEndOfNight } from './steps.ts';

const IDLE = plan({});

describe('Feature: Difficulty and run length', () => {
  it('Scenario: The presets', () => {
    expect([DIFFICULTIES.gentle, DIFFICULTIES.standard, DIFFICULTIES.harsh].map((d) => d.startingSuspicion)).toEqual([35, 40, 45]);
    expect([DIFFICULTIES.gentle, DIFFICULTIES.standard, DIFFICULTIES.harsh].map((d) => d.curiosity)).toEqual([1, 2, 3]);
    expect(Object.values(RUN_LENGTHS)).toEqual([7, 14, 28]);
    for (const n of Object.values(RUN_LENGTHS)) expect(isFullMoon(n)).toBe(true);
    expect(createGame({ seed: 1, difficulty: 'harsh' }).village.suspicion).toBe(45);
  });

  it('Scenario: A gentle village is slower to grow curious', () => {
    const gentle = createGame({ seed: 42, difficulty: 'gentle', suspicion: 20 });
    fullNight(gentle, IDLE);
    expect(suspicionAtEndOfNight(gentle)).toBe(21);
    const harsh = createGame({ seed: 42, difficulty: 'harsh', suspicion: 20 });
    fullNight(harsh, IDLE);
    expect(suspicionAtEndOfNight(harsh)).toBe(23);
  });

  it('Scenario: A harsh village talks louder', () => {
    const game = createGame({ seed: 42, difficulty: 'harsh', suspicion: 30 });
    fullNight(game, plan({ wolfman: 'socialise' }));
    expect(suspicionAtEndOfNight(game)).toBe(36);
  });

  it('Scenario: Sandbox mode never ends the run', () => {
    const game = createGame({ seed: 42, sandbox: true, suspicion: 96 });
    fullNight(game, IDLE);
    expect(game.status).toBe('running');
    expect(game.village.suspicion).toBe(85);
    expectLogSays(game, 'in this sandbox');
  });

  it('Scenario: The CLI offers the winnable run lengths', () => {
    expect(parseArgs(['--run', 'standard', '--difficulty', 'harsh', '--sandbox'])).toMatchObject({ nights: 14, difficulty: 'harsh', sandbox: true });
    expect(() => parseArgs(['--run', 'long'])).toThrow(/not winnable yet; --nights 28/);
    expect(parseArgs(['--nights', '28'])).toMatchObject({ nights: 28 });
    expect(() => parseArgs(['--difficulty', 'brutal'])).toThrow(/--difficulty/);
  });
});
