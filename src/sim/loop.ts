import { maybeBeat } from './arcs.ts';
import { decideEnding, endingTitle, epilogue } from './endings.ts';
import { bondsAfterNight, brooding, initialBonds } from './bonds.ts';
import { resolveAction } from './actions.ts';
import { maybeFight, maybeRogueNight, moveOuts, recomputeHouseholdAnger } from './anger.ts';
import { applyBuild, decayRelief } from './build.ts';
import { addSuspicion, adjustNeed, emit, type Ctx } from './context.ts';
import { createHouse, dousedLights, litWindowedRooms, mostExposedRoom } from './house.ts';
import { mobAtTheDoor, mobByDay } from './mob.ts';
import { createMonsters } from './monsters.ts';
import { SATISFACTION_KEYS, clamp } from './needs.ts';
import { DEFAULT_PLAN, planForNight } from './plan.ts';
import { getQuirk, ignoredNeeds } from './quirks.ts';
import { SANDBOX_RESET, tuning } from './difficulty.ts';
import { BALANCE } from './balance.ts';
import { createRng } from './rng.ts';
import { maybeStory } from './stories.ts';
import { pacingAtDusk, reckoningRumour } from './pacing.ts';
import { assignTargets } from './targets.ts';
import { exhaustedBotch, neglectAtDawn, neglectAtDusk, unseenAtDawn } from './neglect.ts';
import {
  AWARENESS_FORGET,
  GOSSIP_SPREAD,
  HUNTER_ID,
  OUTSPOKEN_AT,
  OUTSPOKEN_SUSPICION,
  createHunter,
  hunter,
  isAlly,
} from './townies.ts';
import type { GameOptions, GameState, Monster, NightPlan, Plan } from './types.ts';
import {
  ANGRY_HOUSE_LEVEL,
  ANGRY_HOUSE_SUSPICION,
  BASELINE_SUSPICION,
  HUNTER_LEAVES_BELOW,
  moodText,
  SNOOPING_SUSPICION,
  THRESHOLDS,
  createVillage,
  moodFor,
  moodRank,
} from './village.ts';
import { t as tr } from './i18n.ts';

export const DAY_SLEEP_ENERGY = 30;
export const DAY_SLEEP_BLADDER = 40;
export const LOW_NEED = 20;
export const ANGER_RISE = 10;
export const ANGER_FALL = 5;
export const LIGHT_SUSPICION = 1;
export const THRALL_SUSPICION = -1;

export type { GameOptions };

export function createGame(options: GameOptions): GameState {
  const monsters = createMonsters(options.household);
  return {
    options: { ...options },
    planHistory: [],
    stories: { fired: [], lastNight: -10 },
    taken: [],
    night: 0,
    nightsToSurvive: options.nightsToSurvive ?? 7,
    rng: createRng(options.seed),
    monsters,
    bonds: initialBonds(monsters),
    arcs: {},
    house: createHouse(options.household ?? []),
    village: createVillage(
      options.suspicion ?? (options.difficulty ? tuning({ options } as GameState).startingSuspicion : undefined),
      options.setting ?? 'manor',
    ),
    pendingSuspicion: 0,
    noise: 0,
    unseenNights: 0,
    departed: [],
    log: [],
    status: 'running',
  };
}

function quirkHooks(monster: Monster) {
  return monster.quirks.map((id) => getQuirk(id));
}

/** Dusk: advance the night counter and queue everyone's action from the plan. */
export function dusk(state: GameState, plan: NightPlan): void {
  state.night += 1;
  state.pendingSuspicion = 0;
  state.noise = 0;
  dousedLights(state.house);
  const ctx: Ctx = { state, phase: 'dusk' };

  const parts: string[] = [];
  const ids = new Set(state.monsters.map((m) => m.id));
  for (const m of state.monsters) {
    m.assignedAction = plan.night[m.id] ?? null;
    m.assignedDayAction = plan.day?.[m.id] ?? null;
    parts.push(`${m.name}: ${m.assignedAction ?? 'idle'}`);
  }
  emit(ctx, 'dusk', tr('loop.dusk.1', { night: state.night, v: parts.join(', ') }));
  assignTargets(ctx, plan);
  for (const m of state.monsters) {
    const busy = Number(m.memo['busyNights'] ?? 0);
    if (busy <= 0) continue;
    m.memo['busyNights'] = busy - 1;
    if (m.assignedAction !== null) {
      emit(ctx, 'busy', tr('loop.busy.1', { name: m.name, assignedAction: m.assignedAction }), {
        monsterId: m.id,
        data: { lostAction: m.assignedAction },
      });
      m.assignedAction = null;
    }
  }
  for (const id of [...Object.keys(plan.night), ...Object.keys(plan.day ?? {})]) {
    if (!ids.has(id)) emit(ctx, 'planIgnored', tr('loop.planIgnored.1', { id }), { data: { monster: id } });
  }

  state.planHistory.push(structuredClone(plan));
  applyBuild(ctx, plan.build);
  maybeStory(ctx, plan);
  pacingAtDusk(ctx);
  for (const m of state.monsters) for (const q of quirkHooks(m)) q.onDusk?.(ctx, m);
  maybeRogueNight(ctx);
  neglectAtDusk(ctx);
  // after the neglect checks, so an arc's comforts count from tomorrow (MM-57)
  maybeBeat(ctx, plan);
}

/** Night: resolve every queued action in household order, then night-time quirks. */
export function night(state: GameState): void {
  const ctx: Ctx = { state, phase: 'night' };
  // Snapshot: a turning can add a resident mid-night, and they act from tomorrow.
  const residents = state.monsters.slice();
  for (const m of residents) {
    if (m.assignedAction !== 'lieLow') m.memo['lowStreak'] = 0;
    if (m.assignedAction === null) {
      const outing = state.log.some((e) => e.night === state.night && e.monsterId === m.id && e.kind === 'neglect');
      if (!outing) emit(ctx, 'idle', tr('loop.idle.1', { name: m.name }), { monsterId: m.id });
      continue;
    }
    if (exhaustedBotch(ctx, m)) continue;
    resolveAction(ctx, m, { monsterId: m.id, kind: m.assignedAction, slot: 'night', ...(m.assignedTarget ? { target: m.assignedTarget } : {}) });
  }
  for (const m of state.monsters) for (const q of quirkHooks(m)) q.onNight?.(ctx, m);
  bondsAfterNight(ctx);
  maybeFight(ctx);
}

/** Dawn: the village compares notes. Awareness spreads along fences and the outspoken add Suspicion. */
function villageTalks(ctx: Ctx): void {
  const { state } = ctx;
  const village = state.village;
  if (state.noise === 0) {
    for (const t of village.townies) t.awareness = Math.max(0, t.awareness - AWARENESS_FORGET);
  }
  const spreading = moodRank(moodFor(village.suspicion)) >= moodRank('gossip');
  const loud = village.townies.filter((t) => t.awareness >= OUTSPOKEN_AT && !isAlly(t) && t.relationship !== 'turned');
  if (spreading) {
    for (const t of loud) {
      for (const id of t.neighbours) {
        const n = village.townies.find((x) => x.id === id);
        if (n && !isAlly(n) && n.relationship !== 'turned') n.awareness = Math.min(100, n.awareness + GOSSIP_SPREAD);
      }
    }
    if (loud.length > 0) {
      emit(ctx, 'gossip', tr('loop.gossip.1', { v: loud.map((t) => t.name).join(tr('common.and')) }), {
        data: { spreaders: loud.length },
      });
    }
  }
  for (const t of village.townies) {
    if (t.awareness >= OUTSPOKEN_AT && !t.outspoken && !isAlly(t) && t.relationship !== 'turned') {
      t.outspoken = true;
      state.pendingSuspicion += OUTSPOKEN_SUSPICION;
      const who = t.name.charAt(0).toUpperCase() + t.name.slice(1);
      emit(ctx, 'outspoken', tr('loop.outspoken.1', { who, OUTSPOKEN_SUSPICION }), {
        data: { townie: t.id, suspicion: OUTSPOKEN_SUSPICION },
      });
    }
  }
  const thralls = village.townies.filter((t) => t.relationship === 'thrall');
  if (thralls.length > 0) {
    const relief = THRALL_SUSPICION * thralls.length;
    state.pendingSuspicion += relief;
    emit(ctx, 'thralls', tr('loop.thralls.1', { v: thralls.map((t) => t.name).join(tr('common.and')), relief }), {
      data: { thralls: thralls.length, suspicion: relief },
    });
  }
  const lit = litWindowedRooms(state.house);
  if (lit.length > 0) {
    const delta = LIGHT_SUSPICION * lit.length;
    state.pendingSuspicion += delta;
    emit(ctx, 'lightsSeen', tr('loop.lightsSeen.1', { v: lit.map((r) => r.name).join(tr('common.and')), delta }), {
      data: { rooms: lit.length, suspicion: delta },
    });
  }
}

function applyDecay(ctx: Ctx, monster: Monster): void {
  const ignored = ignoredNeeds(monster);
  for (const key of SATISFACTION_KEYS) {
    const amount = Math.max(0, (monster.decay[key] ?? 0) - decayRelief(ctx.state.house, key));
    if (!amount) continue;
    const before = monster.needs[key];
    adjustNeed(ctx, monster, key, -amount, 'decay');
    if (!ignored.has(key) && before >= LOW_NEED && monster.needs[key] < LOW_NEED) {
      emit(ctx, 'needCritical', tr('loop.needCritical.1', { name: monster.name, key: tr(`need.${key}`), v: monster.needs[key] }), {
        monsterId: monster.id,
        data: { need: key, value: monster.needs[key] },
      });
    }
  }
}

function updateAnger(ctx: Ctx, monster: Monster): void {
  const ignored = ignoredNeeds(monster);
  const low = SATISFACTION_KEYS.filter((k) => !ignored.has(k) && monster.needs[k] < LOW_NEED);
  if (low.length > 0) {
    const applied = adjustNeed(ctx, monster, 'anger', ANGER_RISE, 'decay');
    if (applied > 0) {
      emit(ctx, 'anger', tr('loop.anger.1', { name: monster.name, v: low.map((k) => tr(`need.${k}`)).join(tr('common.and')), applied }), {
        monsterId: monster.id,
        data: { anger: monster.needs.anger, causes: low.join(',') },
      });
    }
  } else {
    const content = SATISFACTION_KEYS.every((k) => ignored.has(k) || monster.needs[k] >= BALANCE.contentAt);
    adjustNeed(ctx, monster, 'anger', -(ANGER_FALL + (content ? BALANCE.contentAnger : 0)), 'decay');
  }
}

function laidLowTonight(state: GameState): boolean {
  return state.log.some(
    (e) => e.night === state.night && e.kind === 'action' && e.data?.['action'] === 'lieLow',
  );
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function metTonight(state: GameState, townieId: string): boolean {
  return state.log.some(
    (e) => e.night === state.night && e.kind === 'action' && e.data?.['townie'] === townieId,
  );
}

/** Van Helsing (MM-18): arrives at 70, snoops the most exposed room each dawn, leaves below 50. */
function hunterAtDawn(ctx: Ctx, highEnough: boolean): void {
  const { state } = ctx;
  const village = state.village;
  let vh = hunter(village);
  if (!vh && highEnough) {
    vh = createHunter(state.options.setting ?? 'manor');
    village.townies.push(vh);
    village.hunterPresent = true;
    const arrival =
      state.options.setting === 'valley'
        ? tr('loop.text.2')
        : tr('loop.text.3');
    emit(ctx, 'hunterArrives', arrival, { data: { townie: HUNTER_ID } });
  }
  if (!vh) return;
  if (vh.relationship === 'turned') return;
  if (!highEnough && village.suspicion < HUNTER_LEAVES_BELOW && !isAlly(vh) && state.night >= (village.hunterStaysUntil ?? 0)) {
    village.townies = village.townies.filter((t) => t.id !== vh.id);
    village.hunterPresent = false;
    emit(ctx, 'hunterLeaves', tr('loop.hunterLeaves.1', { v: cap(vh.name) }), { data: { townie: HUNTER_ID } });
    return;
  }
  if (isAlly(vh)) return;
  if (metTonight(state, vh.id)) {
    emit(ctx, 'distracted', tr('loop.distracted.1', { v: cap(vh.name) }), { data: { townie: HUNTER_ID } });
    return;
  }
  const room = mostExposedRoom(state.house);
  if (laidLowTonight(state)) {
    emit(ctx, 'snoopingFoiled', tr('loop.snoopingFoiled.1', { v: cap(vh.name), room: room.name }), {
      data: { room: room.id, suspicion: 0 },
    });
    return;
  }
  if (room.secretPassage && !room.lit) {
    emit(ctx, 'snoopingFoiled', tr('loop.snoopingFoiled.2', { v: cap(vh.name), room: room.name }), {
      data: { room: room.id, suspicion: 0 },
    });
    return;
  }
  addSuspicion(ctx, SNOOPING_SUSPICION);
  emit(ctx, 'snooping', tr('loop.snooping.1', { v: cap(vh.name), room: room.name, SNOOPING_SUSPICION }), {
    data: { room: room.id, suspicion: SNOOPING_SUSPICION },
  });
}

/** Dawn: decay needs, update anger, settle the night's Suspicion, check for game over. */
export function dawn(state: GameState): void {
  const ctx: Ctx = { state, phase: 'dawn' };
  for (const m of state.monsters) {
    applyDecay(ctx, m);
    neglectAtDawn(ctx, m);
    updateAnger(ctx, m);
  }
  for (const m of state.monsters) for (const q of quirkHooks(m)) q.onDawn?.(ctx, m);
  brooding(ctx);
  moveOuts(ctx);
  recomputeHouseholdAnger(state);
  if (state.status !== 'running') {
    emitSummary(ctx);
    return;
  }

  const village = state.village;
  const before = village.suspicion;
  const moodBefore = moodFor(before);
  villageTalks(ctx);
  unseenAtDawn(ctx);
  hunterAtDawn(ctx, moodRank(moodBefore) >= moodRank('snooping'));
  if (state.house.householdAnger >= ANGRY_HOUSE_LEVEL) {
    addSuspicion(ctx, ANGRY_HOUSE_SUSPICION);
    emit(ctx, 'angryHouse', tr('loop.angryHouse.1', { ANGRY_HOUSE_SUSPICION }), {
      data: { suspicion: ANGRY_HOUSE_SUSPICION, householdAnger: state.house.householdAnger },
    });
  }

  const rumourCap = tuning(state).rumour + BALANCE.rumourDelta;
  const heard = BALANCE.rumourBase > 0 ? Math.min(rumourCap, BALANCE.rumourBase + state.noise) : rumourCap;
  const tune = { ...tuning(state), rumour: heard + reckoningRumour(ctx) };
  if (state.noise > 0) {
    state.pendingSuspicion += tune.rumour;
    emit(ctx, 'rumour', tr('loop.rumour.1', { rumour: tune.rumour }), {
      data: { suspicion: tune.rumour, noise: state.noise },
    });
  } else if (before < BASELINE_SUSPICION) {
    // A quiet night never buys calm (MM-52); below the baseline the village only grows curious.
    const drift = Math.min(tune.curiosity, BASELINE_SUSPICION - before);
    state.pendingSuspicion += drift;
    emit(ctx, 'quietNight', tr('loop.text.5', { drift }), { data: { suspicion: drift } });
  }

  const after = clamp(before + state.pendingSuspicion);
  village.suspicion = after;
  state.pendingSuspicion = 0;
  const rumourNote = state.noise > 0 ? tr('loop.quietNight.1', { rumour: tune.rumour }) : '';
  emit(ctx, 'suspicion', tr('loop.suspicion.1', { before, after, rumourNote }), {
    data: { before, after, delta: after - before, rumour: state.noise > 0 ? tune.rumour : 0 },
  });

  const moodAfter = moodFor(after);
  if (moodRank(moodAfter) > moodRank(moodBefore) && moodAfter !== 'mobAtDoor') {
    emit(ctx, 'villageMood', moodText(moodAfter), { data: { mood: moodAfter } });
  } else if (moodRank(moodAfter) < moodRank(moodBefore)) {
    emit(ctx, 'villageMood', tr('loop.villageMood.1'), { data: { mood: moodAfter } });
  }

  if (after >= THRESHOLDS.mobAtDoor) {
    if (mobAtTheDoor(ctx)) {
      recomputeHouseholdAnger(state);
      return;
    }
    if (state.options.sandbox) {
      village.suspicion = SANDBOX_RESET;
      emit(ctx, 'sandbox', tr('loop.sandbox.1', { SANDBOX_RESET }), {
        data: { suspicion: SANDBOX_RESET },
      });
      return;
    }
    state.status = 'lost';
    emit(ctx, 'gameOver', tr('loop.gameOver.1'), { data: { outcome: 'lost' } });
    emitSummary(ctx);
  }
}

/** One closing event with the numbers a results screen needs. */
function emitSummary(ctx: Ctx): void {
  const { state } = ctx;
  const broken = state.house.furniture.filter((f) => f.broken).length;
  const allies = state.village.allies;
  const outcome = state.status === 'won' ? tr('loop.summary.survived') : tr('loop.summary.fell');
  const ending = decideEnding(state);
  state.ending = ending;
  emit(ctx, 'ending', `${endingTitle(ending)}. ${epilogue(ending, state)}`, { data: { ending } });
  const allyText = allies.length > 0 ? tr('loop.text.6', { v: allies.join(', ') }) : tr('loop.text.7');
  emit(
    ctx,
    'summary',
    tr('loop.summary.1', { outcome, night: state.night, v: state.night === 1 ? '' : 's', v2: state.village.suspicion, v3: state.house.householdAnger, broken, v4: broken === 1 ? '' : 's', allyText }),
    {
      data: {
        outcome: state.status,
        nights: state.night,
        suspicion: state.village.suspicion,
        householdAnger: state.house.householdAnger,
        brokenFurniture: broken,
        allies: allies.length,
        ending,
      },
    },
  );
}

function daySleep(ctx: Ctx, monster: Monster): void {
  for (const q of quirkHooks(monster)) {
    if (q.onDay?.(ctx, monster)) return;
  }
  const energy = adjustNeed(ctx, monster, 'energy', DAY_SLEEP_ENERGY, 'daySleep');
  adjustNeed(ctx, monster, 'bladder', DAY_SLEEP_BLADDER, 'daySleep');
  const text =
    energy > 0
      ? tr('loop.text.8', { name: monster.name, energy })
      : tr('loop.text.9', { name: monster.name });
  emit(ctx, 'daySleep', text, { monsterId: monster.id, data: { energy } });
}

/** Day: everyone sleeps (unless they can act in daylight); a gathered mob may attack. */
export function day(state: GameState): void {
  if (state.status !== 'running') return;
  const ctx: Ctx = { state, phase: 'day' };

  for (const m of state.monsters) {
    if (m.assignedDayAction !== null && m.daylightActive) {
      resolveAction(ctx, m, { monsterId: m.id, kind: m.assignedDayAction, slot: 'day' });
      continue;
    }
    if (m.assignedDayAction !== null) {
      emit(ctx, 'daylightRefused', tr('loop.daylightRefused.1', { name: m.name, assignedDayAction: m.assignedDayAction }), {
        monsterId: m.id,
        data: { action: m.assignedDayAction },
      });
    }
    daySleep(ctx, m);
  }

  mobByDay(ctx);

  if (state.night >= state.nightsToSurvive) {
    state.status = 'won';
    emit(ctx, 'victory', tr('loop.victory.1', { night: state.night }), {
      data: { outcome: 'won' },
    });
    emitSummary(ctx);
  }
}

/** One full cycle: dusk -> night -> dawn -> day. Returns the events of that night. */
export function runNight(state: GameState, plan: NightPlan): readonly import('./types.ts').Event[] {
  if (state.status !== 'running') return [];
  const start = state.log.length;
  dusk(state, plan);
  night(state);
  dawn(state);
  day(state);
  return state.log.slice(start);
}

/** Play until the run is won or lost. */
export function runGame(state: GameState, plan: Plan = DEFAULT_PLAN): GameState {
  while (state.status === 'running') {
    runNight(state, planForNight(plan, state.night + 1));
  }
  return state;
}

/** Convenience: fresh game from a seed, played to the end. */
export function play(seed: number, plan: Plan = DEFAULT_PLAN, options: Omit<GameOptions, 'seed'> = {}): GameState {
  return runGame(createGame({ seed, ...options }), plan);
}
