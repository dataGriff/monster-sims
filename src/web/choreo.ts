/**
 * Night choreography (MM-60). The sim reports a night as a list of events;
 * this turns them into staged beats for the stage: who walks where, which
 * furniture tips over, when the mob comes up the lane and a window lights in
 * the village. Everything here is pure (state and events in, keyframes out),
 * so it is unit-tested; render.ts only draws a StageFrame.
 *
 * One beat per event, in order, so beat k plays while diary line k appears.
 */
import { actionRoom } from '../sim/actions.ts';
import type { ActionKind, Event, GameState, Monster, RoomId } from '../sim/types.ts';
import { MOTION } from './design/tokens.ts';
import type { Pose } from './art/figures.ts';
import type { Scene } from './render.ts';
import { accentFor, type Sprite } from './viewmodel.ts';

export type Place = RoomId | 'out';

export interface Actor {
  id: string;
  room: Place;
  pose: Pose;
  caption: string;
  /** Walked out for good (moved out, taken by the mob). */
  gone: boolean;
}

/** What the stage looked like at dusk, before the night ran. Take it before runNight. */
export interface StageStart {
  monsters: Monster[];
  broken: string[];
  suspicion: number;
  hunterPresent: boolean;
}

export function stageStart(state: GameState): StageStart {
  return {
    monsters: structuredClone(state.monsters),
    broken: state.house.furniture.filter((f) => f.broken).map((f) => f.id),
    suspicion: state.village.suspicion,
    hunterPresent: state.village.hunterPresent,
  };
}

export interface Move {
  id: string;
  from: Place;
  to: Place;
  pose: Pose;
  caption: string;
}

export interface Beat {
  /** Index of the event this beat stages. */
  event: number;
  kind: string;
  /** Milliseconds, from the motion tokens. */
  duration: number;
  /** The room the eye should be on, or null for no focus. */
  focus: Place | null;
  moves: Move[];
  /** Arrivals: residents who join during the night. */
  joins: string[];
  /** Furniture that tips over and breaks during this beat. */
  breaks: string[];
  fixes: string[];
  /** 0–1: how hard the house shakes. */
  shake: number;
  /** The mob's progress up the lane, 0 (in the village) to 1 (at the gate). */
  mob: { from: number; to: number } | null;
  suspicion: { from: number; to: number } | null;
  /** The village notices: a window flickers on. */
  notice: boolean;
  hunter: boolean | null;
}

export interface Keyframe {
  actors: Actor[];
  broken: string[];
  mob: number;
  suspicion: number;
  hunter: boolean;
  focus: Place | null;
}

function beatLength(kind: 'beatQuiet' | 'beatWalk' | 'beatWreck' | 'beatMob', animate: boolean): number {
  return animate ? MOTION[kind] : MOTION.revealStepReduced;
}

/** Where a resident goes for an action (mirrors viewmodel.spriteStates). */
export function placeFor(m: Monster, kind: ActionKind | undefined, phase: Event['phase']): { room: Place; pose: Pose } {
  if (phase === 'day') return { room: 'out', pose: 'walk' };
  if (!kind) return { room: m.bedroom, pose: 'idle' };
  const room = actionRoom(m, kind);
  if (kind === 'socialise' || kind === 'coverJob' || (kind === 'feed' && room === null)) return { room: 'out', pose: 'walk' };
  return { room: room ?? m.bedroom, pose: kind === 'sleep' ? 'asleep' : 'act' };
}

/** Remove and return the ids in a pool that match. */
function takeFrom(pool: Set<string>, pick: (id: string) => boolean): string[] {
  const out = [...pool].filter(pick);
  for (const id of out) pool.delete(id);
  return out;
}

/**
 * Stage a night. `start` is the dusk snapshot, `events` the night's events
 * and `end` the state after them (for which furniture ended up broken or
 * mended, and who joined).
 */
export function choreograph(start: StageStart, events: readonly Event[], end: GameState, animate = true): Beat[] {
  const monsters = new Map<string, Monster>(start.monsters.map((m) => [m.id, m]));
  for (const m of end.monsters) if (!monsters.has(m.id)) monsters.set(m.id, m);
  const roomOf = new Map(end.house.furniture.map((f) => [f.id, f.room]));
  const wasBroken = new Set(start.broken);
  const endBroken = new Set(end.house.furniture.filter((f) => f.broken).map((f) => f.id));
  const toBreak = new Set([...endBroken].filter((id) => !wasBroken.has(id)));
  const toFix = new Set([...wasBroken].filter((id) => !endBroken.has(id)));

  const where = new Map<string, Place>(start.monsters.map((m) => [m.id, m.bedroom]));
  let mob = 0;
  let suspicion = start.suspicion;
  let homeAtDawn = false;
  let asleepByDay = false;
  const beats: Beat[] = events.map((e, i) => {
    const b: Beat = { event: i, kind: e.kind, duration: beatLength('beatQuiet', animate), focus: null, moves: [], joins: [], breaks: [], fixes: [], shake: 0, mob: null, suspicion: null, notice: false, hunter: null };
    const move = (id: string, to: Place, pose: Pose) => {
      const from = where.get(id) ?? 'out';
      b.moves.push({ id, from, to, pose, caption: e.monsterId === id ? e.text : '' });
      where.set(id, to);
      if (from !== to) b.duration = Math.max(b.duration, beatLength('beatWalk', animate));
    };
    // dawn: whoever is still out comes home; by day the house sleeps
    if (e.phase === 'dawn' && !homeAtDawn) {
      homeAtDawn = true;
      for (const [id, place] of where) {
        const m = monsters.get(id);
        if (m && place !== m.bedroom) move(id, m.bedroom, 'idle');
      }
    }
    if (e.phase === 'day' && !asleepByDay) {
      asleepByDay = true;
      for (const id of where.keys()) {
        const m = monsters.get(id);
        if (m) move(id, m.bedroom, 'asleep');
      }
    }
    const m = e.monsterId ? monsters.get(e.monsterId) : undefined;
    const data = e.data ?? {};
    if (e.phase === 'night' && typeof data['suspicion'] === 'number' && data['suspicion'] > 0) b.notice = true;

    switch (e.kind) {
      case 'action':
      case 'busy': {
        if (!m) break;
        const kind = data['action'] as ActionKind | undefined;
        const to = placeFor(m, kind, e.phase);
        move(m.id, to.room, to.pose);
        b.focus = to.room;
        if (kind === 'repair' && to.room !== 'out') b.fixes = takeFrom(toFix, (id) => roomOf.get(id) === to.room);
        break;
      }
      case 'idle':
        if (m) move(m.id, m.bedroom, 'idle');
        break;
      case 'daySleep':
        if (m) move(m.id, m.bedroom, 'asleep');
        break;
      case 'blackout':
        if (m) move(m.id, 'kitchen', 'act');
        b.focus = 'kitchen';
        b.breaks = takeFrom(toBreak, (id) => roomOf.get(id) === 'kitchen');
        b.shake = 1;
        b.duration = beatLength('beatWreck', animate);
        break;
      case 'wildHunt':
        if (m) move(m.id, 'roof', 'act');
        b.focus = 'roof';
        break;
      case 'furnitureBroken': {
        const id = String(data['furniture'] ?? '');
        const room = roomOf.get(id);
        if (m && room) move(m.id, room, 'act');
        b.focus = room ?? null;
        b.breaks = takeFrom(toBreak, (x) => x === id);
        b.duration = beatLength('beatWreck', animate);
        break;
      }
      case 'fight':
        b.shake = 0.6;
        b.duration = beatLength('beatWreck', animate);
        b.breaks = takeFrom(toBreak, (id) => roomOf.get(id) !== 'kitchen' || !events.some((x) => x.kind === 'blackout'));
        break;
      case 'moveOut':
        if (m) move(m.id, 'out', 'walk');
        b.focus = 'out';
        break;
      case 'joined':
        if (m) {
          b.joins.push(m.id);
          where.set(m.id, 'out');
          move(m.id, m.bedroom, 'walk');
        }
        break;
      case 'mobAttack': {
        const room = data['room'] as RoomId | undefined;
        b.mob = { from: mob, to: 1 };
        mob = 1;
        b.focus = room ?? 'out';
        b.breaks = takeFrom(toBreak, (id) => roomOf.get(id) === room);
        b.shake = 0.6;
        b.duration = beatLength('beatMob', animate);
        break;
      }
      case 'mobAtDoor':
        b.mob = { from: mob, to: 1 };
        mob = 1;
        b.focus = 'out';
        b.duration = beatLength('beatMob', animate);
        if (m) move(m.id, 'out', 'walk');
        break;
      case 'mobRepelled':
        b.mob = { from: mob, to: 0.5 };
        mob = 0.5;
        b.focus = 'out';
        b.duration = beatLength('beatMob', animate);
        break;
      case 'suspicion': {
        const after = Number(data['after'] ?? suspicion);
        b.suspicion = { from: suspicion, to: after };
        if (after > suspicion) b.notice = true;
        suspicion = after;
        break;
      }
      case 'hunterArrives':
        b.hunter = true;
        b.focus = 'out';
        break;
      case 'hunterLeaves':
        b.hunter = false;
        break;
      default:
        break;
    }
    return b;
  });
  // anything else that broke or was mended lands on the last beat
  const last = beats.at(-1);
  if (last) {
    last.breaks.push(...toBreak);
    last.fixes.push(...toFix);
  }
  return beats;
}

/** keyframes[k] is the stage after k beats; keyframes[0] is dusk. */
export function keyframes(start: StageStart, beats: readonly Beat[]): Keyframe[] {
  let frame: Keyframe = {
    actors: start.monsters.map((m) => ({ id: m.id, room: m.bedroom, pose: 'idle' as Pose, caption: `${m.name} waits for the night.`, gone: false })),
    broken: [...start.broken],
    mob: 0,
    suspicion: start.suspicion,
    hunter: start.hunterPresent,
    focus: null,
  };
  const frames = [frame];
  for (const b of beats) {
    const actors = frame.actors.map((a) => ({ ...a }));
    for (const id of b.joins) if (!actors.some((a) => a.id === id)) actors.push({ id, room: 'out', pose: 'walk', caption: '', gone: false });
    for (const mv of b.moves) {
      const a = actors.find((x) => x.id === mv.id);
      if (!a) continue;
      a.room = mv.to;
      a.pose = mv.pose;
      if (mv.caption) a.caption = mv.caption;
      if (b.kind === 'moveOut' || (b.kind === 'mobAtDoor' && mv.to === 'out')) a.gone = true;
    }
    const broken = new Set(frame.broken);
    for (const id of b.breaks) broken.add(id);
    for (const id of b.fixes) broken.delete(id);
    frame = {
      actors,
      broken: [...broken],
      mob: b.mob ? b.mob.to : frame.mob,
      suspicion: b.suspicion ? b.suspicion.to : frame.suspicion,
      hunter: b.hunter ?? frame.hunter,
      focus: b.focus,
    };
    frames.push(frame);
  }
  return frames;
}

export interface StageActor extends Actor {
  /** Set while walking: where from, and how far along (0–1). */
  travel?: { from: Place; t: number };
}

export interface StageFrame {
  actors: StageActor[];
  broken: Set<string>;
  /** Furniture tipping over: 0 (upright) to 1 (down). */
  tilt: Record<string, number>;
  mob: number;
  suspicion: number;
  hunter: boolean;
  focus: Place | null;
  shake: number;
  /** 0–1: a village window flickering on. */
  notice: number;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The stage partway through beat k (0-based), t from 0 to 1. Before any beat
 * use k = -1. With animation off every beat shows its end state at once.
 */
export function frameAt(frames: readonly Keyframe[], beats: readonly Beat[], k: number, t: number, animate = true): StageFrame {
  const settle = (f: Keyframe): StageFrame => ({ actors: f.actors.filter((a) => !a.gone), broken: new Set(f.broken), tilt: {}, mob: f.mob, suspicion: f.suspicion, hunter: f.hunter, focus: f.focus, shake: 0, notice: 0 });
  if (k < 0) return settle(frames[0]!);
  const b = beats[k];
  const before = frames[k];
  const after = frames[k + 1];
  if (!b || !before || !after) return settle(frames.at(-1)!);
  if (!animate || t >= 1) return settle(after);
  const p = ease(Math.max(0, Math.min(1, t)));
  const actors: StageActor[] = [];
  for (const a of after.actors) {
    const mv = b.moves.find((x) => x.id === a.id);
    if (a.gone && !mv) continue;
    const was = before.actors.find((x) => x.id === a.id);
    const walking = mv && mv.from !== mv.to;
    actors.push(Object.assign({}, a, { gone: false }, walking ? { pose: 'walk' as Pose, travel: { from: mv.from, t: p }, caption: a.caption || was?.caption || '' } : {}));
  }
  const broken = new Set(before.broken);
  for (const id of b.fixes) if (p > 0.5) broken.delete(id);
  const tilt: Record<string, number> = {};
  for (const id of b.breaks) tilt[id] = p;
  return {
    actors,
    broken,
    tilt,
    mob: b.mob ? lerp(b.mob.from, b.mob.to, p) : before.mob,
    suspicion: b.suspicion ? Math.round(lerp(b.suspicion.from, b.suspicion.to, p)) : before.suspicion,
    hunter: b.hunter ?? before.hunter,
    focus: b.focus ?? before.focus,
    shake: b.shake * (1 - p),
    notice: b.notice ? p : 0,
  };
}


/** The parts of a Scene a stage frame decides: who is where, what is broken, the mob, the village. */
export function stagedScene(f: StageFrame, cast: ReadonlyMap<string, Monster>, furniture: GameState['house']['furniture']): Pick<Scene, 'sprites' | 'furniture' | 'suspicion' | 'mobGathering' | 'hunterPresent' | 'stage'> {
  const sprites: Sprite[] = [];
  for (const a of f.actors) {
    const m = cast.get(a.id);
    if (!m) continue;
    sprites.push({
      id: m.id,
      name: m.name,
      archetype: m.archetype,
      bed: m.bed,
      initial: m.name.replace(/^(The|Y) /, '').charAt(0),
      accent: accentFor(m),
      room: a.room,
      pose: a.pose,
      caption: a.caption || `${m.name}.`,
      ...(a.travel ? { travel: a.travel } : {}),
    });
  }
  return {
    sprites,
    furniture: furniture.map((x) => (f.broken.has(x.id) === x.broken ? x : Object.assign({}, x, { broken: f.broken.has(x.id) }))),
    suspicion: f.suspicion,
    mobGathering: f.mob > 0 || f.suspicion >= 90,
    hunterPresent: f.hunter,
    stage: { focus: f.focus, tilt: f.tilt, mob: f.mob > 0 ? f.mob : 1, shake: f.shake, notice: f.notice },
  };
}
