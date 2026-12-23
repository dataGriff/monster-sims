Feature: Night forecast
  Before committing, the plan shows what the drafted night tends to bring,
  from fifty simulated tries on copies of the state (MM-55).

  Scenario: The forecast never touches the real game
    Given a game in progress
    When the drafted plan is forecast
    Then the game state, its RNG and its log are exactly as they were

  Scenario: The forecast is deterministic and sampled
    Then forecasting the same plan twice gives the same answer from 50 samples

  Scenario: It reports a Suspicion range and the main risks
    Then the forecast gives the 10th, 50th and 90th percentile of Suspicion at dawn and the chance of the mob, the hunter, a failed shift, a breakage, a move-out and losing

  Scenario: It responds to the plan
    Then sending everyone to the inn forecasts more Suspicion than sending everyone to work

  Scenario: It warns of needs going critical
    Given the Wolf Man's hunger is 21 and he is told to sleep
    Then the forecast lists his hunger as going critical

  Scenario: On harsh it is rough
    Then a harsh-difficulty forecast rounds Suspicion to tens and says so

  Scenario: It is quick
    Then fifty samples take well under a second

  Scenario: The plan shows it and the player can turn it off
    Then the plan view shows a labelled, polite live region with the forecast when one is given, and none when the setting is off
