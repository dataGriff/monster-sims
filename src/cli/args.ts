import { DIFFICULTIES, OFFERED_RUNS, RUN_LENGTHS, type RunLength } from '../sim/difficulty.ts';
import { readFileSync } from 'node:fs';
import { PLAYABLE, playable } from '../sim/monsters.ts';
import { registerResident, residentDef, validateResident } from '../sim/residents.ts';
import { TABLES, type Locale } from '../sim/i18n.ts';
import type { Archetype, Difficulty, Setting } from '../sim/types.ts';

export interface CliArgs {
  seed: number;
  household?: Archetype[];
  difficulty?: Difficulty;
  setting?: Setting;
  sandbox: boolean;
  stories: boolean;
  lang: Locale;
  plan?: string;
  save?: string;
  load?: string;
  telemetry?: string;
  until?: number;
  nights: number;
  json: boolean;
  verbose: boolean;
  help: boolean;
}

/** Load and register a resident defined as data; errors say what is wrong with the file (MM-64). */
export function loadMod(file: string): string {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`--mod ${file}: could not read it as JSON (${(err as Error).message})`, { cause: err });
  }
  const v = validateResident(raw);
  if (!v.ok) throw new Error(`--mod ${file}: this resident is not valid:\n  - ${v.errors.join('\n  - ')}`);
  const id = v.def.id;
  if ((PLAYABLE as readonly string[]).includes(id) || id === 'fledgling') throw new Error(`--mod ${file}: "${id}" is already a resident; pick another id`);
  if (!residentDef(id)) registerResident(raw);
  return id;
}

export function parseArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = { seed: 42, nights: 7, json: false, verbose: false, sandbox: false, stories: true, lang: 'en', help: false };
  // Mods load first, so --household can name them wherever they appear.
  argv.forEach((a, i) => {
    if (a === '--mod' && argv[i + 1] !== undefined) loadMod(argv[i + 1]!);
  });
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${arg} needs a value`);
      return v;
    };
    switch (arg) {
      case '--seed':
        args.seed = Number(next());
        if (!Number.isFinite(args.seed)) throw new Error('--seed must be a number');
        break;
      case '--plan':
        args.plan = next();
        break;
      case '--household': {
        const list = next().split(',').map((x) => x.trim()).filter(Boolean);
        for (const a of list) {
          if (!playable().includes(a)) {
            throw new Error(`--household: unknown monster "${a}" (expected ${playable().join(', ')})`);
          }
        }
        args.household = list as Archetype[];
        break;
      }
      case '--mod':
        next();
        break;
      case '--save':
        args.save = next();
        break;
      case '--load':
        args.load = next();
        break;
      case '--telemetry':
        args.telemetry = next();
        break;
      case '--until':
        args.until = Number(next());
        if (!Number.isInteger(args.until) || args.until < 1) throw new Error('--until must be a positive integer');
        break;
      case '--nights':
        args.nights = Number(next());
        if (!Number.isInteger(args.nights) || args.nights < 1) throw new Error('--nights must be a positive integer');
        break;
      case '--json':
        args.json = true;
        break;
      case '--difficulty': {
        const d = next();
        if (!(d in DIFFICULTIES)) throw new Error(`--difficulty must be one of ${Object.keys(DIFFICULTIES).join(', ')}`);
        args.difficulty = d as Difficulty;
        break;
      }
      case '--run': {
        const r = next();
        if (!OFFERED_RUNS.includes(r as RunLength)) {
          const why = r in RUN_LENGTHS ? ` (the ${r} run is not winnable yet; --nights ${RUN_LENGTHS[r as RunLength]} still plays one)` : '';
          throw new Error(`--run must be one of ${OFFERED_RUNS.join(', ')}${why}`);
        }
        args.nights = RUN_LENGTHS[r as RunLength];
        break;
      }
      case '--sandbox':
        args.sandbox = true;
        break;
      case '--no-stories':
        args.stories = false;
        break;
      case '--lang': {
        const l = next();
        if (!(l in TABLES)) throw new Error(`--lang must be one of ${Object.keys(TABLES).join(', ')}`);
        args.lang = l as Locale;
        break;
      }
      case '--setting': {
        const v = next();
        if (v !== 'manor' && v !== 'valley') throw new Error('--setting must be manor or valley');
        args.setting = v;
        break;
      }
      case '--verbose':
      case '-v':
        args.verbose = true;
        break;
      case '-h':
      case '--help':
        args.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

export const USAGE = `Monster Manor (headless)

Usage: pnpm play [--seed N] [--plan plan.json] [--nights N] [--until N] [--save f] [--load f] [--verbose] [--json]

  --seed N       RNG seed (default 42). Same seed + plan = same log.
  --plan FILE    JSON dusk schedule; see plans/example.json.
  --household L  Comma list of residents from: ${PLAYABLE.join(',')}.
  --mod FILE     Add a resident defined as data (docs/modding.md), e.g.
                 --mod mods/bogle.json --household count,wolfman,bogle.
  --nights N     Nights to survive (default 7).
  --run R        short (7) or standard (14) nights.
  --difficulty D gentle, standard or harsh: tunes drift, rumour and the mob.
  --sandbox      The mob never ends the run.
  --no-stories   Turn off the scripted story events at dusk.
  --lang L       en (default) or cy. Untranslated lines fall back to English.
  --setting S    manor (default) or valley: the Welsh folklore village. The valley
                 defaults its household to gwyllgi,cwnannwn,gwrach.
  --until N      Stop after night N without finishing the run (pair with --save).
  --save FILE    Write a save (seed, options, plan history) when the run stops.
  --load FILE    Resume from a save, then keep playing with the plan.
  --telemetry F  Opt in: append one JSON line of run statistics to F (no
                 timestamps, no machine details). Summarise with pnpm telemetry F.
  --verbose, -v  One plain-English line per event, grouped by night and phase.
  --json         Print the raw Event[] log instead of prose.
`;
