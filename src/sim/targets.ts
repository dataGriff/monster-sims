/**
 * Targeted actions (MM-54): the plan may name who or what an action is aimed
 * at. Untargeted plans behave exactly as before, random picks included.
 */
import { emit, type Ctx } from './context.ts';
import { t } from './i18n.ts';
import type { ActionKind, Monster, NightPlan, Townie } from './types.ts';

/** Which kind of thing each action can be aimed at. */
export const TARGET_KIND: Partial<Record<ActionKind, 'townie' | 'furniture' | 'room'>> = {
  socialise: 'townie',
  feed: 'townie',
  repair: 'furniture',
  lieLow: 'room',
};

/** The townie a resident's action is aimed at tonight, if any and still in the village. */
export function targetTownie(ctx: Ctx, monster: Monster): Townie | undefined {
  const id = monster.assignedTarget;
  if (!id) return undefined;
  return ctx.state.village.townies.find((x) => x.id === id && x.relationship !== 'turned');
}

/** Dusk: copy targets onto residents and report any that make no sense. */
export function assignTargets(ctx: Ctx, plan: NightPlan): void {
  const { state } = ctx;
  for (const m of state.monsters) {
    const target = plan.targets?.[m.id];
    delete m.assignedTarget;
    if (!target) continue;
    const kind = m.assignedAction ? TARGET_KIND[m.assignedAction] : undefined;
    const known =
      kind === 'townie'
        ? state.village.townies.some((x) => x.id === target)
        : kind === 'furniture'
          ? state.house.furniture.some((f) => f.id === target)
          : kind === 'room'
            ? state.house.rooms.some((r) => r.id === target)
            : false;
    if (!known) {
      emit(ctx, 'targetIgnored', t('targets.ignored', { name: m.name, target, action: m.assignedAction ?? 'idle' }), {
        monsterId: m.id,
        data: { target },
      });
      continue;
    }
    m.assignedTarget = target;
  }
}
