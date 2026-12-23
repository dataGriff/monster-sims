import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, STARTING_RESIDENTS, earnedAchievements, unlocked } from '../src/sim/achievements.ts';
import { CATALOGUE } from '../src/sim/build.ts';
import { decideEnding, endingTitle } from '../src/sim/endings.ts';
import { createGame, runNight } from '../src/sim/loop.ts';
import { PLAYABLE } from '../src/sim/monsters.ts';
import { DEFAULT_PLAN, planForNight } from '../src/sim/plan.ts';
import { epitaph, scoreRun } from '../src/sim/score.ts';
import type { GameState } from '../src/sim/types.ts';
import { findAll, textOf, type VNode } from '../src/web/kit/h.ts';
import { HISTORY, emptyProfile, loadProfile, personalBests, recordRun, type Store } from '../src/web/profile.ts';
import { endView, recordsView, runsView, LAUNCH_SETUP } from '../src/web/runs.ts';
import { emptyDraft } from '../src/web/ui.ts';
import { bestiaryView, planView } from '../src/web/views.ts';
import { createHunter } from '../src/sim/townies.ts';
import { befriend, memoryStore } from './steps.ts';

/** A run finished by hand: status, ending and night set directly. */
function finished(opts: { won?: boolean; suspicion?: number; difficulty?: 'gentle' | 'standard' | 'harsh'; nights?: number } = {}): GameState {
  const g = createGame({ seed: 42, nightsToSurvive: opts.nights ?? 7, ...(opts.difficulty ? { difficulty: opts.difficulty } : {}) });
  g.night = opts.nights ?? 7;
  g.village.suspicion = opts.suspicion ?? 30;
  g.status = opts.won === false ? 'lost' : 'won';
  g.ending = decideEnding(g);
  return g;
}

const boom = (): never => {
  throw new Error('denied');
};
const has = (g: GameState, id: string) => earnedAchievements(g).includes(id);
const text = (n: VNode) => textOf(n);
const cbs = { onChange() {}, onStart() {}, onDaily() {}, onSaveSlot() {}, onLoadSlot() {}, onExport() {}, onImport() {}, onEverything() {} };

describe('Feature: Score, records and achievements', () => {
  it('Scenario: The score is broken down line by line', () => {
    const s = scoreRun(finished());
    expect(s.lines.map((l) => l.key)).toEqual(['nights', 'calm', 'residents', 'lost', 'allies', 'ending']);
    expect(s.subtotal).toBe(s.lines.reduce((a, l) => a + l.points, 0));
    expect(s.total).toBe(s.subtotal);
    expect(s.lines[0]!.points).toBe(700);
  });

  it('Scenario: Harsh pays more than gentle for the same run', () => {
    const [g, s, hh] = (['gentle', 'standard', 'harsh'] as const).map((d) => scoreRun(finished({ difficulty: d })).total);
    expect(hh!).toBeGreaterThan(s!);
    expect(s!).toBeGreaterThan(g!);
  });

  it('Scenario: Losing residents costs points', () => {
    const g = finished();
    g.departed.push(g.monsters.pop()!.id);
    expect(scoreRun(g).lines.find((l) => l.key === 'lost')!.points).toBeLessThan(0);
  });

  it('Scenario: The epitaph names the seed, the ending and the household', () => {
    const g = finished();
    const e = epitaph(g);
    expect(e).toContain('Seed 42');
    expect(e).toContain(endingTitle(g.ending!));
    expect(e).toContain('Count');
  });

  it('Scenario: There are at least fifteen achievements', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(15);
    for (const a of ACHIEVEMENTS) expect(a.title && a.description).toBeTruthy();
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('Scenario: Winning earns "Still standing"', () => {
    expect(has(finished(), 'firstNight')).toBe(true);
    expect(has(finished({ won: false }), 'firstNight')).toBe(false);
  });

  it('Scenario: Promoted twice', () => {
    const g = finished();
    for (const n of [2, 5]) g.log.push({ night: n, phase: 'night', kind: 'action', monsterId: 'count', text: 'promoted', data: { promoted: true } });
    expect(has(g, 'promotedTwice')).toBe(true);
    g.log.pop();
    expect(has(g, 'promotedTwice')).toBe(false);
  });

  it('Scenario: Converting the hunter', () => {
    const g = finished();
    const hunter = createHunter();
    g.village.townies.push(hunter);
    expect(has(g, 'turnTheHunter')).toBe(false);
    befriend(g, hunter.id, 'confidant');
    expect(has(g, 'turnTheHunter')).toBe(true);
  });

  it('Scenario: Three allies', () => {
    const g = finished();
    for (const t of g.village.townies.filter((x) => x.role === 'villager').slice(0, 3)) befriend(g, t.id, 'confidant');
    expect(g.village.allies.length).toBeGreaterThanOrEqual(3);
    expect(has(g, 'threeAllies')).toBe(true);
  });

  it('Scenario: The drawbridge was never needed', () => {
    const g = finished();
    g.house.defences.drawbridge = true;
    expect(has(g, 'drawbridgeUnneeded')).toBe(true);
    g.log.push({ night: 3, phase: 'dawn', kind: 'mobAtDoor', text: 'the mob' });
    expect(has(g, 'drawbridgeUnneeded')).toBe(false);
  });

  it('Scenario: A full moon with nothing broken', () => {
    const g = createGame({ seed: 3, nightsToSurvive: 7 });
    for (let n = 1; n <= 7; n++) runNight(g, planForNight(DEFAULT_PLAN, n));
    const fullMoon = 7;
    g.log.push({ night: fullMoon, phase: 'night', kind: 'action', monsterId: 'wolfman', text: 'howls' });
    g.log = g.log.filter((e) => !(e.night === fullMoon && e.kind === 'furnitureBroken'));
    g.status = 'won';
    expect(has(g, 'cleanFullMoon')).toBe(true);
    g.log.push({ night: fullMoon, phase: 'night', kind: 'furnitureBroken', text: 'the sofa' });
    expect(has(g, 'cleanFullMoon')).toBe(false);
  });

  it('Scenario: New runs start with the trio only', () => {
    const u = unlocked([]);
    expect([...u.residents].toSorted()).toEqual([...STARTING_RESIDENTS].toSorted());
    expect(u.defences.size).toBe(0);
    expect(u.valley).toBe(false);
  });

  it('Scenario: Achievements unlock residents, defences and the valley', () => {
    const u = unlocked(['firstNight', 'fortnight']);
    expect(u.residents.has('mummy')).toBe(true);
    expect(u.residents.has('gwrach')).toBe(true);
    expect(u.defences.has('drawbridge')).toBe(true);
    expect(u.valley).toBe(true);
    expect(u.residents.has('phantom')).toBe(false);
  });

  it('Scenario: Everything unlocked', () => {
    const u = unlocked([], true);
    for (const a of PLAYABLE) expect(u.residents.has(a)).toBe(true);
    for (const d of ['drawbridge', 'fogMachine', 'decoyCoffins', 'organ'] as const) expect(u.defences.has(d)).toBe(true);
    expect(u.valley).toBe(true);
  });

  it('Scenario: A finished run is recorded with new achievements', () => {
    const store = memoryStore();
    const first = recordRun(store, finished(), '2026-12-23T20:00:00Z');
    expect(first.profile.runs).toHaveLength(1);
    expect(first.record.score).toBe(scoreRun(finished()).total);
    expect(first.record.epitaph).toContain('Seed 42');
    expect(first.fresh).toContain('firstNight');
    const second = recordRun(store, finished(), '2026-12-23T21:00:00Z');
    expect(second.fresh).not.toContain('firstNight');
    expect(loadProfile(store).runs).toHaveLength(2);
  });

  it('Scenario: Personal bests by difficulty', () => {
    const store = memoryStore();
    recordRun(store, finished({ suspicion: 80 }), 'a');
    recordRun(store, finished({ suspicion: 10 }), 'b');
    recordRun(store, finished({ difficulty: 'harsh' }), 'c');
    const b = personalBests(loadProfile(store));
    expect(b.byDifficulty.standard).toBe(scoreRun(finished({ suspicion: 10 })).total);
    expect(b.byDifficulty.harsh).toBe(scoreRun(finished({ difficulty: 'harsh' })).total);
    expect(b.best?.difficulty).toBe('harsh');
  });

  it('Scenario: The history is capped', () => {
    const store = memoryStore();
    for (let i = 0; i < 60; i++) recordRun(store, finished(), `run-${i}`);
    const p = loadProfile(store);
    expect(p.runs).toHaveLength(HISTORY);
    expect(p.runs[0]!.at).toBe('run-59');
  });

  it('Scenario: Broken storage is survived', () => {
    const store: Store = { getItem: boom, setItem: boom, removeItem: boom };
    expect(loadProfile(store)).toEqual(emptyProfile());
    expect(() => recordRun(store, finished(), 'x')).not.toThrow();
  });

  it('Scenario: The end panel shows the breakdown and the share link', () => {
    const g = finished();
    const score = scoreRun(g);
    const end = endView({ state: g, score, fresh: ['firstNight'], link: 'https://example.test/#run=v2', epitaph: epitaph(g) }, { onCopy() {} });
    const view = planView(g, emptyDraft(g), { onChange() {}, onRun() {}, onNewRun() {} }, { end });
    expect(findAll(view, (n) => n.props['class'] === 'score')).toHaveLength(1);
    expect(text(findAll(view, (n) => n.props['class'] === 'total')[0]!)).toContain(String(score.total));
    expect(text(view)).toContain(epitaph(g));
    expect(text(view)).toContain('Still standing');
    expect(findAll(view, (n) => n.props['id'] === 'share-link')[0]!.props['value']).toBe('https://example.test/#run=v2');
  });

  it('Scenario: Locked defences are marked in the catalogue', () => {
    const g = createGame({ seed: 1 });
    const view = planView(g, emptyDraft(g), { onChange() {}, onRun() {}, onNewRun() {} }, { locked: new Map([['drawbridge', 'locked: earn “Still standing”']]) });
    const input = findAll(view, (n) => n.tag === 'input' && n.props['id'] === 'buy-drawbridge')[0];
    expect(input?.props['disabled']).toBe(true);
    expect(text(view)).toContain('Still standing');
    expect(CATALOGUE.some((c) => c.id === 'drawbridge')).toBe(true);
  });

  it('Scenario: The records panel lists achievements and what they unlock', () => {
    const profile = { ...emptyProfile(), achievements: ['firstNight'] };
    const rec = recordsView(profile);
    const earned = findAll(rec, (n) => n.props['data-achievement'] === 'firstNight')[0]!;
    expect(earned.props['class']).toBe('earned');
    expect(text(earned)).toContain('The Mummy');
    const runs = runsView({ setup: LAUNCH_SETUP(), profile: emptyProfile(), slots: [], today: '2026-12-23', daily: { seed: 1, household: ['count'] } }, cbs);
    const phantom = findAll(runs, (n) => n.props['id'] === 'setup-phantom')[0]!;
    expect(phantom.props['disabled']).toBe(true);
    expect(text(runs)).toContain('locked: earn “Toasted”');
  });

  it('Scenario: The bestiary says how to unlock an unmet resident', () => {
    const view = bestiaryView(new Set(['count']), [], new Map([['phantom', 'locked: earn “Toasted”']]));
    expect(findAll(view, (n) => n.props['class'] === 'unlock-note').map(text)).toContain('locked: earn “Toasted”');
  });
});
