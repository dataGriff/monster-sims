import { describe, expect, it } from 'vitest';
import { breakFurniture, mostExposedRoom, roomExposure } from '../src/sim/house.ts';
import { createGame, runGame } from '../src/sim/loop.ts';
import { DEFAULT_PLAN, parsePlan } from '../src/sim/plan.ts';
import { getTownie } from '../src/sim/townies.ts';
import type { NightPlan } from '../src/sim/types.ts';
import { aNewGame, befriend, duskAndNight, eventsOfKind, expectLogSays, fullNight, need, setNeed } from './steps.ts';

const aimed = (night: NightPlan['night'], targets: Record<string, string>): NightPlan => ({ night, targets });

describe('Feature: Targeted actions', () => {
  it('Scenario: Socialising with a chosen villager', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const game = aNewGame({ seed, suspicion: 30 });
      duskAndNight(game, aimed({ wolfman: 'socialise' }, { wolfman: 'innkeeper' }));
      expect(eventsOfKind(game, 'action', 'wolfman')[0]?.data?.['townie']).toBe('innkeeper');
    }
  });

  it('Scenario: Looking for someone who is not about at night', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    duskAndNight(game, aimed({ wolfman: 'socialise' }, { wolfman: 'miller' }));
    expectLogSays(game, 'went looking for the miller', 'wolfman');
    expect(eventsOfKind(game, 'action', 'wolfman')[0]?.data?.['townie']).not.toBe('miller');
  });

  it('Scenario: Charming a chosen villager advances that villager', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    duskAndNight(game, aimed({ count: 'socialise' }, { count: 'constable' }));
    expect(getTownie(game.village, 'constable')?.relationship).toBe('friend');
  });

  it('Scenario: The Count will not feed on a friend', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    befriend(game, 'baker', 'friend');
    setNeed(game, 'count', 'hunger', 50);
    duskAndNight(game, aimed({ count: 'feed' }, { count: 'baker' }));
    expectLogSays(game, 'will not feed on the baker', 'count');
    expect(need(game, 'count', 'hunger')).toBe(50);
    expect(eventsOfKind(game, 'action', 'count')).toHaveLength(0);
  });

  it('Scenario: Feeding on a chosen stranger', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    setNeed(game, 'count', 'hunger', 40);
    duskAndNight(game, aimed({ count: 'feed' }, { count: 'sexton' }));
    expect(eventsOfKind(game, 'action', 'count')[0]?.data?.['victim']).toBe('sexton');
  });

  it('Scenario: Repairing a chosen item first', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    game.house.lightningRod = true;
    for (const id of ['stove', 'table', 'armchair']) breakFurniture(game.house, id);
    duskAndNight(game, aimed({ golem: 'repair' }, { golem: 'armchair' }));
    expect(game.house.furniture.find((f) => f.id === 'armchair')?.broken).toBe(false);
  });

  it('Scenario: Lying low in a room draws its curtains', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    const worst = mostExposedRoom(game.house);
    duskAndNight(game, aimed({ count: 'lieLow' }, { count: worst.id }));
    expect(roomExposure(game.house, worst.id)).toBe(0);
    expect(mostExposedRoom(game.house).id).not.toBe(worst.id);
    expectLogSays(game, 'curtains', 'count');
  });

  it('Scenario: A target that makes no sense is reported and ignored', () => {
    const game = aNewGame({ seed: 42, suspicion: 30 });
    fullNight(game, aimed({ golem: 'sleep' }, { golem: 'baker' }));
    expect(eventsOfKind(game, 'targetIgnored', 'golem')).toHaveLength(1);
    expect(eventsOfKind(game, 'action', 'golem')[0]?.data?.['action']).toBe('sleep');
  });

  it('Scenario: Plan JSON can aim an action', () => {
    const plan = parsePlan({ nights: [{ night: { count: { action: 'socialise', target: 'baker' }, golem: 'sleep' } }] });
    expect(plan.nights[0]).toEqual({ night: { count: 'socialise', golem: 'sleep' }, targets: { count: 'baker' } });
    expect(() => parsePlan([{ night: { count: { action: 'dance' } } }])).toThrow(/unknown action/);
  });

  it('Scenario: Untargeted plans are unchanged', () => {
    const a = runGame(createGame({ seed: 9, stories: true }), DEFAULT_PLAN);
    const b = runGame(createGame({ seed: 9, stories: true }), { nights: DEFAULT_PLAN.nights.map((n) => Object.assign(structuredClone(n), { targets: {} })) });
    expect(b.log.map((e) => e.text)).toEqual(a.log.map((e) => e.text));
  });
});
