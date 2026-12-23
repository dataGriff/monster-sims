/**
 * Shareable runs (MM-59). A finished run (seed, options, plan history) is
 * packed into a short string for a URL fragment and unpacked into a save,
 * which replays to exactly the same log.
 *
 *   v2:seed:nights:difficulty:setting:flags:household:ids:night/night/…
 *
 * Each night is one character per known resident id (in `ids` order) for
 * the night action, then optional sections: `!` day actions, `+` build ids,
 * `?` story choices (`story=choice`), `@` targets (`index=target`).
 */
import type { ActionKind, Archetype, Difficulty, GameOptions, NightPlan, Setting } from './types.ts';
import type { SaveFile } from './save.ts';

const CODES: Record<ActionKind, string> = { coverJob: 'c', feed: 'f', gameNight: 'g', lieLow: 'l', repair: 'r', sleep: 's', socialise: 'o' };
const KINDS = Object.fromEntries(Object.entries(CODES).map(([k, v]) => [v, k as ActionKind])) as Record<string, ActionKind>;
const DIFF: Record<Difficulty, string> = { gentle: 'g', standard: 's', harsh: 'h' };
const DIFF_BACK: Record<string, Difficulty> = { g: 'gentle', s: 'standard', h: 'harsh' };
const SAFE = /^[A-Za-z0-9.-]+$/;

function safe(v: string, what: string): string {
  if (!SAFE.test(v)) throw new Error(`cannot share ${what} "${v}"`);
  return v;
}

function row(ids: string[], acts: Partial<Record<string, ActionKind | null>> | undefined): string {
  return ids.map((id) => (acts?.[id] ? CODES[acts[id]] : '-')).join('');
}

export function encodeRun(save: Pick<SaveFile, 'options' | 'plans'>): string {
  const o = save.options;
  const ids: string[] = [];
  const see = (id: string) => ids.includes(id) || ids.push(safe(id, 'resident'));
  for (const p of save.plans) {
    for (const id of Object.keys(p.night)) see(id);
    for (const id of Object.keys(p.day ?? {})) see(id);
    for (const id of Object.keys(p.targets ?? {})) see(id);
  }
  const nights = save.plans.map((p) => {
    let s = row(ids, p.night);
    if (p.day && Object.keys(p.day).length > 0) s += `!${row(ids, p.day)}`;
    if (p.build && p.build.length > 0) s += `+${p.build.map((b) => safe(b, 'build')).join(',')}`;
    if (p.choices && Object.keys(p.choices).length > 0) s += `?${Object.entries(p.choices).map(([k, v]) => `${safe(k, 'story')}=${safe(v, 'choice')}`).join(',')}`;
    if (p.targets && Object.keys(p.targets).length > 0) s += `@${Object.entries(p.targets).map(([k, v]) => `${ids.indexOf(k)}=${safe(String(v), 'target')}`).join(',')}`;
    return s;
  });
  const flags = `${o.stories ? 's' : ''}${o.sandbox ? 'x' : ''}`;
  return ['v2', o.seed, o.nightsToSurvive ?? 7, o.difficulty ? DIFF[o.difficulty] : '-', o.setting === 'valley' ? 'v' : 'm', flags, (o.household ?? []).join(','), ids.join(','), nights.join('/')].join(':');
}

function unrow(ids: string[], s: string): Partial<Record<string, ActionKind>> {
  const out: Partial<Record<string, ActionKind>> = {};
  [...s].forEach((c, i) => {
    if (c === '-') return;
    const kind = KINDS[c];
    const id = ids[i];
    if (!kind || !id) throw new Error(`bad action code "${c}"`);
    out[id] = kind;
  });
  return out;
}

export function decodeRun(text: string): SaveFile {
  const parts = text.split(':');
  if (parts[0] !== 'v2' || parts.length !== 9) throw new Error('not a Monster Manor run');
  const [, seed, nights, diff, setting, flags, household, idList, body] = parts as [string, string, string, string, string, string, string, string, string];
  const options: GameOptions = { seed: Number(seed), nightsToSurvive: Number(nights) };
  if (!Number.isFinite(options.seed) || !Number.isFinite(options.nightsToSurvive)) throw new Error('bad seed or nights');
  if (diff !== '-') {
    const d = DIFF_BACK[diff];
    if (!d) throw new Error(`bad difficulty "${diff}"`);
    options.difficulty = d;
  }
  if (setting === 'v') options.setting = 'valley' as Setting;
  if (flags.includes('s')) options.stories = true;
  if (flags.includes('x')) options.sandbox = true;
  if (household) options.household = household.split(',') as Archetype[];
  const ids = idList ? idList.split(',') : [];
  const plans: NightPlan[] = body
    ? body.split('/').map((n) => {
        const m = /^([^!+?@]*)(?:!([^+?@]*))?(?:\+([^?@]*))?(?:\?([^@]*))?(?:@(.*))?$/.exec(n);
        if (!m) throw new Error(`bad night "${n}"`);
        const plan: NightPlan = { night: unrow(ids, m[1] ?? '') };
        if (m[2] !== undefined) plan.day = unrow(ids, m[2]);
        if (m[3]) plan.build = m[3].split(',');
        if (m[4]) plan.choices = Object.fromEntries(m[4].split(',').map((kv) => kv.split('=') as [string, string]));
        if (m[5]) plan.targets = Object.fromEntries(m[5].split(',').map((kv) => { const [i, t] = kv.split('='); return [ids[Number(i)]!, t!]; }));
        return plan;
      })
    : [];
  return { version: 2, options, plans };
}
