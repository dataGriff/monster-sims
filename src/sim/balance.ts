/**
 * The tuning surface (MM-52, MM-53): the numbers that decide how hard the
 * game is, in one place, so `pnpm balance` can be read against them. Change a
 * value here, run `pnpm balance`, and commit docs/balance.md with it.
 */
export const BALANCE = {
  /** A need below this causes trouble (neglect.ts); LOW_NEED (20) is only the warning. */
  trouble: 35,
  /** Added to every resident's cover-job relief (a successful shift lowers Suspicion by relief). */
  coverReliefDelta: 0,
  /** Suspicion from a botched shift. */
  coverFailSuspicion: 6,
  /** Extra chance a shift goes wrong once the village gossips (Suspicion 40+). */
  gossipFailPenalty: 0.1,
  /** Extra chance once the hunter is in town (Suspicion 70+). */
  hunterFailPenalty: 0,
  /** Suspicion from an evening at the inn. */
  socialSuspicion: 3,
  /** Feeding outdoors when not hungry: the village finds a body nobody needed (Suspicion). */
  overfeedSuspicion: 6,
  /** Hunger at or above which feeding outdoors counts as overfeeding. */
  overfeedAt: 55,
  /** Added to the difficulty's rumour after a noisy night. */
  rumourDelta: 0,
  /**
   * MM-53: rumour grows with how much happened. With this set, rumour is
   * rumourBase + one per thing the village noticed, up to the difficulty's
   * rumour; 0 restores a flat rumour on any noisy night.
   */
  rumourBase: 2,
  /** Neglect: Suspicion from a starving resident's feeding run, a bored one's night out, an unwashed one in the lane. */
  starvingSuspicion: 6,
  boredSuspicion: 8,
  unwashedSuspicion: 4,
  /** Unseen household: Suspicion per unseen night beyond the grace, growing each night. */
  unseenStep: 3,
  /** MM-53: Suspicion bought off by a donation to the church roof. */
  charityRelief: 8,
  /** MM-53: extra anger lost at dawn by a resident whose cared-about needs are all at or above contentAt. */
  contentAnger: 5,
  contentAt: 50,
};

export type BalanceKey = keyof typeof BALANCE;
