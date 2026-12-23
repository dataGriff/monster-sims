Feature: Upkeep and pacing
  Long runs need a way to recover (MM-53). Wages buy upgrades that slow the
  decay of needs, a purse for the church roof buys Suspicion down, contented
  residents calm down faster, and long runs are paced in acts.

  Scenario: An upgrade slows a need's decay for everyone
    Given the household has put in an indoor privy
    When a night passes
    Then everyone's bladder falls 7 less than it would have

  Scenario: The copper bath makes a night in a proper soak
    Given the household has a copper bath
    When the Wolf Man lies low
    Then his hygiene rises by 40, not 15

  Scenario: A whole bed is a comfort
    Given the Wolf Man sleeps in his own intact cot
    Then his comfort rises by 10, and by 20 with feather beds

  Scenario: A purse for the church roof, once a night
    Given the household has 30 coin
    When the plan buys the donation twice
    Then Suspicion falls by 8 once and the second purse is refused

  Scenario: Contented residents calm down faster
    Given every need the Golem cares about is at 50 or more
    When dawn comes
    Then his anger falls by 10, not 5

  Scenario: Rumour grows with how much happened
    Given one thing raised Suspicion tonight
    Then the rumour is 3, and never more than the difficulty's 5

  Scenario: A fortnight has acts
    Given a 14-night run
    Then the harvest festival comes on night 4 (Suspicion −10), the hunter is sent for on night 8 and stays three nights whatever the Suspicion, and the last night is the reckoning

  Scenario: Seven-night runs have no acts
    Then a 7-night run has no festival, no sending for the hunter and no reckoning
