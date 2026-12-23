Feature: Story arcs
  Four multi-night arcs of three beats each (MM-57). Each beat is a story card
  with branches; the choice is made on the plan (choices keyed "arc.beat")
  and the first branch is the cautious default. Flags set early decide what
  later beats do. At most two arcs run at once and an arc's beats are two
  nights apart. Arc state lives in GameState.

  Scenario: An arc unfolds over several nights
    Given the stray arc has begun
    Then its beats play two nights apart, numbered 1 of 3 to 3 of 3, and then it is over

  Scenario: The stray becomes a resident
    When the household feeds it, lets it in and gives it a room
    Then a new resident moves in (the Hunchback at the manor, a hound in the valley) and the arc ends "adopted"

  Scenario: A stray turned away twice goes for good
    When the household shoos it and bars the door
    Then it is not seen again and the arc ends "gone" after two beats

  Scenario: A fed stray does not take no for an answer
    When the household feeds it and then bars the door
    Then it howls at the gate and Suspicion rises

  Scenario: The investigator is satisfied by a good story
    When the household feeds him a story, invites him in and bluffs at the gate
    Then he leaves satisfied and Suspicion falls

  Scenario: The investigator sees through a bluff
    Given Suspicion is 60
    When the household keeps away, invites him in and bluffs at the gate
    Then he sends for a hunter, who is in town, and the arc ends "unconvinced"

  Scenario: Dancing at the wedding under a full moon
    Given the Wolf Man lives at the manor and the third beat falls on a full moon
    When the household stays for the dancing
    Then it ends in scandal and Suspicion rises by 12

  Scenario: The census forged
    Given there are 20 coin in the tin
    When the household pays a forger, answers the door and waits for the returns
    Then the manor is on the roll and the tin is 10 lighter

  Scenario: Hiding from the census while someone goes out
    When the household plans to hide and the Golem is sent to work that night
    Then the census-taker sees him leave and Suspicion rises by 2

  Scenario: The plan card shows the beat and the plan carries the choice
    Given an arc beat is due at the next dusk
    Then the plan view shows its card with every branch, and choosing a branch puts it in the plan's choices

  Scenario: Arc state survives a save
    Then a run with arcs saved and loaded has the same arcs, flags and log

  Scenario: The forecast never advances an arc
    Then forecasting the night leaves the arcs exactly as they were

  Scenario: At most two arcs at once
    Given two arcs are running
    Then no third arc starts until one is over
