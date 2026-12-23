import { ACCIDENT_BOND, shiftBond } from './bonds.ts';
/**
 * Neglect (MM-52): what happens when the household is left to itself.
 *
 * Needs below TROUBLE stop being numbers and start being incidents, each in
 * character; and a household nobody in the village has seen for nights on end
 * becomes a subject of talk. Together they make passive play lose.
 */
import { addSuspicion, adjustNeed, emit, type Ctx } from './context.ts';
import { t } from './i18n.ts';
import { ignoredNeeds } from './quirks.ts';
import { chance } from './rng.ts';
import type { Monster, NeedKey } from './types.ts';

import { BALANCE } from './balance.ts';

/** Below this a need causes trouble. Tuned in balance.ts. */
export function troubleLevel(): number {
  return BALANCE.trouble;
}
export const STARVING_HUNGER = 35;
export const BORED_FUN = 25;
export const EXHAUSTED_FAIL = 0.5;
export const LONELY_ANGER = 5;
export const MISERABLE_ENERGY = -10;
export const ACCIDENT_COMFORT = -5;
export const ACCIDENT_HYGIENE = -15;
/** The village gives the manor this many unseen nights before it talks. */
export const UNSEEN_GRACE = 1;

/** Actions that put a resident in front of the village. */
export const SEEN_ACTIONS = new Set(['coverJob', 'socialise']);

export function troubled(m: Monster, key: NeedKey): boolean {
  return !ignoredNeeds(m).has(key) && m.needs[key] < BALANCE.trouble;
}

function report(ctx: Ctx, m: Monster, trouble: string, need: NeedKey, text: string, extra: Record<string, number | string | boolean> = {}): void {
  emit(ctx, 'neglect', text, { monsterId: m.id, data: { trouble, need, ...extra } });
}

/**
 * Dusk: a starving resident goes out to feed whatever the plan says; a bored
 * one goes out on the town. Either way the planned action is lost.
 */
export function neglectAtDusk(ctx: Ctx): void {
  for (const m of ctx.state.monsters) {
    if (troubled(m, 'hunger') && m.assignedAction !== 'feed') {
      const lost = m.assignedAction ?? 'idle';
      m.assignedAction = null;
      const hunger = adjustNeed(ctx, m, 'hunger', STARVING_HUNGER, 'feed');
      addSuspicion(ctx, BALANCE.starvingSuspicion);
      report(ctx, m, 'starving', 'hunger', t('neglect.starving', { name: m.name, hunger, s: BALANCE.starvingSuspicion }), { lostAction: lost, outing: true, suspicion: BALANCE.starvingSuspicion });
      continue;
    }
    if (troubled(m, 'fun') && m.assignedAction !== 'gameNight' && m.assignedAction !== 'socialise') {
      const lost = m.assignedAction ?? 'idle';
      m.assignedAction = null;
      const fun = adjustNeed(ctx, m, 'fun', BORED_FUN, 'quirk');
      addSuspicion(ctx, BALANCE.boredSuspicion);
      report(ctx, m, 'bored', 'fun', t('neglect.bored', { name: m.name, fun, s: BALANCE.boredSuspicion }), { lostAction: lost, outing: true, suspicion: BALANCE.boredSuspicion });
    }
  }
}

/** Night: an exhausted resident may botch whatever they were asked to do. Returns true if they did. */
export function exhaustedBotch(ctx: Ctx, m: Monster): boolean {
  if (!troubled(m, 'energy') || m.assignedAction === null || m.assignedAction === 'sleep') return false;
  if (!chance(ctx.state.rng, EXHAUSTED_FAIL)) return false;
  report(ctx, m, 'exhausted', 'energy', t('neglect.exhausted', { name: m.name, action: m.assignedAction }), { lostAction: m.assignedAction });
  return true;
}

/** Dawn, after decay: the slower troubles. */
export function neglectAtDawn(ctx: Ctx, m: Monster): void {
  if (troubled(m, 'hygiene')) {
    addSuspicion(ctx, BALANCE.unwashedSuspicion);
    report(ctx, m, 'unwashed', 'hygiene', t('neglect.unwashed', { name: m.name, s: BALANCE.unwashedSuspicion }), { suspicion: BALANCE.unwashedSuspicion });
  }
  if (troubled(m, 'social')) {
    const anger = adjustNeed(ctx, m, 'anger', LONELY_ANGER, 'decay');
    report(ctx, m, 'lonely', 'social', t('neglect.lonely', { name: m.name, anger }));
  }
  if (troubled(m, 'comfort')) {
    const energy = adjustNeed(ctx, m, 'energy', MISERABLE_ENERGY, 'decay');
    report(ctx, m, 'miserable', 'comfort', t('neglect.miserable', { name: m.name, energy }));
  }
  if (troubled(m, 'bladder')) {
    for (const other of ctx.state.monsters) {
      adjustNeed(ctx, other, 'comfort', ACCIDENT_COMFORT, 'house');
      if (other.id !== m.id) shiftBond(ctx, m, other, ACCIDENT_BOND);
    }
    const hygiene = adjustNeed(ctx, m, 'hygiene', ACCIDENT_HYGIENE, 'decay');
    adjustNeed(ctx, m, 'bladder', 100, 'sleep');
    report(ctx, m, 'accident', 'bladder', t('neglect.accident', { name: m.name, comfort: ACCIDENT_COMFORT, hygiene }));
  }
}

/**
 * Was anyone from the manor seen in the village tonight (or by day), going about
 * honest business? Feeding runs and nights out do not count: being seen like
 * that is its own trouble.
 */
export function seenTonight(ctx: Ctx): boolean {
  const { state } = ctx;
  return state.log.some(
    (e) =>
      e.night === state.night &&
      e.kind === 'action' &&
      SEEN_ACTIONS.has(String(e.data?.['action'])),
  );
}

/** Dawn: a manor whose people never show their faces is talked about, more each night. */
export function unseenAtDawn(ctx: Ctx): void {
  const { state } = ctx;
  if (seenTonight(ctx) || state.monsters.length === 0) {
    state.unseenNights = 0;
    return;
  }
  state.unseenNights += 1;
  const over = state.unseenNights - UNSEEN_GRACE;
  if (over <= 0) return;
  const s = BALANCE.unseenStep * over;
  addSuspicion(ctx, s);
  emit(ctx, 'unseen', t('neglect.unseen', { n: state.unseenNights, s }), { data: { nights: state.unseenNights, suspicion: s } });
}
