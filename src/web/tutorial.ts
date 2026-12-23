/**
 * The first-night tutorial (MM-62). A short guided run on a fixed seed: it
 * points at each part of the HUD, explains Suspicion and its thresholds,
 * builds the first plan with the player, waits for the night to run, then
 * reads the diary back. The copy reuses the bestiary's field notes so the
 * tutorial and the field guide cannot drift apart.
 *
 * Steps are plain data, anchored to real controls by CSS selector; main.ts
 * positions the callout beside its target and moves focus to it.
 */
import type { GameOptions, GameState, NightPlan } from '../sim/types.ts';
import { THRESHOLDS } from '../sim/village.ts';
import { PLATES } from './art/bestiary.ts';
import { button, callout } from './kit/components.ts';
import type { VNode } from './kit/h.ts';

export const TUTORIAL_OPTIONS: GameOptions = { seed: 1031, household: ['count', 'wolfman', 'golem'], difficulty: 'standard', nightsToSurvive: 7, stories: false };

/** The plan the tutorial suggests for night 1. */
export const TUTORIAL_PLAN: NightPlan['night'] = { count: 'feed', wolfman: 'coverJob', golem: 'repair' };

export type StepKind = 'info' | 'plan' | 'run' | 'diary';

export interface TutorialStep {
  id: string;
  /** CSS selector of the control the callout points at. */
  target: string;
  title: string;
  body: string;
  kind: StepKind;
}

const note = (a: keyof typeof PLATES) => PLATES[a].note;

/** The night's first few things worth reading, for the diary step. */
export function diaryHighlights(state: GameState, count = 2): string[] {
  const night = state.log.filter((e) => e.night === 1 && e.phase === 'night' && (e.kind === 'action' || e.kind === 'blackout' || e.kind === 'furnitureBroken'));
  return night.slice(0, count).map((e) => e.text);
}

export function tutorialSteps(state: GameState): TutorialStep[] {
  const lines = diaryHighlights(state);
  return [
    {
      id: 'welcome',
      target: '.stage',
      kind: 'info',
      title: 'Welcome to the manor',
      body: 'Three monsters share this house, and the village down the lane must never be quite sure. Each evening you plan the night at dusk; then you watch it play out here, room by room.',
    },
    {
      id: 'nights',
      target: '.hud-head',
      kind: 'info',
      title: 'Seven nights to get through',
      body: 'The pips count the nights you have survived. The moon is full every seventh night, and a full moon changes everything for the Wolf Man.',
    },
    {
      id: 'suspicion',
      target: '.gauge.suspicion',
      kind: 'info',
      title: 'Suspicion',
      body: `What the village thinks of you, out of 100. At ${THRESHOLDS.gossip} they gossip; at ${THRESHOLDS.snooping} a hunter comes snooping; at ${THRESHOLDS.mob} the mob gathers at the gate, and any dawn after that can end the run. Quiet nights let it fall.`,
    },
    {
      id: 'anger',
      target: '.gauge.anger',
      kind: 'info',
      title: 'Household anger',
      body: 'Monsters kept from what they need take it out on each other. Let this climb and they fight, break things and, in the end, pack their bags.',
    },
    {
      id: 'residents',
      target: '.resident[data-resident=count]',
      kind: 'info',
      title: 'The Count',
      body: `Each resident has needs that drain every night; a bar in red is trouble. From the field guide: ${note('count')}`,
    },
    {
      id: 'plan',
      target: '.assign[data-resident=count]',
      kind: 'plan',
      title: 'Make a plan together',
      body: `Everyone gets one thing to do tonight. Let the Count feed, since nothing else fills him. Send the Wolf Man to his carting shift: it earns coin and calms the village, and tonight is not a full moon. The Golem mends things in the workshop; ${note('golem').split('. ')[1]?.toLowerCase() ?? 'expect breakages'}.`,
    },
    {
      id: 'forecast',
      target: '.forecast',
      kind: 'info',
      title: 'The forecast',
      body: 'Before you commit, the night is played fifty times in secret. This is what usually happens to Suspicion, and how likely the worst outcomes are. Change the plan and it updates.',
    },
    {
      id: 'run',
      target: '.plan .controls',
      kind: 'run',
      title: 'Run the night',
      body: 'Press Run the night (or the R key). Space skips the playback if you are in a hurry.',
    },
    {
      id: 'diary',
      target: '.diary',
      kind: 'diary',
      title: 'The night diary',
      body: lines.length > 0 ? `Everything that happened is written here, line by line. Tonight began: “${lines.join('” Then: “')}”` : 'Everything that happened is written here, line by line, in the order it happened.',
    },
    {
      id: 'done',
      target: '.runs',
      kind: 'info',
      title: 'Over to you',
      body: 'Carry on with this household, or choose your own below. Achievements unlock more residents. You can play this tutorial again from Settings.',
    },
  ];
}

/** Run automatically only on a first visit: never seen, no runs, nothing to resume, no link opened. */
export function shouldAutoStart(p: { tutorialSeen: boolean; runsPlayed: number; resumable: boolean; linked: boolean }): boolean {
  return !p.tutorialSeen && p.runsPlayed === 0 && !p.resumable && !p.linked;
}

export interface TutorialCallbacks {
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  onSetPlan: () => void;
}

export function tutorialView(steps: readonly TutorialStep[], index: number, cb: TutorialCallbacks): VNode {
  const step = steps[index]!;
  const last = index === steps.length - 1;
  return callout({
    id: `tutorial-${step.id}`,
    step: index + 1,
    total: steps.length,
    title: step.title,
    body: step.body,
    extra: step.kind === 'plan' ? button({ label: 'Set this plan for me', onClick: cb.onSetPlan }) : null,
    ...(index > 0 && step.kind !== 'diary' ? { onBack: cb.onBack } : {}),
    ...(step.kind === 'run' ? { waiting: 'Run the night to carry on.' } : { onNext: cb.onNext, nextLabel: last ? 'Finish' : 'Next' }),
    onSkip: cb.onSkip,
  });
}
