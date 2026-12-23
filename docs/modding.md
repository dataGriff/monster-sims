# Writing a resident

A resident can be written as one JSON file, with no engine code: needs and
decay, a cover job, a bed, an accent, field-guide copy, a set of habits
picked from a library of **quirk templates**, and a figure assembled from
**silhouette parts**. The Lake Creature
(`src/sim/residents/lakeling.json`) is written this way, and
`mods/bogle.json` is a worked example you can copy.

```sh
pnpm play --mod mods/bogle.json --household count,wolfman,bogle --verbose
```

`--mod` checks the file first. If something is wrong you get one line per
mistake, naming the field and what was expected:

```text
--mod mods/ghoul.json: this resident is not valid:
  - "bedroom" must be one of crypt, kitchen, parlour, workshop, attic, roof (got "cellar").
  - "quirks[1].max" is required by needCap (number).
  - "figure.parts[1].sparkle" is not a parameter of cloak; it takes top, hem, width, flare, collar.
```

## The file

| Field | What it is |
| --- | --- |
| `id` | Lower-case letters, digits and hyphens. Used in `--household`, plans and saves. It cannot reuse a built-in resident's id. |
| `name` | Shown everywhere, e.g. `"The Bogle"`. |
| `bedroom` | `crypt`, `kitchen`, `parlour`, `workshop`, `attic` or `roof`. |
| `bed` | `{ "id": "strawheap", "name": "heap of straw" }`. The house gets one in the bedroom when they move in. |
| `needs` | Optional starting values (0–100). Anything left out starts where every resident does. |
| `decay` | How much each need drains every dawn (0–50): `hunger`, `energy`, `social`, `fun`, `hygiene`, `comfort`, `bladder`. |
| `coverJob` | `{ "title": "crow-scarer", "relief": 7, "failChance": 0.15 }`: relief is how much Suspicion a good shift takes off, and failChance is between 0 and 1. |
| `daylightActive` | Optional. `true` if they can take a day shift. |
| `accent` | `"#RRGGBB"`, the one colour they bring to the stage. Pick one that is colour-blind safe, not already taken, and clears 3:1 contrast on the dark stage (the tests check); `#88CCEE`, `#CC6677` and `#EE8866` are free. |
| `bestiary` | `{ "binomial": "Larva agrestis", "note": "…" }`, the field-guide plate. The note is the player's tutorial for this resident, so say how to keep them happy. |
| `quirks` | A list of habits, each made from a template (below). |
| `figure` | `{ "height": 44, "parts": [ … ] }` (below). Add `"quadruped": true` for something that lies flat to sleep. |

Text can be plain English with `{placeholders}`, or a key in the string
tables (`src/sim/strings/en.ts`) so it can be translated; the Lake Creature
uses keys. Every text gets `{name}`; each template lists the other
placeholders it fills.

## Quirk templates

Each quirk has a `template`, a `description` (shown in the field guide as one
of their habits) and the template's parameters. Its id defaults to
`<resident>.<template>`. Give two quirks the same `id` to make one habit with
two rules: the Lake Creature's *must stay wet* is `restoreInBed` plus
`belowAtDawn` under one id. Only the first needs a description.

Needs are `hunger`, `energy`, `social`, `fun`, `hygiene`, `comfort`,
`bladder` and `anger`. Actions are `idle`, `feed`, `sleep`, `socialise`,
`coverJob`, `repair`, `lieLow` and `gameNight`. A `?` marks an optional
parameter.

| Template | What it does | Parameters | Text placeholders |
| --- | --- | --- | --- |
| `restoreInBed` | After the action (sleep unless given), refill a need in their own bed; a broken or missing bed gets `missingText` instead. | `need`, `amount`, `action?`, `text`, `missingText` | `{bed}`, `{value}` |
| `belowAtDawn` | At dawn, if `need` is below `below`, change the `change` need by `by` and log an `event`. | `need`, `below`, `change`, `by`, `event`, `text` | `{value}` |
| `chanceAfter` | After `action`, with probability `chance`, change everyone else's `others` need by `by` and add `suspicion`. With `onlyIfRestored`, only when `restoreInBed` just refilled that need. | `action`, `chance`, `onlyIfRestored?`, `others`, `by`, `suspicion`, `event`, `text` | `{by}`, `{suspicion}` |
| `actionText` | Tell an action their own way. `"outdoors": true` means it happens outside, so no window lights up (the Lake Creature feeds in the moat). | `action`, `text`, `value?`, `outdoors?` | `{value}` (the `value` need's change) |
| `needCap` | A need never rises above `max`. | `need`, `max` | |
| `onlyFillsFrom` | A need only rises from one action; nothing else fills it. Losses still apply. | `need`, `action` | |
| `everyKthNight` | Every `k`th dusk (shifted by `offset`), change a need by `by` and/or add `suspicion`, and log an `event`. | `k`, `offset?`, `need?`, `by?`, `suspicion?`, `event`, `text` | `{value}`, `{suspicion}` |
| `halveSuspicion` | Suspicion their own actions raise is halved (what is left is rounded down). | `text?` (added to the action's line) | `{value}` |

Anything these cannot express still needs code: write the quirk with
`registerQuirk()` as the built-in residents do (see `src/sim/quirks.ts`), and
consider adding it as a new template so others can reuse it.

## Silhouette parts

A figure is a list of parts drawn back to front. Coordinates are figure
units: the feet are at 0, up is negative y, and +x is the way they face.
People stand about 45–53 tall. Every parameter is optional and has a default,
so `{ "part": "cloak" }` already draws a cloak. Parts take their colours
from the paint style (stage, field-guide plate or locked shadow), so one
figure works everywhere.

| Part | Draws | Parameters |
| --- | --- | --- |
| `legs` | Two walking legs from the hips. | `hipY`, `spread`, `width` |
| `frogLegs` | Bent, splayed legs. | `hipX`, `hipY`, `kneeX`, `kneeY`, `width`, `footWidth` |
| `body` | An oval torso. | `x`, `y`, `rx`, `ry`, `shade` (`body`, `dark` or `skin`) |
| `sheen` | A faint highlight on the body. | `x`, `y`, `rx`, `ry`, `alpha` |
| `cloak` | A cloak with a ragged hem and an optional raised collar. | `top`, `hem`, `width`, `flare`, `collar` |
| `gown` | A fitted bodice and a long skirt. | `top`, `waist`, `hem`, `width`, `flare` |
| `bandages` | Wrapping lines across the body. | `top`, `bottom`, `width`, `count` |
| `hound` | A whole four-legged hound (pair it with `"quadruped": true`). | `length`, `height`, `glow` |
| `head` | An oval head, bare skin or body-coloured. | `x`, `y`, `rx`, `ry`, `skin` |
| `hood` | A pointed hood with a shadowed face. | `y`, `width`, `height` |
| `hat` | A small crowned hat. | `y`, `width`, `height`, `brim` |
| `horns` | A pair of horns. | `y`, `spread`, `length` |
| `ears` | Pointed ears. | `y`, `spread`, `height` |
| `mouth` | A curved line. | `x`, `y`, `width`, `curve` |
| `eyes` | Two dots, optionally glowing on stage. | `x`, `y`, `gap`, `r`, `glow` |
| `goggleEyes` | Large round eyes with pupils. | `x`, `y`, `r` |
| `strands` | Hanging weed, hair or straw that sways. | `x`, `y`, `count`, `gap`, `length`, `alpha` |
| `arm` | The arm that reaches when they act. | `x`, `y`, `reachX`, `handY`, `liftY`, `width`, `hand` (`none`, `claw` or `webbed`) |
| `tail` | A curling tail. | `x`, `y`, `length`, `curl` |
| `lantern` | A swinging lantern that glows on stage. | `x`, `y` |

Open `styleguide.html` with `pnpm dev` to see the built-in figures in every
pose; `tests/modding.spec.ts` draws every mod figure in every pose and style.

## Keeping it original

Everything in this game comes from folklore or public-domain literature, and
it has to stay that way. Before you share a resident, read
`docs/ip-audit.md`: it lists names, phrases and silhouettes that must not
appear. `tests/ip.spec.ts` scans `mods/` with everything else, so a mod that
uses one of those terms fails the build.

## Shipping it with the game

The command line takes any file with `--mod`. To bundle a resident into the
browser game as well:

1. Put the file in `src/sim/residents/`.
2. Register it the way `src/sim/archetypes/lakeling.ts` does: import the
   JSON and call `registerResident()`.
3. Add its id to `PLAYABLE` in `src/sim/monsters.ts` and a row to
   `docs/ip-audit.md`.
4. Write `features/<id>.feature` and its spec, then run `pnpm check`.
