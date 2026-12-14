@bus-pass @replacement
Feature: Request Replacement Bus Pass
  As an existing Bus Pass Program client
  I want to request a replacement bus pass
  So that I can continue using BC Bus Pass Program services.

  # "My personal details" and "my residential address" are those of the
  # fictitious client in e2e/support/busPassClient.ts.

  Background:
    Given I open the bus pass request page
    And I choose the replacement service

  @RP1 @RP3 @submits @live-submit
  Scenario: Successfully request a replacement bus pass
    This also covers "Submit replacement request", which describes the same journey.

    When I acknowledge that my lost or stolen pass will be cancelled
    And I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the request sent is for the replacement service

  @RP2
  Scenario: Display replacement cost for replacement requests
    The cost note starts "You will be billed $10 if this is your first replacement pass".
    The required acknowledgement is that the lost or stolen pass will be cancelled.

    Then I see the replacement cost note
    When I enter my personal details
    And I enter my residential address
    And I submit the request
    Then I am told "Acknowledgement is required"
    And no request is sent

  @RP4 @submits
  Scenario: Applicant receives submission confirmation
    The confirmation states no processing timeline.

    When I acknowledge that my lost or stolen pass will be cancelled
    And I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And I am told "We may contact you if we need further information for your request."

  @RP5 @a11y
  Scenario: Accessible replacement request service
    Automated rules cover part of WCAG 2.1 AA. Testing with assistive
    technology is still done by a person.

    Then I see the replacement cost note
    And the page passes the automated WCAG 2.1 AA checks
    When I submit the request using the keyboard
    Then the error summary has focus
    And the page passes the automated WCAG 2.1 AA checks
    When I go to the problem "A last name is required" using the keyboard
    Then the "Last name" field has focus

  @RP5 @a11y @submits
  Scenario: Confirmation of a replacement request is accessible
    This checks the page's built-in confirmation. A confirmation message
    published in MySS Administration is checked by a person.

    When I acknowledge that my lost or stolen pass will be cancelled
    And I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the page passes the automated WCAG 2.1 AA checks
