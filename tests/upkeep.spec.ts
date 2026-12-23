import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/sim/balance.ts';
import { createGame, dawn, dusk } from '../src/sim/loop.ts';
import { beats, FESTIVAL_RELIEF, SENT_FOR_STAY } from '../src/sim/pacing.ts';
import { aNewGame, duskAndNight, eventsOfKind, fullNight, fullNights, itIsTheDuskOfNight, need, plan, setNeed, setNeeds } from './steps.ts';

const FULL = { hunger: 100, energy: 100, social: 100, fun: 100, hygiene: 100, comfort: 100, bladder: 100 };

describe('Feature: Upkeep and pacing', () => {
  it("Scenario: An upgrade slows a need's decay for everyone", () => {
    const plain = aNewGame({ seed: 42, suspicion: 50 });
    const piped = aNewGame({ seed: 42, suspicion: 50 });
    piped.house.upgrades.privy = true;
    for (const g of [plain, piped]) {
      setNeed(g, 'wolfman', 'bladder', 80);
      duskAndNight(g, plan({ wolfman: 'feed' }));
      dawn(g);
    }
    expect(need(piped, 'wolfman', 'bladder') - need(plain, 'wolfman', 'bladder')).toBe(7);
  });

  it('Scenario: The copper bath makes a night in a proper soak', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    game.house.upgrades.bathhouse = true;
    setNeed(game, 'wolfman', 'hygiene', 40);
    duskAndNight(game, plan({ wolfman: 'lieLow' }));
    expect(need(game, 'wolfman', 'hygiene')).toBe(80);
  });

  it('Scenario: A whole bed is a comfort', () => {
    const plain = aNewGame({ seed: 42, suspicion: 50 });
    setNeed(plain, 'wolfman', 'comfort', 40);
    duskAndNight(plain, plan({ wolfman: 'sleep' }));
    expect(need(plain, 'wolfman', 'comfort')).toBe(50);
    const feathers = aNewGame({ seed: 42, suspicion: 50 });
    feathers.house.upgrades.featherBeds = true;
    setNeed(feathers, 'wolfman', 'comfort', 40);
    duskAndNight(feathers, plan({ wolfman: 'sleep' }));
    expect(need(feathers, 'wolfman', 'comfort')).toBe(60);
  });

  it('Scenario: A purse for the church roof, once a night', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    game.house.coin = 30;
    duskAndNight(game, { night: { golem: 'coverJob' }, build: ['charity', 'charity'] });
    expect(eventsOfKind(game, 'built')).toHaveLength(1);
    expect(eventsOfKind(game, 'buildFailed')).toHaveLength(1);
    expect(game.house.coin).toBeGreaterThanOrEqual(15);
    expect(game.pendingSuspicion).toBeLessThanOrEqual(-BALANCE.charityRelief);
  });

  it('Scenario: Contented residents calm down faster', () => {
    const game = aNewGame({ seed: 42, suspicion: 50 });
    setNeeds(game, 'golem', { ...FULL, anger: 40 });
    duskAndNight(game, plan({ golem: 'lieLow' }));
    dawn(game);
    expect(need(game, 'golem', 'anger')).toBe(30);
  });

  it('Scenario: Rumour grows with how much happened', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    for (const m of game.monsters) Object.assign(m.needs, FULL);
    fullNight(game, plan({ wolfman: 'socialise' }));
    expect(eventsOfKind(game, 'rumour')[0]?.data?.['suspicion']).toBe(BALANCE.rumourBase + 1);
  });

  it('Scenario: A fortnight has acts', () => {
    expect(beats(14)).toEqual({ festival: 4, hunterSentFor: 8, reckoning: 14 });
    expect(beats(28)?.hunterSentFor).toBe(17);
    const game = createGame({ seed: 42, nightsToSurvive: 14, suspicion: 20 });
    for (const n of [4, 8, 14]) {
      itIsTheDuskOfNight(game, n);
      dusk(game, plan({}));
    }
    const acts = eventsOfKind(game, 'act');
    expect(acts.map((e) => [e.night, e.data?.['beat']])).toEqual([
      [4, 'festival'],
      [8, 'hunterSentFor'],
      [14, 'reckoning'],
    ]);
    expect(acts[0]?.data?.['suspicion']).toBe(-FESTIVAL_RELIEF);
    expect(game.village.hunterStaysUntil).toBe(8 + SENT_FOR_STAY);
    expect(game.village.hunterPresent).toBe(true);
  });

  it('Scenario: Seven-night runs have no acts', () => {
    expect(beats(7)).toBeNull();
    const game = createGame({ seed: 42, nightsToSurvive: 7 });
    fullNights(game, plan({ golem: 'coverJob' }), 7);
    expect(eventsOfKind(game, 'act')).toHaveLength(0);
  });
});
