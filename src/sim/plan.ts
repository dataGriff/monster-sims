import { ACTION_KINDS, type ActionKind, type MonsterId, type NightPlan, type Plan } from './types.ts';

const SLUG = /^[a-z][a-z0-9-]*$/;

/** A sensible 7-night rotation used by `pnpm play` when no plan is given. */
export const DEFAULT_PLAN: Plan = {
  nights: [
    { night: { count: 'coverJob', wolfman: 'coverJob', golem: 'coverJob' } },
    { night: { count: 'coverJob', wolfman: 'coverJob', golem: 'sleep' } },
    { night: { count: 'feed', wolfman: 'feed', golem: 'coverJob' } },
    { night: { count: 'gameNight', wolfman: 'gameNight', golem: 'gameNight' } },
    { night: { count: 'sleep', wolfman: 'coverJob', golem: 'coverJob' } },
    { night: { count: 'feed', wolfman: 'lieLow', golem: 'repair' } },
    { night: { count: 'coverJob', wolfman: 'lieLow', golem: 'coverJob' } },
  ],
};

/** A rotation for the valley household (`--setting valley`). */
export const VALLEY_PLAN: Plan = {
  nights: [
    { night: { gwyllgi: 'feed', cwnannwn: 'coverJob', gwrach: 'lieLow' } },
    { night: { gwyllgi: 'coverJob', cwnannwn: 'sleep', gwrach: 'socialise' } },
    { night: { gwyllgi: 'gameNight', cwnannwn: 'gameNight', gwrach: 'gameNight' } },
    { night: { gwyllgi: 'lieLow', cwnannwn: 'feed', gwrach: 'coverJob' } },
    { night: { gwyllgi: 'coverJob', cwnannwn: 'sleep', gwrach: 'lieLow' } },
    { night: { gwyllgi: 'sleep', cwnannwn: 'lieLow', gwrach: 'coverJob' } },
    { night: { gwyllgi: 'lieLow', cwnannwn: 'lieLow', gwrach: 'lieLow' } },
  ],
};

/** The dusk schedule for night `n` (1-based). Past the end, the last entry repeats. */
export function planForNight(plan: Plan, n: number): NightPlan {
  const entry = plan.nights[n - 1] ?? plan.nights[plan.nights.length - 1];
  return entry ?? { night: {} };
}

function isActionKind(v: unknown): v is ActionKind {
  return typeof v === 'string' && (ACTION_KINDS as readonly string[]).includes(v);
}

function parseAssignments(
  raw: unknown,
  where: string,
  targets?: Partial<Record<MonsterId, string>>,
): Partial<Record<MonsterId, ActionKind>> {
  if (raw === undefined) return {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${where} must be an object mapping monster ids to actions`);
  }
  const out: Partial<Record<MonsterId, ActionKind>> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!SLUG.test(key)) {
      throw new Error(`${where}: "${key}" is not a monster id (lowercase slug such as count, wolfman, golem)`);
    }
    // MM-54: { "action": "socialise", "target": "baker" } aims the action.
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const rec = value as Record<string, unknown>;
      if (!isActionKind(rec['action'])) {
        throw new Error(`${where}.${key}.action: unknown action "${String(rec['action'])}" (expected ${ACTION_KINDS.join(', ')})`);
      }
      if (rec['target'] !== undefined) {
        if (typeof rec['target'] !== 'string' || !/^[a-zA-Z][a-zA-Z0-9-]*$/.test(rec['target'])) throw new Error(`${where}.${key}.target must be an id such as baker or parlour`);
        if (!targets) throw new Error(`${where}.${key}: targets are only for night actions`);
        targets[key] = rec['target'];
      }
      out[key] = rec['action'];
      continue;
    }
    if (!isActionKind(value)) {
      throw new Error(`${where}.${key}: unknown action "${String(value)}" (expected ${ACTION_KINDS.join(', ')})`);
    }
    out[key] = value;
  }
  return out;
}

/**
 * Validate plan JSON. Accepts either `{ "nights": [...] }` or a bare array of
 * nights, where each night is `{ "night": {...}, "day": {...} }` or, as a
 * shorthand, a bare assignments object.
 */
export function parsePlan(raw: unknown): Plan {
  const nights = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null && Array.isArray((raw as { nights?: unknown }).nights)
      ? ((raw as { nights: unknown[] }).nights)
      : undefined;
  if (!nights) throw new Error('plan must be { "nights": [...] } or an array of nights');

  return {
    nights: nights.map((entry, i): NightPlan => {
      const where = `nights[${i}]`;
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
        throw new Error(`${where} must be an object`);
      }
      const rec = entry as Record<string, unknown>;
      if ('night' in rec || 'day' in rec || 'build' in rec || 'choices' in rec) {
        const targets: Partial<Record<MonsterId, string>> = {};
        const night = parseAssignments(rec['night'], `${where}.night`, targets);
        const day = parseAssignments(rec['day'], `${where}.day`);
        const out: NightPlan = { night };
        if (Object.keys(targets).length > 0) out.targets = targets;
        if (Object.keys(day).length > 0) out.day = day;
        if (rec['build'] !== undefined) {
          if (!Array.isArray(rec['build']) || !rec['build'].every((x) => typeof x === 'string')) {
            throw new Error(`${where}.build must be an array of item ids`);
          }
          out.build = rec['build'] as string[];
        }
        if (rec['choices'] !== undefined) {
          const c = rec['choices'];
          if (typeof c !== 'object' || c === null || Array.isArray(c) || !Object.values(c).every((v) => typeof v === 'string')) {
            throw new Error(`${where}.choices must map story ids to choice ids`);
          }
          out.choices = c as Record<string, string>;
        }
        return out;
      }
      const targets: Partial<Record<MonsterId, string>> = {};
      const night = parseAssignments(rec, where, targets);
      return Object.keys(targets).length > 0 ? { night, targets } : { night };
    }),
  };
}
