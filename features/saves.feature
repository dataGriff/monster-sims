Feature: Autosave, save slots and undo
  The browser saves the run after every night and offers to continue it on
  the next visit. Three named slots hold saves that can be exported to and
  imported from a file. The last night can be undone, once a night on harsh
  (MM-61). Saves are versioned; older versions still load.

  Scenario: A version 1 save still replays to the same log
    Given the version 1 save in tests/fixtures/save-v1.json
    When it is loaded
    Then the replayed log matches the digest recorded with it

  Scenario: Saves carry a version, a name, a time and a digest
    Given a run three nights in
    When it is saved as "Before the wedding"
    Then the save is version 2 with that name, the time and the log digest
    And loading it checks out against the digest

  Scenario: A save from a different build is spotted
    Given a save whose digest does not match its replay
    Then the loader reports that it does not match

  Scenario: Unknown versions are refused
    Then a save marked version 3 is refused with a message about the version

  Scenario: The run is autosaved after every night
    Given a store with no autosave
    When a night is autosaved
    Then the autosave resumes to the same night and Suspicion

  Scenario: Finished runs do not offer to continue
    Given an autosave of a run that has ended
    Then there is nothing to resume

  Scenario: The continue prompt offers Continue and New run
    Given a resumable run
    Then the prompt shows the seed and the night, with Continue and New run buttons

  Scenario: Three named slots
    Given a run saved to slot 2 as "Slot 2"
    Then the slots list three entries, the second naming the seed and night
    And the other two are empty

  Scenario: Slots round-trip through a file
    Given a slot's save written out as JSON
    When the file is read back and parsed
    Then it loads to the same run

  Scenario: A corrupt slot is treated as empty
    Given slot 1 holds text that is not a save
    Then slot 1 reads as empty

  Scenario: Undo replays the run without its last night
    Given a run four nights in
    When the last night is undone
    Then the run is at night three exactly as it was before night four

  Scenario: Undo is offered in the plan
    Given a run one night in
    Then the plan has an enabled "Undo last night" button
    And it is disabled at night zero and when undo is blocked
