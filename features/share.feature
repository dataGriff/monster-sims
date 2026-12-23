Feature: Daily challenge, share links and replays
  Each calendar day has one seed, household and difficulty, the same for
  everyone, and the best score for it is kept locally. A finished run packs
  into a link whose fragment encodes the seed, the options and every plan;
  opening it plays the run back night by night (MM-59).

  Scenario: The daily challenge comes from the date alone
    Then the options for "2026-12-23" are the same every time
    And the options for "2026-12-24" differ from them

  Scenario: The daily challenge is a seven-night run with three residents
    Then every day in December 2026 has three distinct residents, a difficulty and stories on

  Scenario: The valley turns up some days
    Then at least one day in 2026 is set in the valley

  Scenario: The best daily score is kept
    Given two runs recorded for the same day
    Then the day's best is the higher of the two

  Scenario: A link reproduces the run's log
    Given a finished seven-night run with stories, builds, choices and targets
    When it is encoded and decoded
    Then the decoded save replays to exactly the same log

  Scenario: A 28-night run fits in under 2000 characters
    Given a 28-night sandbox run played by the greedy bot
    Then its link is shorter than 2000 characters and replays exactly

  Scenario: Options survive the link
    Given a run in the valley on harsh with a chosen household
    Then the decoded options match the original

  Scenario: Bad links are refused
    Then a link that is not a run, or has an unknown action code, is refused

  Scenario: The replay viewer has play, pause and step
    Given a shared run being replayed at night 2 of 7
    Then the replay panel shows Play, Step, Restart and Play it yourself
    And while playing it shows Pause and Step is disabled
