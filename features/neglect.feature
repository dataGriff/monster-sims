Feature: Neglect
  A need left to fall below 35 stops being a number and becomes an incident,
  in character. A household nobody sees is talked about. Lying low wears off.
  Together these make doing nothing a losing strategy (MM-52).

  Scenario: A starving resident goes out to feed whatever the plan says
    Given the Wolf Man's hunger is 20 and he is told to lie low
    When the night is resolved
    Then he goes out to feed clumsily instead, his hunger rises by 35 and Suspicion by 6

  Scenario: A bored resident goes out on the town
    Given the Golem's fun is 10 and he is told to sleep
    When the night is resolved
    Then he goes out instead, his fun rises by 25 and Suspicion by 8

  Scenario: An exhausted resident may fall asleep on the job
    Given the Wolf Man's energy is 10 and he is sent to his cover job on a seed where the roll fails
    When the night is resolved
    Then he falls asleep halfway through and the shift never happens

  Scenario: Unwashed, lonely, miserable and desperate residents each cause trouble at dawn
    Given needs below 35 for hygiene, social, comfort and bladder
    When dawn comes
    Then the village notices the smell, anger rises, rest suffers and the whole house knows about the accident

  Scenario: The village notices a household it never sees
    Given nobody goes to work or the inn for three nights
    Then the first unseen night is forgiven, the second costs 3 Suspicion and the third 6

  Scenario: Lying low wears off and then wears on them
    Given the Count lies low three nights running
    Then the relief falls from 3 to 1 to nothing and the third night costs fun instead

  Scenario: Feeding when not hungry is noticed, unless someone volunteers
    Given the Count is not hungry
    When he feeds outdoors
    Then someone in the village is missed (Suspicion +6), but not if a confidant gives willingly

  Scenario: A quiet night buys no calm above the baseline
    Given Suspicion is 50 and nothing happens
    Then Suspicion stays 50

  Scenario: Doing nothing loses
    Then over 40 seeds of a standard 7-night run, the idle and all-lie-low strategies win none
