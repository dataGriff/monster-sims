Feature: Targeted actions
  The plan may say who or what an action is aimed at (MM-54). Untargeted
  plans behave exactly as before.

  Scenario: Socialising with a chosen villager
    Given the Wolf Man is told to socialise with the innkeeper
    When the night is resolved
    Then he spends the evening with the innkeeper and nobody else

  Scenario: Looking for someone who is not about at night
    Given the Wolf Man is told to socialise with the miller, who keeps day hours
    Then the log says he went looking for the miller, and he meets someone else

  Scenario: Charming a chosen villager advances that villager
    Given the Count is told to socialise with the constable
    Then the constable becomes his friend

  Scenario: The Count will not feed on a friend
    Given the baker is the Count's friend
    When he is told to feed on the baker
    Then he refuses, goes hungry, and the log says why

  Scenario: Feeding on a chosen stranger
    Given the Count is told to feed on the sexton
    Then the sexton is the one who wakes up pale

  Scenario: Repairing a chosen item first
    Given the stove and the armchair are broken
    When the Golem is told to repair the armchair
    Then the armchair is mended first

  Scenario: Lying low in a room draws its curtains
    Given the parlour is the most exposed room
    When the Count lies low in the parlour
    Then the parlour's exposure is 0 tonight and someone else's room is the most exposed

  Scenario: A target that makes no sense is reported and ignored
    Given the Golem is told to sleep aimed at the baker
    Then the log says the target was ignored and he sleeps as usual

  Scenario: Plan JSON can aim an action
    Given the plan night { "count": { "action": "socialise", "target": "baker" } }
    Then it parses to night { count: socialise } with target baker

  Scenario: Untargeted plans are unchanged
    Then a run of the default plan without targets gives the same log as before targets existed
