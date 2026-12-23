import { describe, expect, it } from 'vitest';
import { createGame, runNight } from '../src/sim/loop.ts';
import type { GameState } from '../src/sim/types.ts';
import { THRESHOLDS } from '../src/sim/village.ts';
import { PLATES } from '../src/web/art/bestiary.ts';
import { findAll, textOf, type VNode } from '../src/web/kit/h.ts';
import { emptyDraft } from '../src/web/ui.ts';
import { TUTORIAL_OPTIONS, TUTORIAL_PLAN, diaryHighlights, shouldAutoStart, tutorialSteps, tutorialView } from '../src/web/tutorial.ts';
import { forecast } from '../src/sim/forecast.ts';
import { diaryView, headerView, hudView, planView, type Settings } from '../src/web/views.ts';

const noop = () => {};
const cb = { onBack: noop, onNext: noop, onSkip: noop, onSetPlan: noop };
/** Page sections built by ui.buildLayout. */
const SECTIONS = ['masthead', 'stage', 'hud', 'plan', 'diary', 'runs', 'bestiary'];

function tutorialGame(ran = true): GameState {
  const g = createGame(TUTORIAL_OPTIONS);
  if (ran) runNight(g, { night: TUTORIAL_PLAN });
  return g;
}

/** Does a node match one compound selector like `.a.b[data-x=y]`? */
function matches(n: VNode, compound: string): boolean {
  const classes = [...compound.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!);
  const attrs = [...compound.matchAll(/\[([\w-]+)=([\w-]+)\]/g)].map((m) => [m[1]!, m[2]!] as const);
  const have = String(n.props['class'] ?? '').split(/\s+/);
  return classes.every((c) => have.includes(c)) && attrs.every(([k, v]) => String(n.props[k]) === v);
}

/** Resolve a selector against the page: a leading section class picks the view, the rest is searched inside it. */
function found(selector: string, views: Record<string, VNode>): boolean {
  const parts = selector.split(' ');
  const first = parts[0]!;
  const section = SECTIONS.find((s) => first === `.${s}`);
  if (section && parts.length === 1) return true;
  const roots = section ? [views[section]].filter(Boolean) as VNode[] : Object.values(views);
  const rest = section ? parts.slice(1) : parts;
  let nodes = roots;
  for (const part of rest) nodes = nodes.flatMap((r) => findAll(r, (n) => matches(n, part)));
  return nodes.length > 0;
}

describe('Feature: First-night tutorial', () => {
  it('Scenario: The tour covers the HUD, the plan, the night and the diary', () => {
    expect(tutorialSteps(tutorialGame()).map((s) => s.id)).toEqual(['welcome', 'nights', 'suspicion', 'anger', 'residents', 'plan', 'forecast', 'run', 'diary', 'done']);
  });

  it('Scenario: Every callout is anchored to a control that exists', () => {
    const before = tutorialGame(false);
    const draft = emptyDraft(before);
    const views = {
      hud: hudView(before),
      plan: planView(before, draft, { onChange: noop, onRun: noop, onNewRun: noop }, { forecast: forecast(before, { night: TUTORIAL_PLAN }, 5) }),
      diary: diaryView(tutorialGame().log, 99),
    };
    for (const step of tutorialSteps(before)) expect(found(step.target, views), `${step.id}: ${step.target}`).toBe(true);
  });

  it('Scenario: Suspicion is explained with its thresholds', () => {
    const body = tutorialSteps(tutorialGame()).find((s) => s.id === 'suspicion')!.body;
    for (const v of [THRESHOLDS.gossip, THRESHOLDS.snooping, THRESHOLDS.mob]) expect(body).toContain(String(v));
  });

  it('Scenario: The copy comes from the field guide', () => {
    const steps = tutorialSteps(tutorialGame());
    expect(steps.find((s) => s.id === 'residents')!.body).toContain(PLATES.count.note);
    expect(steps.find((s) => s.id === 'plan')!.body.toLowerCase()).toContain('expect breakages');
  });

  it('Scenario: The first plan is made together', () => {
    const g = tutorialGame();
    expect(g.status).toBe('running');
    expect(g.village.suspicion).toBeLessThan(THRESHOLDS.snooping);
    const plan = tutorialView(tutorialSteps(g), 5, cb);
    expect(findAll(plan, (n) => n.tag === 'button').map(textOf)).toContain('Set this plan for me');
  });

  it('Scenario: Running the night is what moves the tour on', () => {
    const steps = tutorialSteps(tutorialGame());
    const run = tutorialView(steps, steps.findIndex((s) => s.kind === 'run'), cb);
    const buttons = findAll(run, (n) => n.tag === 'button').map(textOf);
    expect(buttons).not.toContain('Next');
    expect(textOf(run)).toContain('Run the night to carry on.');
  });

  it('Scenario: The diary step reads the first lines back', () => {
    const g = tutorialGame();
    const lines = diaryHighlights(g);
    expect(lines.length).toBe(2);
    const body = tutorialSteps(g).find((s) => s.id === 'diary')!.body;
    for (const l of lines) expect(body).toContain(l);
  });

  it('Scenario: It can be skipped from any step', () => {
    const steps = tutorialSteps(tutorialGame());
    steps.forEach((_, i) => expect(findAll(tutorialView(steps, i, cb), (n) => n.tag === 'button').map(textOf)).toContain('Skip tutorial'));
    expect(findAll(tutorialView(steps, steps.length - 1, cb), (n) => n.tag === 'button').map(textOf)).toContain('Finish');
  });

  it('Scenario: It runs by itself only on a first visit', () => {
    const fresh = { tutorialSeen: false, runsPlayed: 0, resumable: false, linked: false };
    expect(shouldAutoStart(fresh)).toBe(true);
    expect(shouldAutoStart({ ...fresh, tutorialSeen: true })).toBe(false);
    expect(shouldAutoStart({ ...fresh, runsPlayed: 1 })).toBe(false);
    expect(shouldAutoStart({ ...fresh, resumable: true })).toBe(false);
    expect(shouldAutoStart({ ...fresh, linked: true })).toBe(false);
  });

  it('Scenario: It can be played again from Settings', () => {
    const settings: Settings = { scale: 1, keys: { run: 'r', skip: ' ', focusPlan: 'p' }, grain: true, motion: true, theme: 'night', forecast: true, exposure: false, tutorialSeen: true };
    const header = headerView('meta', settings, { onChange: noop, onRemap: noop, onTutorial: noop });
    expect(findAll(header, (n) => n.tag === 'button').map(textOf)).toContain('Play the tutorial again');
  });

  it('Scenario: The tutorial is remembered', async () => {
    const store = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    const saved = g.localStorage;
    g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    try {
      const { loadSettings, saveSettings } = await import('../src/web/ui.ts');
      expect(loadSettings().tutorialSeen).toBe(false);
      saveSettings({ ...loadSettings(), tutorialSeen: true });
      expect(loadSettings().tutorialSeen).toBe(true);
    } finally {
      g.localStorage = saved;
    }
  });
});
