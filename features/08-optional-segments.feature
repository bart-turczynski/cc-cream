Feature: Optional segments — effort and thinking
  As a power user
  I want effort and thinking indicators I can switch on
  So that I can watch settings that affect burn and cache

  # PRD §4.2. On by default. Null-checked: absent on models/CC versions that don't
  # provide them (effort/thinking arrived in CC 2.1.119, below the 2.1.132 minimum), so they stay hidden
  # even when enabled.

  Scenario: On by default
    Given default config
    And stdin with effort.level "high" and thinking.enabled true
    When cc-cream runs
    Then the effort segment shows "high"
    And the thinking segment indicates thinking is on

  Scenario: Effort renders its level when enabled
    Given config { "segments": { "effort": { "on": true } } }
    And stdin with effort.level "high"
    When cc-cream runs
    Then the effort segment shows "high"

  Scenario: Thinking renders a boolean indicator when enabled
    Given config { "segments": { "thinking": { "on": true } } }
    And stdin with thinking.enabled true
    When cc-cream runs
    Then the thinking segment indicates thinking is on

  Scenario: Enabled but absent in stdin stays hidden (older CC or model without effort)
    Given config { "segments": { "effort": { "on": true } } }
    And stdin with no effort field
    When cc-cream runs
    Then the effort segment is not rendered
    And cc-cream exits 0
