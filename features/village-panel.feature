Feature: Hidden systems on show
  The village, workplace heat, room exposure and artefacts were invisible.
  Now each has a place on screen (MM-63).

  Scenario: The village panel lists every townie
    Then each townie shows their job, the hours they keep, an awareness meter, their stage and their fence neighbours

  Scenario: The outspoken and the hunter stand out
    Given the baker is outspoken and the hunter is in town
    Then the baker is marked outspoken and the hunter appears in the panel marked as the hunter

  Scenario: Resident cards show work
    Given the Golem's employer heat is 60
    Then his card shows his level, his run of good shifts and heat 60 with a warning

  Scenario: A sacked resident says so
    Given the Wolf Man has been sacked
    Then his card says there are no shifts to be had

  Scenario: The stage can shade rooms by exposure
    Given the exposure setting is on
    Then each room is washed by its exposure, labelled with the number, and tonight's likeliest target is ringed

  Scenario: The Mummy's plate lists the household's artefacts
    Given the household holds a canopic jar
    Then the Mummy's plate in the field guide lists it

  Scenario: Curses are named in the diary
    When a resident moves an artefact
    Then the diary line says they are now cursed
