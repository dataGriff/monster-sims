Feature: Score, records and achievements
  A finished run is scored from nights survived, final Suspicion, residents
  kept and lost, allies made and the ending, scaled by difficulty (MM-58).
  The browser keeps a run history, personal bests and achievements, and
  achievements unlock residents, defences and the valley.

  Scenario: The score is broken down line by line
    Given a seven-night run won with three residents and Suspicion 30
    Then the score has lines for nights, calm, residents, lost, allies and ending
    And the total is the sum of the lines

  Scenario: Harsh pays more than gentle for the same run
    Given the same finished run on gentle, standard and harsh
    Then the harsh score is highest and the gentle score lowest

  Scenario: Losing residents costs points
    Given a won run where one resident moved out
    Then the "lost" line is negative

  Scenario: The epitaph names the seed, the ending and the household
    Given a finished run
    Then its epitaph mentions the seed, the ending title and who is at home

  Scenario: There are at least fifteen achievements
    Then there are at least 15 achievements with titles and descriptions

  Scenario: Winning earns "Still standing"
    Given a won run
    Then the "firstNight" achievement is earned

  Scenario: Promoted twice
    Given a run where one resident was promoted twice
    Then the "promotedTwice" achievement is earned

  Scenario: Converting the hunter
    Given the hunter has become a confidant
    Then the "turnTheHunter" achievement is earned

  Scenario: Three allies
    Given three villagers are allies
    Then the "threeAllies" achievement is earned

  Scenario: The drawbridge was never needed
    Given a won run with the drawbridge built and no mob at the door
    Then the "drawbridgeUnneeded" achievement is earned

  Scenario: A full moon with nothing broken
    Given the Wolf Man was home through a full moon and nothing broke
    Then the "cleanFullMoon" achievement is earned
    But a full moon with broken furniture does not earn it

  Scenario: New runs start with the trio only
    Given a profile with no achievements
    Then only the Count, the Wolf Man and the Golem can be chosen
    And no defences and not the valley are unlocked

  Scenario: Achievements unlock residents, defences and the valley
    Given a profile with "firstNight" and "fortnight"
    Then the Mummy, the drawbridge, the valley and the Welsh set are unlocked

  Scenario: Everything unlocked
    Given the "everything unlocked" setting is on
    Then every playable resident and every defence is unlocked

  Scenario: A finished run is recorded with new achievements
    Given an empty profile
    When a won run is recorded
    Then the history holds one run with its score and epitaph
    And "firstNight" is reported as new the first time only

  Scenario: Personal bests by difficulty
    Given recorded runs on standard and harsh
    Then the best score per difficulty is the highest of each

  Scenario: The history is capped
    Given sixty recorded runs
    Then the history keeps the latest fifty

  Scenario: Broken storage is survived
    Given storage that throws on every call
    Then loading the profile gives an empty profile and recording does not throw

  Scenario: The end panel shows the breakdown and the share link
    Given a finished run
    Then the plan shows a score table with a total, the epitaph and a share link

  Scenario: Locked defences are marked in the catalogue
    Given the drawbridge is locked
    Then its catalogue tile says how to unlock it and cannot be ticked

  Scenario: The records panel lists achievements and what they unlock
    Given a profile with "firstNight"
    Then the records list it as earned and say it unlocks the Mummy
    And locked residents in the setup say which achievement opens them

  Scenario: The bestiary says how to unlock an unmet resident
    Given the Phantom is locked
    Then its unobserved plate names the achievement that unlocks it
