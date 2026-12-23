import { describe, expect, it } from 'vitest';
import { STRATEGIES } from '../src/sim/bots/strategies.ts';
import { dailyOptions } from '../src/sim/daily.ts';
import { createGame, runNight } from '../src/sim/loop.ts';
import { createRng } from '../src/sim/rng.ts';
import { loadGame, logDigest, saveGame } from '../src/sim/save.ts';
import { decodeRun, encodeRun } from '../src/sim/share.ts';
import type { GameOptions, GameState } from '../src/sim/types.ts';
import { findAll, textOf } from '../src/web/kit/h.ts';
import { recordRun } from '../src/web/profile.ts';
import { replayView } from '../src/web/runs.ts';
import { memoryStore } from './steps.ts';

function play(options: GameOptions, strategy = 'greedy'): GameState {
  const g = createGame(options);
  const bot = { rng: createRng(options.seed + 1) };
  const choose = STRATEGIES[strategy]!;
  while (g.status === 'running') runNight(g, choose(g, bot as never));
  return g;
}

const roundTrip = (g: GameState) => loadGame(decodeRun(encodeRun(saveGame(g))));
/** Every day of a year, or of one month (0-11) in it, as YYYY-MM-DD. */
function days(year: number, month?: number): string[] {
  const first = Date.UTC(year, month ?? 0, 1);
  const last = month === undefined ? Date.UTC(year + 1, 0, 1) : Date.UTC(year, month + 1, 1);
  return Array.from({ length: Math.round((last - first) / 86_400_000) }, (_, i) => new Date(first + i * 86_400_000).toISOString().slice(0, 10));
}

describe('Feature: Daily challenge, share links and replays', () => {
  it('Scenario: The daily challenge comes from the date alone', () => {
    expect(dailyOptions('2026-12-23')).toEqual(dailyOptions('2026-12-23'));
    expect(dailyOptions('2026-12-24')).not.toEqual(dailyOptions('2026-12-23'));
    expect(() => dailyOptions('23/12/2026')).toThrow();
  });

  it('Scenario: The daily challenge is a seven-night run with three residents', () => {
    for (const day of days(2026, 11)) {
      const o = dailyOptions(day);
      expect(new Set(o.household).size).toBe(3);
      expect(o.nightsToSurvive).toBe(7);
      expect(['gentle', 'standard', 'harsh']).toContain(o.difficulty);
      expect(o.stories).toBe(true);
    }
  });

  it('Scenario: The valley turns up some days', () => {
    const settings = new Set(days(2026).map((d) => dailyOptions(d).setting));
    expect(settings).toEqual(new Set(['manor', 'valley']));
  });

  it('Scenario: The best daily score is kept', () => {
    const store = memoryStore();
    const a = play(dailyOptions('2026-12-23'), 'random');
    const b = play(dailyOptions('2026-12-23'), 'greedy');
    const r1 = recordRun(store, a, 'a', '2026-12-23');
    const r2 = recordRun(store, b, 'b', '2026-12-23');
    expect(r2.profile.dailyBest['2026-12-23']).toBe(Math.max(r1.record.score, r2.record.score));
  });

  it('Scenario: A link reproduces the run\'s log', () => {
    const g = play({ seed: 7, stories: true, nightsToSurvive: 7 });
    const plans = g.planHistory;
    expect(plans.some((p) => p.build?.length)).toBe(true);
    expect(plans.some((p) => p.choices && Object.keys(p.choices).length > 0)).toBe(true);
    const back = roundTrip(g);
    expect(back.log.length).toBe(g.log.length);
    expect(logDigest(back)).toBe(logDigest(g));
  });

  it('Scenario: A 28-night run fits in under 2000 characters', () => {
    const g = play({ seed: 5, stories: true, nightsToSurvive: 28, sandbox: true });
    expect(g.night).toBe(28);
    const link = `https://example.test/#run=${encodeURIComponent(encodeRun(saveGame(g)))}`;
    expect(link.length).toBeLessThan(2000);
    expect(logDigest(roundTrip(g))).toBe(logDigest(g));
  });

  it('Scenario: Options survive the link', () => {
    const options: GameOptions = { seed: 99, nightsToSurvive: 14, difficulty: 'harsh', setting: 'valley', household: ['gwyllgi', 'gwrach', 'count'], stories: true };
    const g = createGame(options);
    runNight(g, { night: { gwyllgi: 'coverJob', gwrach: 'feed', count: 'socialise' }, targets: { count: 'baker' } });
    const decoded = decodeRun(encodeRun(saveGame(g)));
    expect(decoded.options).toEqual(options);
    expect(decoded.plans).toEqual(g.planHistory);
  });

  it('Scenario: Bad links are refused', () => {
    expect(() => decodeRun('hello')).toThrow(/not a Monster Manor run/);
    expect(() => decodeRun('v2:1:7:-:m:::count:z')).toThrow(/action code/);
  });

  it('Scenario: The replay viewer has play, pause and step', () => {
    const cb = { onPlay() {}, onPause() {}, onStep() {}, onRestart() {}, onExit() {} };
    const paused = replayView({ night: 2, total: 7, playing: false, seed: 4 }, cb);
    expect(textOf(paused)).toContain('night 2 of 7');
    expect(findAll(paused, (n) => n.tag === 'button').map(textOf)).toEqual(['Play', 'Step', 'Restart', 'Play it yourself']);
    const playing = replayView({ night: 2, total: 7, playing: true, seed: 4 }, cb);
    const buttons = findAll(playing, (n) => n.tag === 'button');
    expect(textOf(buttons[0]!)).toBe('Pause');
    expect(buttons[1]!.props['disabled']).toBe(true);
  });
});
