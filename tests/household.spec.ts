import { describe, expect, it } from 'vitest';
import { ACCIDENT_BOND, CURSE_BOND, FRIEND_AT, GAME_NIGHT_BOND, RESENTMENT, bond, firePairEvent, pairKey, shiftBond } from '../src/sim/bonds.ts';
import { measure } from '../src/sim/bots/harness.ts';
import { findMonster, type Ctx } from '../src/sim/context.ts';
import { dawn } from '../src/sim/loop.ts';
import { curse } from '../src/sim/quirks.ts';
import type { Archetype, GameState } from '../src/sim/types.ts';
import { findAll, textOf } from '../src/web/kit/h.ts';
import { hudView } from '../src/web/views.ts';
import { aNewGame, duskAndNight, eventsOfKind, expectLogSays, need, plan, setEveryonesNeed, setNeed } from './steps.ts';

const ctxOf = (state: GameState): Ctx => ({ state, phase: 'night' });
const id = (state: GameState, a: Archetype) => state.monsters.find((m) => m.archetype === a)!.id;

function gameNightFun(friends: boolean): number {
  const g = aNewGame({ seed: 42, suspicion: 30, household: ['count', 'golem'] });
  g.bonds = friends ? { [pairKey('count', 'golem')]: FRIEND_AT + 10 } : {};
  setEveryonesNeed(g, 'fun', 20);
  duskAndNight(g, plan({ count: 'gameNight', golem: 'gameNight' }));
  return Number(eventsOfKind(g, 'action', 'count')[0]?.data?.['fun']);
}

describe('Feature: Household relationships', () => {
  it('Scenario: Some pairs start with history', () => {
    const g = aNewGame({ household: ['count', 'wolfman', 'golem', 'gwyllgi', 'bride'] });
    expect(bond(g, id(g, 'wolfman'), id(g, 'gwyllgi'))).toBe(-35);
    expect(bond(g, id(g, 'bride'), id(g, 'golem'))).toBe(-35);
    expect(bond(g, 'wolfman', 'golem')).toBe(-12);
    expect(bond(g, 'count', 'golem')).toBe(10);
    expect(bond(g, 'count', 'wolfman')).toBe(0);
  });

  it('Scenario: A good game night brings people together', () => {
    const g = aNewGame({ seed: 42, suspicion: 30 });
    const before = { ...g.bonds };
    duskAndNight(g, plan({ count: 'gameNight', wolfman: 'gameNight', golem: 'gameNight' }));
    const tonight = new Set(eventsOfKind(g, 'pairEvent').map((e) => pairKey(String(e.data?.['a']), String(e.data?.['b']))));
    for (const key of [pairKey('count', 'wolfman'), pairKey('count', 'golem'), pairKey('golem', 'wolfman')]) {
      if (tonight.has(key)) continue;
      expect(g.bonds[key] ?? 0, key).toBe((before[key] ?? 0) + GAME_NIGHT_BOND);
    }
  });

  it('Scenario: Working while a housemate idles breeds resentment', () => {
    const g = aNewGame({ seed: 42, suspicion: 30, household: ['count', 'golem'] });
    g.bonds = {};
    duskAndNight(g, plan({ golem: 'coverJob' }));
    const played = eventsOfKind(g, 'pairEvent').reduce((sum, e) => sum + Number(e.data?.['delta']), 0);
    expect(bond(g, 'count', 'golem')).toBe(RESENTMENT + played);
  });

  it('Scenario: Friends get more from a game night', () => {
    expect(gameNightFun(true) - gameNightFun(false)).toBe(5);
  });

  it('Scenario: Rivals fight each other, not someone at random', () => {
    let fights = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = aNewGame({ seed, suspicion: 30 });
      g.bonds[pairKey('wolfman', 'golem')] = -60;
      duskAndNight(g, plan({ count: 'lieLow', wolfman: 'lieLow', golem: 'lieLow' }));
      for (const f of eventsOfKind(g, 'fight')) {
        fights++;
        expect([f.data?.['a'], f.data?.['b']].toSorted()).toEqual(['golem', 'wolfman']);
        expect(bond(g, 'wolfman', 'golem')).toBeLessThan(-60);
      }
    }
    expect(fights).toBeGreaterThan(5);
  });

  it('Scenario: A resident with a rival and no friend broods', () => {
    const g = aNewGame({ seed: 42, suspicion: 30 });
    g.bonds = { [pairKey('wolfman', 'golem')]: -40 };
    dawn(g);
    expect(eventsOfKind(g, 'brooding').map((e) => e.monsterId).toSorted()).toEqual(['golem', 'wolfman']);
    expectLogSays(g, 'brooding about the Golem', 'wolfman');
  });

  it('Scenario: Moving an artefact sours the Mummy', () => {
    const g = aNewGame({ household: ['mummy', 'golem'] });
    g.bonds = {};
    curse(ctxOf(g), findMonster(g, 'golem'), 'canopic jar', 'moved');
    expect(bond(g, id(g, 'mummy'), 'golem')).toBe(CURSE_BOND);
  });

  it('Scenario: An accident sours the household', () => {
    const g = aNewGame({ seed: 42, suspicion: 30 });
    g.bonds = {};
    setNeed(g, 'count', 'bladder', 5);
    dawn(g);
    expect(bond(g, 'count', 'wolfman')).toBe(ACCIDENT_BOND);
    expect(bond(g, 'count', 'golem')).toBe(ACCIDENT_BOND);
    expect(bond(g, 'wolfman', 'golem')).toBe(0);
  });

  it('Scenario: The diary reports friendships and feuds', () => {
    const g = aNewGame();
    shiftBond(ctxOf(g), findMonster(g, 'count'), findMonster(g, 'golem'), 20);
    expectLogSays(g, 'are friends now');
    shiftBond(ctxOf(g), findMonster(g, 'count'), findMonster(g, 'wolfman'), -40);
    expectLogSays(g, 'no longer on speaking terms');
    expect(eventsOfKind(g, 'bondChanged')).toHaveLength(2);
  });

  const outline: [string, Archetype[], Record<string, 'feed' | 'repair' | 'lieLow' | 'coverJob'>, 'up' | 'down'][] = [
    ['lateSupper', ['count', 'wolfman'], { count: 'feed', wolfman: 'feed' }, 'up'],
    ['chewedTools', ['wolfman', 'golem'], { golem: 'repair' }, 'down'],
    ['shedding', ['wolfman', 'count'], { wolfman: 'lieLow', count: 'lieLow' }, 'down'],
    ['chess', ['count', 'golem'], { count: 'lieLow', golem: 'lieLow' }, 'up'],
    ['prank', ['invisible', 'count'], {}, 'down'],
    ['guardsArtefacts', ['mummy', 'golem'], { golem: 'repair' }, 'down'],
    ['howlingMatch', ['wolfman', 'gwyllgi'], {}, 'down'],
    ['serenade', ['phantom', 'bride'], {}, 'up'],
    ['helpingHand', ['hunchback', 'golem'], { golem: 'repair' }, 'up'],
    ['bathHog', ['lakeling', 'count'], {}, 'down'],
  ];
  for (const [event, household, actions, direction] of outline) {
    it(`Scenario Outline: Pair interactions (${event})`, () => {
      const g = aNewGame({ household });
      if (event === 'guardsArtefacts') g.house.furniture.push({ id: 'jar', name: 'canopic jar', room: 'crypt', broken: false, artefact: true });
      for (const m of g.monsters) m.assignedAction = actions[m.archetype] ?? null;
      const [a, b] = household.map((x) => id(g, x));
      const before = bond(g, a!, b!);
      expect(firePairEvent(ctxOf(g), event)).toBe(true);
      const after = bond(g, a!, b!);
      if (direction === 'up') expect(after).toBeGreaterThan(before);
      else expect(after).toBeLessThan(before);
      const told = eventsOfKind(g, 'pairEvent');
      expect(told).toHaveLength(1);
      expect(told[0]!.text).not.toContain('bonds.');
      expect(told[0]!.text).not.toContain('{');
    });
  }

  it('Scenario: The HUD shows friendships and feuds', () => {
    const g = aNewGame();
    g.bonds = { [pairKey('count', 'golem')]: 30, [pairKey('wolfman', 'golem')]: -40 };
    const rows = findAll(hudView(g), (n) => n.props['data-pair'] !== undefined);
    expect(rows).toHaveLength(3);
    const text = rows.map(textOf).join(' / ');
    expect(text).toContain('friends (+30)');
    expect(text).toContain('rivals (-40)');
    expect(text).toContain('getting along (0)');
  });

  it('Scenario: Drama happens in a meaningful share of runs', () => {
    const r = measure({ strategy: 'greedy', difficulty: 'standard', nights: 7, seeds: 40 });
    expect(r.fired.pairEvent).toBeGreaterThan(0.5);
    expect(need(aNewGame(), 'count', 'anger')).toBeGreaterThanOrEqual(0);
  });
});
