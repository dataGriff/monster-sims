Feature: Residents defined as data
  A resident can be written as one JSON file (MM-64): needs, decay, cover
  job, bed, accent, bestiary copy, quirks picked from a library of
  parameterised templates, and a figure assembled from silhouette parts. A
  validator explains what is wrong in plain words. The Lake Creature is
  defined this way, and mods/bogle.json is a worked example. See
  docs/modding.md.

  Scenario: The Lake Creature is pure data
    Then the Lake Creature's module registers no quirks and draws nothing itself
    And it is created from its definition, figure included

  Scenario: The validator explains what is wrong
    Given the Bogle's definition with a bad bedroom, an unknown template, a missing parameter, a mistyped part and a stray part parameter
    Then validation fails with one readable message for each mistake
    And something that is not an object is rejected outright

  Scenario: A need only fills from one action
    Then the Bogle's fun ignores a game night but fills from socialising
    And losses still apply

  Scenario: A need is capped
    Then the Bogle's comfort cannot rise above 70

  Scenario: Every Kth night something happens
    Given a game with the Bogle
    When six nights pass
    Then his lantern is seen over the marsh on nights 3 and 6 only, each time raising Suspicion

  Scenario: Suspicion from his actions is halved
    Then a socialising Bogle who would raise Suspicion by 3 raises it by 1

  Scenario: A data resident brings their own bed, accent, field-guide plate and figure
    Then a household with the Bogle has a heap of straw in the attic
    And his accent and field-guide copy come from his file
    And his figure draws in every pose and style without drawing code

  Scenario: Every part draws on its own defaults
    Then each silhouette part draws something with no parameters given

  Scenario: The command line loads a mod
    When "--mod mods/bogle.json --household count,wolfman,bogle" is parsed
    Then the household is count, wolfman and bogle
    And a mod that is not valid is rejected with its errors listed
    And a mod cannot replace a built-in resident

  Scenario: Every mod in the repository is valid
    Then every file in mods/ passes the validator
    And its accent is legible on the stage and not already taken

  Scenario: The modding guide covers every template and part
    Then docs/modding.md has a row for every quirk template and every silhouette part, naming each parameter
