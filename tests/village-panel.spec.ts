import { describe, expect, it } from 'vitest';
import { drawScene, type Scene } from '../src/web/render.ts';
import { bestiaryView, hudView, villageView } from '../src/web/views.ts';
import { findAll, textOf } from '../src/web/kit/h.ts';
import { getTownie } from '../src/sim/townies.ts';
import { createHunter } from '../src/sim/townies.ts';
import { findMonster } from '../src/sim/context.ts';
import { aNewGame, duskAndNight, expectLogSays, plan } from './steps.ts';
import { recorder } from './canvas.ts';


const has = (calls: readonly string[], text: string) => calls.some((c) => c.startsWith(`fillText(${text},`));

describe('Feature: Hidden systems on show', () => {
  it('Scenario: The village panel lists every townie', () => {
    const game = aNewGame({ seed: 42 });
    const root = villageView(game);
    const rows = findAll(root, (n) => n.props['data-townie'] !== undefined);
    expect(rows).toHaveLength(game.village.townies.length);
    const baker = rows.find((r) => r.props['data-townie'] === 'baker')!;
    const text = textOf(baker);
    expect(text).toContain('baker');
    expect(text).toContain('out by night');
    expect(text).toContain('stranger');
    expect(text).toContain('Fence:');
    expect(findAll(baker, (n) => n.props['role'] === 'meter')[0]?.props['aria-valuenow']).toBe(getTownie(game.village, 'baker').awareness);
  });

  it('Scenario: The outspoken and the hunter stand out', () => {
    const game = aNewGame({ seed: 42 });
    getTownie(game.village, 'baker').outspoken = true;
    game.village.townies.push(createHunter('manor'));
    game.village.hunterPresent = true;
    const root = villageView(game);
    const baker = findAll(root, (n) => n.props['data-townie'] === 'baker')[0]!;
    expect(String(baker.props['class'])).toContain('outspoken');
    expect(textOf(root)).toContain('the hunter');
    expect(textOf(root)).toContain('a hunter at the inn');
  });

  it('Scenario: Resident cards show work', () => {
    const game = aNewGame({ seed: 42 });
    findMonster(game, 'golem').coverJob.heat = 60;
    const card = findAll(hudView(game), (n) => n.props['data-resident'] === 'golem')[0]!;
    const work = findAll(card, (n) => n.props['data-heat'] !== undefined)[0]!;
    expect(work.props['data-heat']).toBe('60');
    expect(textOf(work)).toMatch(/Level 1 · 0 good shifts running · heat 60/);
    expect(textOf(work)).toContain('asking questions');
  });

  it('Scenario: A sacked resident says so', () => {
    const game = aNewGame({ seed: 42 });
    findMonster(game, 'wolfman').coverJob.employed = false;
    const card = findAll(hudView(game), (n) => n.props['data-resident'] === 'wolfman')[0]!;
    expect(textOf(card)).toContain('no shifts to be had');
  });

  it('Scenario: The stage can shade rooms by exposure', () => {
    const rooms = [
      { id: 'parlour', name: 'parlour', lit: true, exposure: 70, secretPassage: false, windows: 2 },
      { id: 'crypt', name: 'crypt', lit: false, exposure: 0, secretPassage: true, windows: 0 },
    ] as Scene['rooms'];
    const base: Scene = { phase: 'night', daylight: 0.1, moon: 'new', seed: 1, valley: false, rooms, furniture: [], sprites: [], lightningRod: true, lightningLovers: false, defences: { drawbridge: false, fogMachine: false, decoyCoffins: false, organ: false }, suspicion: 40, mobGathering: false, hunterPresent: false };
    const plain = recorder();
    drawScene(plain.ctx, base, 0, { grain: false, motion: false });
    const shaded = recorder();
    drawScene(shaded.ctx, { ...base, overlay: { target: 'parlour' } }, 0, { grain: false, motion: false });
    expect(has(shaded.calls, 'exposure 70')).toBe(true);
    expect(has(shaded.calls, 'exposure 0')).toBe(true);
    expect(shaded.calls.some((c) => c === 'setLineDash({obj})')).toBe(true);
    expect(has(plain.calls, 'exposure 70')).toBe(false);
  });

  it("Scenario: The Mummy's plate lists the household's artefacts", () => {
    const root = bestiaryView(new Set(['mummy']), ['canopic jar']);
    expect(textOf(root)).toContain('canopic jar');
  });

  it('Scenario: Curses are named in the diary', () => {
    const game = aNewGame({ seed: 42, household: ['mummy', 'golem'] });
    game.house.furniture.push({ id: 'jar', name: 'canopic jar', room: 'workshop', broken: false, artefact: true });
    game.house.lightningRod = true;
    duskAndNight(game, plan({ golem: 'repair' }));
    expectLogSays(game, 'now cursed', 'golem');
  });
});
