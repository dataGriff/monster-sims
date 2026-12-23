import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadMod, parseArgs } from '../src/cli/args.ts';
import { LAKE_CREATURE, createLakeCreature } from '../src/sim/archetypes/lakeling.ts';
import type { Ctx } from '../src/sim/context.ts';
import { createGame, runNight } from '../src/sim/loop.ts';
import { getQuirk } from '../src/sim/quirks.ts';
import { FIGURE_PARTS, PART_PARAMS, QUIRK_TEMPLATES, createResident, registerResident, validateResident, type FigurePart } from '../src/sim/residents.ts';
import { plateFor } from '../src/web/art/bestiary.ts';
import { FIGURES, PARTS, drawFigure, hasFigure } from '../src/web/art/figures.ts';
import { accentOf } from '../src/web/viewmodel.ts';
import { INK, contrast } from '../src/web/art/palette.ts';
import { PLAYABLE } from '../src/sim/monsters.ts';
import { hasNaN, recorder } from './canvas.ts';

const ROOT = join(import.meta.dirname, '..');
const BOGLE_FILE = join(ROOT, 'mods', 'bogle.json');
const bogleData = () => JSON.parse(readFileSync(BOGLE_FILE, 'utf8')) as Record<string, unknown>;
const BOGLE = registerResident(bogleData());
const POSES = ['idle', 'walk', 'act', 'asleep'] as const;

function bogleGame() {
  return createGame({ seed: 7, household: ['count', 'wolfman', 'bogle'], nightsToSurvive: 14, sandbox: true });
}

describe('Feature: Residents defined as data', () => {
  it('Scenario: The Lake Creature is pure data', () => {
    const source = readFileSync(join(ROOT, 'src/sim/archetypes/lakeling.ts'), 'utf8');
    expect(source).not.toMatch(/registerQuirk|afterAction|onDawn|decay:/);
    expect(createLakeCreature()).toEqual(createResident(LAKE_CREATURE));
    expect('lakeling' in FIGURES).toBe(false);
    expect(hasFigure('lakeling')).toBe(true);
  });

  it('Scenario: The validator explains what is wrong', () => {
    const bad = bogleData();
    bad['bedroom'] = 'cellar';
    const quirks = bad['quirks'] as Record<string, unknown>[];
    quirks[0]!['template'] = 'teleports';
    delete quirks[1]!['max'];
    const parts = (bad['figure'] as { parts: Record<string, unknown>[] }).parts;
    parts[0]!['part'] = 'tentacles';
    parts[1]!['sparkle'] = 3;
    const v = validateResident(bad);
    expect(v.ok).toBe(false);
    const errors = v.ok ? [] : v.errors;
    expect(errors).toEqual([
      '"bedroom" must be one of crypt, kitchen, parlour, workshop, attic, roof (got "cellar").',
      expect.stringMatching(/^"quirks\[0\]\.template" must be one of restoreInBed, .* \(got "teleports"\)\.$/),
      '"quirks[1].max" is required by needCap (number).',
      expect.stringMatching(/^"figure\.parts\[0\]\.part" must be one of legs, .* \(got "tentacles"\)\.$/),
      expect.stringMatching(/^"figure\.parts\[1\]\.sparkle" is not a parameter of cloak; it takes top, hem/),
    ]);
    expect(validateResident([1, 2])).toEqual({ ok: false, errors: ['A resident must be a JSON object.'] });
  });

  it('Scenario: A need only fills from one action', () => {
    const g = bogleGame();
    const bogle = g.monsters.find((m) => m.id === 'bogle')!;
    const filter = getQuirk('bogle.onlyFillsFrom').filterNeedChange!;
    const ctx = { state: g } as Ctx;
    expect(filter(ctx, bogle, 'fun', 10, 'gameNight')).toBe(0);
    expect(filter(ctx, bogle, 'fun', 10, 'socialise')).toBe(10);
    expect(filter(ctx, bogle, 'fun', -10, 'decay')).toBe(-10);
  });

  it('Scenario: A need is capped', () => {
    const g = bogleGame();
    const bogle = g.monsters.find((m) => m.id === 'bogle')!;
    const filter = getQuirk('bogle.needCap').filterNeedChange!;
    bogle.needs.comfort = 65;
    expect(filter({ state: g } as Ctx, bogle, 'comfort', 20, 'sleep')).toBe(5);
    bogle.needs.comfort = 50;
    runNight(g, { night: { bogle: 'sleep' } });
    expect(bogle.needs.comfort).toBeLessThanOrEqual(70);
  });

  it('Scenario: Every Kth night something happens', () => {
    const g = bogleGame();
    for (let i = 0; i < 6 && g.status === 'running'; i++) runNight(g, { night: { count: 'feed', wolfman: 'coverJob', bogle: 'socialise' } });
    const walks = g.log.filter((e) => e.kind === 'marshLight');
    expect(walks.map((e) => e.night)).toEqual([3, 6]);
    for (const w of walks) {
      expect(w.data?.['suspicion']).toBe(2);
      expect(w.text).toContain('lantern-walking over the marsh');
    }
  });

  it('Scenario: Suspicion from his actions is halved', () => {
    const g = bogleGame();
    const bogle = g.monsters.find((m) => m.id === 'bogle')!;
    const before = g.pendingSuspicion;
    const outcome = { text: 'The Bogle went calling.', data: { suspicion: 3 } as Record<string, number> };
    getQuirk('bogle.halveSuspicion').afterAction!({ state: g } as Ctx, bogle, { monsterId: 'bogle', kind: 'socialise', slot: 'night' }, outcome);
    expect(outcome.data['suspicion']).toBe(1);
    expect(g.pendingSuspicion - before).toBe(-2);
    expect(outcome.text).toContain('dreamt it');
  });

  it('Scenario: A data resident brings their own bed, accent, field-guide plate and figure', () => {
    const g = bogleGame();
    expect(g.house.furniture).toContainEqual({ id: 'strawheap', name: 'heap of straw', room: 'attic', broken: false });
    expect(accentOf('bogle')).toBe('#88CCEE');
    expect(plateFor('bogle')).toEqual(BOGLE.bestiary);
    expect(hasFigure('bogle')).toBe(true);
    for (const pose of POSES) {
      for (const style of ['stage', 'plate', 'shadow'] as const) {
        const r = recorder();
        drawFigure(r.ctx, 'bogle', { pose, t: 17, accent: '#88CCEE', style });
        expect(r.calls.length, `${pose} ${style}`).toBeGreaterThan(10);
        expect(hasNaN(r.calls)).toBe(false);
      }
    }
  });

  it('Scenario: Every part draws on its own defaults', () => {
    expect(Object.keys(PARTS).toSorted()).toEqual([...FIGURE_PARTS].toSorted());
    for (const part of FIGURE_PARTS) {
      const r = recorder();
      PARTS[part]!(r.ctx, { body: '#333', dark: '#111', rim: '#999', skin: '#eee', detail: '#f80', eye: '#000', lw: 1, style: 'stage' } as never, { t: 3, swing: 0.5, lift: 0, pose: 'idle' } as never, { part } as FigurePart);
      expect(r.calls.length, part).toBeGreaterThan(0);
      expect(hasNaN(r.calls), part).toBe(false);
    }
  });

  it('Scenario: The command line loads a mod', () => {
    expect(parseArgs(['--household', 'count,wolfman,bogle', '--mod', BOGLE_FILE]).household).toEqual(['count', 'wolfman', 'bogle']);
    const dir = mkdtempSync(join(tmpdir(), 'mod-'));
    const broken = join(dir, 'broken.json');
    writeFileSync(broken, JSON.stringify({ ...bogleData(), id: 'ghoul', accent: 'blue' }));
    expect(() => loadMod(broken)).toThrow(/this resident is not valid:\n {2}- "accent" must be a colour like "#0072B2" \(got "blue"\)\./);
    const clash = join(dir, 'clash.json');
    writeFileSync(clash, JSON.stringify({ ...bogleData(), id: 'count' }));
    expect(() => loadMod(clash)).toThrow(/"count" is already a resident/);
  });

  it('Scenario: Every mod in the repository is valid', () => {
    const files = readdirSync(join(ROOT, 'mods')).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    const taken = new Set(PLAYABLE.map((a) => accentOf(a)));
    for (const f of files) {
      const raw = JSON.parse(readFileSync(join(ROOT, 'mods', f), 'utf8')) as { accent: string };
      expect(validateResident(raw), f).toMatchObject({ ok: true });
      expect(contrast(raw.accent, INK), `${f} accent on ink`).toBeGreaterThanOrEqual(3);
      expect(taken.has(raw.accent), `${f} accent is free`).toBe(false);
    }
    expect(validateResident(JSON.parse(readFileSync(join(ROOT, 'src/sim/residents/lakeling.json'), 'utf8')))).toMatchObject({ ok: true });
  });

  it('Scenario: The modding guide covers every template and part', () => {
    const guide = readFileSync(join(ROOT, 'docs/modding.md'), 'utf8');
    for (const name of Object.keys(QUIRK_TEMPLATES)) expect(guide, name).toContain(`| \`${name}\` |`);
    for (const part of FIGURE_PARTS) {
      expect(guide, part).toContain(`| \`${part}\` |`);
      for (const param of Object.keys(PART_PARAMS[part])) expect(guide.split('\n').find((l) => l.startsWith(`| \`${part}\` |`)), `${part}.${param}`).toContain(`\`${param}\``);
    }
  });
});
