/**
 * Residents as data (MM-64). A resident is a plain JSON object: needs and
 * decay, a cover job, a bed, an accent, bestiary copy, quirks picked from a
 * library of parameterised templates, and a figure assembled from silhouette
 * parts. `validateResident` checks one and explains what is wrong in plain
 * words; `registerResident` makes it playable.
 *
 * Text fields are either literal English with {placeholders} or a key in the
 * string tables (so built-in residents stay translatable).
 */
import { addSuspicion, adjustNeed, emit, type Ctx } from './context.ts';
import { job } from './fledgling.ts';
import { t } from './i18n.ts';
import { makeNeeds } from './needs.ts';
import { registerQuirk, type Quirk } from './quirks.ts';
import { chance } from './rng.ts';
import { en } from './strings/en.ts';
import { ACTION_KINDS, NEED_KEYS, type ActionKind, type Monster, type NeedKey, type RoomId } from './types.ts';

const ROOMS: readonly RoomId[] = ['crypt', 'kitchen', 'parlour', 'workshop', 'attic', 'roof'];
const DECAY_KEYS = NEED_KEYS.filter((k) => k !== 'anger');

/* ---------- quirk templates ---------- */

/** Every template, with what it does; `params` lists its fields and their types. */
export const QUIRK_TEMPLATES = {
  restoreInBed: {
    summary: 'After the action (sleep by default), refill a need in their own bed; a broken or missing bed gets the other text.',
    params: { need: 'need', amount: 'number', action: 'action?', text: 'text', missingText: 'text' },
  },
  belowAtDawn: {
    summary: 'At dawn, if a need is below a threshold, change another need and say so.',
    params: { need: 'need', below: 'number', change: 'need', by: 'number', event: 'word', text: 'text' },
  },
  chanceAfter: {
    summary: 'After an action, with some chance, upset the rest of the household and the village.',
    params: { action: 'action', chance: 'number', onlyIfRestored: 'need?', others: 'need', by: 'number', suspicion: 'number', event: 'word', text: 'text' },
  },
  actionText: {
    summary: 'Tell an action their own way. `outdoors` means it happens outside, so no lamplight is seen.',
    params: { action: 'action', text: 'text', value: 'need?', outdoors: 'boolean?' },
  },
  needCap: {
    summary: 'A need can never rise above a cap.',
    params: { need: 'need', max: 'number' },
  },
  onlyFillsFrom: {
    summary: 'A need only fills from one action; everything else that would raise it does nothing.',
    params: { need: 'need', action: 'action' },
  },
  everyKthNight: {
    summary: 'Every Kth night at dusk, change a need and/or Suspicion and say so.',
    params: { k: 'number', offset: 'number?', need: 'need?', by: 'number?', suspicion: 'number?', event: 'word', text: 'text' },
  },
  halveSuspicion: {
    summary: 'Suspicion their actions raise is halved (rounded down).',
    params: { text: 'text?' },
  },
} as const;

export type TemplateName = keyof typeof QUIRK_TEMPLATES;

export interface QuirkUse {
  /** Optional id; defaults to `<resident>.<template>`. Use it to keep a quirk's existing id. */
  id?: string;
  template: TemplateName;
  /**
   * Shown in the bestiary as one of the resident's habits. Required, except on
   * a quirk that reuses an earlier quirk's id to add another rule to it.
   */
  description?: string;
  [param: string]: unknown;
}

/* ---------- figures ---------- */

/**
 * Silhouette parts and their parameters; all are optional and have defaults.
 * Coordinates are figure units: feet at 0, up is negative y, +x is the way
 * they face. Parts are drawn in the order listed, so list back to front.
 */
export const PART_PARAMS = {
  legs: { hipY: 'number', spread: 'number', width: 'number' },
  frogLegs: { hipX: 'number', hipY: 'number', kneeX: 'number', kneeY: 'number', width: 'number', footWidth: 'number' },
  body: { x: 'number', y: 'number', rx: 'number', ry: 'number', shade: 'shade' },
  sheen: { x: 'number', y: 'number', rx: 'number', ry: 'number', alpha: 'number' },
  cloak: { top: 'number', hem: 'number', width: 'number', flare: 'number', collar: 'boolean' },
  gown: { top: 'number', waist: 'number', hem: 'number', width: 'number', flare: 'number' },
  bandages: { top: 'number', bottom: 'number', width: 'number', count: 'number' },
  hound: { length: 'number', height: 'number', glow: 'boolean' },
  head: { x: 'number', y: 'number', rx: 'number', ry: 'number', skin: 'boolean' },
  hood: { y: 'number', width: 'number', height: 'number' },
  hat: { y: 'number', width: 'number', height: 'number', brim: 'number' },
  horns: { y: 'number', spread: 'number', length: 'number' },
  ears: { y: 'number', spread: 'number', height: 'number' },
  mouth: { x: 'number', y: 'number', width: 'number', curve: 'number' },
  eyes: { x: 'number', y: 'number', gap: 'number', r: 'number', glow: 'boolean' },
  goggleEyes: { x: 'number', y: 'number', r: 'number' },
  strands: { x: 'number', y: 'number', count: 'number', gap: 'number', length: 'number', alpha: 'number' },
  arm: { x: 'number', y: 'number', reachX: 'number', handY: 'number', liftY: 'number', width: 'number', hand: 'hand' },
  tail: { x: 'number', y: 'number', length: 'number', curl: 'number' },
  lantern: { x: 'number', y: 'number' },
} as const;

export type FigurePartName = keyof typeof PART_PARAMS;
export const FIGURE_PARTS = Object.keys(PART_PARAMS) as FigurePartName[];
const SHADES = ['body', 'dark', 'skin'];
const HANDS = ['none', 'claw', 'webbed'];

export interface FigurePart {
  part: FigurePartName;
  [param: string]: unknown;
}

export interface FigureDef {
  /** Standing height in figure units (people are 45–53). */
  height: number;
  /** Lies down flat to sleep rather than on its side. */
  quadruped?: boolean;
  parts: FigurePart[];
}

/* ---------- the resident ---------- */

export interface ResidentDef {
  id: string;
  name: string;
  bedroom: RoomId;
  bed: { id: string; name: string };
  /** Starting needs; anything left out starts at the usual values. */
  needs?: Partial<Record<NeedKey, number>>;
  decay: Record<Exclude<NeedKey, 'anger'>, number>;
  coverJob: { title: string; relief: number; failChance: number };
  daylightActive?: boolean;
  /** #RRGGBB, the one colour they bring to the stage. */
  accent: string;
  bestiary: { binomial: string; note: string };
  quirks: QuirkUse[];
  figure: FigureDef;
}

/* ---------- validation ---------- */

export type Validation = { ok: true; def: ResidentDef } | { ok: false; errors: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Check a resident definition; errors name the field and say what was expected. */
export function validateResident(raw: unknown): Validation {
  const errors: string[] = [];
  const need = (cond: boolean, msg: string) => cond || errors.push(msg);
  if (!isObj(raw)) return { ok: false, errors: ['A resident must be a JSON object.'] };
  const r = raw;
  const str = (k: string) => need(typeof r[k] === 'string' && (r[k] as string).trim() !== '', `"${k}" must be a non-empty string.`);
  str('id');
  str('name');
  need(typeof r['id'] !== 'string' || /^[a-z][a-zA-Z0-9-]*$/.test(r['id']), `"id" must start with a lower-case letter and use only letters, digits and hyphens (got "${String(r['id'])}").`);
  need(ROOMS.includes(r['bedroom'] as RoomId), `"bedroom" must be one of ${ROOMS.join(', ')} (got ${JSON.stringify(r['bedroom'])}).`);
  need(isObj(r['bed']) && typeof r['bed']['id'] === 'string' && typeof r['bed']['name'] === 'string', '"bed" must be { "id": "...", "name": "..." }.');
  if (r['needs'] !== undefined) {
    if (!isObj(r['needs'])) errors.push('"needs" must be an object of starting values.');
    else for (const [k, v] of Object.entries(r['needs'])) {
      need((NEED_KEYS as readonly string[]).includes(k), `"needs.${k}" is not a need; needs are ${NEED_KEYS.join(', ')}.`);
      need(typeof v === 'number' && v >= 0 && v <= 100, `"needs.${k}" must be a number from 0 to 100.`);
    }
  }
  if (!isObj(r['decay'])) errors.push(`"decay" must give a nightly drain for each of ${DECAY_KEYS.join(', ')}.`);
  else for (const k of DECAY_KEYS) need(typeof r['decay'][k] === 'number' && (r['decay'][k] as number) >= 0 && (r['decay'][k] as number) <= 50, `"decay.${k}" must be a number from 0 to 50.`);
  const cj = r['coverJob'];
  need(isObj(cj) && typeof cj['title'] === 'string' && typeof cj['relief'] === 'number' && typeof cj['failChance'] === 'number' && cj['failChance'] >= 0 && cj['failChance'] <= 1, '"coverJob" must be { "title": "...", "relief": number, "failChance": 0 to 1 }.');
  need(typeof r['accent'] === 'string' && /^#[0-9A-Fa-f]{6}$/.test(r['accent']), `"accent" must be a colour like "#0072B2" (got ${JSON.stringify(r['accent'])}).`);
  need(isObj(r['bestiary']) && typeof r['bestiary']['binomial'] === 'string' && typeof r['bestiary']['note'] === 'string', '"bestiary" must be { "binomial": "...", "note": "..." }.');
  if (!Array.isArray(r['quirks'])) errors.push('"quirks" must be a list (it can be empty).');
  else {
    const seen = new Set<string>();
    r['quirks'].forEach((q, i) => {
      const id = isObj(q) && typeof q['id'] === 'string' ? q['id'] : undefined;
      errors.push(...checkQuirk(q, `quirks[${i}]`, id !== undefined && seen.has(id)));
      if (id !== undefined) seen.add(id);
    });
  }
  const fig = r['figure'];
  if (!isObj(fig)) errors.push('"figure" must be { "height": number, "parts": [...] }.');
  else {
    need(typeof fig['height'] === 'number' && fig['height'] >= 20 && fig['height'] <= 60, '"figure.height" must be a number from 20 to 60.');
    if (!Array.isArray(fig['parts']) || fig['parts'].length === 0) errors.push('"figure.parts" must list at least one part.');
    else fig['parts'].forEach((p, i) => errors.push(...checkPart(p, `figure.parts[${i}]`)));
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, def: raw as unknown as ResidentDef };
}

function checkPart(p: unknown, at: string): string[] {
  if (!isObj(p) || !(typeof p['part'] === 'string' && p['part'] in PART_PARAMS)) {
    return [`"${at}.part" must be one of ${FIGURE_PARTS.join(', ')} (got ${JSON.stringify(isObj(p) ? p['part'] : p)}).`];
  }
  const params: Record<string, string> = PART_PARAMS[p['part'] as FigurePartName];
  const errors: string[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (k === 'part') continue;
    const kind = params[k];
    if (!kind) errors.push(`"${at}.${k}" is not a parameter of ${p['part']}; it takes ${Object.keys(params).join(', ')}.`);
    else if (kind === 'number' && !(typeof v === 'number' && Number.isFinite(v))) errors.push(`"${at}.${k}" must be a number (got ${JSON.stringify(v)}).`);
    else if (kind === 'boolean' && typeof v !== 'boolean') errors.push(`"${at}.${k}" must be true or false (got ${JSON.stringify(v)}).`);
    else if (kind === 'shade' && !SHADES.includes(v as string)) errors.push(`"${at}.${k}" must be one of ${SHADES.join(', ')} (got ${JSON.stringify(v)}).`);
    else if (kind === 'hand' && !HANDS.includes(v as string)) errors.push(`"${at}.${k}" must be one of ${HANDS.join(', ')} (got ${JSON.stringify(v)}).`);
  }
  return errors;
}

function checkQuirk(q: unknown, at: string, joinsEarlier: boolean): string[] {
  if (!isObj(q)) return [`"${at}" must be an object with a "template".`];
  const name = q['template'];
  if (typeof name !== 'string' || !(name in QUIRK_TEMPLATES)) return [`"${at}.template" must be one of ${Object.keys(QUIRK_TEMPLATES).join(', ')} (got ${JSON.stringify(name)}).`];
  const errors: string[] = [];
  if (!joinsEarlier && (typeof q['description'] !== 'string' || q['description'] === '')) errors.push(`"${at}.description" must say what the habit is, for the bestiary.`);
  for (const [param, kind] of Object.entries(QUIRK_TEMPLATES[name as TemplateName].params)) {
    const optional = kind.endsWith('?');
    const base = kind.replace('?', '');
    const v = q[param];
    if (v === undefined) {
      if (!optional) errors.push(`"${at}.${param}" is required by ${name} (${base}).`);
      continue;
    }
    const ok =
      base === 'number' ? typeof v === 'number' && Number.isFinite(v)
      : base === 'boolean' ? typeof v === 'boolean'
      : base === 'need' ? (NEED_KEYS as readonly string[]).includes(v as string)
      : base === 'action' ? (ACTION_KINDS as readonly string[]).includes(v as string)
      : typeof v === 'string' && v !== '';
    if (!ok) errors.push(`"${at}.${param}" must be ${base === 'need' ? `a need (${NEED_KEYS.join(', ')})` : base === 'action' ? `an action (${ACTION_KINDS.join(', ')})` : `a ${base === 'text' || base === 'word' ? 'string' : base}`} (got ${JSON.stringify(v)}).`);
  }
  if (name === 'chanceAfter' && typeof q['chance'] === 'number' && (q['chance'] < 0 || q['chance'] > 1)) errors.push(`"${at}.chance" must be from 0 to 1.`);
  if (name === 'everyKthNight' && typeof q['k'] === 'number' && (q['k'] < 1 || !Number.isInteger(q['k']))) errors.push(`"${at}.k" must be a whole number of nights, 1 or more.`);
  return errors;
}

/* ---------- text ---------- */

/** A string-table key is translated; anything else is literal text with {placeholders}. */
export function say(text: string, vars: Record<string, string | number | boolean | undefined> = {}): string {
  if (text in en) return t(text, vars);
  return text.replace(/\{(\w+)\}/g, (whole, k: string) => (vars[k] === undefined ? whole : String(vars[k])));
}

/* ---------- building quirks from templates ---------- */

const num = (q: QuirkUse, k: string, d = 0) => (typeof q[k] === 'number' ? (q[k] as number) : d);
const str = (q: QuirkUse, k: string) => (typeof q[k] === 'string' ? (q[k] as string) : '');

function makeQuirk(id: string, q: QuirkUse): Quirk {
  const description = say(q.description ?? '');
  switch (q.template) {
    case 'restoreInBed': {
      const key = str(q, 'need') as NeedKey;
      const action = (str(q, 'action') || 'sleep') as ActionKind;
      return {
        id,
        description,
        afterAction: (ctx, monster, act, outcome) => {
          if (act.kind !== action) return;
          const bed = ctx.state.house.furniture.find((f) => f.id === monster.bed);
          if (bed && !bed.broken) {
            const v = adjustNeed(ctx, monster, key, num(q, 'amount'), action);
            outcome.text = say(str(q, 'text'), { name: monster.name, bed: bed.name, tub: bed.name, value: v, [key]: v });
            outcome.data[key] = v;
          } else {
            outcome.text = say(str(q, 'missingText'), { name: monster.name });
          }
        },
      };
    }
    case 'belowAtDawn': {
      const key = str(q, 'need') as NeedKey;
      const change = str(q, 'change') as NeedKey;
      return {
        id,
        description,
        onDawn: (ctx, monster) => {
          if (monster.needs[key] >= num(q, 'below')) return;
          const v = adjustNeed(ctx, monster, change, num(q, 'by'), 'quirk');
          emit(ctx, str(q, 'event'), say(str(q, 'text'), { name: monster.name, value: v, [change]: v }), { monsterId: monster.id, data: { [key]: monster.needs[key], [change]: v } });
        },
      };
    }
    case 'chanceAfter': {
      const restored = str(q, 'onlyIfRestored');
      const others = str(q, 'others') as NeedKey;
      return {
        id,
        description,
        afterAction: (ctx, monster, act, outcome) => {
          if (act.kind !== str(q, 'action') || (restored && outcome.data[restored] === undefined)) return;
          if (!chance(ctx.state.rng, num(q, 'chance'))) return;
          const by = num(q, 'by');
          const suspicion = num(q, 'suspicion');
          for (const m of ctx.state.monsters) if (m.id !== monster.id) adjustNeed(ctx, m, others, by, 'house');
          if (suspicion) addSuspicion(ctx, suspicion);
          emit(ctx, str(q, 'event'), say(str(q, 'text'), { name: monster.name, by, suspicion, [others]: by }), { monsterId: monster.id, data: { [others]: by, suspicion } });
        },
      };
    }
    case 'actionText': {
      const value = str(q, 'value');
      return {
        id,
        description,
        ...(q['outdoors'] === true ? { outdoors: str(q, 'action') as ActionKind } : {}),
        afterAction: (_ctx, monster, act, outcome) => {
          if (act.kind === str(q, 'action')) outcome.text = say(str(q, 'text'), { name: monster.name, value: value ? (outcome.data[value] as number) : undefined });
        },
      };
    }
    case 'needCap': {
      const key = str(q, 'need') as NeedKey;
      return { id, description, filterNeedChange: (_ctx, monster, k, delta) => (k === key && delta > 0 ? Math.max(0, Math.min(delta, num(q, 'max') - monster.needs[k])) : delta) };
    }
    case 'onlyFillsFrom': {
      const key = str(q, 'need') as NeedKey;
      return { id, description, filterNeedChange: (_ctx, _m, k, delta, source) => (k === key && delta > 0 && source !== str(q, 'action') ? 0 : delta) };
    }
    case 'everyKthNight': {
      const key = str(q, 'need') as NeedKey | '';
      return {
        id,
        description,
        onDusk: (ctx: Ctx, monster) => {
          if ((ctx.state.night - num(q, 'offset')) % num(q, 'k', 1) !== 0) return;
          const v = key ? adjustNeed(ctx, monster, key, num(q, 'by'), 'quirk') : 0;
          if (num(q, 'suspicion')) addSuspicion(ctx, num(q, 'suspicion'));
          emit(ctx, str(q, 'event'), say(str(q, 'text'), { name: monster.name, value: v, suspicion: num(q, 'suspicion') }), { monsterId: monster.id, data: { ...(key ? { [key]: v } : {}), suspicion: num(q, 'suspicion') } });
        },
      };
    }
    case 'halveSuspicion':
      return {
        id,
        description,
        afterAction: (ctx, monster, _act, outcome) => {
          const s = outcome.data['suspicion'];
          if (typeof s !== 'number' || s <= 0) return;
          const cut = Math.ceil(s / 2);
          addSuspicion(ctx, -cut);
          outcome.data['suspicion'] = s - cut;
          if (str(q, 'text')) outcome.text += ` ${say(str(q, 'text'), { name: monster.name, value: s - cut })}`;
        },
      };
  }
}

/* ---------- the registry ---------- */

const DEFS = new Map<string, ResidentDef>();

/** Make a validated resident playable: registers its quirks and its factory. Throws with every error if invalid. */
export function registerResident(raw: unknown): ResidentDef {
  const v = validateResident(raw);
  if (!v.ok) throw new Error(`Resident is not valid:\n- ${v.errors.join('\n- ')}`);
  const def = v.def;
  const byId = new Map<string, Quirk[]>();
  for (const q of def.quirks) {
    const id = quirkIdOf(def, q);
    byId.set(id, [...(byId.get(id) ?? []), makeQuirk(id, q)]);
  }
  for (const [id, parts] of byId) registerQuirk(combine(id, parts));
  DEFS.set(def.id, def);
  return def;
}

/** Several template rules under one quirk id run in the order they were written. */
function combine(id: string, parts: Quirk[]): Quirk {
  if (parts.length === 1) return parts[0]!;
  const all = <K extends keyof Quirk>(k: K) => parts.map((p) => p[k]).filter((f) => f !== undefined) as NonNullable<Quirk[K]>[];
  const out: Quirk = { id, description: parts[0]!.description };
  const outdoors = parts.find((p) => p.outdoors)?.outdoors;
  if (outdoors) out.outdoors = outdoors;
  const onDusk = all('onDusk');
  if (onDusk.length) out.onDusk = (ctx, m) => onDusk.forEach((f) => f(ctx, m));
  const after = all('afterAction');
  if (after.length) out.afterAction = (ctx, m, a, o) => after.forEach((f) => f(ctx, m, a, o));
  const onDawn = all('onDawn');
  if (onDawn.length) out.onDawn = (ctx, m) => onDawn.forEach((f) => f(ctx, m));
  const filters = all('filterNeedChange');
  if (filters.length) out.filterNeedChange = (ctx, m, k, d, s) => filters.reduce((acc, f) => f(ctx, m, k, acc, s), d);
  return out;
}

export function quirkIdOf(def: ResidentDef, q: QuirkUse): string {
  return q.id ?? `${def.id}.${q.template}`;
}

export function residentDef(id: string): ResidentDef | undefined {
  return DEFS.get(id);
}

export function residentDefs(): ResidentDef[] {
  return [...DEFS.values()];
}

/** A fresh resident from its definition. */
export function createResident(def: ResidentDef): Monster {
  return {
    id: def.id,
    archetype: def.id,
    name: say(def.name),
    bedroom: def.bedroom,
    bed: def.bed.id,
    needs: makeNeeds(def.needs ?? {}),
    decay: { ...def.decay },
    quirks: [...new Set(def.quirks.map((q) => quirkIdOf(def, q)))],
    coverJob: job(say(def.coverJob.title), def.coverJob.relief, def.coverJob.failChance),
    daylightActive: def.daylightActive ?? false,
    assignedAction: null,
    assignedDayAction: null,
    memo: {},
  };
}
