import { describe, expect, it } from 'vitest';
import { ARC_GAP, MAX_ACTIVE_ARCS, beatId, maybeBeat, pendingBeat, startArc } from '../src/sim/arcs.ts';
import type { Ctx } from '../src/sim/context.ts';
import { forecast } from '../src/sim/forecast.ts';
import { createGame, runNight } from '../src/sim/loop.ts';
import { DEFAULT_PLAN, planForNight } from '../src/sim/plan.ts';
import { loadGame, saveGame } from '../src/sim/save.ts';
import type { GameState } from '../src/sim/types.ts';
import { findAll, textOf } from '../src/web/kit/h.ts';
import { emptyDraft, draftToPlan } from '../src/web/ui.ts';
import { planView } from '../src/web/views.ts';
import { aNewGame, eventsOfKind, expectLogSays } from './steps.ts';

function storyGame(options: Parameters<typeof aNewGame>[0] = {}): GameState {
  const g = aNewGame({ suspicion: 30, ...options });
  g.options.stories = true;
  return g;
}

/** Play an arc's beats with the given branches, straight through its dusks. */
function play(g: GameState, arc: string, choices: string[]): void {
  startArc(g, arc);
  choices.forEach((choice, i) => {
    g.night = g.arcs[arc]!.next;
    g.pendingSuspicion = 0;
    g.noise = 0;
    const ctx: Ctx = { state: g, phase: 'dusk' };
    maybeBeat(ctx, { night: {}, choices: { [beatId(arc, i)]: choice } });
  });
}

const noop = () => {};

describe('Feature: Story arcs', () => {
  it('Scenario: An arc unfolds over several nights', () => {
    const g = storyGame();
    play(g, 'stray', ['feed', 'letIn', 'adopt']);
    const beats = eventsOfKind(g, 'arc').filter((e) => e.data?.['arc'] === 'stray');
    expect(beats.map((e) => e.data?.['beat'])).toEqual([1, 2, 3]);
    expect(beats.map((e) => e.night)).toEqual([1, 1 + ARC_GAP, 1 + 2 * ARC_GAP]);
    expect(beats[0]!.text).toMatch(/^The stray \(1 of 3\)/);
    expect(g.arcs['stray']!.outcome).toBe('adopted');
  });

  it('Scenario: The stray becomes a resident', () => {
    const manor = storyGame();
    play(manor, 'stray', ['feed', 'letIn', 'adopt']);
    expect(manor.monsters.map((m) => m.archetype)).toContain('hunchback');
    expect(eventsOfKind(manor, 'joined')).toHaveLength(1);
    const valley = storyGame();
    valley.options.setting = 'valley';
    play(valley, 'stray', ['feed', 'letIn', 'adopt']);
    expect(valley.monsters.map((m) => m.archetype)).toContain('cwnannwn');
  });

  it('Scenario: A stray turned away twice goes for good', () => {
    const g = storyGame();
    play(g, 'stray', ['shoo', 'lockOut']);
    expect(g.arcs['stray']!.outcome).toBe('gone');
    expect(g.pendingSuspicion).toBe(0);
  });

  it('Scenario: A fed stray does not take no for an answer', () => {
    const g = storyGame();
    play(g, 'stray', ['feed', 'lockOut']);
    expectLogSays(g, 'howled at the gate');
    expect(g.pendingSuspicion).toBe(4);
  });

  it('Scenario: The investigator is satisfied by a good story', () => {
    const g = storyGame();
    play(g, 'investigator', ['lie', 'inviteIn', 'bluff']);
    expect(g.arcs['investigator']!.outcome).toBe('satisfied');
    expect(g.pendingSuspicion).toBe(-6);
  });

  it('Scenario: The investigator sees through a bluff', () => {
    const g = storyGame({ suspicion: 60 });
    play(g, 'investigator', ['keepAway', 'inviteIn', 'bluff']);
    expect(g.arcs['investigator']!.flags['doubts']).toBe(1);
    expect(g.arcs['investigator']!.outcome).toBe('unconvinced');
    expect(g.village.hunterPresent).toBe(true);
  });

  it('Scenario: Dancing at the wedding under a full moon', () => {
    const g = storyGame();
    startArc(g, 'wedding');
    g.arcs['wedding']!.next = 3;
    g.night = 2;
    // beats on 3 and 5, the dance on 7: a full moon
    for (const [i, choice] of ['accept', 'noGift', 'dance'].entries()) {
      g.night = g.arcs['wedding']!.next;
      g.pendingSuspicion = 0;
      maybeBeat({ state: g, phase: 'dusk' }, { night: {}, choices: { [beatId('wedding', i)]: choice } });
    }
    expect(g.night).toBe(7);
    expect(g.arcs['wedding']!.outcome).toBe('scandal');
    expect(g.pendingSuspicion).toBe(12);
  });

  it('Scenario: The census forged', () => {
    const g = storyGame();
    g.house.coin = 20;
    play(g, 'census', ['forge', 'answerDoor', 'file']);
    expect(g.arcs['census']!.outcome).toBe('onTheRoll');
    expect(g.house.coin).toBe(10);
  });

  it('Scenario: Hiding from the census while someone goes out', () => {
    const g = storyGame();
    play(g, 'census', ['hide']);
    g.night = g.arcs['census']!.next;
    g.pendingSuspicion = 0;
    for (const m of g.monsters) m.assignedAction = m.id === 'golem' ? 'coverJob' : 'lieLow';
    maybeBeat({ state: g, phase: 'dusk' }, { night: {}, choices: { [beatId('census', 1)]: 'answerDoor' } });
    expectLogSays(g, 'back gate (Suspicion +2)');
    expect(g.pendingSuspicion).toBe(2);
  });

  it('Scenario: The plan card shows the beat and the plan carries the choice', () => {
    const g = storyGame();
    startArc(g, 'wedding');
    const beat = pendingBeat({ ...structuredClone(g), night: g.night + 1 })!;
    expect(beat.id).toBe('wedding.1');
    const draft = emptyDraft(g);
    const root = planView(g, draft, { onChange: noop, onRun: noop, onNewRun: noop });
    const card = findAll(root, (n) => textOf(n).startsWith('The wedding (1 of 3)') && n.tag !== '#text')[0];
    expect(card).toBeDefined();
    const radios = findAll(root, (n) => n.tag === 'input' && n.props['name'] === 'choice-wedding.1');
    expect(radios.map((r) => r.props['value'])).toEqual(['accept', 'decline']);
    (radios[1]!.props['onChange'] as () => void)();
    expect(draftToPlan(draft).choices).toEqual({ 'wedding.1': 'decline' });
  });

  it('Scenario: Arc state survives a save', () => {
    const g = createGame({ seed: 11, stories: true });
    for (let n = 1; n <= 6; n++) runNight(g, planForNight(DEFAULT_PLAN, n));
    expect(Object.keys(g.arcs).length).toBeGreaterThan(0);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(g))));
    expect(back.arcs).toEqual(g.arcs);
    expect(back.log.map((e) => e.text)).toEqual(g.log.map((e) => e.text));
  });

  it('Scenario: The forecast never advances an arc', () => {
    const g = storyGame();
    startArc(g, 'stray');
    const before = structuredClone(g.arcs);
    forecast(g, { night: {} });
    expect(g.arcs).toEqual(before);
  });

  it('Scenario: At most two arcs at once', () => {
    const g = storyGame();
    startArc(g, 'stray');
    startArc(g, 'wedding');
    for (const a of Object.values(g.arcs)) a.next = 99;
    expect(MAX_ACTIVE_ARCS).toBe(2);
    for (let n = 3; n < 20; n++) expect(pendingBeat({ ...structuredClone(g), night: n, village: { ...g.village, suspicion: 50 } })).toBeUndefined();
  });
});
