import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, runNight } from '../src/sim/loop.ts';
import { DEFAULT_PLAN, planForNight } from '../src/sim/plan.ts';
import { loadChecked, loadGame, logDigest, parseSave, saveGame, withoutLastNight, type SaveFileV1 } from '../src/sim/save.ts';
import type { GameState } from '../src/sim/types.ts';
import { findAll, textOf } from '../src/web/kit/h.ts';
import { KEYS, autosave, readSave, resumable, saveToSlot, slots } from '../src/web/profile.ts';
import { continueView } from '../src/web/runs.ts';
import { emptyDraft } from '../src/web/ui.ts';
import { planView } from '../src/web/views.ts';
import { memoryStore } from './steps.ts';

function nightsIn(n: number): GameState {
  const g = createGame({ seed: 11, stories: true, nightsToSurvive: 7 });
  for (let i = 1; i <= n; i++) runNight(g, planForNight(DEFAULT_PLAN, i));
  return g;
}

const AT = '2026-12-23T18:00:00.000Z';

describe('Feature: Autosave, save slots and undo', () => {
  it('Scenario: A version 1 save still replays to the same log', () => {
    const fixture = JSON.parse(readFileSync('tests/fixtures/save-v1.json', 'utf8')) as { save: SaveFileV1; logLength: number; digest: string };
    expect(fixture.save.version).toBe(1);
    const state = loadGame(parseSave(fixture.save));
    expect(state.log).toHaveLength(fixture.logLength);
    expect(logDigest(state)).toBe(fixture.digest);
  });

  it('Scenario: Saves carry a version, a name, a time and a digest', () => {
    const g = nightsIn(3);
    const save = saveGame(g, { name: 'Before the wedding', savedAt: AT });
    expect(save).toMatchObject({ version: 2, name: 'Before the wedding', savedAt: AT, digest: logDigest(g) });
    expect(loadChecked(save).matches).toBe(true);
  });

  it('Scenario: A save from a different build is spotted', () => {
    const save = { ...saveGame(nightsIn(2)), digest: '00000000' };
    expect(loadChecked(save).matches).toBe(false);
  });

  it('Scenario: Unknown versions are refused', () => {
    expect(() => parseSave({ version: 3, options: { seed: 1 }, plans: [] })).toThrow(/version/);
  });

  it('Scenario: The run is autosaved after every night', () => {
    const store = memoryStore();
    expect(resumable(store)).toBeNull();
    const g = nightsIn(2);
    autosave(store, g, AT);
    const back = resumable(store);
    expect(back?.state.night).toBe(2);
    expect(back?.state.village.suspicion).toBe(g.village.suspicion);
  });

  it('Scenario: Finished runs do not offer to continue', () => {
    const store = memoryStore();
    autosave(store, nightsIn(7), AT);
    expect(resumable(store)).toBeNull();
  });

  it('Scenario: The continue prompt offers Continue and New run', () => {
    const view = continueView(nightsIn(2), { onContinue() {}, onNew() {} });
    expect(textOf(view)).toContain('Seed 11: night 2 of 7');
    expect(findAll(view, (n) => n.tag === 'button').map(textOf)).toEqual(['Continue', 'New run']);
  });

  it('Scenario: Three named slots', () => {
    const store = memoryStore();
    saveToSlot(store, 2, nightsIn(3), 'Slot 2', AT);
    const list = slots(store);
    expect(list).toHaveLength(3);
    expect(list[1]!.label).toContain('seed 11, night 3');
    expect(list[0]!.save).toBeNull();
    expect(list[2]!.label).toBe('Slot 3: empty');
  });

  it('Scenario: Slots round-trip through a file', () => {
    const store = memoryStore();
    const g = nightsIn(3);
    saveToSlot(store, 1, g, 'Mine', AT);
    const file = JSON.stringify(readSave(store, KEYS.slot(1)), null, 2);
    const back = loadGame(parseSave(JSON.parse(file)));
    expect(logDigest(back)).toBe(logDigest(g));
  });

  it('Scenario: A corrupt slot is treated as empty', () => {
    const store = memoryStore();
    store.setItem(KEYS.slot(1), '{"not":"a save"');
    expect(slots(store)[0]!.save).toBeNull();
  });

  it('Scenario: Undo replays the run without its last night', () => {
    const before = nightsIn(3);
    const back = loadGame(withoutLastNight(saveGame(nightsIn(4))));
    expect(back.night).toBe(3);
    expect(logDigest(back)).toBe(logDigest(before));
    expect(back.rng.state).toBe(before.rng.state);
  });

  it('Scenario: Undo is offered in the plan', () => {
    const cb = { onChange() {}, onRun() {}, onNewRun() {}, onUndo() {} };
    const undo = (g: GameState, blocked: string | null = null) =>
      findAll(planView(g, emptyDraft(g), cb, { undoBlocked: blocked }), (n) => n.tag === 'button' && textOf(n) === 'Undo last night')[0]!;
    expect(undo(nightsIn(1)).props['disabled']).toBe(false);
    expect(undo(nightsIn(0)).props['disabled']).toBe(true);
    const blocked = undo(nightsIn(1), 'one undo a night on harsh');
    expect(blocked.props['disabled']).toBe(true);
    expect(blocked.props['aria-label']).toContain('one undo a night on harsh');
  });
});
