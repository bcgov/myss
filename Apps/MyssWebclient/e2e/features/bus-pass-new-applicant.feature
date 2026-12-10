@bus-pass @new-applicant
Feature: Submit a Bus Pass Request
  As a BC citizen eligible for the Bus Pass Program
  I want to submit my bus pass request correctly
  So that I can receive my bus pass in a timely manner.

  # "My personal details" and "my residential address" are those of the
  # fictitious client in e2e/support/busPassClient.ts.

  Background:
    Given I open the bus pass request page
    And I choose the new applicant service

  @NA1
  Scenario: Start a new bus pass application
    Then I see the eligibility criteria note
    And I am asked to confirm I have read the eligibility criteria
    And I am asked for my eligibility category
    And I see the section "Tell us about yourself"
    And I see the section "Enter your address information"
    And I do not see the replacement cost note

  @NA2 @submits @live-submit
  Scenario: Complete the application successfully
    The form is a single page, so there are no sections to move through.

    When I confirm I have read the eligibility criteria
    And I choose the eligibility category "over 65"
    And I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the request sent carries my eligibility answers for "over 65"
    And the request sent carries my personal details
    And the request sent carries my residential address

  @NA3
  Scenario: Display eligibility requirements before submission
    Then I see the eligibility criteria note
    When I enter my personal details
    And I enter my residential address
    And I submit the request
    Then I am told "Acknowledgement is required"
    And I am told "A selection is required"
    And no request is sent

  @NA4
  Scenario Outline: Display required supporting documents
    The form lists no documents. It tells applicants on a First Nations reserve
    that the program will contact them for documentation their band office completes.

    When I choose the eligibility category "First Nations reserve"
    Then I see the band office documentation note
    When I choose the eligibility category "<other category>"
    Then I do not see the band office documentation note

    Examples:
      | other category |
      | over 65        |
      | neither        |

  @NA7
  Scenario: Validate mandatory fields
    When I submit the request
    Then I am told "Acknowledgement is required"
    And I am told "A selection is required"
    And I am told "Social Insurance Number (SIN) is required"
    And I am told "A last name is required"
    And I am told "A first name is required"
    And I am told "A date of birth is required"
    And I am told "Phone number is invalid"
    And I am told "Preferred method of communication is required"
    And I am told "Street address line 1 is required"
    And I am told "City is required"
    And I am told "An address in BC is required"
    And I am told "A postal code is required"
    And no request is sent

  @NA9 @submits
  Scenario: Submit a complete application
    When I confirm I have read the eligibility criteria
    And I choose the eligibility category "over 65"
    And I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the request sent is for the new applicant service

  @NA10 @submits
  Scenario: Applicant receives submission confirmation
    What happens next is described only by the confirmation message.

    When I confirm I have read the eligibility criteria
    And I choose the eligibility category "neither"
    And I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And I am told "We may contact you if we need further information for your request."

  @NA11 @submits
  Scenario: Applicant submits application with missing optional documents
    When I confirm I have read the eligibility criteria
    And I choose the eligibility category "First Nations reserve"
    Then I see the band office documentation note
    When I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number

  @NA13 @a11y
  Scenario: Application is accessible
    Automated rules cover part of WCAG 2.1 AA. Testing with assistive
    technology is still done by a person. The form has no uploads, so none
    are checked.

    When I choose the eligibility category "First Nations reserve"
    Then I see the band office documentation note
    And the page passes the automated WCAG 2.1 AA checks
    When I submit the request using the keyboard
    Then the error summary has focus
    And the page passes the automated WCAG 2.1 AA checks
    When I go to the problem "Social Insurance Number (SIN) is required" using the keyboard
    Then the "Social Insurance Number (SIN)" field has focus

  @NA13 @a11y @submits
  Scenario: Confirmation of an application is accessible
    This checks the page's built-in confirmation. A confirmation message
    published in MySS Administration is checked by a person.

    When I confirm I have read the eligibility criteria
    And I choose the eligibility category "over 65"
    And I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the page passes the automated WCAG 2.1 AA checks
