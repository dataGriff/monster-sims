Feature: Choreographed night playback
  While the diary reveals a night line by line, the stage acts it out
  (MM-60). Each event is one beat: residents walk between rooms, up and down
  the back stair and out of the gate; the Wolf Man's blackout wrecks the
  kitchen; furniture tips over as it breaks; the mob marches up the lane; a
  village window flickers on when the village notices. The stage dims every
  room but the one where the beat happens. Beats are timed by the motion
  tokens, skip jumps to the end and reduced motion shows each beat's end state.

  Scenario: One beat per event, timed by the motion tokens
    Given a night of events
    Then there is one beat per event
    And every beat lasts one of the beat motion tokens

  Scenario: Everyone starts the night at home
    Then before the first beat each resident is idle in their own bedroom

  Scenario: Residents walk to where they act
    Given the Golem repairs and the Count socialises
    Then the Golem's beat walks him from his bedroom to the workshop
    And the Count's beat walks him from the crypt out to the lane

  Scenario: Walks between floors take the back stair, walks out take the gate
    Then a walk from the crypt to the attic climbs the back stair
    And a walk from the attic to the lane passes the gate
    And halfway along a walk the resident is between the two places

  Scenario: The Wolf Man's blackout wrecks the kitchen
    Given the full moon rises on night 7
    Then the blackout beat focuses on the kitchen, shakes the house
    And walks the Wolf Man to the kitchen
    And breaks the kitchen furniture that was whole at dusk

  Scenario: Breakage tips the furniture over as it happens
    Given the Golem breaks the piano
    Then partway through the beat the piano is tilting and not yet broken
    And at the end of the beat it is broken

  Scenario: The mob marches up the lane
    Given the mob attacks the parlour
    Then the mob's progress runs from the village to the gate during the beat
    And the parlour's furniture breaks

  Scenario: The village notices
    Given an action that raises Suspicion at night
    Then a village window flickers on during its beat
    And the dawn Suspicion beat counts up from the old figure to the new

  Scenario: Dawn brings everyone home
    Then at the first dawn beat everyone who was out walks home

  Scenario: Reduced motion shows each beat's end state
    Given animation is off
    Then every beat lasts the reduced reveal step
    And partway through a beat the stage already shows its end state

  Scenario: Skip lands on the night's end state
    Then the last keyframe has the same residents and broken furniture as the game

  Scenario: The stage dims all but the focused room
    Then drawing with a focus on the kitchen differs from drawing with none
    And drawing with no choreography is unchanged
