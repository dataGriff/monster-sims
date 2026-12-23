/**
 * Strategy bots (MM-51): scripted players used to measure balance. Each is a
 * pure function from the state at dusk to that night's plan. They are not
 * meant to play well; they are meant to stand for kinds of play the game must
 * reward or punish.
 */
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

/**
 * A sensible, unimaginative player: tend whoever is most in need, keep the
 * Wolf Man home on a full moon, hide when Suspicion is high, otherwise work.
 */
export const greedy: Strategy = (state) => {
  const night: Record<string, ActionKind> = {};
  const tonight = state.night + 1;
  const suspicion = state.village.suspicion;
  for (const m of state.monsters) {
    if (m.archetype === 'wolfman' && isFullMoon(tonight)) {
      night[m.id] = 'lieLow';
      continue;
    }
    const worst = worstNeed(m);
    let act: ActionKind;
    if (worst && m.needs[worst] < 45) act = TENDS[worst]!;
    else if (suspicion > 55) act = 'lieLow';
    else act = 'coverJob';
    if (act === 'socialise' && suspicion > 50) act = 'gameNight';
    night[m.id] = act;
  }
  return { night };
};

export const STRATEGIES: Record<string, Strategy> = {
  /** Assigns nothing, ever. */
  idle: () => ({ night: {} }),
  /** Everyone keeps the curtains drawn, every night. */
  allLieLow: (state) => everyone(state, 'lieLow'),
  /** Anything at all. */
  random: (state, bot) => ({
    night: Object.fromEntries(state.monsters.map((m) => [m.id, ACTION_KINDS[Math.floor(nextFloat(bot.rng) * ACTION_KINDS.length)]!])),
  }),
  /** Everyone out on the town, every night. */
  reckless: (state) => everyone(state, 'socialise'),
  greedy,
  /** The rotation `pnpm play` uses when no plan is given. */
  default: (state) => planForNight(DEFAULT_PLAN, state.night + 1),
};

export type StrategyName = keyof typeof STRATEGIES;
