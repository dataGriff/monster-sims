Feature: Household relationships
  Every pair of residents has an opinion of each other, from -100 to 100
  (MM-56). Friends are at 25 or more, rivals at -25 or less.

  Scenario: Some pairs start with history
    Then the Wolf Man and Y Gwyllgi start at -35, the Bride and the Golem at -35, the Wolf Man and the Golem at -12, and the Count and the Golem at +10

  Scenario: A good game night brings people together
    When everyone plays a game night in a calm house
    Then every pair's opinion rises by 8

  Scenario: Working while a housemate idles breeds resentment
    When the Golem works a shift and the Count does nothing
    Then their opinion of each other falls by 4

  Scenario: Friends get more from a game night
    Given the Count and the Golem are friends
    When they play a game night together
    Then each gets 5 more fun than strangers would

  Scenario: Rivals fight each other, not someone at random
    Given the Wolf Man and the Golem are bitter rivals in a calm house
    Then over a spread of nights the only fights are between those two, and each fight sours them further

  Scenario: A resident with a rival and no friend broods
    Given the Wolf Man and the Golem are rivals and neither has a friend in the house
    When dawn comes
    Then both brood and grow angrier, and the Count, who has no rival, does not

  Scenario: Moving an artefact sours the Mummy
    When the Golem moves one of the Mummy's artefacts
    Then the Mummy thinks 12 less of him

  Scenario: An accident sours the household
    When the Count has an accident at dawn
    Then everyone else thinks 4 less of him

  Scenario: The diary reports friendships and feuds
    When a pair crosses into friendship
    Then the diary says they are friends now

  Scenario Outline: Pair interactions
    Given a household with <a> and <b>
    When the "<event>" interaction plays
    Then the diary tells it and their opinion moves <direction>

    Examples:
      | event           | a          | b        | direction |
      | lateSupper      | the Count  | Wolf Man | up        |
      | chewedTools     | Wolf Man   | Golem    | down      |
      | shedding        | Wolf Man   | Count    | down      |
      | chess           | the Count  | Golem    | up        |
      | prank           | Invisible  | Count    | down      |
      | guardsArtefacts | Mummy      | Golem    | down      |
      | howlingMatch    | Wolf Man   | Gwyllgi  | down      |
      | serenade        | Phantom    | Bride    | up        |
      | helpingHand     | Hunchback  | Golem    | up        |
      | bathHog         | Lakeling   | Count    | down      |

  Scenario: The HUD shows friendships and feuds
    Then the household panel lists every pair with its standing and score

  Scenario: Drama happens in a meaningful share of runs
    Then pair interactions happen in most standard 7-night runs (the fight rate is a balance band, 15–50%)
