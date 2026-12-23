/**
 * Pure views (MM-46): state in, VNode tree out. The client mounts them;
 * tests render them in Node and check names, values and states.
 */
import { BALANCE } from '../sim/balance.ts';
import { CATALOGUE } from '../sim/build.ts';
import type { Forecast } from '../sim/forecast.ts';
import { pendingBeat } from '../sim/arcs.ts';
import { endingTitle, epilogue } from '../sim/endings.ts';
import { pairs, standing, type Standing } from '../sim/bonds.ts';
import { roomExposure } from '../sim/house.ts';
import { TARGET_KIND } from '../sim/targets.ts';
import { createArchetype, PLAYABLE } from '../sim/monsters.ts';
import { getQuirk } from '../sim/quirks.ts';
import { pendingStory, type Story } from '../sim/stories.ts';
import { ACTION_KINDS, type ActionKind, type Archetype, type Event as SimEvent, type GameState, type Monster } from '../sim/types.ts';
import { THRESHOLDS } from '../sim/village.ts';
import { plateFor, romanNumeral } from './art/bestiary.ts';
import { BONE, onAccent } from './art/palette.ts';
import { THEME_LABELS, type ThemeName } from './design/tokens.ts';
import { fragment, h, type VNode } from './kit/h.ts';
import { button, catalogueItem, chip, chips, eyebrow, gauge, lockedPlate, meter, moonIcon, panelTitle, plate, portrait, select, storyCard, tileGroup, toggle, type Tone } from './kit/components.ts';
import { icon } from './kit/icons.ts';
import { accentOf, hudModel, riskHints, type Hud } from './viewmodel.ts';

export interface Draft {
  night: Record<string, ActionKind | null>;
  day: Record<string, ActionKind | null>;
  build: string[];
  choices: Record<string, string>;
  /** Optional targets for tonight's actions (MM-54); '' or absent means let them choose. */
  targets?: Record<string, string>;
}

const STAGE_LABEL: Record<string, string> = { stranger: 'stranger', friend: 'friend', confidant: 'confidant', thrall: 'thrall', turned: 'turned' };

/** The choices a target picker offers for this action, or null if it takes none (MM-54). */
export function targetOptions(state: GameState, kind: ActionKind | null): { value: string; label: string }[] | null {
  const what = kind ? TARGET_KIND[kind] : undefined;
  if (!what) return null;
  const any = { value: '', label: what === 'room' ? 'Anywhere in the house' : what === 'furniture' ? 'Whatever is worst' : 'Whoever is about' };
  if (what === 'townie') {
    return [
      any,
      ...state.village.townies
        .filter((t) => t.relationship !== 'turned')
        .map((t) => ({ value: t.id, label: `${t.name} (${t.job}, ${STAGE_LABEL[t.relationship]}, awareness ${t.awareness}${t.abroad === 'day' ? ', keeps day hours' : ''})` })),
    ];
  }
  if (what === 'furniture') {
    return [any, ...state.house.furniture.filter((f) => f.broken).map((f) => ({ value: f.id, label: `${f.name} (${f.room}, broken)` }))];
  }
  return [any, ...state.house.rooms.map((r) => ({ value: r.id, label: `${r.name} (exposure ${roomExposure(state.house, r.id)})` }))];
}

export const ACTION_LABELS: Record<ActionKind, string> = {
  feed: 'Feed',
  sleep: 'Sleep',
  socialise: 'Socialise',
  coverJob: 'Cover job',
  repair: 'Repair',
  lieLow: 'Lie low',
  gameNight: 'Game night',
};

/** What story would fire if this draft were confirmed: a clone at dusk with the assignments applied. */
export function previewStory(state: GameState, d: Draft): Story | undefined {
  return previewStories(state, d)[0];
}

/** The one-off story and the arc beat (MM-57) that would play at the next dusk. */
export function previewStories(state: GameState, d: Draft): Story[] {
  const clone = structuredClone(state);
  clone.night += 1;
  for (const m of clone.monsters) m.assignedAction = d.night[m.id] ?? null;
  return [pendingStory(clone), pendingBeat(clone)].filter((x): x is Story => x !== undefined);
}

/* ---------- header and settings ---------- */

export interface Keys {
  run: string;
  skip: string;
  focusPlan: string;
}

export interface Settings {
  scale: number;
  keys: Keys;
  grain: boolean;
  motion: boolean;
  theme: ThemeName;
  /** MM-55: show the night forecast while planning. */
  forecast: boolean;
  /** MM-63: shade the stage by exposure. */
  exposure: boolean;
  /** MM-62: the first-night tutorial has been finished or skipped. */
  tutorialSeen: boolean;
}

export interface HeaderCallbacks {
  /** Settings changed; re-apply and re-render. */
  onChange: () => void;
  /** Wait for the next key and assign it to `name`. */
  onRemap: (name: keyof Keys) => void;
  /** MM-62: play the first-night tutorial again. */
  onTutorial?: () => void;
}

export function headerView(meta: string, s: Settings, cb: HeaderCallbacks): VNode {
  const keyRow = (name: keyof Keys, label: string): VNode => {
    const current = s.keys[name] === ' ' ? 'space' : s.keys[name];
    return h(
      'div',
      { class: 'setting' },
      h('span', null, label),
      h('kbd', null, current),
      button({ label: 'remap', ariaLabel: `Remap key for ${label}, currently ${current}`, onClick: () => cb.onRemap(name) }),
    );
  };
  return fragment(
    h('div', { class: 'wordmark' }, h('span', { class: 'wm-1' }, 'Monster'), h('span', { class: 'wm-2' }, 'Manor')),
    h('p', { class: 'meta' }, meta),
    h('a', { class: 'guide-link', href: './styleguide.html' }, 'Style guide'),
    h(
      'details',
      { class: 'settings' },
      h('summary', null, 'Settings'),
      h(
        'div',
        { class: 'settings-panel' },
        h(
          'div',
          { class: 'setting' },
          h('span', null, 'Text size'),
          button({ label: 'A−', ariaLabel: 'Smaller text', onClick: () => ((s.scale = Math.max(0.8, Math.round((s.scale - 0.1) * 10) / 10)), cb.onChange()) }),
          button({ label: 'A+', ariaLabel: 'Larger text', onClick: () => ((s.scale = Math.min(1.8, Math.round((s.scale + 0.1) * 10) / 10)), cb.onChange()) }),
        ),
        select({
          id: 'setting-theme',
          label: 'Theme',
          visibleLabel: true,
          value: s.theme,
          options: Object.entries(THEME_LABELS).map(([value, label]) => ({ value, label })),
          onChange: (v) => ((s.theme = v as ThemeName), cb.onChange()),
        }),
        toggle('setting-grain', 'Film grain and vignette', s.grain, (on) => ((s.grain = on), cb.onChange())),
        toggle('setting-motion', 'Animation', s.motion, (on) => ((s.motion = on), cb.onChange())),
        toggle('setting-forecast', 'Night forecast while planning', s.forecast, (on) => ((s.forecast = on), cb.onChange())),
        toggle('setting-exposure', 'Show room exposure on the stage', s.exposure, (on) => ((s.exposure = on), cb.onChange())),
        keyRow('run', 'Run night'),
        keyRow('skip', 'Skip animation'),
        keyRow('focusPlan', 'Focus plan'),
        cb.onTutorial ? button({ label: 'Play the tutorial again', onClick: cb.onTutorial }) : null,
      ),
    ),
  );
}

/* ---------- HUD ---------- */

const MOOD_WORDS: Record<Hud['mood'], string> = { calm: 'The village sleeps', gossip: 'Gossip', snooping: 'A hunter in town', mob: 'The mob gathers', mobAtDoor: 'At the door' };

function needTone(key: string, v: number): Tone {
  if (key === 'anger') return v >= 60 ? 'alarm' : v >= 30 ? 'warn' : 'calm';
  return v < BALANCE.trouble ? 'alarm' : v < BALANCE.trouble + 15 ? 'warn' : 'calm';
}

export function hudView(state: GameState): VNode {
  const hud = hudModel(state);
  const v = hud.suspicion;
  const tone: Tone = v >= THRESHOLDS.mob ? 'alarm' : v >= THRESHOLDS.snooping ? 'warn' : 'calm';
  const tonight = Math.min(hud.night + (hud.status === 'running' ? 1 : 0), hud.nightsToSurvive);
  const angerTone: Tone = hud.householdAnger >= 80 ? 'alarm' : hud.householdAnger >= 60 ? 'warn' : 'calm';
  return fragment(
    h(
      'div',
      { class: 'hud-head' },
      h('div', null, ...panelTitle(hud.status === 'running' ? 'Tonight' : 'The run is over', `Night ${tonight} of ${hud.nightsToSurvive}`)),
      h('div', { class: 'moon-box', title: `Moon: ${hud.moon}` }, moonIcon(hud.moon, 34), h('span', null, hud.moon === 'full' ? 'full moon' : `full in ${hud.nextFullMoonIn}`)),
    ),
    h(
      'div',
      { class: 'nights', role: 'img', 'aria-label': `Night ${hud.night} of ${hud.nightsToSurvive} survived` },
      Array.from({ length: hud.nightsToSurvive }, (_, i) => {
        const n = i + 1;
        return h('span', { class: `pip${n <= hud.night ? ' done' : ''}${n % 7 === 0 ? ' fullmoon' : ''}`, title: n % 7 === 0 ? `Night ${n}: full moon` : `Night ${n}` });
      }),
    ),
    gauge({
      title: 'Suspicion',
      value: v,
      tone,
      label: `Suspicion ${v} of 100, ${MOOD_WORDS[hud.mood]}`,
      caption: MOOD_WORDS[hud.mood],
      zones: [
        { from: 0, to: 40, className: 'z-calm' },
        { from: 40, to: 70, className: 'z-gossip', mark: 'gossip' },
        { from: 70, to: 90, className: 'z-hunter', mark: 'hunter' },
        { from: 90, to: 100, className: 'z-mob', mark: 'mob' },
      ],
    }),
    h('div', { class: 'gauge anger' }, meter({ label: 'Household anger', value: hud.householdAnger, tone: angerTone, critical: hud.householdAnger >= 60, inverted: true })),
    chips([
      chip(`${hud.coin} coin`, '', icon('coin')),
      chip(hud.lightningRod ? 'Rod standing' : 'Rod down', hud.lightningRod ? '' : 'bad', icon(hud.lightningRod ? 'rod' : 'rodDown')),
      hud.hunterPresent ? chip('Hunter in town', 'warn', icon('hunter')) : null,
      hud.allies.length > 0 ? chip(`${hud.allies.length} ${hud.allies.length === 1 ? 'ally' : 'allies'}`, 'good', icon('allies')) : null,
    ].filter((x): x is VNode => x !== null)),
    hud.monsters.map((m) => {
      const archetype = state.monsters.find((x) => x.id === m.id)?.archetype ?? 'fledgling';
      return h(
        'article',
        { class: 'resident', style: { '--accent': m.accent }, 'data-resident': m.id },
        h('header', null, portrait(archetype, m.accent, 44, 'stage'), h('div', null, h('h3', null, m.name), h('p', { class: 'job' }, m.job))),
        jobLine(state.monsters.find((x) => x.id === m.id)),
        h(
          'div',
          { class: 'needs' },
          m.needs.map((n) => meter({ label: n.key, value: n.value, tone: needTone(n.key, n.value), critical: n.critical, inverted: n.key === 'anger', icon: icon(n.key, 12) })),
        ),
      );
    }),
    householdView(state),
    villageView(state),
  );
}

/* ---------- household (MM-56) ---------- */

const STANDING_WORDS: Record<Standing, string> = { friends: 'friends', rivals: 'rivals', neutral: 'getting along' };

export function householdView(state: GameState): VNode | null {
  const all = pairs(state);
  if (all.length === 0) return null;
  return h(
    'section',
    { class: 'household', 'aria-label': 'Under one roof' },
    eyebrow('Under one roof'),
    h(
      'ul',
      { class: 'bonds' },
      all.map(({ a, b, value }) => {
        const s = standing(value);
        return h(
          'li',
          { class: `bond ${s}`, 'data-pair': `${a.id}|${b.id}` },
          h('span', { class: 'pair' }, `${a.name.replace(/^The /, '')} & ${b.name.replace(/^The /, '')}`),
          h('span', { class: 'standing' }, `${STANDING_WORDS[s]} (${value > 0 ? '+' : ''}${value})`),
        );
      }),
    ),
  );
}

/** MM-63: a resident's standing at work: level, streak towards promotion, and the employer's heat. */
function jobLine(monster: Monster | undefined): VNode | null {
  if (!monster) return null;
  const job = monster.coverJob;
  if (!job.employed) return h('p', { class: 'work bad', 'data-heat': 'sacked' }, 'Sacked: no shifts to be had.');
  const warn = job.heat >= 50;
  return h(
    'p',
    { class: `work${warn ? ' warn' : ''}`, 'data-heat': String(job.heat) },
    `Level ${job.level} · ${job.streak} good shift${job.streak === 1 ? '' : 's'} running · heat ${job.heat}`,
    warn ? h('strong', null, ' · the employer is asking questions') : null,
  );
}

/* ---------- village (MM-63) ---------- */

const STAGE_TONE: Record<string, 'good' | 'warn' | 'bad' | ''> = { stranger: '', friend: 'good', confidant: 'good', thrall: 'good', turned: 'good' };

export function villageView(state: GameState): VNode {
  const v = state.village;
  const names = new Map(v.townies.map((t) => [t.id, t.name]));
  return h(
    'section',
    { class: 'village', 'aria-label': 'The village' },
    ...panelTitle('The village', `${v.townies.filter((t) => t.role === 'villager').length} neighbours${v.hunterPresent ? ', and a hunter at the inn' : ''}`),
    h(
      'ul',
      { class: 'townies' },
      v.townies.map((t) =>
        h(
          'li',
          { class: `townie${t.role === 'hunter' ? ' hunter' : ''}${t.outspoken ? ' outspoken' : ''}`, 'data-townie': t.id },
          h(
            'div',
            { class: 'who' },
            h('strong', null, t.name.replace(/^the /, '')),
            h('span', { class: 'meta' }, `${t.name.replace(/^the /, '') === t.job ? '' : `${t.job} · `}out by ${t.abroad}`),
            h('span', { class: `standing ${STAGE_TONE[t.relationship] ?? ''}` }, t.role === 'hunter' ? 'the hunter' : t.outspoken ? `${t.relationship}, outspoken` : t.relationship),
          ),
          meter({ label: 'aware', ariaLabel: `${t.name}: awareness`, value: t.awareness, tone: t.awareness >= 50 ? 'alarm' : t.awareness >= 25 ? 'warn' : 'calm', critical: t.outspoken }),
          t.neighbours.length > 0 ? h('p', { class: 'fence' }, `Fence: ${t.neighbours.map((n) => (names.get(n) ?? n).replace(/^the /, '')).join(', ')}`) : null,
        ),
      ),
    ),
  );
}

/* ---------- forecast (MM-55) ---------- */

const pctText = (x: number) => `${Math.round(x * 100)}%`;

export function forecastView(f: Forecast, monsters: readonly Monster[]): VNode {
  const range = f.suspicion.low === f.suspicion.high ? `${f.suspicion.likely}` : `${f.suspicion.low}–${f.suspicion.high}`;
  const risks: [string, number][] = [
    ['the mob', f.chance.mob],
    ['the hunter arriving', f.chance.hunter],
    ['a failed shift', f.chance.failedShift],
    ['something broken', f.chance.breakage],
    ['someone moving out', f.chance.moveOut],
    ['losing the manor', f.chance.lost],
  ];
  const named = new Map(monsters.map((m) => [m.id, m.name]));
  const critical = Object.entries(f.critical).map(([id, keys]) => `${named.get(id) ?? id}: ${keys.join(', ')}`);
  return h(
    'aside',
    { class: 'forecast', 'aria-label': 'Forecast', 'aria-live': 'polite' },
    h('h4', null, `Forecast${f.coarse ? ' (rough, on harsh)' : ''}`),
    h('p', { class: 'range' }, `By dawn Suspicion is likely ${f.suspicion.likely}`, h('span', { class: 'spread' }, ` (${range} in ${f.samples} tries)`)),
    h(
      'ul',
      { class: 'risks' },
      risks.filter(([, p]) => p > 0).map(([what, p]) => h('li', { class: p >= 0.5 ? 'bad' : p >= 0.2 ? 'warn' : '' }, `${pctText(p)} ${what}`)),
    ),
    critical.length > 0 ? h('p', { class: 'critical' }, `Going critical: ${critical.join('; ')}`) : null,
    h('p', { class: 'note' }, 'A forecast, not a promise: the night is still a roll of the dice.'),
  );
}

/* ---------- plan ---------- */

export interface PlanCallbacks {
  onChange: () => void;
  onRun: () => void;
  onNewRun: (seed: number) => void;
  /** MM-61: replay the run without its last night. */
  onUndo?: () => void;
}

export interface PlanOptions {
  forecast?: Forecast | null;
  /** MM-58: catalogue items not yet unlocked, with the reason shown. */
  locked?: ReadonlyMap<string, string>;
  /** MM-58: the score panel shown at the curtain. */
  end?: VNode | null;
  /** MM-61: why undo is unavailable, or null when it is. */
  undoBlocked?: string | null;
}

export function planView(state: GameState, draft: Draft, cb: PlanCallbacks, opts: PlanOptions = {}): VNode {
  const ended = state.status !== 'running';
  const rows = ended
    ? []
    : state.monsters.map((m) => {
        const accent = accentOf(m.archetype) ?? BONE;
        const current = draft.night[m.id] ?? null;
        const hints = riskHints(state, m, current);
        return h(
          'fieldset',
          { class: 'assign', style: { '--accent': accent, '--on-accent': onAccent(accent) }, 'data-resident': m.id },
          h('legend', null, portrait(m.archetype, accent, 40, 'stage'), h('span', null, m.name)),
          tileGroup<ActionKind | null>({
            name: `act-${m.id}`,
            label: `${m.name} tonight`,
            value: current,
            options: [{ value: null, label: 'Idle', icon: icon('idle') }, ...ACTION_KINDS.map((k) => ({ value: k, label: ACTION_LABELS[k], icon: icon(k) }))],
            onChange: (k) => ((draft.night[m.id] = k), draft.targets && delete draft.targets[m.id], cb.onChange()),
          }),
          (() => {
            const options = targetOptions(state, current);
            if (!options) return null;
            return h(
              'div',
              { class: 'target' },
              select({
                id: `target-${m.id}`,
                label: `${m.name}: aimed at`,
                value: draft.targets?.[m.id] ?? '',
                options,
                onChange: (v) => (((draft.targets ??= {})[m.id] = v), cb.onChange()),
              }),
            );
          })(),
          m.daylightActive
            ? h(
                'div',
                { class: 'dayslot' },
                select({
                  id: `day-${m.id}`,
                  label: `${m.name} by day`,
                  value: draft.day[m.id] ?? '',
                  options: [{ value: '', label: 'Sleeps by day' }, ...(['coverJob', 'socialise', 'repair'] as const).map((k) => ({ value: k, label: `By day: ${ACTION_LABELS[k]}` }))],
                  onChange: (v) => ((draft.day[m.id] = (v || null) as ActionKind | null), cb.onChange()),
                }),
              )
            : null,
          h('ul', { class: 'hints' }, hints.map((t) => h('li', null, t))),
        );
      });
  const stories = ended ? [] : previewStories(state, draft);
  const ending = ended && state.ending ? state.ending : undefined;
  let seedValue = state.options.seed;
  const left = h(
    'div',
    { class: 'plan-main' },
    ...panelTitle(ended ? 'Curtain' : 'At dusk', ending ? `${endingTitle(ending)}.` : ended ? (state.status === 'won' ? 'The household survived.' : 'The manor has fallen.') : `The plan for night ${state.night + 1}`),
    ending ? h('p', { class: 'epilogue', 'data-ending': ending }, epilogue(ending, state)) : null,
    ended ? (opts.end ?? null) : null,
    rows,
    !ended && opts.forecast ? forecastView(opts.forecast, state.monsters) : null,
    stories.map((story) =>
      storyCard({
        id: story.id,
        title: story.title,
        choices: story.choices.map((c) => ({ id: c.id, label: c.label })),
        value: draft.choices[story.id] ?? story.choices[0]!.id,
        onChange: (c) => ((draft.choices[story.id] = c), cb.onChange()),
      }),
    ),
    h(
      'div',
      { class: 'controls' },
      button({ label: ended ? 'Run over' : 'Run the night', primary: true, disabled: ended, onClick: cb.onRun }),
      cb.onUndo ? button({ label: 'Undo last night', ariaLabel: opts.undoBlocked ? `Undo last night (${opts.undoBlocked})` : 'Undo last night', disabled: state.night === 0 || !!opts.undoBlocked, onClick: cb.onUndo }) : null,
      h('span', { class: 'spacer' }),
      h('label', { class: 'seed', for: 'new-seed' }, 'Seed'),
      h('input', { type: 'number', id: 'new-seed', class: 'seed-input', value: String(state.options.seed), onChange: (ev: Event) => (seedValue = Number((ev.target as HTMLInputElement).value) || 1) }),
      button({ label: 'New run', onClick: () => cb.onNewRun(seedValue) }),
    ),
  );
  const right = h(
    'div',
    { class: 'plan-build' },
    ...panelTitle('Build', `${state.house.coin} coin to spend`),
    h(
      'div',
      { class: 'catalogue' },
      CATALOGUE.map((item) => {
        const owned =
          item.kind === 'defence'
            ? state.house.defences[item.defence!]
            : item.kind === 'lightningRod'
              ? state.house.lightningRod
              : item.kind === 'upgrade'
                ? state.house.upgrades[item.upgrade!]
                : item.kind === 'favour'
                  ? false
                  : state.house.furniture.some((f) => f.id === item.id && !f.broken);
        const lock = opts.locked?.get(item.id);
        return catalogueItem({
          id: item.id,
          name: lock ? `${item.name} (${lock})` : item.name,
          cost: item.cost,
          blurb: item.blurb,
          owned,
          affordable: item.cost <= state.house.coin,
          checked: draft.build.includes(item.id),
          disabled: ended || !!lock,
          onChange: (on) => ((draft.build = on ? [...draft.build, item.id] : draft.build.filter((x) => x !== item.id)), cb.onChange()),
        });
      }),
    ),
  );
  return fragment(left, right);
}

/* ---------- diary ---------- */

export function diaryView(events: readonly SimEvent[], reveal: number, accents: ReadonlyMap<string, string> = new Map()): VNode {
  if (events.length === 0) {
    return fragment(eyebrow('The night diary'), h('p', { class: 'empty' }, 'Nothing has happened yet. Make a plan and run the night.'));
  }
  const items: VNode[] = [];
  let phase = '';
  for (const e of events.slice(0, reveal)) {
    if (e.phase !== phase) {
      phase = e.phase;
      items.push(h('li', { class: 'phase' }, `${phase} · night ${e.night}`));
    }
    const accent = e.monsterId ? accents.get(e.monsterId) : undefined;
    items.push(h('li', { class: `entry kind-${e.kind}`, ...(accent ? { style: { '--accent': accent } } : {}) }, e.text));
  }
  return fragment(eyebrow('The night diary'), h('ol', { class: 'entries' }, items));
}

/* ---------- bestiary ---------- */

export function bestiaryView(met: ReadonlySet<Archetype>, artefacts: readonly string[] = [], lockNotes: ReadonlyMap<Archetype, string> = new Map()): VNode {
  return fragment(
    h('header', { class: 'guide-head' }, eyebrow('A field guide to'), h('h2', null, 'The Household Monsters of the Valley'), h('p', { class: 'guide-count' }, `${met.size} of ${PLAYABLE.length} plates observed`)),
    h(
      'div',
      { class: 'plates' },
      PLAYABLE.map((a, i) => {
        const number = `Plate ${romanNumeral(i + 1)}`;
        const accent = accentOf(a) ?? BONE;
        if (!met.has(a)) return lockedPlate(number, a, accent, lockNotes.get(a));
        const m = createArchetype(a);
        const copy = plateFor(a) ?? { binomial: '', note: '' };
        return plate({
          number,
          accent,
          archetype: a,
          name: m.name,
          binomial: copy.binomial,
          facts: [
            ['Habitat', m.bedroom === 'roof' ? 'the roof' : `the ${m.bedroom}`],
            ['By cover', m.coverJob.title],
            ['By day', m.daylightActive ? 'abroad' : 'asleep'],
            ...(a === 'mummy' ? [['Artefacts', artefacts.length > 0 ? artefacts.join(', ') : 'none in the house yet'] as [string, string]] : []),
          ],
          habits: m.quirks.map((q) => getQuirk(q).description),
          note: copy.note,
        });
      }),
    ),
  );
}
