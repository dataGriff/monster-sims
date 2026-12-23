/**
 * Achievements and unlocks (MM-58). Achievements are checked against a
 * finished run; unlocks name what each achievement opens up in the browser
 * (residents, defences, the valley). The sim itself never locks anything.
 */
import { bond } from './bonds.ts';
import { isFullMoon } from './context.ts';
import type { Archetype, DefenceId, GameState } from './types.ts';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  earned: (s: GameState) => boolean;
}

const won = (s: GameState) => s.status === 'won';
const events = (s: GameState, kind: string) => s.log.filter((e) => e.kind === kind);
const arc = (s: GameState, id: string) => s.arcs[id]?.outcome;

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'firstNight', title: 'Still standing', description: 'Survive a whole run.', earned: won },
  {
    id: 'promotedTwice',
    title: 'Rising in the world',
    description: 'Get one resident promoted twice in a run.',
    earned: (s) => {
      const counts: Record<string, number> = {};
      for (const e of s.log) if (e.kind === 'action' && e.data?.['promoted'] === true && e.monsterId) counts[e.monsterId] = (counts[e.monsterId] ?? 0) + 1;
      return Object.values(counts).some((n) => n >= 2);
    },
  },
  {
    id: 'cleanFullMoon',
    title: 'Nothing broken',
    description: 'Get through a full moon with the Wolf Man at home and no furniture broken that night.',
    earned: (s) => {
      for (let n = 1; n <= s.night; n++) {
        if (!isFullMoon(n)) continue;
        const wolf = s.log.some((e) => e.night === n && e.monsterId === 'wolfman');
        const broke = s.log.some((e) => e.night === n && e.kind === 'furnitureBroken');
        if (wolf && !broke && (s.night > n || won(s))) return true;
      }
      return false;
    },
  },
  { id: 'turnTheHunter', title: 'Converted', description: 'Make an ally of the hunter.', earned: (s) => s.village.townies.some((t) => t.role === 'hunter' && ['confidant', 'thrall', 'turned'].includes(t.relationship)) },
  { id: 'threeAllies', title: 'Friends in the village', description: 'Have three allies at once.', earned: (s) => s.village.allies.length >= 3 },
  {
    id: 'drawbridgeUnneeded',
    title: 'Never needed it',
    description: 'Win with the drawbridge built and the mob never at the door.',
    earned: (s) => won(s) && s.house.defences.drawbridge && events(s, 'mobAtDoor').length === 0 && events(s, 'mobAttack').length === 0,
  },
  { id: 'quiet', title: 'What fuss?', description: 'Reach the ending "A quiet survival".', earned: (s) => s.ending === 'quiet' },
  { id: 'embraced', title: 'One of us', description: 'Reach the ending "Embraced by the village".', earned: (s) => s.ending === 'embraced' },
  { id: 'villageTurned', title: 'A village of our own', description: 'Reach the ending "The village turned".', earned: (s) => s.ending === 'villageTurned' },
  { id: 'fled', title: 'Over the hills', description: 'Reach the ending "Fled in the night".', earned: (s) => s.ending === 'fled' },
  { id: 'adopted', title: 'Waifs and strays', description: 'Give the stray a room.', earned: (s) => arc(s, 'stray') === 'adopted' },
  { id: 'notebookClosed', title: 'Nothing to report', description: 'Send the man with the notebook away satisfied.', earned: (s) => arc(s, 'investigator') === 'satisfied' },
  { id: 'weddingToast', title: 'Toasted', description: 'Stay for the dancing at the wedding without a scandal.', earned: (s) => arc(s, 'wedding') === 'toast' },
  { id: 'onTheRoll', title: 'Perfectly ordinary', description: 'Get the manor on the census roll.', earned: (s) => arc(s, 'census') === 'onTheRoll' },
  {
    id: 'bestFriends',
    title: 'Inseparable',
    description: 'End a run with two residents at +60 or better.',
    earned: (s) => s.monsters.some((a, i) => s.monsters.slice(i + 1).some((b) => bond(s, a.id, b.id) >= 60)),
  },
  { id: 'noFights', title: 'Not a cross word', description: 'Win with three or more residents and no fights.', earned: (s) => won(s) && s.monsters.length >= 3 && events(s, 'fight').length === 0 },
  { id: 'fortnight', title: 'A fortnight of it', description: 'Win a run of 14 nights or more.', earned: (s) => won(s) && s.nightsToSurvive >= 14 },
  { id: 'harsh', title: 'The hard way', description: 'Win on harsh.', earned: (s) => won(s) && s.options.difficulty === 'harsh' },
  { id: 'fullHouse', title: 'Full house', description: 'Win with five or more residents at home.', earned: (s) => won(s) && s.monsters.length >= 5 },
  { id: 'allUpgrades', title: 'Home comforts', description: 'Own every household upgrade.', earned: (s) => Object.values(s.house.upgrades).every(Boolean) },
  { id: 'charity', title: 'Pillar of the parish', description: 'Donate to the church roof.', earned: (s) => s.log.some((e) => e.kind === 'built' && e.data?.['item'] === 'charity') },
];

export function earnedAchievements(state: GameState): string[] {
  return ACHIEVEMENTS.filter((a) => a.earned(state)).map((a) => a.id);
}

export type Unlock =
  | { kind: 'resident'; archetype: Archetype; by: string }
  | { kind: 'defence'; defence: DefenceId; by: string }
  | { kind: 'setting'; setting: 'valley'; by: string };

/** The launch trio is always open; everything else is opened by an achievement. */
export const STARTING_RESIDENTS: readonly Archetype[] = ['count', 'wolfman', 'golem'];

export const UNLOCKS: readonly Unlock[] = [
  { kind: 'resident', archetype: 'mummy', by: 'firstNight' },
  { kind: 'resident', archetype: 'invisible', by: 'promotedTwice' },
  { kind: 'resident', archetype: 'lakeling', by: 'cleanFullMoon' },
  { kind: 'resident', archetype: 'phantom', by: 'weddingToast' },
  { kind: 'resident', archetype: 'bride', by: 'bestFriends' },
  { kind: 'resident', archetype: 'hunchback', by: 'adopted' },
  { kind: 'defence', defence: 'drawbridge', by: 'firstNight' },
  { kind: 'defence', defence: 'decoyCoffins', by: 'notebookClosed' },
  { kind: 'defence', defence: 'fogMachine', by: 'threeAllies' },
  { kind: 'defence', defence: 'organ', by: 'charity' },
  { kind: 'setting', setting: 'valley', by: 'fortnight' },
  { kind: 'resident', archetype: 'gwyllgi', by: 'fortnight' },
  { kind: 'resident', archetype: 'cwnannwn', by: 'fortnight' },
  { kind: 'resident', archetype: 'gwrach', by: 'fortnight' },
];

export interface Unlocked {
  residents: Set<Archetype>;
  defences: Set<DefenceId>;
  valley: boolean;
}

export function unlocked(achievements: Iterable<string>, everything = false): Unlocked {
  const have = new Set(achievements);
  const open = (u: Unlock) => everything || have.has(u.by);
  return {
    residents: new Set([...STARTING_RESIDENTS, ...UNLOCKS.filter((u) => u.kind === 'resident' && open(u)).map((u) => (u as { archetype: Archetype }).archetype)]),
    defences: new Set(UNLOCKS.filter((u) => u.kind === 'defence' && open(u)).map((u) => (u as { defence: DefenceId }).defence)),
    valley: UNLOCKS.some((u) => u.kind === 'setting' && open(u)),
  };
}

export function unlockFor(by: string): Unlock[] {
  return UNLOCKS.filter((u) => u.by === by);
}

export function achievementById(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
