/** Web client entry: wires the sim to the stage, HUD, plan, diary and bestiary. */
import { UNLOCKS, unlocked } from '../sim/achievements.ts';
import { CATALOGUE } from '../sim/build.ts';
import { dailyOptions, dayKey } from '../sim/daily.ts';
import { OFFERED_RUNS, RUN_LENGTHS } from '../sim/difficulty.ts';
import { endingTitle } from '../sim/endings.ts';
import { loadGame, parseSave, saveGame, withoutLastNight, type SaveFile } from '../sim/save.ts';
import { epitaph, scoreRun } from '../sim/score.ts';
import { decodeRun, encodeRun } from '../sim/share.ts';
import { forecast } from '../sim/forecast.ts';
import { mostExposedRoom, roomExposure } from '../sim/house.ts';
import { setLocale, type Locale } from '../sim/i18n.ts';
import { createGame, runNight } from '../sim/loop.ts';
import { PLAYABLE, VALLEY_HOUSEHOLD } from '../sim/monsters.ts';
import type { Archetype, Difficulty, Event, GameOptions, GameState, Monster, NightPlan, Setting } from '../sim/types.ts';
import { mount } from './kit/h.ts';
import { autosave, clearAutosave, loadProfile, readSave, recordRun, resumable, saveProfile, saveToSlot, slots, KEYS, type Profile, type Store } from './profile.ts';
import { continueView, endView, lockedBy, replayView, runsView, type Setup } from './runs.ts';
import { paintNoise, type Card } from './art/post.ts';
import { MOTION, defaultTheme, motion } from './design/tokens.ts';
import { STAGE_H, STAGE_W, drawScene, hitTest, type HitBox, type Scene } from './render.ts';
import {
  buildLayout,
  draftToPlan,
  emptyDraft,
  loadMet,
  loadSettings,
  renderBestiary,
  renderHeader,
  renderHud,
  renderPlan,
  renderTicker,
  saveSettings,
  type Draft,
  type Settings,
} from './ui.ts';
import { accentFor, daylight, moonPhase, spriteStates, type Sprite } from './viewmodel.ts';
import { TUTORIAL_OPTIONS, TUTORIAL_PLAN, shouldAutoStart, tutorialSteps, tutorialView } from './tutorial.ts';
import { choreograph, frameAt, keyframes, stageStart, stagedScene, type Beat, type Keyframe } from './choreo.ts';

type Phase = 'dusk' | 'night' | 'day';

const NOISE = 128;

/** localStorage when it works, otherwise a map that lasts the session. */
function safeStore(): Store {
  try {
    const probe = '__mm_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  }
}

function optionsFromUrl(): Parameters<typeof createGame>[0] {
  const q = new URLSearchParams(location.search);
  const seed = Number(q.get('seed') ?? 42) || 42;
  const setting = (q.get('setting') === 'valley' ? 'valley' : 'manor') as Setting;
  const householdParam = q.get('household');
  const household = householdParam
    ? householdParam.split(',').filter((a): a is Archetype => (PLAYABLE as readonly string[]).includes(a))
    : setting === 'valley'
      ? [...VALLEY_HOUSEHOLD]
      : undefined;
  const difficulty = q.get('difficulty') as Difficulty | null;
  const nights = Number(q.get('nights') ?? 7) || 7;
  const lang = (q.get('lang') === 'cy' ? 'cy' : 'en') as Locale;
  setLocale(lang);
  return {
    seed,
    nightsToSurvive: nights,
    setting,
    stories: q.get('stories') !== 'off',
    ...(household && household.length > 0 ? { household } : {}),
    ...(difficulty && ['gentle', 'standard', 'harsh'].includes(difficulty) ? { difficulty } : {}),
    ...(q.get('sandbox') === '1' ? { sandbox: true } : {}),
  };
}

interface CardState extends Omit<Card, 'alpha'> {
  start: number;
  /** Frames to hold; Infinity holds until replaced. */
  hold: number;
}

class App {
  state: GameState;
  draft: Draft;
  phase: Phase = 'dusk';
  frame = 0;
  shown: Event[] = [];
  reveal = 0;
  /** MM-60: the night being acted out on stage while the diary reveals it. */
  choreo: { beats: Beat[]; frames: Keyframe[]; cast: Map<string, Monster>; started: number } | null = null;
  timer: number | null = null;
  settings: Settings;
  met = loadMet();
  light = daylight('dusk');
  card: CardState | null = null;
  hits: HitBox[] = [];
  noise: HTMLCanvasElement | undefined;
  keyart: boolean;
  layout;
  store: Store = safeStore();
  profile: Profile;
  setup: Setup;
  /** A resumable autosave waiting for Continue or New run (MM-61). */
  pending: GameState | null = null;
  /** Playing back a shared run (MM-59). */
  replay: { save: SaveFile; playing: boolean } | null = null;
  /** Score, new achievements and share link once the run is over (MM-58). */
  endInfo: { score: ReturnType<typeof scoreRun>; fresh: string[]; link: string; epitaph: string } | null = null;
  /** The day of the daily challenge being played, if it is one. */
  daily: string | undefined;
  /** On harsh, the night an undo was last used (one per night). */
  undoNight = -1;
  /** MM-62: the step of the first-night tutorial on screen, if one is running. */
  tutorial: { index: number } | null = null;
  tutorialLayer: HTMLElement = document.createElement('div');

  constructor(root: HTMLElement) {
    this.keyart = new URLSearchParams(location.search).get('keyart') === '1';
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const moreContrast = window.matchMedia?.('(prefers-contrast: more)').matches ?? false;
    this.settings = loadSettings(reduced, defaultTheme(moreContrast));
    this.layout = buildLayout(root);
    this.profile = loadProfile(this.store);
    const initial = optionsFromUrl();
    this.setup = { household: initial.household ?? ['count', 'wolfman', 'golem'], setting: initial.setting ?? 'manor', difficulty: initial.difficulty ?? 'standard', nights: OFFERED_RUNS.some((r) => RUN_LENGTHS[r] === initial.nightsToSurvive) ? initial.nightsToSurvive! : 7, seed: initial.seed };
    this.state = createGame(initial);
    this.draft = emptyDraft(this.state);
    if (location.hash.startsWith('#run=')) {
      this.openLink();
    } else if (!new URLSearchParams(location.search).has('seed') && !this.keyart) {
      this.pending = resumable(this.store)?.state ?? null;
    }
    this.noise = this.makeNoise();
    this.tutorialLayer.className = 'tutorial-layer';
    document.body.append(this.tutorialLayer);
    const autoTutorial =
      !this.keyart && !new URLSearchParams(location.search).has('seed') && shouldAutoStart({ tutorialSeen: this.settings.tutorialSeen, runsPlayed: this.profile.runs.length, resumable: this.pending !== null, linked: this.replay !== null });
    this.applySettings();
    if (autoTutorial) this.startTutorial();
    this.renderAll();
    window.addEventListener('resize', () => this.placeTutorial());
    this.showCard({ title: 'Monster Manor', subtitle: 'a household of monsters · a village that watches' }, this.keyart ? Infinity : MOTION.titleHold);
    if (this.keyart) document.body.classList.add('keyart');
    window.addEventListener('keydown', (ev) => this.onKey(ev));
    window.addEventListener('hashchange', () => location.hash.startsWith('#run=') && this.openLink());
    this.layout.canvas.addEventListener('pointermove', (ev) => this.onHover(ev));
    this.layout.canvas.addEventListener('pointerleave', () => {
      this.layout.tooltip.hidden = true;
    });
    new ResizeObserver(() => this.resize()).observe(this.layout.stage);
    this.resize();
    const loop = () => {
      this.frame += 1;
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  makeNoise(): HTMLCanvasElement | undefined {
    const n = document.createElement('canvas');
    n.width = NOISE;
    n.height = NOISE;
    const c = n.getContext('2d');
    if (!c) return undefined;
    paintNoise(c, NOISE, 9);
    return n;
  }

  resize(): void {
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const width = this.keyart ? 1920 : Math.max(320, this.layout.stage.clientWidth);
    const scale = this.keyart ? 1 : dpr;
    this.layout.canvas.width = Math.round(width * scale);
    this.layout.canvas.height = Math.round((width * scale * STAGE_H) / STAGE_W);
  }

  applySettings(): void {
    document.documentElement.style.fontSize = `${16 * this.settings.scale}px`;
    document.documentElement.classList.toggle('reduce-motion', !this.settings.motion);
    document.documentElement.dataset['theme'] = this.settings.theme;
    saveSettings(this.settings);
  }

  accents(): Map<string, string> {
    return new Map(this.state.monsters.map((m) => [m.id, accentFor(m)]));
  }

  renderAll(): void {
    const { header, hud, plan } = this.layout;
    const s = this.state;
    const where = s.options.setting === 'valley' ? 'the valley' : 'the manor';
    renderHeader(header, `seed ${s.options.seed} · ${where} · ${s.options.difficulty ?? 'standard'}`, this.settings, {
      onChange: () => {
        this.applySettings();
        this.renderAll();
      },
      onTutorial: () => this.startTutorial(),
      onRemap: (name) => {
        const handler = (ev: KeyboardEvent) => {
          ev.preventDefault();
          this.settings.keys[name] = ev.key.toLowerCase();
          window.removeEventListener('keydown', handler, true);
          this.applySettings();
          this.renderAll();
        };
        window.addEventListener('keydown', handler, true);
        const kbd = header.querySelectorAll('kbd');
        const index = ['run', 'skip', 'focusPlan'].indexOf(name);
        if (kbd[index]) kbd[index].textContent = 'press a key…';
      },
    });
    renderHud(hud, s);
    if (this.pending) {
      const waiting = this.pending;
      mount(plan, continueView(waiting, { onContinue: () => this.resume(waiting), onNew: () => ((this.pending = null), clearAutosave(this.store), this.renderAll()) }));
    } else if (this.replay) {
      const r = this.replay;
      mount(
        plan,
        replayView(
          { night: s.night, total: r.save.plans.length, playing: r.playing, seed: s.options.seed },
          {
            onPlay: () => ((r.playing = true), this.replayStep()),
            onPause: () => ((r.playing = false), this.renderAll()),
            onStep: () => this.replayStep(),
            onRestart: () => this.startReplay(r.save),
            onExit: () => this.exitReplay(),
          },
        ),
      );
    } else {
      const showForecast = this.settings.forecast && s.status === 'running' && this.phase === 'dusk' && this.timer === null;
      const open = unlocked(this.profile.achievements, this.profile.everything);
      const locked = new Map<string, string>();
      for (const item of CATALOGUE) {
        if (item.kind === 'defence' && !open.defences.has(item.defence!)) locked.set(item.id, lockedBy(UNLOCKS.find((u) => u.kind === 'defence' && u.defence === item.defence)));
      }
      const e = this.endInfo;
      renderPlan(
        plan,
        s,
        this.draft,
        {
          onChange: () => this.renderAll(),
          onRun: () => this.runNight(),
          onNewRun: (seed) => this.newRun(seed),
          onUndo: () => this.undo(),
        },
        {
          forecast: showForecast ? forecast(s, draftToPlan(this.draft)) : null,
          locked,
          end: e ? endView({ state: s, score: e.score, fresh: e.fresh, link: e.link, epitaph: e.epitaph }, { onCopy: () => void navigator.clipboard?.writeText(e.link) }) : null,
          undoBlocked: this.undoBlocked(),
        },
      );
    }
    renderTicker(this.layout.ticker, this.shown, this.reveal, this.accents());
    const today = dayKey(new Date());
    mount(
      this.layout.runs,
      runsView(
        { setup: this.setup, profile: this.profile, slots: slots(this.store), today, daily: dailyOptions(today) },
        {
          onChange: () => this.renderAll(),
          onStart: () => this.startRun({ seed: Math.floor(Math.random() * 999_999) + 1, household: this.setup.household, setting: this.setup.setting, difficulty: this.setup.difficulty, nightsToSurvive: this.setup.nights, stories: true }),
          onDaily: () => this.startRun(dailyOptions(today), today),
          onSaveSlot: (n) => (saveToSlot(this.store, n, this.state, `Slot ${n}`, new Date().toISOString()), this.renderAll()),
          onLoadSlot: (n) => {
            const save = readSave(this.store, KEYS.slot(n));
            if (save) this.loadSave(save);
          },
          onExport: () => this.exportSave(),
          onImport: (file) => void file.text().then((text) => this.loadSave(parseSave(JSON.parse(text)))),
          onEverything: (on) => ((this.profile.everything = on), saveProfile(this.store, this.profile), this.renderAll()),
        },
      ),
    );
    const open = unlocked(this.profile.achievements, this.profile.everything);
    const notes = new Map<Archetype, string>();
    for (const u of UNLOCKS) if (u.kind === 'resident' && !open.residents.has(u.archetype)) notes.set(u.archetype, lockedBy(u));
    renderBestiary(this.layout.bestiary, s, this.met, notes);
    this.renderTutorial();
  }

  showCard(card: Omit<CardState, 'start' | 'hold'>, hold: number): void {
    this.card = { ...card, start: this.frame, hold };
  }

  cardAlpha(): Card | undefined {
    if (!this.card) return undefined;
    const age = this.frame - this.card.start;
    const fade = motion('cardFade', this.settings.motion);
    if (age > this.card.hold + fade) {
      this.card = null;
      return undefined;
    }
    const alpha = Math.min(1, age / fade, (this.card.hold + fade - age) / fade);
    return this.card.subtitle !== undefined
      ? { title: this.card.title, subtitle: this.card.subtitle, alpha }
      : { title: this.card.title, alpha };
  }

  newRun(seed: number): void {
    const url = new URL(location.href);
    url.searchParams.set('seed', String(seed));
    history.replaceState(null, '', url);
    this.begin(createGame({ ...optionsFromUrl(), seed }));
    this.showCard({ title: 'Monster Manor', subtitle: `a new household · seed ${seed}` }, MOTION.newRunHold);
  }

  /** Swap in a run and reset everything that belonged to the last one. */
  begin(state: GameState, daily?: string): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.state = state;
    this.draft = emptyDraft(state);
    this.phase = state.status === 'running' ? 'dusk' : 'night';
    this.shown = [];
    this.reveal = 0;
    this.endInfo = null;
    this.daily = daily;
    this.undoNight = -1;
    this.pending = null;
    this.renderAll();
  }

  /** MM-58/59: a run from the setup panel or the daily challenge, reflected in the URL. */
  startRun(options: GameOptions, daily?: string): void {
    const url = new URL(location.href);
    url.hash = '';
    url.searchParams.set('seed', String(options.seed));
    url.searchParams.set('setting', options.setting ?? 'manor');
    url.searchParams.set('difficulty', options.difficulty ?? 'standard');
    url.searchParams.set('nights', String(options.nightsToSurvive ?? 7));
    if (options.household) url.searchParams.set('household', options.household.join(','));
    history.replaceState(null, '', url);
    this.replay = null;
    clearAutosave(this.store);
    this.begin(createGame(options), daily);
    this.showCard({ title: daily ? 'Daily challenge' : 'Monster Manor', subtitle: daily ?? `a new household · seed ${options.seed}` }, MOTION.newRunHold);
  }

  resume(state: GameState): void {
    this.begin(state);
    this.showCard({ title: `Night ${state.night + 1}`, subtitle: 'welcome back' }, MOTION.newRunHold);
  }

  loadSave(save: SaveFile): void {
    this.replay = null;
    this.begin(loadGame(save));
    autosave(this.store, this.state, new Date().toISOString());
  }

  exportSave(): void {
    const blob = new Blob([JSON.stringify(saveGame(this.state, { name: `Seed ${this.state.options.seed}`, savedAt: new Date().toISOString() }), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `monster-manor-seed-${this.state.options.seed}-night-${this.state.night}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /** MM-61: why undo is not available, or null. */
  undoBlocked(): string | null {
    if (this.timer !== null) return 'the night is still playing';
    if (this.state.options.difficulty === 'harsh' && this.undoNight === this.state.night) return 'one undo a night on harsh';
    return null;
  }

  undo(): void {
    if (this.state.night === 0 || this.undoBlocked()) return;
    const back = loadGame(withoutLastNight(saveGame(this.state)));
    const daily = this.daily;
    this.begin(back, daily);
    this.undoNight = back.night;
    autosave(this.store, back, new Date().toISOString());
    this.showCard({ title: `Night ${back.night + 1}`, subtitle: 'the last night is undone' }, MOTION.newRunHold);
  }

  /* ---------- MM-62: the first-night tutorial ---------- */

  startTutorial(): void {
    this.replay = null;
    this.startRun({ ...TUTORIAL_OPTIONS });
    this.tutorial = { index: 0 };
    this.renderAll();
    this.focusTutorial();
  }

  endTutorial(): void {
    this.tutorial = null;
    this.settings.tutorialSeen = true;
    this.applySettings();
    for (const el of document.querySelectorAll('.tutorial-target')) el.classList.remove('tutorial-target');
    this.tutorialLayer.replaceChildren();
    this.renderAll();
  }

  tutorialGo(delta: number): void {
    if (!this.tutorial) return;
    const steps = tutorialSteps(this.state);
    const next = this.tutorial.index + delta;
    if (next >= steps.length) return this.endTutorial();
    this.tutorial.index = Math.max(0, next);
    this.renderAll();
    this.focusTutorial();
  }

  renderTutorial(): void {
    const tut = this.tutorial;
    if (!tut) return;
    const steps = tutorialSteps(this.state);
    mount(
      this.tutorialLayer,
      tutorialView(steps, tut.index, {
        onBack: () => this.tutorialGo(-1),
        onNext: () => this.tutorialGo(1),
        onSkip: () => this.endTutorial(),
        onSetPlan: () => {
          Object.assign(this.draft.night, TUTORIAL_PLAN);
          this.renderAll();
        },
      }),
    );
    this.placeTutorial();
  }

  /** Put the callout beside its target and mark the target. */
  placeTutorial(): void {
    const tut = this.tutorial;
    const box = this.tutorialLayer.firstElementChild as HTMLElement | null;
    if (!tut || !box) return;
    const step = tutorialSteps(this.state)[tut.index]!;
    const target = document.querySelector<HTMLElement>(step.target) ?? this.layout.plan;
    for (const el of document.querySelectorAll('.tutorial-target')) if (el !== target) el.classList.remove('tutorial-target');
    target.classList.add('tutorial-target');
    const r = target.getBoundingClientRect();
    const w = Math.min(360, window.innerWidth - 24);
    const roomRight = window.innerWidth - r.right > w + 24;
    const left = roomRight ? r.right + 12 : Math.max(12, Math.min(window.innerWidth - w - 12, r.left));
    const top = roomRight ? r.top : r.bottom + 12;
    this.tutorialLayer.style.width = `${w}px`;
    this.tutorialLayer.style.left = `${left + window.scrollX}px`;
    this.tutorialLayer.style.top = `${top + window.scrollY}px`;
  }

  focusTutorial(): void {
    const tut = this.tutorial;
    if (!tut) return;
    const step = tutorialSteps(this.state)[tut.index]!;
    document.querySelector<HTMLElement>(step.target)?.scrollIntoView({ block: 'center', behavior: this.settings.motion ? 'smooth' : 'auto' });
    window.setTimeout(() => {
      this.placeTutorial();
      this.tutorialLayer.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    }, this.settings.motion ? 350 : 0);
  }

  /** MM-59: open the run in the URL fragment as a replay; a bad link is dropped. */
  openLink(): void {
    try {
      this.startReplay(decodeRun(decodeURIComponent(location.hash.slice(5))));
    } catch {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  /** MM-59: play a shared run back, night by night. */
  startReplay(save: SaveFile): void {
    this.replay = { save, playing: false };
    this.begin(createGame(save.options));
  }

  replayStep(): void {
    const r = this.replay;
    if (!r || this.timer !== null) return;
    const plan = r.save.plans[this.state.night];
    if (!plan || this.state.status !== 'running') {
      r.playing = false;
      this.renderAll();
      return;
    }
    this.runNight(plan);
  }

  exitReplay(): void {
    const options = this.state.options;
    this.replay = null;
    this.startRun({ ...options });
  }

  runNight(planned?: NightPlan): void {
    if (this.state.status !== 'running' || this.timer !== null || this.pending) return;
    if (this.replay && !planned) return;
    const n = this.state.night + 1;
    const moon = moonPhase(n);
    this.showCard({ title: `Night ${n}`, subtitle: moon === 'full' ? 'the moon is full' : `the moon is ${moon}` }, MOTION.nightHold);
    const start = stageStart(this.state);
    const events = runNight(this.state, planned ?? draftToPlan(this.draft));
    const beats = choreograph(start, events, this.state, this.settings.motion);
    const cast = new Map<string, Monster>([...start.monsters, ...this.state.monsters].map((m) => [m.id, m]));
    this.choreo = { beats, frames: keyframes(start, beats), cast, started: performance.now() };
    this.shown = [...events];
    this.reveal = 0;
    this.phase = 'night';
    const step = () => {
      if (this.reveal >= this.shown.length) {
        this.timer = null;
        this.finishNight();
        return;
      }
      this.reveal += 1;
      if (this.choreo) this.choreo.started = performance.now();
      const e = this.shown[this.reveal - 1];
      if (e) {
        this.phase = e.phase === 'day' ? 'day' : e.phase === 'dusk' ? 'dusk' : 'night';
        this.layout.caption.textContent = e.text;
      }
      renderTicker(this.layout.ticker, this.shown, this.reveal, this.accents());
      this.timer = window.setTimeout(step, beats[this.reveal - 1]?.duration ?? motion('revealStep', this.settings.motion));
    };
    this.timer = window.setTimeout(step, motion('revealDelay', this.settings.motion));
  }

  skip(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.reveal = this.shown.length;
    this.finishNight();
  }

  finishNight(): void {
    this.choreo = null;
    this.phase = this.state.status === 'running' ? 'dusk' : this.state.status === 'won' ? 'day' : 'night';
    this.draft.build = [];
    this.draft.choices = {};
    this.draft.targets = {};
    for (const m of this.state.monsters) if (!(m.id in this.draft.night)) this.draft.night[m.id] = 'lieLow';
    const now = new Date().toISOString();
    if (this.state.status !== 'running') {
      const title = this.state.ending ? endingTitle(this.state.ending) : this.state.status === 'won' ? 'The Household Survived' : 'The Manor Has Fallen';
      const score = scoreRun(this.state);
      this.showCard({ title, subtitle: `${this.state.night} nights · ${score.total} points` }, Infinity);
      if (!this.replay) {
        clearAutosave(this.store);
        const { fresh, profile } = recordRun(this.store, this.state, now, this.daily);
        this.profile = profile;
        const link = `${location.origin}${location.pathname}#run=${encodeURIComponent(encodeRun(saveGame(this.state)))}`;
        this.endInfo = { score, fresh, link, epitaph: epitaph(this.state, score) };
      }
    } else if (!this.replay) {
      autosave(this.store, this.state, now);
    }
    this.renderAll();
    if (this.tutorial) {
      // the tutorial waits on the night: once it has run, read the diary
      const runAt = tutorialSteps(this.state).findIndex((x) => x.kind === 'run');
      if (this.tutorial.index <= runAt) this.tutorialGo(runAt + 1 - this.tutorial.index);
    }
    if (this.replay?.playing) this.timer = window.setTimeout(() => ((this.timer = null), this.replayStep()), motion('revealDelay', this.settings.motion) * 4);
  }

  onKey(ev: KeyboardEvent): void {
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
      if (!(target instanceof HTMLInputElement && target.type === 'radio')) return;
    }
    const k = ev.key.toLowerCase();
    if (k === 'escape' && this.tutorial) {
      ev.preventDefault();
      this.endTutorial();
    } else if (k === this.settings.keys.run) {
      ev.preventDefault();
      this.runNight();
    } else if (k === this.settings.keys.skip) {
      ev.preventDefault();
      this.skip();
    } else if (k === this.settings.keys.focusPlan) {
      ev.preventDefault();
      (this.layout.plan.querySelector('input[type=radio]:checked') as HTMLElement | null)?.focus();
    }
  }

  onHover(ev: PointerEvent): void {
    const rect = this.layout.canvas.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * STAGE_W;
    const sy = ((ev.clientY - rect.top) / rect.height) * STAGE_H;
    const hit = hitTest(this.hits, sx, sy);
    const tip = this.layout.tooltip;
    if (!hit) {
      tip.hidden = true;
      this.layout.canvas.style.cursor = 'default';
      return;
    }
    this.layout.canvas.style.cursor = 'help';
    tip.hidden = false;
    tip.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = hit.name;
    const p = document.createElement('span');
    p.textContent = hit.caption;
    tip.append(strong, p);
    tip.style.left = `${Math.min(rect.width - 240, ev.clientX - rect.left + 14)}px`;
    tip.style.top = `${ev.clientY - rect.top + 14}px`;
  }

  scene(): Scene {
    const s = this.state;
    const target = daylight(this.phase);
    this.light += (target - this.light) * motion('lightEase', this.settings.motion);
    if (this.keyart) return this.keyartScene();
    const card = this.cardAlpha();
    return {
      phase: this.phase,
      daylight: this.light,
      moon: moonPhase(this.phase === 'dusk' && s.status === 'running' ? s.night + 1 : Math.max(1, s.night)),
      seed: s.options.seed,
      valley: s.options.setting === 'valley',
      rooms: s.house.rooms.map((r) => ({ id: r.id, name: r.name, lit: r.lit && this.phase === 'night', exposure: roomExposure(s.house, r.id), secretPassage: r.secretPassage, windows: r.windows })),
      ...(this.settings.exposure ? { overlay: { target: mostExposedRoom(s.house).id } } : {}),
      furniture: s.house.furniture,
      sprites: spriteStates(s, this.phase),
      lightningRod: s.house.lightningRod,
      lightningLovers: s.monsters.some((m) => m.quirks.includes('lightningPowered')),
      defences: s.house.defences,
      suspicion: s.village.suspicion,
      mobGathering: s.village.suspicion >= 90,
      hunterPresent: s.village.hunterPresent,
      ...(card ? { card } : {}),
      ...this.staged(),
    };
  }

  /** MM-60: while a night plays, the stage follows the choreography instead of the end state. */
  staged(): Partial<Scene> {
    const ch = this.choreo;
    if (!ch) return {};
    const k = this.reveal - 1;
    const beat = ch.beats[k];
    const t = beat ? (performance.now() - ch.started) / beat.duration : 1;
    return stagedScene(frameAt(ch.frames, ch.beats, k, t, this.settings.motion), ch.cast, this.state.house.furniture);
  }

  /** The poster composition: full moon, lit windows, the whole launch household awake, the village at the gate. */
  keyartScene(): Scene {
    const s = this.state;
    const pose: Record<string, Sprite['pose']> = { count: 'act', wolfman: 'act', golem: 'idle' };
    const room: Record<string, Sprite['room']> = { count: 'parlour', wolfman: 'roof', golem: 'workshop' };
    const sprites: Sprite[] = s.monsters.map((m) => ({
      id: m.id,
      name: m.name,
      archetype: m.archetype,
      bed: m.bed,
      initial: m.name.charAt(4),
      accent: accentFor(m),
      room: room[m.id] ?? m.bedroom,
      pose: pose[m.id] ?? 'idle',
      caption: m.name,
    }));
    return {
      phase: 'night',
      daylight: 0.08,
      moon: 'full',
      seed: s.options.seed,
      valley: false,
      rooms: s.house.rooms.map((r) => ({ id: r.id, name: r.name, lit: r.id === 'parlour' || r.id === 'workshop', exposure: 0, secretPassage: r.secretPassage, windows: r.windows })),
      furniture: s.house.furniture,
      sprites,
      lightningRod: true,
      lightningLovers: false,
      defences: { drawbridge: false, fogMachine: true, decoyCoffins: false, organ: true },
      suspicion: 92,
      mobGathering: true,
      hunterPresent: true,
      card: { title: 'Monster\nManor', subtitle: 'a household of monsters · a village that watches', alpha: 1, region: { x: 600, y: 120, w: 340 } },
    };
  }

  draw(): void {
    const c = this.layout.canvas.getContext('2d');
    if (!c) return;
    const k = this.layout.canvas.width / STAGE_W;
    c.setTransform(k, 0, 0, k, 0, 0);
    this.hits = drawScene(c, this.scene(), this.keyart ? 0 : this.frame, {
      grain: this.settings.grain,
      motion: this.settings.motion && !this.keyart,
      ...(this.noise ? { noise: this.noise, noiseSize: NOISE } : {}),
    });
  }
}

const root = document.getElementById('app');
export const app = root ? new App(root) : null;
