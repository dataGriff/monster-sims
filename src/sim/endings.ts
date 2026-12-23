/**
 * Endings (MM-57). A run ends in one of eight ways; each has a title and an
 * epilogue, named on the end card and in the summary event.
 */
import { t } from './i18n.ts';
import type { GameState } from './types.ts';

export const ENDINGS = ['survived', 'quiet', 'embraced', 'villageTurned', 'destitute', 'split', 'fell', 'fled'] as const;
export type Ending = (typeof ENDINGS)[number];

export const EMBRACED_ALLIES = 3;
export const TURNED_VILLAGE = 3;
export const QUIET_BELOW = 30;

export function decideEnding(state: GameState): Ending {
  if (state.status === 'lost') {
    if (state.monsters.length === 0 && state.departed.length > 0) return 'split';
    const hiding = state.log.some((e) => e.night === state.night && e.kind === 'action' && e.data?.['action'] === 'lieLow');
    return hiding ? 'fled' : 'fell';
  }
  const turned = state.village.townies.filter((x) => x.relationship === 'turned').length;
  if (turned >= TURNED_VILLAGE) return 'villageTurned';
  const allies = state.village.allies.length;
  const vouched = state.arcs['census']?.outcome === 'onTheRoll' || state.arcs['wedding']?.outcome === 'toast';
  if (allies >= EMBRACED_ALLIES || (allies >= EMBRACED_ALLIES - 1 && vouched)) return 'embraced';
  const sacked = state.monsters.filter((m) => !m.coverJob.employed).length;
  if (state.monsters.length > 0 && (sacked === state.monsters.length || (state.house.coin < 5 && sacked * 2 >= state.monsters.length))) return 'destitute';
  if (state.departed.length > 0) return 'split';
  if (state.village.suspicion < QUIET_BELOW) return 'quiet';
  return 'survived';
}

export function endingTitle(e: Ending): string {
  return t(`endings.${e}.title`);
}

export function epilogue(e: Ending, state: GameState): string {
  return t(`endings.${e}.epilogue`, { nights: state.night, gone: state.departed.length });
}
