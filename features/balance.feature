Feature: Balance harness
  Scripted strategies stand for kinds of play: doing nothing, hiding, random,
  reckless, sensible (greedy) and the default rotation. The harness plays
  many seeds with each and reports how the game went, so tuning is measured
  rather than guessed. `pnpm balance` writes docs/balance.md.

  Scenario: Every strategy plays a whole run
    Then each strategy finishes a 7-night run on seed 1 with a won or lost result

  Scenario: The harness is deterministic
    When the same strategy, difficulty, run length and seeds are measured twice
    Then both reports are identical

  Scenario: The report covers what matters
    Then a report gives the win rate, average peak and final Suspicion, the average losing night and how often every tracked system fired

  Scenario: Only winnable run lengths are offered
    Given the run lengths the CLI and the browser offer
    Then the greedy bot wins at least 25% of standard runs at each

  Scenario: Every target band holds
    Then for every band in src/sim/bots/targets.ts the measured win rate on the CI sample lies inside it
