import { describe, expect, it } from 'vitest';
import { ENDINGS, decideEnding, endingTitle, type Ending } from '../src/sim/endings.ts';
import { findMonster } from '../src/sim/context.ts';
import { day, dawn } from '../src/sim/loop.ts';
import type { GameState } from '../src/sim/types.ts';
import { findAll, textOf } from '../src/web/kit/h.ts';
import { emptyDraft } from '../src/web/ui.ts';
import { planView } from '../src/web/views.ts';
import { aNewGame, befriend, duskAndNight, eventsOfKind, plan } from './steps.ts';

/** A run on its last night, everything calm. */
function lastNight(): GameState {
  const g = aNewGame({ seed: 42, suspicion: 50, nights: 1 });
  return g;
}

function finish(g: GameState): void {
  dawn(g);
  day(g);
}

function won(setup: (g: GameState) => void): Ending | undefined {
  const g = lastNight();
  setup(g);
  duskAndNight(g, plan({ count: 'coverJob', wolfman: 'coverJob', golem: 'coverJob' }));
  finish(g);
  expect(g.status).toBe('won');
  return g.ending;
}

describe('Feature: Endings', () => {
  it('Scenario: The manor has fallen', () => {
    const g = aNewGame({ seed: 42, suspicion: 99 });
    duskAndNight(g, plan({ count: 'socialise', wolfman: 'socialise', golem: 'socialise' }));
    g.village.suspicion = 99;
    g.pendingSuspicion = 20;
    dawn(g);
    if (g.status === 'running') day(g);
    expect(g.status).toBe('lost');
    expect(g.ending).toBe('fell');
  });

  it('Scenario: Fled in the night', () => {
    const g = aNewGame({ seed: 42, suspicion: 99 });
    duskAndNight(g, plan({ count: 'lieLow', wolfman: 'socialise', golem: 'socialise' }));
    g.pendingSuspicion = 20;
    dawn(g);
    expect(g.status).toBe('lost');
    expect(g.ending).toBe('fled');
  });

  it('Scenario: The household split (lost)', () => {
    const g = aNewGame({ seed: 42, suspicion: 30 });
    for (const m of g.monsters) m.needs.anger = 100;
    duskAndNight(g, plan({}));
    dawn(g);
    expect(g.status).toBe('lost');
    expect(g.ending).toBe('split');
  });

  it('Scenario: The village turned', () => {
    expect(won((g) => ['baker', 'sexton', 'constable'].forEach((t) => befriend(g, t, 'turned')))).toBe('villageTurned');
  });

  it('Scenario: Embraced by the village', () => {
    expect(won((g) => ['baker', 'sexton', 'constable'].forEach((t) => befriend(g, t, 'confidant')))).toBe('embraced');
  });

  it('Scenario: Two allies and a clean census are enough', () => {
    expect(
      won((g) => {
        ['baker', 'sexton'].forEach((t) => befriend(g, t, 'confidant'));
        g.arcs['census'] = { beat: 3, next: 99, flags: {}, outcome: 'onTheRoll' };
      }),
    ).toBe('embraced');
  });

  it('Scenario: Destitute', () => {
    expect(won((g) => g.monsters.forEach((m) => (m.coverJob.employed = false)))).toBe('destitute');
  });

  it('Scenario: The household split (won)', () => {
    const g = lastNight();
    g.departed.push('mummy');
    duskAndNight(g, plan({ count: 'coverJob', wolfman: 'coverJob', golem: 'coverJob' }));
    finish(g);
    expect(g.ending).toBe('split');
    expect(eventsOfKind(g, 'ending')[0]!.text).toContain('1 of the household packed a bag');
  });

  it('Scenario: A quiet survival', () => {
    const g = lastNight();
    g.village.suspicion = 10;
    duskAndNight(g, plan({ count: 'coverJob', wolfman: 'coverJob', golem: 'coverJob' }));
    finish(g);
    expect(g.village.suspicion).toBeLessThan(30);
    expect(g.ending).toBe('quiet');
  });

  it('Scenario: The household survived', () => {
    expect(won((g) => (g.village.suspicion = 65))).toBe('survived');
    expect(ENDINGS.map(endingTitle)).toHaveLength(8);
    expect(new Set(ENDINGS.map(endingTitle)).size).toBe(8);
  });

  it('Scenario: The end card and summary name the ending', () => {
    const g = lastNight();
    duskAndNight(g, plan({ count: 'coverJob', wolfman: 'coverJob', golem: 'coverJob' }));
    finish(g);
    expect(decideEnding(g)).toBe(g.ending);
    expect(eventsOfKind(g, 'summary')[0]!.data?.['ending']).toBe(g.ending);
    expect(eventsOfKind(g, 'ending')[0]!.text.startsWith(endingTitle(g.ending!))).toBe(true);
    const root = planView(g, emptyDraft(g), { onChange: () => {}, onRun: () => {}, onNewRun: () => {} });
    expect(textOf(root)).toContain(`${endingTitle(g.ending!)}.`);
    expect(findAll(root, (n) => n.props['data-ending'] === g.ending)).toHaveLength(1);
    expect(findMonster(g, 'count')).toBeDefined();
  });
});
