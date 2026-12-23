Feature: First-night tutorial
  An optional guided first run on a fixed seed walks through one night
  (MM-62). Short callouts sit beside the real controls: the HUD, Suspicion
  and its thresholds, household anger, a resident and their field note, a
  first plan made together, the forecast, running the night and reading the
  diary. It runs by itself only on a first visit, can be skipped, and can be
  played again from Settings.

  Scenario: The tour covers the HUD, the plan, the night and the diary
    Then the steps point at the stage, the night pips, Suspicion, household anger, a resident, the plan, the forecast, the run button, the diary and the run setup

  Scenario: Every callout is anchored to a control that exists
    Given the tutorial game after its first night
    Then every step's target is found in the rendered views or page sections

  Scenario: Suspicion is explained with its thresholds
    Then the Suspicion step names the gossip, hunter and mob thresholds

  Scenario: The copy comes from the field guide
    Then the resident step quotes the Count's field note
    And the plan step quotes the Golem's

  Scenario: The first plan is made together
    Given the tutorial seed
    When the suggested plan is run
    Then the night is survived without the village growing alarmed
    And the plan step offers "Set this plan for me"

  Scenario: Running the night is what moves the tour on
    Then the run step has no Next button and says to run the night

  Scenario: The diary step reads the first lines back
    Given the suggested plan has been run
    Then the diary step quotes the night's first diary lines

  Scenario: It can be skipped from any step
    Then every callout has a "Skip tutorial" button

  Scenario: It runs by itself only on a first visit
    Then it starts automatically only when it has never been seen, no runs were played, nothing is waiting to resume and no link was opened

  Scenario: It can be played again from Settings
    Then the settings panel offers "Play the tutorial again"

  Scenario: The tutorial is remembered
    Given saved settings with the tutorial seen
    Then loading settings remembers it
