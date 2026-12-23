import { describe, expect, it } from 'vitest';
import { createGame, runNight } from '../src/sim/loop.ts';
import { DEFAULT_PLAN, planForNight } from '../src/sim/plan.ts';
import type { Event, GameState, NightPlan } from '../src/sim/types.ts';
import { choreograph, frameAt, keyframes, stageStart, type StageStart } from '../src/web/choreo.ts';
import { MOTION } from '../src/web/design/tokens.ts';
import { drawScene, walkPath, walkPoint, type Scene } from '../src/web/render.ts';
import { daylight, spriteStates } from '../src/web/viewmodel.ts';
import { recorder } from './canvas.ts';

function draw(s: Scene): string {
  const r = recorder();
  drawScene(r.ctx, s, 10, { grain: false, motion: false });
  return r.calls.join('\n');
}

const BEATS = new Set<number>([MOTION.beatQuiet, MOTION.beatWalk, MOTION.beatWreck, MOTION.beatMob]);

function night(plan: NightPlan, setup: (g: GameState) => void = () => {}) {
  const g = createGame({ seed: 42 });
  setup(g);
  const start = stageStart(g);
  const events = runNight(g, plan);
  return { g, start, events, beats: choreograph(start, events, g) };
}

/** Stage hand-made events against a game whose end state is set by `after`. */
function staged(events: Array<Omit<Event, 'night'>>, after: (g: GameState) => void) {
  const g = createGame({ seed: 42 });
  const start: StageStart = stageStart(g);
  after(g);
  const evs = events.map((e) => ({ night: 1, ...e }));
  const beats = choreograph(start, evs, g);
  return { g, start, beats, frames: keyframes(start, beats) };
}

const fullMoon = () => {
  const g = createGame({ seed: 42 });
  g.night = 6;
  const start = stageStart(g);
  const events = runNight(g, { night: { count: 'lieLow', wolfman: 'sleep', golem: 'lieLow' } });
  return { g, start, events, beats: choreograph(start, events, g) };
};

describe('Feature: Choreographed night playback', () => {
  it('Scenario: One beat per event, timed by the motion tokens', () => {
    const { events, beats } = night(planForNight(DEFAULT_PLAN, 1));
    expect(beats).toHaveLength(events.length);
    beats.forEach((b, i) => expect(b.event).toBe(i));
    for (const b of beats) expect(BEATS.has(b.duration), b.kind).toBe(true);
  });

  it('Scenario: Everyone starts the night at home', () => {
    const { g, start, beats } = night(planForNight(DEFAULT_PLAN, 1));
    const f = frameAt(keyframes(start, beats), beats, -1, 0);
    for (const a of f.actors) expect(a.room, a.id).toBe(g.monsters.find((m) => m.id === a.id)!.bedroom);
    expect(f.actors.every((a) => a.pose === 'idle')).toBe(true);
  });

  it('Scenario: Residents walk to where they act', () => {
    const { events, beats } = night({ night: { golem: 'repair', count: 'socialise', wolfman: 'sleep' } });
    const golem = beats.find((b, i) => events[i]!.kind === 'action' && events[i]!.monsterId === 'golem')!;
    expect(golem.moves).toContainEqual(expect.objectContaining({ id: 'golem', to: 'workshop', pose: 'act' }));
    const count = beats.find((b, i) => events[i]!.kind === 'action' && events[i]!.monsterId === 'count')!;
    expect(count.moves).toContainEqual(expect.objectContaining({ id: 'count', from: 'crypt', to: 'out', pose: 'walk' }));
    expect(count.duration).toBe(MOTION.beatWalk);
    expect(count.focus).toBe('out');
  });

  it('Scenario: Walks between floors take the back stair, walks out take the gate', () => {
    const up = walkPath('crypt', 'attic');
    expect(new Set(up.map((p) => p.z))).toEqual(new Set([-7, 8]));
    expect(up.some((p) => p.x > 22)).toBe(true);
    const out = walkPath('attic', 'out');
    expect(out.some((p) => p.x === 25.2 && p.z === 0)).toBe(true);
    const mid = walkPoint('kitchen', 'parlour', 0.5);
    expect(mid.x).toBeGreaterThan(6);
    expect(mid.x).toBeLessThan(18);
  });

  it('Scenario: The Wolf Man\'s blackout wrecks the kitchen', () => {
    const { start, beats } = fullMoon();
    const b = beats.find((x) => x.kind === 'blackout')!;
    expect(b).toBeDefined();
    expect(b.focus).toBe('kitchen');
    expect(b.shake).toBe(1);
    expect(b.duration).toBe(MOTION.beatWreck);
    expect(b.moves).toContainEqual(expect.objectContaining({ id: 'wolfman', to: 'kitchen' }));
    const whole = ['table', 'stove'].filter((id) => !start.broken.includes(id));
    expect(b.breaks.toSorted()).toEqual(whole.toSorted());
  });

  it('Scenario: Breakage tips the furniture over as it happens', () => {
    const { beats, frames } = staged([{ phase: 'night', kind: 'furnitureBroken', monsterId: 'golem', text: 'The Golem leans on the piano.', data: { furniture: 'piano' } }], (g) => {
      g.house.furniture.find((f) => f.id === 'piano')!.broken = true;
    });
    expect(beats[0]!.focus).toBe('parlour');
    const mid = frameAt(frames, beats, 0, 0.5);
    expect(mid.tilt['piano']).toBeGreaterThan(0);
    expect(mid.tilt['piano']).toBeLessThan(1);
    expect(mid.broken.has('piano')).toBe(false);
    expect(frameAt(frames, beats, 0, 1).broken.has('piano')).toBe(true);
  });

  it('Scenario: The mob marches up the lane', () => {
    const { beats, frames } = staged([{ phase: 'dawn', kind: 'mobAttack', text: 'The mob storms the parlour.', data: { room: 'parlour' } }], (g) => {
      for (const f of g.house.furniture) if (f.room === 'parlour') f.broken = true;
    });
    expect(beats[0]!.mob).toEqual({ from: 0, to: 1 });
    expect(beats[0]!.duration).toBe(MOTION.beatMob);
    const a = frameAt(frames, beats, 0, 0.25).mob;
    const b = frameAt(frames, beats, 0, 0.75).mob;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(beats[0]!.breaks.toSorted()).toEqual(['armchair', 'piano']);
  });

  it('Scenario: The village notices', () => {
    const { events, beats, start } = night({ night: { count: 'socialise', wolfman: 'lieLow', golem: 'lieLow' } });
    const i = events.findIndex((e) => e.phase === 'night' && Number(e.data?.['suspicion'] ?? 0) > 0);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(beats[i]!.notice).toBe(true);
    const frames = keyframes(start, beats);
    expect(frameAt(frames, beats, i, 0.5).notice).toBeGreaterThan(0);
    const s = events.findIndex((e) => e.kind === 'suspicion');
    const { before, after } = events[s]!.data as { before: number; after: number };
    expect(beats[s]!.suspicion).toEqual({ from: before, to: after });
    const mid = frameAt(frames, beats, s, 0.5).suspicion;
    expect(mid).toBeGreaterThanOrEqual(Math.min(before, after));
    expect(mid).toBeLessThanOrEqual(Math.max(before, after));
  });

  it('Scenario: Dawn brings everyone home', () => {
    const { events, beats } = night({ night: { count: 'socialise', wolfman: 'coverJob', golem: 'repair' } });
    const dawn = events.findIndex((e) => e.phase === 'dawn');
    const home = beats[dawn]!.moves;
    expect(home).toContainEqual(expect.objectContaining({ id: 'count', from: 'out', to: 'crypt' }));
    expect(home).toContainEqual(expect.objectContaining({ id: 'wolfman', from: 'out', to: 'attic' }));
  });

  it('Scenario: Reduced motion shows each beat\'s end state', () => {
    const g = createGame({ seed: 42 });
    const start = stageStart(g);
    const events = runNight(g, { night: { count: 'socialise', wolfman: 'sleep', golem: 'repair' } });
    const beats = choreograph(start, events, g, false);
    expect(new Set(beats.map((b) => b.duration))).toEqual(new Set([MOTION.revealStepReduced]));
    const frames = keyframes(start, beats);
    const k = beats.findIndex((b) => b.moves.some((m) => m.from !== m.to));
    const f = frameAt(frames, beats, k, 0.3, false);
    expect(f.actors.some((a) => a.travel)).toBe(false);
    expect(f).toEqual(frameAt(frames, beats, k, 1, true));
  });

  it('Scenario: Skip lands on the night\'s end state', () => {
    for (const run of [fullMoon(), night({ night: { count: 'socialise', wolfman: 'coverJob', golem: 'repair' } })]) {
      const frames = keyframes(run.start, run.beats);
      const end = frameAt(frames, run.beats, run.beats.length - 1, 1);
      expect(end.actors.map((a) => a.id).toSorted()).toEqual(run.g.monsters.map((m) => m.id).toSorted());
      expect([...end.broken].toSorted()).toEqual(run.g.house.furniture.filter((f) => f.broken).map((f) => f.id).toSorted());
    }
  });

  it('Scenario: The stage dims all but the focused room', () => {
    const g = createGame({ seed: 42 });
    const scene: Scene = {
      phase: 'night',
      daylight: daylight('night'),
      moon: 'full',
      seed: 42,
      valley: false,
      rooms: g.house.rooms.map((r) => ({ id: r.id, name: r.name, lit: false, exposure: 0, secretPassage: r.secretPassage, windows: r.windows })),
      furniture: g.house.furniture,
      sprites: spriteStates(g, 'dusk'),
      lightningRod: false,
      lightningLovers: false,
      defences: g.house.defences,
      suspicion: 30,
      mobGathering: false,
      hunterPresent: false,
    };
    const calm = { focus: null, tilt: {}, mob: 1, shake: 0, notice: 0 };
    const plain = draw(scene);
    expect(draw({ ...scene, stage: calm })).toBe(plain);
    expect(draw({ ...scene, stage: { ...calm, focus: 'kitchen' } })).not.toBe(plain);
  });
});
