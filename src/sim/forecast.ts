/**
 * Night forecast (MM-55): play the drafted plan on copies of the state with a
 * spread of RNG seeds and summarise what tends to happen. The real state and
 * its RNG are never touched.
 */
import { runNight } from './loop.ts';
import { createRng } from './rng.ts';
import type { GameState, MonsterId, NeedKey, NightPlan } from './types.ts';

export interface Forecast {
  samples: number;
  /** Suspicion at the end of the night: 10th, 50th and 90th percentile. */
  suspicion: { low: number; likely: number; high: number };
  /** Share of samples (0–1) in which each thing happened. */
  chance: { mob: number; hunter: number; failedShift: number; breakage: number; moveOut: number; lost: number };
  /** Needs that go critical in at least half the samples, per resident. */
  critical: Record<MonsterId, NeedKey[]>;
  /** Rounded to tens on harsh difficulty. */
  coarse: boolean;
}

export const FORECAST_SAMPLES = 50;

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
}

/** A seed for sample i that depends on the real RNG's position but never advances it. */
function sampleSeed(state: GameState, i: number): number {
  return (Math.imul(state.rng.state ^ 0x9e3779b9, 2654435761) + i * 0x85ebca6b) >>> 0;
}

export function forecast(state: GameState, plan: NightPlan, samples = FORECAST_SAMPLES): Forecast {
  const base = structuredClone({ ...state, log: [] as GameState['log'] });
  const finals: number[] = [];
  const hits = { mob: 0, hunter: 0, failedShift: 0, breakage: 0, moveOut: 0, lost: 0 };
  const crit: Record<string, Record<string, number>> = {};
  for (let i = 0; i < samples; i++) {
    const sim: GameState = structuredClone(base);
    sim.rng = createRng(sampleSeed(state, i));
    const events = runNight(sim, structuredClone(plan));
    finals.push(sim.village.suspicion);
    const kinds = new Set(events.map((e) => e.kind));
    if (kinds.has('mobAttack') || kinds.has('mobAtDoor')) hits.mob++;
    if (kinds.has('hunterArrives')) hits.hunter++;
    if (events.some((e) => e.kind === 'action' && e.data?.['action'] === 'coverJob' && e.data?.['success'] === false)) hits.failedShift++;
    if (kinds.has('furnitureBroken') || kinds.has('blackout')) hits.breakage++;
    if (kinds.has('moveOut')) hits.moveOut++;
    if (sim.status === 'lost') hits.lost++;
    for (const e of events) {
      if (e.kind !== 'needCritical' || !e.monsterId) continue;
      const key = String(e.data?.['need']);
      (crit[e.monsterId] ??= {})[key] = (crit[e.monsterId]![key] ?? 0) + 1;
    }
  }
  finals.sort((a, b) => a - b);
  const coarse = state.options.difficulty === 'harsh';
  const round = (v: number) => (coarse ? Math.round(v / 10) * 10 : v);
  const critical: Record<MonsterId, NeedKey[]> = {};
  for (const [id, counts] of Object.entries(crit)) {
    const keys = Object.entries(counts).filter(([, n]) => n * 2 >= samples).map(([k]) => k as NeedKey);
    if (keys.length > 0) critical[id] = keys;
  }
  const share = (n: number) => n / samples;
  return {
    samples,
    suspicion: { low: round(percentile(finals, 0.1)), likely: round(percentile(finals, 0.5)), high: round(percentile(finals, 0.9)) },
    chance: {
      mob: share(hits.mob),
      hunter: share(hits.hunter),
      failedShift: share(hits.failedShift),
      breakage: share(hits.breakage),
      moveOut: share(hits.moveOut),
      lost: share(hits.lost),
    },
    critical,
    coarse,
  };
}
