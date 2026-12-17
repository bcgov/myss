@bus-pass @address-change
Feature: Update Mailing Address for Existing Bus Pass Program Clients
  As an existing BC Bus Pass Program client
  I want to request an address change
  So that my address is updated in ministry records and future correspondence is sent to the correct address.

  # "My personal details" and "my residential" or "mailing address" are those
  # of the fictitious client in e2e/support/busPassClient.ts.

  Background:
    Given I open the bus pass request page
    And I choose the address change service

  @AC1 @submits @live-submit
  Scenario: Submit an address change request successfully
    When I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the request sent is for the address change service

  @AC2 @submits
  Scenario: Update all required address fields
    When I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the request sent carries my residential address

  @AC3
  Scenario Outline: Validate mandatory address fields
    When I enter my personal details
    And I enter my residential address
    And I leave the residential <part> blank
    And I submit the request
    Then I am told "<message>"
    And no request is sent

    Examples:
      | part        | message                           |
      | street      | Street address line 1 is required |
      | city        | City is required                  |
      | province    | An address in BC is required      |
      | postal code | A postal code is required         |

  @AC4
  Scenario Outline: Validate postal code format
    The client's own postal code, V8V 2L8, is accepted in the scenarios that submit.

    When I enter my personal details
    And I enter my residential address
    And I enter the residential postal code "<postal code>"
    And I submit the request
    Then I am told "Invalid postal code format"
    And no request is sent

    Examples:
      | postal code |
      | V8V2L       |
      | 12345       |
      | V8V 2L88    |

  @AC5
  Scenario: Address is validated against recognized address standards
    Canada Post suggests the address as it is typed, and the address must be in BC.

    When I enter my personal details
    And I choose my address from the Canada Post suggestions
    Then my address is filled in from Canada Post
    When I enter the residential province "AB"
    And I submit the request
    Then I am told "An address in BC is required"
    And no request is sent

  @AC6 @submits
  Scenario: Change residential and mailing address together
    When I enter my personal details
    And I enter my residential address
    And I say my mailing address is different
    And I enter my mailing address
    And I submit the request
    Then my request is accepted with a reference number
    And the request sent carries my residential address
    And the request sent carries my mailing address

  @AC7 @submits
  Scenario: Notify client of successful submission
    What happens next is described only by the confirmation message.

    When I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And I am told "We may contact you if we need further information for your request."

  @AC9 @a11y
  Scenario: Accessible address change service
    Automated rules cover part of WCAG 2.1 AA. Testing with assistive
    technology is still done by a person.

    When I say my mailing address is different
    Then I see the section "Mailing address"
    And the page passes the automated WCAG 2.1 AA checks
    When I submit the request using the keyboard
    Then the error summary has focus
    And the page passes the automated WCAG 2.1 AA checks
    When I go to the problem "Phone number is invalid" using the keyboard
    Then the "Phone number" field has focus

  @AC9 @a11y @submits
  Scenario: Confirmation of an address change is accessible
    This checks the page's built-in confirmation. A confirmation message
    published in MySS Administration is checked by a person.

    When I enter my personal details
    And I enter my residential address
    And I submit the request
    Then my request is accepted with a reference number
    And the page passes the automated WCAG 2.1 AA checks
