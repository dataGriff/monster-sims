/**
 * Views for runs and records (MM-58, MM-59, MM-61): the new-run setup with
 * unlocks, the daily challenge, save slots, the end-of-run score and share
 * link, personal records and achievements, the replay controls and the
 * continue prompt. Pure VNode functions like views.ts.
 */
import { ACHIEVEMENTS, STARTING_RESIDENTS, UNLOCKS, achievementById, unlocked, type Unlock } from '../sim/achievements.ts';
import { endingTitle } from '../sim/endings.ts';
import { createArchetype, PLAYABLE } from '../sim/monsters.ts';
import { OFFERED_RUNS, RUN_LENGTHS } from '../sim/difficulty.ts';
import type { Score } from '../sim/score.ts';
import type { Archetype, Difficulty, GameOptions, GameState, Setting } from '../sim/types.ts';
import { button, chip, chips, eyebrow, panelTitle, select, toggle } from './kit/components.ts';
import { h, type VNode } from './kit/h.ts';
import { personalBests, type Profile, type SlotInfo } from './profile.ts';

export interface Setup {
  household: Archetype[];
  setting: Setting;
  difficulty: Difficulty;
  nights: number;
  seed: number;
}

export interface RunsCallbacks {
  onChange: () => void;
  onStart: () => void;
  onDaily: () => void;
  onSaveSlot: (n: number) => void;
  onLoadSlot: (n: number) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onEverything: (on: boolean) => void;
}

const nameOf = (a: Archetype) => createArchetype(a).name;

function unlockText(u: Unlock): string {
  return u.kind === 'resident' ? nameOf(u.archetype) : u.kind === 'defence' ? `the ${u.defence.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)}` : 'the valley';
}

/** Why something is locked, for its label. */
export function lockedBy(u: Unlock | undefined): string {
  const a = u ? achievementById(u.by) : undefined;
  return a ? `locked: earn “${a.title}”` : 'locked';
}

export function runsView(p: { setup: Setup; profile: Profile; slots: SlotInfo[]; today: string; daily: GameOptions }, cb: RunsCallbacks): VNode {
  const open = unlocked(p.profile.achievements, p.profile.everything);
  const s = p.setup;
  const best = p.profile.dailyBest[p.today];
  return h(
    'div',
    { class: 'runs-inner' },
    h(
      'section',
      { class: 'setup', 'aria-label': 'New run' },
      ...panelTitle('New run', 'Choose the household'),
      h(
        'fieldset',
        { class: 'residents' },
        h('legend', null, `Residents (${s.household.length} chosen)`),
        PLAYABLE.map((a) => {
          const isOpen = open.residents.has(a);
          const id = `setup-${a}`;
          return h(
            'div',
            { class: `setting${isOpen ? '' : ' locked'}` },
            h('input', {
              type: 'checkbox',
              id,
              checked: s.household.includes(a),
              disabled: !isOpen,
              onChange: (ev: Event) => {
                const on = (ev.target as HTMLInputElement).checked;
                s.household = on ? [...s.household, a] : s.household.filter((x) => x !== a);
                cb.onChange();
              },
            }),
            h('label', { for: id }, nameOf(a), isOpen ? null : h('span', { class: 'why' }, ` (${lockedBy(UNLOCKS.find((u) => u.kind === 'resident' && u.archetype === a))})`)),
          );
        }),
      ),
      select({
        id: 'setup-setting',
        label: 'Setting',
        visibleLabel: true,
        value: s.setting,
        options: [{ value: 'manor', label: 'The manor' }, { value: 'valley', label: open.valley ? 'The valley' : `The valley (${lockedBy(UNLOCKS.find((u) => u.kind === 'setting'))})` }],
        onChange: (v) => ((s.setting = v === 'valley' && open.valley ? 'valley' : 'manor'), cb.onChange()),
      }),
      select({
        id: 'setup-difficulty',
        label: 'Difficulty',
        visibleLabel: true,
        value: s.difficulty,
        options: (['gentle', 'standard', 'harsh'] as const).map((d) => ({ value: d, label: d })),
        onChange: (v) => ((s.difficulty = v as Difficulty), cb.onChange()),
      }),
      select({
        id: 'setup-nights',
        label: 'Nights',
        visibleLabel: true,
        value: String(s.nights),
        options: OFFERED_RUNS.map((r) => ({ value: String(RUN_LENGTHS[r]), label: `${RUN_LENGTHS[r]} nights` })),
        onChange: (v) => ((s.nights = Number(v)), cb.onChange()),
      }),
      button({ label: 'Start this run', primary: true, disabled: s.household.length === 0, onClick: cb.onStart }),
      toggle('setup-everything', 'Everything unlocked', p.profile.everything, cb.onEverything),
    ),
    h(
      'section',
      { class: 'daily', 'aria-label': 'Daily challenge' },
      ...panelTitle('Daily challenge', p.today),
      h('p', null, `${(p.daily.household ?? []).map(nameOf).join(', ')} · ${p.daily.setting === 'valley' ? 'the valley' : 'the manor'} · ${p.daily.difficulty} · seed ${p.daily.seed}`),
      h('p', { class: 'best' }, best === undefined ? 'Not played today.' : `Your best today: ${best}`),
      button({ label: 'Play today’s run', onClick: cb.onDaily }),
    ),
    h(
      'section',
      { class: 'slots', 'aria-label': 'Save slots' },
      ...panelTitle('Saves', 'The run saves itself after every night'),
      h(
        'ul',
        null,
        p.slots.map((slot) =>
          h(
            'li',
            { 'data-slot': slot.n },
            h('span', { class: 'slot-label' }, slot.label),
            button({ label: 'Save', ariaLabel: `Save to slot ${slot.n}`, onClick: () => cb.onSaveSlot(slot.n) }),
            button({ label: 'Load', ariaLabel: `Load slot ${slot.n}`, disabled: !slot.save, onClick: () => cb.onLoadSlot(slot.n) }),
          ),
        ),
      ),
      h(
        'div',
        { class: 'controls' },
        button({ label: 'Export save', onClick: cb.onExport }),
        h('input', { type: 'file', id: 'import-save', accept: 'application/json,.json', onChange: (ev: Event) => { const f = (ev.target as HTMLInputElement).files?.[0]; if (f) cb.onImport(f); } }),
        h('label', { class: 'import', for: 'import-save' }, 'Import save'),
      ),
    ),
    recordsView(p.profile),
  );
}

export function recordsView(profile: Profile): VNode {
  const b = personalBests(profile);
  const have = new Set(profile.achievements);
  return h(
    'section',
    { class: 'records', 'aria-label': 'Records' },
    ...panelTitle('Records', b.best ? `Best: ${b.best.score} (${endingTitle(b.best.ending)})` : 'No runs finished yet'),
    chips((['gentle', 'standard', 'harsh'] as const).map((d) => chip(`${d}: ${b.byDifficulty[d] ?? '–'}`))),
    profile.runs.length > 0 ? h('ol', { class: 'history' }, profile.runs.slice(0, 8).map((r) => h('li', null, r.epitaph))) : null,
    eyebrow(`Achievements · ${have.size} of ${ACHIEVEMENTS.length}`),
    h(
      'ul',
      { class: 'achievements' },
      ACHIEVEMENTS.map((a) => {
        const opens = UNLOCKS.filter((u) => u.by === a.id).map(unlockText);
        return h(
          'li',
          { class: have.has(a.id) ? 'earned' : 'locked', 'data-achievement': a.id },
          h('strong', null, a.title),
          h('span', null, ` ${a.description}`),
          opens.length > 0 ? h('span', { class: 'opens' }, ` Unlocks ${opens.join(', ')}.`) : null,
        );
      }),
    ),
  );
}

export function endView(p: { state: GameState; score: Score; fresh: string[]; link: string; epitaph: string }, cb: { onCopy: () => void }): VNode {
  return h(
    'section',
    { class: 'end', 'aria-label': 'Score' },
    h(
      'table',
      { class: 'score' },
      h('caption', null, 'Score'),
      h('tbody', null, p.score.lines.map((l) => h('tr', { 'data-line': l.key }, h('th', { scope: 'row' }, l.label), h('td', null, `${l.points > 0 ? '+' : ''}${l.points}`)))),
      h(
        'tfoot',
        null,
        p.score.multiplier !== 1 ? h('tr', null, h('th', { scope: 'row' }, `${p.state.options.difficulty ?? 'standard'} difficulty`), h('td', null, `×${p.score.multiplier}`)) : null,
        h('tr', { class: 'total' }, h('th', { scope: 'row' }, 'Total'), h('td', null, String(p.score.total))),
      ),
    ),
    h('p', { class: 'epitaph' }, p.epitaph),
    p.fresh.length > 0
      ? h('div', { class: 'fresh' }, eyebrow('New achievements'), chips(p.fresh.map((id) => chip(achievementById(id)?.title ?? id, 'good'))))
      : null,
    h(
      'div',
      { class: 'share' },
      h('label', { for: 'share-link' }, 'Share this run'),
      h('input', { id: 'share-link', type: 'text', readonly: true, value: p.link }),
      button({ label: 'Copy link', onClick: cb.onCopy }),
    ),
  );
}

export function replayView(p: { night: number; total: number; playing: boolean; seed: number }, cb: { onPlay: () => void; onPause: () => void; onStep: () => void; onRestart: () => void; onExit: () => void }): VNode {
  return h(
    'section',
    { class: 'replay', 'aria-label': 'Replay' },
    ...panelTitle('Replay', `Seed ${p.seed} · night ${p.night} of ${p.total}`),
    h('p', null, 'A shared run, played back night by night. Nothing here can be changed.'),
    h(
      'div',
      { class: 'controls' },
      p.playing ? button({ label: 'Pause', primary: true, onClick: cb.onPause }) : button({ label: 'Play', primary: true, disabled: p.night >= p.total, onClick: cb.onPlay }),
      button({ label: 'Step', disabled: p.playing || p.night >= p.total, onClick: cb.onStep }),
      button({ label: 'Restart', onClick: cb.onRestart }),
      h('span', { class: 'spacer' }),
      button({ label: 'Play it yourself', onClick: cb.onExit }),
    ),
  );
}

export function continueView(state: GameState, cb: { onContinue: () => void; onNew: () => void }): VNode {
  return h(
    'section',
    { class: 'continue', 'aria-label': 'Continue' },
    ...panelTitle('Welcome back', `Seed ${state.options.seed}: night ${state.night} of ${state.nightsToSurvive} survived`),
    h('p', null, `${state.monsters.map((m) => m.name).join(', ')} are waiting at dusk. Suspicion stands at ${state.village.suspicion}.`),
    h('div', { class: 'controls' }, button({ label: 'Continue', primary: true, onClick: cb.onContinue }), button({ label: 'New run', onClick: cb.onNew })),
  );
}

export const LAUNCH_SETUP = (): Setup => ({ household: [...STARTING_RESIDENTS], setting: 'manor', difficulty: 'standard', nights: 7, seed: 42 });
