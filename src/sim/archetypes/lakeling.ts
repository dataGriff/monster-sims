/**
 * The Lake Creature (MM-27), defined entirely as data in
 * `src/sim/residents/lakeling.json` (MM-64): an original lake-dweller who must
 * stay wet, keeps the tub full, and the hall pays for it.
 */
import data from '../residents/lakeling.json' with { type: 'json' };
import { createResident, registerResident } from '../residents.ts';
import type { Monster } from '../types.ts';

export const LAKE_CREATURE = registerResident(data);

const quirk = (template: string) => LAKE_CREATURE.quirks.find((q) => q.template === template)!;
export const DRY_AT = quirk('belowAtDawn')['below'] as number;
export const DRY_COMFORT = quirk('belowAtDawn')['by'] as number;
export const SOAK_HYGIENE = quirk('restoreInBed')['amount'] as number;
export const FLOOD_CHANCE = quirk('chanceAfter')['chance'] as number;
export const FLOOD_COMFORT = quirk('chanceAfter')['by'] as number;
export const FLOOD_SUSPICION = quirk('chanceAfter')['suspicion'] as number;

export function createLakeCreature(): Monster {
  return createResident(LAKE_CREATURE);
}
