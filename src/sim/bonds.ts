/**
 * Household relationships (MM-56). Every pair of residents has an opinion of
 * each other, -100 to 100. Shared nights, pranks, fights, curses and accidents
 * move it; friends get more from game nights, rivals fight each other, and a
 * resident with a rival and no friend under the roof broods.
 */
import { addSuspicion, adjustNeed, emit, type Ctx } from './context.ts';
import { t } from './i18n.ts';
import { chance, createRng, pick } from './rng.ts';
import type { RngState } from './types.ts';
import type { Archetype, GameState, Monster } from './types.ts';

export const FRIEND_AT = 25;
export const RIVAL_AT = -25;
export const SHARED_NIGHT = 3;
export const GAME_NIGHT_BOND = 8;
export const BICKER_BOND = -4;
export const FIGHT_BOND = -15;
export const CURSE_BOND = -12;
export const ACCIDENT_BOND = -4;
export const FRIEND_GAME_FUN = 5;
export const BROODING_ANGER = 3;
export const PAIR_EVENT_CHANCE = 0.5;
/** A resident who worked a shift resents a housemate who did nothing at all. */
export const RESENTMENT = -4;

/** Pairs that start with history. */
const STARTING: readonly [Archetype, Archetype, number][] = [
  ['wolfman', 'gwyllgi', -35],
  ['bride', 'golem', -35],
  ['count', 'golem', 10],
  ['wolfman', 'golem', -12],
];

/** A name in the middle of a sentence: "the Golem", not "The Golem". */
const mid = (name: string) => name.replace(/^The /, 'the ');

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function initialBonds(monsters: readonly Monster[]): Record<string, number> {
  const bonds: Record<string, number> = {};
  for (const [x, y, v] of STARTING) {
    const a = monsters.find((m) => m.archetype === x);
    const b = monsters.find((m) => m.archetype === y);
    if (a && b) bonds[pairKey(a.id, b.id)] = v;
  }
  return bonds;
}

export function bond(state: GameState, a: string, b: string): number {
  return state.bonds[pairKey(a, b)] ?? 0;
}

export type Standing = 'friends' | 'rivals' | 'neutral';

export function standing(value: number): Standing {
  return value >= FRIEND_AT ? 'friends' : value <= RIVAL_AT ? 'rivals' : 'neutral';
}

/** Move a pair's opinion and report crossing into or out of friendship or rivalry. */
export function shiftBond(ctx: Ctx, a: Monster, b: Monster, delta: number): number {
  if (a.id === b.id || delta === 0) return bond(ctx.state, a.id, b.id);
  const key = pairKey(a.id, b.id);
  const before = ctx.state.bonds[key] ?? 0;
  const after = Math.max(-100, Math.min(100, before + delta));
  ctx.state.bonds[key] = after;
  const was = standing(before);
  const now = standing(after);
  if (was !== now) {
    const text =
      now === 'friends'
        ? t('bonds.friends', { a: a.name, b: mid(b.name) })
        : now === 'rivals'
          ? t('bonds.rivals', { a: a.name, b: mid(b.name) })
          : t(was === 'friends' ? 'bonds.cooled' : 'bonds.thawed', { a: a.name, b: mid(b.name) });
    emit(ctx, 'bondChanged', text, { data: { a: a.id, b: b.id, from: was, to: now, value: after } });
  }
  return after;
}

/** Everyone else in the house. */
export function housemates(state: GameState, m: Monster): Monster[] {
  return state.monsters.filter((x) => x.id !== m.id);
}

export function friendsOf(state: GameState, m: Monster): Monster[] {
  return housemates(state, m).filter((x) => bond(state, m.id, x.id) >= FRIEND_AT);
}

export function rivalsOf(state: GameState, m: Monster): Monster[] {
  return housemates(state, m).filter((x) => bond(state, m.id, x.id) <= RIVAL_AT);
}

/** Every pair in the house, worst opinion first. */
export function pairs(state: GameState): { a: Monster; b: Monster; value: number }[] {
  const out: { a: Monster; b: Monster; value: number }[] = [];
  state.monsters.forEach((a, i) => {
    for (const b of state.monsters.slice(i + 1)) out.push({ a, b, value: bond(state, a.id, b.id) });
  });
  return out.toSorted((x, y) => x.value - y.value);
}

/* ---------- pair-specific interactions ---------- */

interface PairEvent {
  id: string;
  a: Archetype;
  b: Archetype;
  when?: (ctx: Ctx, a: Monster, b: Monster) => boolean;
  /** Apply the effect and return the bond change. */
  apply: (ctx: Ctx, a: Monster, b: Monster) => number;
}

const home = (m: Monster) => m.assignedAction === null || m.assignedAction === 'lieLow' || m.assignedAction === 'sleep' || m.assignedAction === 'repair';

export const PAIR_EVENTS: readonly PairEvent[] = [
  {
    id: 'lateSupper',
    a: 'count',
    b: 'wolfman',
    when: (_ctx, a, b) => a.assignedAction === 'feed' && b.assignedAction === 'feed',
    apply: (ctx, a, b) => {
      adjustNeed(ctx, a, 'social', 5, 'quirk');
      adjustNeed(ctx, b, 'social', 5, 'quirk');
      return 8;
    },
  },
  {
    id: 'chewedTools',
    a: 'wolfman',
    b: 'golem',
    when: (_ctx, _a, b) => b.assignedAction === 'repair' || b.assignedAction === 'coverJob',
    apply: (ctx, _a, b) => {
      adjustNeed(ctx, b, 'anger', 6, 'quirk');
      return -12;
    },
  },
  {
    id: 'shedding',
    a: 'wolfman',
    b: 'count',
    when: (_ctx, a, b) => home(a) && home(b),
    apply: (ctx, _a, b) => {
      adjustNeed(ctx, b, 'hygiene', -6, 'quirk');
      return -8;
    },
  },
  {
    id: 'chess',
    a: 'count',
    b: 'golem',
    when: (_ctx, a, b) => home(a) && home(b),
    apply: (ctx, a, b) => {
      adjustNeed(ctx, a, 'fun', 6, 'quirk');
      adjustNeed(ctx, b, 'fun', 6, 'quirk');
      return 7;
    },
  },
  {
    id: 'prank',
    a: 'invisible',
    b: 'count',
    apply: (ctx, a, b) => {
      adjustNeed(ctx, a, 'fun', 10, 'quirk');
      adjustNeed(ctx, b, 'anger', 6, 'quirk');
      return -7;
    },
  },
  {
    id: 'guardsArtefacts',
    a: 'mummy',
    b: 'golem',
    when: (ctx, _a, b) => b.assignedAction === 'repair' && ctx.state.house.furniture.some((f) => f.artefact),
    apply: (ctx, _a, b) => {
      adjustNeed(ctx, b, 'fun', -6, 'quirk');
      return -6;
    },
  },
  {
    id: 'howlingMatch',
    a: 'wolfman',
    b: 'gwyllgi',
    apply: (ctx, a, b) => {
      adjustNeed(ctx, a, 'fun', 8, 'quirk');
      adjustNeed(ctx, b, 'fun', 8, 'quirk');
      addSuspicion(ctx, 3);
      return -6;
    },
  },
  {
    id: 'serenade',
    a: 'phantom',
    b: 'bride',
    apply: (ctx, a, b) => {
      adjustNeed(ctx, a, 'fun', 8, 'quirk');
      adjustNeed(ctx, b, 'fun', 8, 'quirk');
      return 8;
    },
  },
  {
    id: 'helpingHand',
    a: 'hunchback',
    b: 'golem',
    when: (_ctx, _a, b) => b.assignedAction === 'repair',
    apply: (ctx, a, b) => {
      adjustNeed(ctx, a, 'comfort', 5, 'quirk');
      adjustNeed(ctx, b, 'comfort', 5, 'quirk');
      return 6;
    },
  },
  {
    id: 'bathHog',
    a: 'lakeling',
    b: 'count',
    apply: (ctx, _a, b) => {
      adjustNeed(ctx, b, 'hygiene', -10, 'quirk');
      return -5;
    },
  },
];

/**
 * A side stream for household drama, seeded from the main RNG's position
 * without advancing it, so adding drama does not reshuffle the rest of a run.
 */
export function dramaRng(state: GameState, salt: number): RngState {
  return createRng((Math.imul(state.rng.state ^ 0x5bd1e995, 2246822519) + salt) >>> 0);
}

function eligible(ctx: Ctx): { e: PairEvent; a: Monster; b: Monster }[] {
  const out: { e: PairEvent; a: Monster; b: Monster }[] = [];
  for (const e of PAIR_EVENTS) {
    const a = ctx.state.monsters.find((m) => m.archetype === e.a);
    const b = ctx.state.monsters.find((m) => m.archetype === e.b);
    if (a && b && (e.when?.(ctx, a, b) ?? true)) out.push({ e, a, b });
  }
  return out;
}

/** Night, after the actions: shared evenings and at most one pair interaction. */
export function bondsAfterNight(ctx: Ctx): void {
  const { state } = ctx;
  const tonight = state.log.filter((e) => e.night === state.night && e.kind === 'action');
  const did = (m: Monster) => tonight.find((e) => e.monsterId === m.id)?.data?.['action'];
  const bickered = tonight.some((e) => e.data?.['bickered'] === true);
  pairs(state).forEach(({ a, b }) => {
    const x = did(a);
    const y = did(b);
    if ((x === 'coverJob' && y === undefined) || (y === 'coverJob' && x === undefined)) shiftBond(ctx, a, b, RESENTMENT);
    if (x === undefined || x !== y) return;
    if (x === 'gameNight') shiftBond(ctx, a, b, bickered ? BICKER_BOND : GAME_NIGHT_BOND);
    else shiftBond(ctx, a, b, SHARED_NIGHT);
  });
  const options = eligible(ctx);
  const rng = dramaRng(state, 1);
  if (options.length === 0 || !chance(rng, PAIR_EVENT_CHANCE)) return;
  const { e, a, b } = pick(rng, options);
  play(ctx, e, a, b);
}

function play(ctx: Ctx, e: PairEvent, a: Monster, b: Monster): void {
  const delta = e.apply(ctx, a, b);
  const value = shiftBond(ctx, a, b, delta);
  emit(ctx, 'pairEvent', t(`bonds.${e.id}`, { a: a.name, b: mid(b.name), B: b.name }), { data: { event: e.id, a: a.id, b: b.id, delta, value } });
}

/** Play a named pair interaction now if both residents are home and it applies (tests, tools). */
export function firePairEvent(ctx: Ctx, id: string): boolean {
  const found = eligible(ctx).find((x) => x.e.id === id);
  if (!found) return false;
  play(ctx, found.e, found.a, found.b);
  return true;
}

/** Dawn: a resident with a rival and no friend in the house broods. */
export function brooding(ctx: Ctx): void {
  if (ctx.state.monsters.length < 2) return;
  for (const m of ctx.state.monsters) {
    const rivals = rivalsOf(ctx.state, m);
    if (rivals.length === 0 || friendsOf(ctx.state, m).length > 0) continue;
    const anger = adjustNeed(ctx, m, 'anger', BROODING_ANGER, 'quirk');
    emit(ctx, 'brooding', t('bonds.brooding', { name: m.name, rival: mid(rivals[0]!.name), anger }), { monsterId: m.id, data: { rival: rivals[0]!.id } });
  }
}

/** The worst-tempered pair, if any pair are rivals. */
export function rivalPair(state: GameState): [Monster, Monster] | undefined {
  const worst = pairs(state)[0];
  return worst && worst.value <= RIVAL_AT ? [worst.a, worst.b] : undefined;
}
