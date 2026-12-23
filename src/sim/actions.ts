import { FRIEND_AT, FRIEND_GAME_FUN, bond } from './bonds.ts';
import { addSuspicion, adjustNeed, emit, type Ctx } from './context.ts';
import { BALANCE } from './balance.ts';
import { targetTownie } from './targets.ts';
import { JOB_PAY } from './build.ts';
import { brokenFurniture, lightRoom } from './house.ts';
import { artefacts, curse, getQuirk, onStageReached, type ActionOutcome } from './quirks.ts';
import { chance, pick } from './rng.ts';
import { SOCIAL_BOND, SOCIAL_BOND_CAP, advanceBond, townieAbroad } from './townies.ts';
import type { Action, ActionKind, Monster, RoomId } from './types.ts';
import { moodFor, moodRank } from './village.ts';
import { t } from './i18n.ts';

export const FEED_HUNGER = 50;
export const SLEEP_ENERGY = 40;
export const SLEEP_BLADDER = 50;
export const SLEEP_COMFORT = 10;
export const FEATHER_COMFORT = 10;
export const SOCIAL_GAIN = 30;
export const SOCIAL_FUN = 20;
export const SOCIAL_SUSPICION = 2;
export const COVER_JOB_ENERGY = -10;
export const COVER_JOB_FUN = -10;
export const COVER_JOB_FAIL_SUSPICION = 5;
export const GOSSIP_FAIL_PENALTY = 0.1;
export const ALLY_FAIL_BONUS = 0.05;
export const PROMOTION_STREAK = 3;
export const PROMOTION_RELIEF = 2;
export const MAX_LEVEL = 3;
export const HEAT_ON_FAIL = 15;
export const HEAT_ON_SUCCESS = -5;
export const HEAT_QUESTIONS = 50;
export const HEAT_QUESTIONS_PENALTY = 0.1;
export const HEAT_SACKED = 100;
export const CLASH_PENALTY = 0.15;
export const CLASH_ENERGY = -10;
export const NO_JOB_FUN = -5;
const LEVEL_TITLES = ['', '', 'senior ', 'head '];
export const REPAIR_MAX = 2;
export const REPAIR_COMFORT = 10;
export const REPAIR_FUN = 10;
export const LIE_LOW_SUSPICION = -3;
export const LIE_LOW_COMFORT = 15;
export const LIE_LOW_BLADDER = 30;
export const LIE_LOW_FUN = 10;
/** A snack from the larder. */
export const LIE_LOW_HUNGER = 5;
/** A night in means a wash (MM-52), the one reliable way to keep clean. */
export const LIE_LOW_HYGIENE = 15;
/** With the copper bath, a night in is a proper soak (MM-53). */
export const BATH_HYGIENE = 25;
/** Suspicion relief and fun by consecutive night lying low: it wears off, then wears on them. */
export const LIE_LOW_RELIEF_BY_STREAK = [-3, -1, 0] as const;
export const LIE_LOW_FUN_BY_STREAK = [10, 0, -10] as const;
/** Group action: only works when the house is calm. */
export const GAME_NIGHT_MAX_ANGER = 25;
export const GAME_NIGHT_FUN = 25;
export const GAME_NIGHT_SOCIAL = 15;
export const GAME_NIGHT_ANGER = -10;
export const BICKER_FUN = -5;
export const BICKER_ANGER = 5;
export const SOLITAIRE_FUN = 5;

export function actionLabel(kind: ActionKind): string {
  const labels: Record<ActionKind, string> = {
  feed: 'feed',
  sleep: 'sleep',
  socialise: 'socialise',
  coverJob: t('actions.text.1'),
  repair: 'repair',
  lieLow: 'lie low',
  gameNight: t('actions.text.2'),
  };
  return labels[kind];
}

/** Which room an action lights up at night, if any. Lit windows raise exposure. */
export function actionRoom(monster: Monster, kind: ActionKind): RoomId | null {
  switch (kind) {
    case 'feed':
      return monster.quirks.some((q) => q === 'nocturnalFeeder' || q === 'nightRoad' || q === 'wildHunt' || getQuirk(q).outdoors === 'feed')
        ? null
        : 'kitchen';
    case 'sleep':
      return monster.bedroom;
    case 'repair':
      return 'workshop';
    case 'gameNight':
      return 'parlour';
    case 'socialise':
    case 'coverJob':
    case 'lieLow':
      return null;
  }
}

/** Probability that a cover-job shift goes wrong for this monster right now. */
export function coverJobFailChance(ctx: Ctx, monster: Monster, slot: 'night' | 'day' = 'night'): number {
  const village = ctx.state.village;
  let p = monster.coverJob.failChance;
  if (moodRank(moodFor(village.suspicion)) >= moodRank('gossip')) p += BALANCE.gossipFailPenalty;
  if (moodRank(moodFor(village.suspicion)) >= moodRank('snooping')) p += BALANCE.hunterFailPenalty;
  if (monster.coverJob.heat >= HEAT_QUESTIONS) p += HEAT_QUESTIONS_PENALTY;
  if (slot === 'day' && monster.assignedAction === 'coverJob') p += CLASH_PENALTY;
  p -= ALLY_FAIL_BONUS * village.allies.length;
  return Math.max(0, Math.min(1, p));
}

export function jobTitle(monster: Monster): string {
  return `${LEVEL_TITLES[monster.coverJob.level] ?? ''}${monster.coverJob.title}`;
}

function perform(ctx: Ctx, monster: Monster, action: Action): ActionOutcome {
  const name = monster.name;
  switch (action.kind) {
    case 'feed': {
      const before = monster.needs.hunger;
      const hunger = adjustNeed(ctx, monster, 'hunger', FEED_HUNGER, 'feed');
      return { text: t('actions.feed.1', { name, hunger }), data: { hunger, hungerBefore: before } };
    }
    case 'sleep': {
      const bed = ctx.state.house.furniture.find((f) => f.id === monster.bed);
      const bedBroken = !bed || bed.broken;
      const energy = adjustNeed(ctx, monster, 'energy', bedBroken ? SLEEP_ENERGY / 2 : SLEEP_ENERGY, 'sleep');
      adjustNeed(ctx, monster, 'bladder', SLEEP_BLADDER, 'sleep');
      // MM-53: a whole bed is a comfort, feather beds more so.
      const comfort = bedBroken ? 0 : SLEEP_COMFORT + (ctx.state.house.upgrades.featherBeds ? FEATHER_COMFORT : 0);
      if (comfort > 0) adjustNeed(ctx, monster, 'comfort', comfort, 'sleep');
      const where = bedBroken ? t('actions.sleep.1') : '';
      const text =
        energy > 0
          ? t('actions.sleep.2', { name, where, energy })
          : t('actions.sleep.3', { name, v: ctx.state.house.lightningRod ? '' : t('actions.sleep.4') });
      return { text, data: { energy, bedBroken, comfort } };
    }
    case 'socialise': {
      const social = adjustNeed(ctx, monster, 'social', SOCIAL_GAIN, 'socialise');
      const fun = adjustNeed(ctx, monster, 'fun', SOCIAL_FUN, 'socialise');
      addSuspicion(ctx, BALANCE.socialSuspicion);
      const outcome: ActionOutcome = {
        text: social > 0 ? t('actions.socialise.1', { name, social }) : t('actions.socialise.2', { name }),
        data: { social, fun, suspicion: BALANCE.socialSuspicion },
      };
      if (social > 0 && !monster.quirks.includes('charm')) {
        const abroad = townieAbroad(ctx.state.village, 'night');
        const sought = targetTownie(ctx, monster);
        if (sought && !abroad.includes(sought)) {
          emit(ctx, 'targetMissed', t('targets.notAbout', { name, who: sought.name }), { monsterId: monster.id, data: { target: sought.id } });
        }
        if (abroad.length > 0) {
          const met = sought && abroad.includes(sought) ? sought : pick(ctx.state.rng, abroad);
          const reached = advanceBond(met, SOCIAL_BOND, SOCIAL_BOND_CAP);
          outcome.text = t('actions.socialise.3', { name, met: met.name, social });
          outcome.data['townie'] = met.id;
          if (reached) onStageReached(ctx, monster, met, reached);
        }
      }
      return outcome;
    }
    case 'coverJob': {
      const job = monster.coverJob;
      if (!job.employed) {
        const fun = adjustNeed(ctx, monster, 'fun', NO_JOB_FUN, 'coverJob');
        return { text: t('actions.coverJob.1', { name, fun }), data: { success: false, unemployed: true } };
      }
      adjustNeed(ctx, monster, 'energy', COVER_JOB_ENERGY, 'coverJob');
      adjustNeed(ctx, monster, 'fun', COVER_JOB_FUN, 'coverJob');
      const clash = action.slot === 'day' && monster.assignedAction === 'coverJob';
      if (clash) adjustNeed(ctx, monster, 'energy', CLASH_ENERGY, 'coverJob');
      const clashNote = clash ? t('actions.coverJob.2') : '';
      const failed = chance(ctx.state.rng, coverJobFailChance(ctx, monster, action.slot));
      if (failed) {
        job.streak = 0;
        job.heat = Math.min(HEAT_SACKED, job.heat + HEAT_ON_FAIL);
        addSuspicion(ctx, BALANCE.coverFailSuspicion);
        let text = t('actions.coverJob.3', { name, v: jobTitle(monster), COVER_JOB_FAIL_SUSPICION: BALANCE.coverFailSuspicion, clashNote });
        if (job.heat >= HEAT_SACKED) {
          job.employed = false;
          text += t('actions.coverJob.4', { name });
        } else if (job.heat >= HEAT_QUESTIONS) {
          text += t('actions.coverJob.5');
        }
        return { text, data: { success: false, suspicion: BALANCE.coverFailSuspicion, heat: job.heat, sacked: !job.employed } };
      }
      const relief = Math.max(0, job.relief + BALANCE.coverReliefDelta);
      addSuspicion(ctx, -relief);
      ctx.state.house.coin += JOB_PAY;
      job.heat = Math.max(0, job.heat + HEAT_ON_SUCCESS);
      job.streak += 1;
      let text = t('actions.text.3', { name, v: jobTitle(monster), relief, JOB_PAY, clashNote });
      let promoted = false;
      if (job.streak >= PROMOTION_STREAK && job.level < MAX_LEVEL) {
        job.level += 1;
        job.relief += PROMOTION_RELIEF;
        job.streak = 0;
        promoted = true;
        text += t('actions.text.4', { name, v: jobTitle(monster), relief: job.relief });
      }
      return { text, data: { success: true, suspicion: -relief, coin: JOB_PAY, promoted, level: job.level } };
    }
    case 'repair': {
      const house = ctx.state.house;
      const fixed: string[] = [];
      if (!house.lightningRod) {
        house.lightningRod = true;
        fixed.push('lightning rod');
      }
      const wanted = action.target;
      const order = brokenFurniture(house).toSorted((a, b) => Number(b.id === wanted) - Number(a.id === wanted));
      for (const f of order) {
        if (fixed.length >= REPAIR_MAX) break;
        f.broken = false;
        fixed.push(f.name);
      }
      for (const m of ctx.state.monsters) adjustNeed(ctx, m, 'comfort', REPAIR_COMFORT, 'repair');
      adjustNeed(ctx, monster, 'fun', REPAIR_FUN, 'repair');
      const relics = artefacts(ctx);
      const relic = relics[0];
      if (relic && !monster.quirks.includes('hoarder')) curse(ctx, monster, relic.name, 'moved');
      const text =
        fixed.length > 0
          ? t('actions.repair.1', { name, v: fixed.join(t('common.andThe')), REPAIR_COMFORT })
          : t('actions.repair.2', { name, REPAIR_COMFORT });
      return { text, data: { fixed: fixed.length, comfort: REPAIR_COMFORT } };
    }
    case 'gameNight': {
      const players = ctx.state.monsters.filter((m) => m.assignedAction === 'gameNight');
      if (players.length < 2) {
        const fun = adjustNeed(ctx, monster, 'fun', SOLITAIRE_FUN, 'gameNight');
        return { text: t('actions.gameNight.1', { name, fun }), data: { fun, players: 1 } };
      }
      if (ctx.state.house.householdAnger >= GAME_NIGHT_MAX_ANGER) {
        const fun = adjustNeed(ctx, monster, 'fun', BICKER_FUN, 'gameNight');
        const anger = adjustNeed(ctx, monster, 'anger', BICKER_ANGER, 'gameNight');
        return {
          text: t('actions.gameNight.2', { name, fun, anger }),
          data: { fun, anger, players: players.length, bickered: true },
        };
      }
      const friendly = players.some((p) => p.id !== monster.id && bond(ctx.state, p.id, monster.id) >= FRIEND_AT);
      const fun = adjustNeed(ctx, monster, 'fun', GAME_NIGHT_FUN + (friendly ? FRIEND_GAME_FUN : 0), 'gameNight');
      const social = adjustNeed(ctx, monster, 'social', GAME_NIGHT_SOCIAL, 'gameNight');
      const anger = adjustNeed(ctx, monster, 'anger', GAME_NIGHT_ANGER, 'gameNight');
      const first = players[0]?.id === monster.id;
      const text = first
        ? t('actions.gameNight.3', { name, fun, social, anger })
        : t('actions.gameNight.4', { name, fun, social, anger });
      return { text, data: { fun, social, anger, players: players.length } };
    }
    case 'lieLow': {
      const den = action.target ? ctx.state.house.rooms.find((r) => r.id === action.target) : undefined;
      if (den) den.curtained = true;
      const streak = Number(monster.memo['lowStreak'] ?? 0) + 1;
      monster.memo['lowStreak'] = streak;
      const i = Math.min(streak, LIE_LOW_RELIEF_BY_STREAK.length) - 1;
      const relief = LIE_LOW_RELIEF_BY_STREAK[i]!;
      if (relief !== 0) addSuspicion(ctx, relief);
      adjustNeed(ctx, monster, 'comfort', LIE_LOW_COMFORT, 'lieLow');
      const hunger = adjustNeed(ctx, monster, 'hunger', LIE_LOW_HUNGER, 'lieLow');
      adjustNeed(ctx, monster, 'bladder', LIE_LOW_BLADDER, 'lieLow');
      adjustNeed(ctx, monster, 'hygiene', LIE_LOW_HYGIENE + (ctx.state.house.upgrades.bathhouse ? BATH_HYGIENE : 0), 'lieLow');
      const fun = adjustNeed(ctx, monster, 'fun', LIE_LOW_FUN_BY_STREAK[i]!, 'lieLow');
      const text =
        streak === 1
          ? t('actions.lieLow.1', { name, LIE_LOW_SUSPICION: relief })
          : streak === 2
            ? t('actions.lieLow.2', { name, relief })
            : t('actions.lieLow.3', { name, fun });
      return { text: den ? text + t('targets.den', { room: den.name }) : text, data: { suspicion: relief, hunger, streak, fun, ...(den ? { room: den.id } : {}) } };
    }
  }
}

/**
 * Feeding outdoors when not hungry (MM-52): someone in the village is missed
 * for nothing. A willing donor or a larder in the house costs nobody.
 */
function overfed(ctx: Ctx, monster: Monster, action: Action, outcome: ActionOutcome): void {
  if (action.kind !== 'feed' || BALANCE.overfeedSuspicion <= 0) return;
  if (actionRoom(monster, 'feed') !== null || outcome.data['donor'] !== undefined) return;
  if (Number(outcome.data['hungerBefore'] ?? 0) < BALANCE.overfeedAt) return;
  addSuspicion(ctx, BALANCE.overfeedSuspicion);
  emit(ctx, 'overfed', t('actions.feed.2', { name: monster.name, s: BALANCE.overfeedSuspicion }), {
    monsterId: monster.id,
    data: { suspicion: BALANCE.overfeedSuspicion },
  });
}

/**
 * Resolve one monster's action: quirks may cancel or replace it first, then the
 * action runs, then quirks may react and rewrite the log text.
 */
export function resolveAction(ctx: Ctx, monster: Monster, requested: Action): void {
  let action: Action | null = requested;
  for (const id of monster.quirks) {
    const hook = getQuirk(id).beforeAction;
    if (!hook || action === null) continue;
    const result = hook(ctx, monster, action);
    if (result !== undefined) action = result;
  }
  if (action === null) return;

  if (action.slot === 'night') {
    const room = actionRoom(monster, action.kind);
    if (room) lightRoom(ctx.state.house, room);
  }
  const outcome = perform(ctx, monster, action);
  for (const id of monster.quirks) getQuirk(id).afterAction?.(ctx, monster, action, outcome);
  overfed(ctx, monster, action, outcome);

  emit(ctx, 'action', outcome.text, {
    monsterId: monster.id,
    data: { action: action.kind, slot: action.slot, ...outcome.data },
  });
}
