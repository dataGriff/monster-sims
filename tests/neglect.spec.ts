import { describe, expect, it } from 'vitest';
import { measure } from '../src/sim/bots/harness.ts';
import { BALANCE } from '../src/sim/balance.ts';
import { EXHAUSTED_FAIL } from '../src/sim/neglect.ts';
import {
  aNewGame,
  befriend,
  duskAndNight,
  eventsOfKind,
  expectLogSays,
  fullNight,
  fullNights,
  logSays,
  need,
  plan,
  rollBelow,
  seedWhere,
  setNeed,
  setNeeds,
  suspicionAtEndOfNight,
} from './steps.ts';

describe('Feature: Neglect', () => {
  it('Scenario: A starving resident goes out to feed whatever the plan says', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    setNeed(game, 'wolfman', 'hunger', 20);
    duskAndNight(game, plan({ wolfman: 'lieLow' }));
    expectLogSays(game, 'too hungry to wait', 'wolfman');
    expect(need(game, 'wolfman', 'hunger')).toBe(55);
    expect(eventsOfKind(game, 'action', 'wolfman')).toHaveLength(0);
    expect(eventsOfKind(game, 'neglect', 'wolfman')[0]?.data?.['suspicion']).toBe(BALANCE.starvingSuspicion);
  });

  it('Scenario: A bored resident goes out on the town', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    setNeed(game, 'golem', 'fun', 10);
    duskAndNight(game, plan({ golem: 'sleep' }));
    expectLogSays(game, 'bored beyond bearing', 'golem');
    expect(need(game, 'golem', 'fun')).toBe(35);
    expect(eventsOfKind(game, 'action', 'golem')).toHaveLength(0);
  });

  it('Scenario: An exhausted resident may fall asleep on the job', () => {
    const game = aNewGame({ seed: seedWhere(rollBelow(EXHAUSTED_FAIL)), suspicion: 50 });
    setNeed(game, 'wolfman', 'energy', 10);
    duskAndNight(game, plan({ wolfman: 'coverJob' }));
    expectLogSays(game, 'too exhausted', 'wolfman');
    expect(eventsOfKind(game, 'action', 'wolfman')).toHaveLength(0);
  });

  it('Scenario: Unwashed, lonely, miserable and desperate residents each cause trouble at dawn', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    setNeeds(game, 'wolfman', { hygiene: 20, social: 20, comfort: 20, bladder: 20, anger: 10 });
    const golemComfort = need(game, 'golem', 'comfort');
    fullNight(game, plan({}));
    for (const t of ['not washed', 'nobody to talk to', 'too uncomfortable', 'could not hold on']) expectLogSays(game, t, 'wolfman');
    expect(need(game, 'wolfman', 'bladder')).toBe(100);
    expect(need(game, 'golem', 'comfort')).toBeLessThan(golemComfort);
  });

  it('Scenario: The village notices a household it never sees', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    for (const m of game.monsters) Object.assign(m.needs, { hunger: 100, fun: 100, energy: 100, social: 100, hygiene: 100, comfort: 100, bladder: 100 });
    fullNights(game, plan({}), 3);
    const unseen = eventsOfKind(game, 'unseen').map((e) => e.data?.['suspicion']);
    expect(unseen).toEqual([3, 6]);
    const seen = aNewGame({ seed: 42, suspicion: 50 });
    fullNights(seen, plan({ golem: 'coverJob' }), 3);
    expect(eventsOfKind(seen, 'unseen')).toHaveLength(0);
  });

  it('Scenario: Lying low wears off and then wears on them', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    setNeeds(game, 'count', { hunger: 100, fun: 100 });
    fullNights(game, plan({ count: 'lieLow', golem: 'coverJob' }), 3);
    const lows = eventsOfKind(game, 'action', 'count');
    expect(lows.map((e) => e.data?.['suspicion'])).toEqual([-3, -1, 0]);
    expect(lows[2]?.data?.['fun']).toBe(-10);
    expectLogSays(game, 'climbing the walls', 'count');
  });

  it('Scenario: Feeding when not hungry is noticed, unless someone volunteers', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    duskAndNight(game, plan({ count: 'feed' }));
    expect(eventsOfKind(game, 'overfed', 'count')[0]?.data?.['suspicion']).toBe(BALANCE.overfeedSuspicion);
    const willing = aNewGame({ seed: 42, suspicion: 50 });
    befriend(willing, 'baker', 'confidant');
    duskAndNight(willing, plan({ count: 'feed' }));
    expect(logSays(willing, 'not even hungry')).toBe(false);
  });

  it('Scenario: A quiet night buys no calm above the baseline', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    for (const m of game.monsters) Object.assign(m.needs, { hunger: 100, fun: 100, energy: 100, social: 100, hygiene: 100, comfort: 100, bladder: 100 });
    fullNight(game, plan({}));
    expect(suspicionAtEndOfNight(game)).toBe(50);
  });

  it('Scenario: Doing nothing loses', () => {
    for (const strategy of ['idle', 'allLieLow'] as const) {
      expect(measure({ strategy, difficulty: 'standard', nights: 7, seeds: 40 }).winRate, strategy).toBe(0);
    }
  });
});
