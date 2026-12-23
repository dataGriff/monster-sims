Feature: Endings
  A run ends in one of eight ways, each with a title and an epilogue (MM-57).
  Losing: the manor falls, the household flees, or it splits up. Winning:
  the village turned, embraced by the village, destitute, split, a quiet
  survival, or plain survival, checked in that order.

  Scenario: The manor has fallen
    Given the mob reaches the door and nobody was lying low
    Then the run ends "The manor has fallen"

  Scenario: Fled in the night
    Given the mob reaches the door while someone was lying low
    Then the run ends "Fled in the night"

  Scenario: The household split (lost)
    Given every resident has moved out
    Then the run ends "The household split"

  Scenario: The village turned
    Given three villagers have been turned when the last night ends
    Then the run ends "The village turned"

  Scenario: Embraced by the village
    Given three villagers are allies when the last night ends
    Then the run ends "Embraced by the village"

  Scenario: Two allies and a clean census are enough
    Given two allies and the manor on the census roll
    Then the run ends "Embraced by the village"

  Scenario: Destitute
    Given every resident has been sacked when the last night ends
    Then the run ends "Destitute"

  Scenario: The household split (won)
    Given someone moved out during a run that survived
    Then the run ends "The household split", with how many left in the epilogue

  Scenario: A quiet survival
    Given Suspicion is below 30 when the last night ends
    Then the run ends "A quiet survival"

  Scenario: The household survived
    Given none of the above
    Then the run ends "The household survived"

  Scenario: The end card and summary name the ending
    Then the summary event carries the ending, an ending event carries the epilogue, and the plan's curtain shows both
