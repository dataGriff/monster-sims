/**
 * The daily challenge (MM-59): one seed, household and difficulty per
 * calendar day, derived from the date alone, so everyone gets the same run.
 */
import { createRng, nextInt } from './rng.ts';
import type { Archetype, Difficulty, GameOptions } from './types.ts';

const MANOR_POOL: readonly Archetype[] = ['count', 'wolfman', 'golem', 'mummy', 'invisible', 'lakeling', 'phantom', 'bride', 'hunchback'];
const VALLEY_POOL: readonly Archetype[] = ['gwyllgi', 'cwnannwn', 'gwrach', 'count', 'golem'];
const DIFFICULTIES: readonly Difficulty[] = ['gentle', 'standard', 'standard', 'harsh'];

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return h;
}

/** A date as YYYY-MM-DD in UTC. */
export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function dailyOptions(day: string): GameOptions {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('day must be YYYY-MM-DD');
  const rng = createRng(hash(`monster-manor:${day}`));
  const valley = nextInt(rng, 5) === 0;
  const pool = [...(valley ? VALLEY_POOL : MANOR_POOL)];
  const household: Archetype[] = [];
  while (household.length < 3) household.push(pool.splice(nextInt(rng, pool.length), 1)[0]!);
  return {
    seed: 1 + (hash(day) % 999_999),
    nightsToSurvive: 7,
    difficulty: DIFFICULTIES[nextInt(rng, DIFFICULTIES.length)]!,
    setting: valley ? 'valley' : 'manor',
    household,
    stories: true,
  };
}
