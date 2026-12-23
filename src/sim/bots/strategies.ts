/**
 * Strategy bots (MM-51): scripted players used to measure balance. Each is a
 * pure function from the state at dusk to that night's plan. They are not
 * meant to play well; they are meant to stand for kinds of play the game must
 * reward or punish.
 */
import { pendingBeat } from '../arcs.ts';
import { catalogueItem } from '../build.ts';
import { forecast } from '../forecast.ts';
import { pendingStory } from '../stories.ts';
import { isFullMoon } from '../context.ts';
import { DEFAULT_PLAN, planForNight } from '../plan.ts';
import { ignoredNeeds } from '../quirks.ts';
import { nextFloat } from '../rng.ts';
import { ACTION_KINDS, type ActionKind, type GameState, type Monster, type NeedKey, type NightPlan, type RngState } from '../types.ts';

export interface BotContext {
  /** The bot's own random source, separate from the game's. */
  rng: RngState;
}

export type Strategy = (state: GameState, bot: BotContext) => NightPlan;

function everyone(state: GameState, kind: ActionKind): NightPlan {
  return { night: Object.fromEntries(state.monsters.map((m) => [m.id, kind])) };
}

/** Which action tends each need. Needs with no action are left to drift. */
export const TENDS: Partial<Record<NeedKey, ActionKind>> = {
  hunger: 'feed',
  energy: 'sleep',
  bladder: 'sleep',
  social: 'socialise',
  fun: 'gameNight',
  comfort: 'lieLow',
  hygiene: 'lieLow',
};

/** The most urgent need a resident cares about and some action can tend. */
export function worstNeed(m: Monster): NeedKey | null {
  const ignored = ignoredNeeds(m);
  let worst: NeedKey | null = null;
  for (const key of Object.keys(TENDS) as NeedKey[]) {
    if (ignored.has(key)) continue;
    if (worst === null || m.needs[key] < m.needs[worst]) worst = key;
  }
  return worst;
}

/** The upgrades a sensible household saves for, in order. */
export const UPKEEP_ORDER = ['bathhouse', 'privy', 'pantry', 'featherBeds', 'gamesRoom'] as const;

/** Buy Suspicion down when it gets high, otherwise save for the next upgrade. */
export function shopping(state: GameState): string[] {
  const list: string[] = [];
  let coin = state.house.coin;
  const charity = catalogueItem('charity')!.cost;
  if (state.village.suspicion >= 55 && coin >= charity) {
    list.push('charity');
    coin -= charity;
  }
  const next = UPKEEP_ORDER.find((id) => !state.house.upgrades[id]);
  if (next && coin >= catalogueItem(next)!.cost) list.push(next);
  return list;
}

/**
 * A sensible, unimaginative player: tend whoever is most in need, otherwise
 * work. Keeps the Wolf Man home on a full moon, mends what the Golem breaks,
 * never plays patience alone, never hides two nights running, and spends the
 * wages on upkeep and on the church roof when the village grows restless.
 */
/** Day shifts cost the daytime sleep; measured, they hurt the household more than they help. */
const DAY_SHIFTS = false;

export const greedy: Strategy = (state) => {
  const night: Record<string, ActionKind> = {};
  const dayPlan: Record<string, ActionKind> = {};
  const tonight = state.night + 1;
  const suspicion = state.village.suspicion;
  const broken = state.house.furniture.some((f) => f.broken);
  let repairing = false;
  for (const m of state.monsters) {
    if (m.archetype === 'wolfman' && isFullMoon(tonight)) {
      night[m.id] = 'lieLow';
      continue;
    }
    const worst = worstNeed(m);
    const v = worst ? m.needs[worst] : 100;
    // Those who can face daylight work by day and tend themselves by night.
    const dayWorker = DAY_SHIFTS && m.daylightActive && m.coverJob.employed && m.needs.energy >= 50;
    if (dayWorker) dayPlan[m.id] = 'coverJob';
    let act: ActionKind;
    if (worst && (v < 50 || (dayWorker && v < 80))) {
      act = TENDS[worst]!;
      if (worst === 'social' && suspicion >= 60) act = 'gameNight';
      if (worst === 'comfort' && broken && !repairing) act = 'repair';
    } else if (m.coverJob.employed && m.needs.energy >= 40 && !dayWorker) act = 'coverJob';
    else act = dayWorker ? 'lieLow' : 'sleep';
    const streak = Number(m.memo['lowStreak'] ?? 0);
    const needsBath = worst === 'hygiene' || worst === 'comfort';
    if (act === 'lieLow' && streak >= (needsBath ? 2 : 1)) act = m.coverJob.employed ? 'coverJob' : 'repair';
    if (act === 'repair') repairing = true;
    night[m.id] = act;
  }
  const players = Object.keys(night).filter((id) => night[id] === 'gameNight');
  if (players.length === 1) {
    const partner = state.monsters
      .filter((m) => m.id !== players[0] && night[m.id] === 'coverJob' && m.needs.fun < 80)
      .toSorted((a, b) => a.needs.fun - b.needs.fun)[0];
    if (partner) night[partner.id] = 'gameNight';
    else night[players[0]!] = suspicion < 60 ? 'socialise' : 'lieLow';
  }
  const build = shopping(state);
  const out: NightPlan = Object.keys(dayPlan).length > 0 ? { night, day: dayPlan } : { night };
  if (build.length > 0) out.build = build;
  const choices = chooseBranches(state, out);
  if (Object.keys(choices).length > 0) out.choices = choices;
  return out;
};

/** The story card and arc beat that the next dusk would show for this plan. */
export function upcomingCards(state: GameState, plan: NightPlan) {
  const next = structuredClone(state);
  next.night += 1;
  for (const m of next.monsters) m.assignedAction = plan.night[m.id] ?? null;
  return [pendingStory(next), pendingBeat(next)].filter((x) => x !== undefined);
}

/** Samples per branch when the careful player weighs a story's options. */
export const CHOICE_SAMPLES = 8;

/** A careful player reads the story cards: pick each branch with the lowest forecast Suspicion. */
export function chooseBranches(state: GameState, plan: NightPlan): Record<string, string> {
  const cards = upcomingCards(state, plan);
  const chosen: Record<string, string> = {};
  for (const card of cards) {
    if (card.choices.length < 2) continue;
    let best = card.choices[0]!.id;
    let bestScore = Infinity;
    for (const c of card.choices) {
      const f = forecast(state, { ...plan, choices: { ...chosen, [card.id]: c.id } }, CHOICE_SAMPLES);
      const score = f.suspicion.likely + 100 * f.chance.lost;
      if (score < bestScore) [best, bestScore] = [c.id, score];
    }
    chosen[card.id] = best;
  }
  return chosen;
}

export const STRATEGIES: Record<string, Strategy> = {
  /** Assigns nothing, ever. */
  idle: () => ({ night: {} }),
  /** Everyone keeps the curtains drawn, every night. */
  allLieLow: (state) => everyone(state, 'lieLow'),
  /** Anything at all. */
  random: (state, bot) => {
    const plan: NightPlan = { night: Object.fromEntries(state.monsters.map((m) => [m.id, ACTION_KINDS[Math.floor(nextFloat(bot.rng) * ACTION_KINDS.length)]!])) };
    const choices: Record<string, string> = {};
    for (const card of upcomingCards(state, plan)) choices[card.id] = card.choices[Math.floor(nextFloat(bot.rng) * card.choices.length)]!.id;
    return Object.keys(choices).length > 0 ? { ...plan, choices } : plan;
  },
  /** Everyone out on the town, every night. */
  reckless: (state) => everyone(state, 'socialise'),
  greedy,
  /** The rotation `pnpm play` uses when no plan is given, cycled for long runs. */
  default: (state) => {
    const plan = structuredClone(planForNight(DEFAULT_PLAN, (state.night % DEFAULT_PLAN.nights.length) + 1));
    // anyone the rotation does not know (a stray taken in, MM-57) is looked after
    for (const m of state.monsters) {
      if (m.id in plan.night) continue;
      const worst = worstNeed(m);
      plan.night[m.id] = worst ? TENDS[worst]! : 'coverJob';
    }
    return plan;
  },
};

export type StrategyName = keyof typeof STRATEGIES;
