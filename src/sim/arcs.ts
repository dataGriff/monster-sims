/**
 * Story arcs (MM-57): multi-night stories of three beats whose choices set
 * flags that later beats and the ending read. At most two arcs run at once,
 * a beat fires at most every other night per arc, and one arc beat at most
 * fires each dusk, beside any one-off story. Beats present themselves as
 * stories so the plan card, plan JSON (`choices`) and bots all handle them.
 */
import { addSuspicion, adjustNeed, emit, isFullMoon, type Ctx } from './context.ts';
import { dramaRng } from './bonds.ts';
import { roomExposure } from './house.ts';
import { chance } from './rng.ts';
import { t } from './i18n.ts';
import { createArchetype } from './monsters.ts';
import type { Story } from './stories.ts';
import { createHunter } from './townies.ts';
import type { Archetype, GameState, NightPlan } from './types.ts';

export interface ArcState {
  /** Index of the next beat to play. */
  beat: number;
  /** Earliest night the next beat may play. */
  next: number;
  flags: Record<string, number | string>;
  /** Set when the arc is over; names how it ended. */
  outcome?: string;
}

interface ArcChoice {
  id: string;
  /** Apply the branch to the arc and the game; return the diary sentence. */
  apply: (ctx: Ctx, arc: ArcState) => string;
}

interface Arc {
  id: string;
  /** Whether the arc may begin tonight; it then begins with `chance`. */
  starts: (state: GameState) => boolean;
  chance: number;
  beats: ArcChoice[][];
}

export const ARC_GAP = 2;
export const MAX_ACTIVE_ARCS = 2;

const everyone = (ctx: Ctx, key: Parameters<typeof adjustNeed>[2], delta: number) => {
  for (const m of ctx.state.monsters) adjustNeed(ctx, m, key, delta, 'quirk');
};

/** The stray becomes a resident suited to the setting. */
export function strayArchetype(state: GameState): Archetype {
  return state.options.setting === 'valley' ? 'cwnannwn' : 'hunchback';
}

const end = (arc: ArcState, outcome: string, text: string) => ((arc.outcome = outcome), text);

export const ARCS: readonly Arc[] = [
  {
    id: 'stray',
    chance: 0.35,
    starts: (s) => s.night >= 1 && s.monsters.length < 6 && !s.monsters.some((m) => m.archetype === strayArchetype(s)),
    beats: [
      [
        { id: 'feed', apply: (_ctx, arc) => ((arc.flags['fed'] = 1), t('arcs.stray.feed')) },
        { id: 'shoo', apply: (_ctx, arc) => ((arc.flags['fed'] = 0), t('arcs.stray.shoo')) },
      ],
      [
        {
          id: 'letIn',
          apply: (ctx, arc) => {
            everyone(ctx, 'comfort', -5);
            arc.flags['inside'] = 1;
            return t('arcs.stray.letIn');
          },
        },
        {
          id: 'lockOut',
          apply: (ctx, arc) => {
            if (arc.flags['fed'] === 1) {
              addSuspicion(ctx, 4);
              return end(arc, 'gone', t('arcs.stray.howls'));
            }
            return end(arc, 'gone', t('arcs.stray.gone'));
          },
        },
      ],
      [
        {
          id: 'adopt',
          apply: (ctx, arc) => {
            const newcomer = createArchetype(strayArchetype(ctx.state));
            // a stray arrives with a stray's habits: hungry, wary and hard to please
            Object.assign(newcomer.needs, { hunger: 50, social: 50, fun: 50, anger: 25 });
            ctx.state.monsters.push(newcomer);
            emit(ctx, 'joined', t('arcs.stray.joined', { name: newcomer.name }), { monsterId: newcomer.id, data: { archetype: newcomer.archetype } });
            addSuspicion(ctx, 3);
            return end(arc, 'adopted', t('arcs.stray.adopt', { name: newcomer.name }));
          },
        },
        {
          id: 'sendAway',
          apply: (ctx, arc) => {
            addSuspicion(ctx, -2);
            return end(arc, 'sentAway', t('arcs.stray.sendAway'));
          },
        },
      ],
    ],
  },
  {
    id: 'investigator',
    chance: 0.5,
    starts: (s) => s.night >= 2 && s.village.suspicion >= 40,
    beats: [
      [
        {
          id: 'lie',
          apply: (ctx, arc) => {
            arc.flags['lies'] = 1;
            ctx.state.pendingSuspicion -= 3;
            return t('arcs.investigator.lie');
          },
        },
        { id: 'keepAway', apply: (_ctx, arc) => ((arc.flags['lies'] = 0), t('arcs.investigator.keepAway')) },
      ],
      [
        {
          id: 'curtains',
          apply: (ctx, arc) => {
            const rooms = ctx.state.house.rooms.toSorted((a, b) => roomExposure(ctx.state.house, b.id) - roomExposure(ctx.state.house, a.id)).slice(0, 2);
            for (const r of rooms) r.curtained = true;
            arc.flags['careful'] = 1;
            return t('arcs.investigator.curtains', { a: rooms[0]?.name ?? '', b: rooms[1]?.name ?? '' });
          },
        },
        {
          id: 'inviteIn',
          apply: (ctx, arc) => {
            if (arc.flags['lies'] === 1) {
              ctx.state.pendingSuspicion -= 8;
              arc.flags['charmed'] = 1;
              return t('arcs.investigator.charmed');
            }
            addSuspicion(ctx, 6);
            arc.flags['doubts'] = 1;
            return t('arcs.investigator.doubts');
          },
        },
      ],
      [
        {
          id: 'bluff',
          apply: (ctx, arc) => {
            const convinced = arc.flags['charmed'] === 1 || (arc.flags['careful'] === 1 && ctx.state.village.suspicion < 55);
            if (convinced) {
              ctx.state.pendingSuspicion -= 6;
              return end(arc, 'satisfied', t('arcs.investigator.satisfied'));
            }
            addSuspicion(ctx, 10);
            if (!ctx.state.village.townies.some((x) => x.role === 'hunter')) {
              ctx.state.village.townies.push(createHunter(ctx.state.options.setting ?? 'manor'));
              ctx.state.village.hunterPresent = true;
              ctx.state.village.hunterStaysUntil = ctx.state.night + 3;
            }
            return end(arc, 'unconvinced', t('arcs.investigator.unconvinced'));
          },
        },
        {
          id: 'pay',
          apply: (ctx, arc) => {
            if (ctx.state.house.coin >= 15) {
              ctx.state.house.coin -= 15;
              ctx.state.pendingSuspicion -= 8;
              return end(arc, 'bought', t('arcs.investigator.bought'));
            }
            addSuspicion(ctx, 6);
            return end(arc, 'insulted', t('arcs.investigator.insulted'));
          },
        },
      ],
    ],
  },
  {
    id: 'wedding',
    chance: 0.35,
    starts: (s) => s.night >= 2 && s.village.suspicion < 60,
    beats: [
      [
        {
          id: 'accept',
          apply: (_ctx, arc) => {
            arc.flags['going'] = 1;
            return t('arcs.wedding.accept');
          },
        },
        {
          id: 'decline',
          apply: (ctx, arc) => {
            addSuspicion(ctx, 2);
            return end(arc, 'declined', t('arcs.wedding.decline'));
          },
        },
      ],
      [
        { id: 'noGift', apply: (_ctx, arc) => ((arc.flags['gift'] = 0), t('arcs.wedding.noGift')) },
        {
          id: 'gift',
          apply: (ctx, arc) => {
            if (ctx.state.house.coin < 8) return (arc.flags['gift'] = 0), t('arcs.wedding.noCoin');
            ctx.state.house.coin -= 8;
            arc.flags['gift'] = 1;
            return t('arcs.wedding.gift');
          },
        },
      ],
      [
        {
          id: 'leaveEarly',
          apply: (ctx, arc) => {
            ctx.state.pendingSuspicion -= 2;
            return end(arc, 'polite', t('arcs.wedding.leaveEarly'));
          },
        },
        {
          id: 'dance',
          apply: (ctx, arc) => {
            if (isFullMoon(ctx.state.night) && ctx.state.monsters.some((m) => m.archetype === 'wolfman')) {
              addSuspicion(ctx, 12);
              return end(arc, 'scandal', t('arcs.wedding.scandal'));
            }
            everyone(ctx, 'fun', 5);
            everyone(ctx, 'energy', -10);
            ctx.state.pendingSuspicion -= arc.flags['gift'] === 1 ? 5 : 3;
            return end(arc, 'toast', t('arcs.wedding.toast'));
          },
        },
      ],
    ],
  },
  {
    id: 'census',
    chance: 0.35,
    starts: (s) => s.night >= 3,
    beats: [
      [
        { id: 'hide', apply: (_ctx, arc) => ((arc.flags['plan'] = 'hide'), t('arcs.census.hide')) },
        {
          id: 'forge',
          apply: (ctx, arc) => {
            if (ctx.state.house.coin < 10) return (arc.flags['plan'] = 'none'), t('arcs.census.noForger');
            ctx.state.house.coin -= 10;
            arc.flags['plan'] = 'forged';
            return t('arcs.census.forge');
          },
        },
      ],
      [
        {
          id: 'answerDoor',
          apply: (ctx, arc) => {
            const plan = arc.flags['plan'];
            if (plan === 'forged') {
              ctx.state.pendingSuspicion -= 3;
              arc.flags['counted'] = 'clean';
              return t('arcs.census.clean');
            }
            if (plan === 'hide') {
              // anyone the plan sends out tonight is seen leaving a house that is meant to be empty
              const out = ctx.state.monsters.filter((m) => m.assignedAction === 'socialise' || m.assignedAction === 'feed' || m.assignedAction === 'coverJob');
              if (out.length > 0) addSuspicion(ctx, 2 * out.length);
              arc.flags['counted'] = 'hidden';
              return out.length > 0 ? t('arcs.census.hiddenSeen', { n: out.length * 2 }) : t('arcs.census.hidden');
            }
            addSuspicion(ctx, 8);
            arc.flags['counted'] = 'odd';
            return t('arcs.census.odd');
          },
        },
        {
          id: 'pretendAway',
          apply: (ctx, arc) => {
            addSuspicion(ctx, 3);
            arc.flags['counted'] = 'missing';
            return t('arcs.census.away');
          },
        },
      ],
      [
        {
          id: 'file',
          apply: (ctx, arc) => {
            const counted = arc.flags['counted'];
            if (counted === 'clean') {
              ctx.state.pendingSuspicion -= 3;
              return end(arc, 'onTheRoll', t('arcs.census.onTheRoll'));
            }
            if (counted === 'hidden') return end(arc, 'emptyHouse', t('arcs.census.emptyHouse'));
            addSuspicion(ctx, 4);
            return end(arc, 'query', t('arcs.census.query'));
          },
        },
      ],
    ],
  },
];

export const arcById = (id: string) => ARCS.find((a) => a.id === id);

function active(state: GameState): string[] {
  return Object.entries(state.arcs).filter(([, a]) => !a.outcome).map(([id]) => id);
}

/** The arc whose beat would play at this dusk, if any, without playing it. */
function due(state: GameState): { arc: Arc; at: number } | undefined {
  if (!state.options.stories) return undefined;
  const running = active(state);
  for (const id of running) {
    const s = state.arcs[id]!;
    if (s.next <= state.night) return { arc: arcById(id)!, at: s.beat };
  }
  if (running.length >= MAX_ACTIVE_ARCS) return undefined;
  const fresh = ARCS.find((a, i) => !state.arcs[a.id] && a.starts(state) && chance(dramaRng(state, 10 + i), a.chance));
  return fresh ? { arc: fresh, at: 0 } : undefined;
}

export function beatId(arc: string, beat: number): string {
  return `${arc}.${beat + 1}`;
}

/** The arc beat due at this dusk, as a story the plan card can show. */
export function pendingBeat(state: GameState): Story | undefined {
  const d = due(state);
  if (!d) return undefined;
  const id = beatId(d.arc.id, d.at);
  return {
    id,
    title: t(`arcs.${d.arc.id}.title`, { n: d.at + 1, of: d.arc.beats.length }),
    when: () => true,
    choices: d.arc.beats[d.at]!.map((c) => ({ id: c.id, label: t(`arcs.${d.arc.id}.${c.id}.label`), apply: () => '' })),
  };
}

/** Dusk: play the due beat, with the plan's choice or the first branch. */
export function maybeBeat(ctx: Ctx, plan: NightPlan): void {
  const { state } = ctx;
  const d = due(state);
  if (!d) return;
  const arcState = (state.arcs[d.arc.id] ??= { beat: 0, next: state.night, flags: {} });
  const id = beatId(d.arc.id, d.at);
  const options = d.arc.beats[d.at]!;
  const choice = options.find((c) => c.id === plan.choices?.[id]) ?? options[0]!;
  const text = choice.apply(ctx, arcState);
  arcState.beat += 1;
  arcState.next = state.night + ARC_GAP;
  if (!arcState.outcome && arcState.beat >= d.arc.beats.length) arcState.outcome = 'done';
  emit(ctx, 'arc', `${t(`arcs.${d.arc.id}.title`, { n: d.at + 1, of: d.arc.beats.length })}: ${text}`, {
    data: { arc: d.arc.id, beat: d.at + 1, choice: choice.id, options: options.map((c) => c.id).join(','), ...(arcState.outcome ? { outcome: arcState.outcome } : {}) },
  });
}

/** Begin an arc at the next dusk regardless of its start rule (tests, tools, scenarios). */
export function startArc(state: GameState, id: string): void {
  state.arcs[id] = { beat: 0, next: state.night + 1, flags: {} };
}
