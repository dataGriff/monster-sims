/**
 * End-of-run score (MM-58): nights survived, final Suspicion, residents
 * kept, allies made and the ending reached, scaled by difficulty.
 */
import { decideEnding, endingTitle, type Ending } from './endings.ts';
import type { Difficulty, GameState } from './types.ts';

export const SCORE = {
  perNight: 100,
  perCalm: 3,
  perResident: 60,
  perLost: -80,
  perAlly: 40,
  ending: {
    survived: 200,
    quiet: 350,
    embraced: 500,
    villageTurned: 450,
    destitute: 100,
    split: 50,
    fell: 0,
    fled: 80,
  } satisfies Record<Ending, number>,
  difficulty: { gentle: 0.8, standard: 1, harsh: 1.35 } satisfies Record<Difficulty, number>,
};

export interface ScoreLine {
  key: 'nights' | 'calm' | 'residents' | 'lost' | 'allies' | 'ending';
  label: string;
  points: number;
}

export interface Score {
  lines: ScoreLine[];
  subtotal: number;
  multiplier: number;
  total: number;
  ending: Ending;
}

export function scoreRun(state: GameState): Score {
  const ending = state.ending ?? decideEnding(state);
  const lost = state.departed.length + state.taken.length;
  const lines: ScoreLine[] = [
    { key: 'nights', label: `${state.night} night${state.night === 1 ? '' : 's'} survived`, points: state.night * SCORE.perNight },
    { key: 'calm', label: `Suspicion ${state.village.suspicion} at the end`, points: Math.max(0, 100 - state.village.suspicion) * SCORE.perCalm },
    { key: 'residents', label: `${state.monsters.length} resident${state.monsters.length === 1 ? '' : 's'} still at home`, points: state.monsters.length * SCORE.perResident },
    { key: 'lost', label: `${lost} lost along the way`, points: lost * SCORE.perLost },
    { key: 'allies', label: `${state.village.allies.length} all${state.village.allies.length === 1 ? 'y' : 'ies'} in the village`, points: state.village.allies.length * SCORE.perAlly },
    { key: 'ending', label: endingTitle(ending), points: SCORE.ending[ending] },
  ];
  const subtotal = lines.reduce((sum, l) => sum + l.points, 0);
  const multiplier = SCORE.difficulty[state.options.difficulty ?? 'standard'];
  return { lines, subtotal, multiplier, total: Math.max(0, Math.round(subtotal * multiplier)), ending };
}

/** One line to remember the run by. */
export function epitaph(state: GameState, score = scoreRun(state)): string {
  const who = state.monsters.length > 0 ? state.monsters.map((m) => m.name.replace(/^The /, '')).join(', ') : 'nobody';
  return `Seed ${state.options.seed}, ${state.options.difficulty ?? 'standard'}: ${endingTitle(score.ending)} after ${state.night} night${state.night === 1 ? '' : 's'} with ${who} at home. ${score.total} points.`;
}
