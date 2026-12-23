/**
 * Pacing (MM-53): long runs get acts. A quarter of the way in the village is
 * busy with the harvest festival and talks of little else; at the halfway mark
 * the village sends for the hunter whatever the manor has done; on the last
 * night the village holds its reckoning. Seven-night runs are untouched.
 */
import { addSuspicion, emit, type Ctx } from './context.ts';
import { t } from './i18n.ts';
import { HUNTER_ID, createHunter, hunter } from './townies.ts';

export const FESTIVAL_RELIEF = 10;
export const RECKONING_RUMOUR = 3;
/** A hunter who was sent for stays at least this many nights, whatever the Suspicion. */
export const SENT_FOR_STAY = 3;
/** Runs this long or longer get acts. */
export const PACED_FROM = 14;
const SKIP_MOON = true;

export interface Beats {
  festival: number;
  hunterSentFor: number;
  reckoning: number;
}

export function beats(nights: number): Beats | null {
  if (nights < PACED_FROM) return null;
  // The hunter comes a little after halfway, never on a full moon (7, 14, 21…).
  let hunterSentFor = Math.round(nights * 0.6);
  if (SKIP_MOON && hunterSentFor % 7 === 0) hunterSentFor += 1;
  return { festival: Math.round(nights / 4), hunterSentFor, reckoning: nights };
}

/** Dusk: the beat that opens tonight, if any. */
export function pacingAtDusk(ctx: Ctx): void {
  const { state } = ctx;
  const b = beats(state.nightsToSurvive);
  if (!b) return;
  if (state.night === b.festival) {
    addSuspicion(ctx, -FESTIVAL_RELIEF);
    emit(ctx, 'act', t('pacing.festival', { s: FESTIVAL_RELIEF }), { data: { beat: 'festival', suspicion: -FESTIVAL_RELIEF } });
  }
  if (state.night === b.hunterSentFor && !hunter(state.village)) {
    const vh = createHunter(state.options.setting ?? 'manor');
    state.village.townies.push(vh);
    state.village.hunterPresent = true;
    state.village.hunterStaysUntil = state.night + SENT_FOR_STAY;
    emit(ctx, 'act', t('pacing.hunter'), { data: { beat: 'hunterSentFor' } });
    emit(ctx, 'hunterArrives', t('pacing.hunterArrives', { name: vh.name.charAt(0).toUpperCase() + vh.name.slice(1) }), { data: { townie: HUNTER_ID, sentFor: true } });
  }
  if (state.night === b.reckoning) {
    emit(ctx, 'act', t('pacing.reckoning', { s: RECKONING_RUMOUR }), { data: { beat: 'reckoning' } });
  }
}

/** Extra rumour on the night of the reckoning. */
export function reckoningRumour(ctx: Ctx): number {
  const b = beats(ctx.state.nightsToSurvive);
  return b && ctx.state.night === b.reckoning ? RECKONING_RUMOUR : 0;
}
