@account-context
Feature: Select Account Creation Context
  As a user creating a MySS account
  I want to specify who the account is being created for
  So that the system can collect the appropriate information and authorization requirements

  # The scenario titles come from the business's test script. Where the product
  # differs from the script, the scenario checks what the product does and says
  # how it differs. A context's own questions appear on the same page as soon as
  # it is chosen; Continue then leads to the sign-in options. The script's "User
  # cannot continue without selecting a context" has no scenario: Self is chosen
  # when the page opens, so there is always a choice.

  Background:
    Given I am on the MySS home page
    And I choose to create an account

  # Account creation context selection

  @C1
  Scenario: Account Creation Context page is displayed before authentication method selection
    Then I am asked who the account is for
    And I am not offered a way to sign in yet

  @C2
  Scenario: All account creation context options are displayed
    The page words each context as a sentence.

    Then I can say the account is for any of these:
      | context              | option                                                                          |
      | Self                 | I’m making an account for myself (and family, if applicable)                    |
      | With Helper          | I’m making an account for myself with help from someone else                    |
      | Legal Representative | I’m a legal representative who is creating an account on behalf of someone else |
      | Parent for Minor     | I’m a parent making an account for a minor child                                |
    And the account is for "Self" until I choose otherwise

  # Self context

  @C4
  Scenario: Self context displays all available authentication methods
    When I say the account is for "Self"
    And I continue past the questions
    Then I am offered registration with BC Services Card and Basic BCeID

  @C5
  Scenario: User proceeds through Self context
    When I say the account is for "Self"
    Then I am not asked for my details as a representative
    When I continue past the questions
    Then I am offered registration with BC Services Card and Basic BCeID

  # With Helper context

  @C6
  Scenario: With Helper context displays helper authorization question
    The question appears on the same page as soon as With Helper is chosen.

    When I say the account is for "With Helper"
    Then I am asked whether my information may be shared with my helper

  @C7
  Scenario: Authentication methods available for With Helper context
    When I say the account is for "With Helper"
    And I continue past the questions
    Then I am offered registration with BC Services Card and Basic BCeID

  @C8
  Scenario: Helper authorization document upload is displayed when authorization is granted
    The page links to the HR3189 form, Consent to Disclosure of Information, and
    offers one upload for the signed form; there is no second upload.

    When I say the account is for "With Helper"
    And I answer "Yes" to sharing my information with my helper
    Then I am offered the Consent to Disclosure of Information form to fill in
    And I can attach the signed form

  @C9 @fakes-sign-in
  Scenario: Authorized helper uploads required documents
    The signed form is kept in the browser tab until the citizen signs in, and is
    uploaded only then, as the signed-in citizen.

    Given I am a citizen with a BC Services Card and no MySS account
    When I say the account is for "With Helper"
    And I answer "Yes" to sharing my information with my helper
    And I attach my signed consent form
    Then my consent form is kept until I sign in
    When I continue past the questions
    And I register with BC Services Card
    Then I am asked to provide my information
    And my consent form has been uploaded as me

  @C10
  Scenario: User proceeds without authorization
    When I say the account is for "With Helper"
    And I answer "No" to sharing my information with my helper
    And I continue past the questions
    Then I am offered registration with BC Services Card and Basic BCeID

  # Legal Representative context

  @C11
  Scenario: Legal Representative context displays representative information section
    The fields appear on the same page as soon as Legal Representative is chosen.
    The representative type is the option chosen, not a field; the agency is optional.

    When I say the account is for "Legal Representative"
    Then I am asked for these details as the representative:
      | First name        |
      | Last name         |
      | Phone number      |
      | Agency (optional) |

  @C12
  Scenario: Legal Representative context displays informational message
    When I say the account is for "Legal Representative"
    Then I am told all remaining questions relate to the person I represent

  @C13
  Scenario: Legal Representative context allows power of attorney upload
    As with the helper's consent form, the document is kept in the browser tab
    until the citizen signs in.

    When I say the account is for "Legal Representative"
    Then I am asked to attach power of attorney documents
    When I attach my power of attorney document
    Then my power of attorney document is kept until I sign in

  @C14
  Scenario: Legal Representative context limits authentication methods
    When I say the account is for "Legal Representative"
    And I enter my details as the representative
    And I continue past the questions
    Then I am offered registration with Basic BCeID only

  @C15 @fakes-sign-in @submits
  Scenario: Representative information is captured successfully
    The representative's details travel with the registration, sent at "Complete
    registration"; the representative type is sent as the context.

    Given I am a citizen with a Basic BCeID and no MySS account
    When I say the account is for "Legal Representative"
    And I enter my details as the representative
    And I continue past the questions
    And I register with Basic BCeID
    And I complete the registration of the person I represent
    Then my account registration is complete
    And the registration sent is from a legal representative, with my name and phone number

  # Parent for Minor context

  @C16
  Scenario: Parent for Minor context displays representative information section
    As for a legal representative, without the agency or power of attorney documents.

    When I say the account is for "Parent for Minor"
    Then I am asked for these details as the representative:
      | First name   |
      | Last name    |
      | Phone number |
    And I am not asked for an agency or power of attorney documents

  @C17
  Scenario: Parent for Minor context displays informational message
    When I say the account is for "Parent for Minor"
    Then I am told all remaining questions relate to the person I represent

  @C18
  Scenario: Parent for Minor context limits authentication methods
    When I say the account is for "Parent for Minor"
    And I enter my details as the representative
    And I continue past the questions
    Then I am offered registration with Basic BCeID only

  @C19 @fakes-sign-in @submits
  Scenario: Parent representative information is captured successfully
    Given I am a citizen with a Basic BCeID and no MySS account
    When I say the account is for "Parent for Minor"
    And I enter my details as the representative
    And I continue past the questions
    And I register with Basic BCeID
    And I complete the registration of the person I represent
    Then my account registration is complete
    And the registration sent is from a parent for a minor, with my name and phone number

  # Authentication matrix validation

  @C20
  Scenario Outline: Verify authentication options based on account creation context
    When I answer the questions for "<context>" and continue
    Then I am offered registration with <sign-in options>

    Examples:
      | context              | sign-in options                  |
      | Self                 | BC Services Card and Basic BCeID |
      | With Helper          | BC Services Card and Basic BCeID |
      | Legal Representative | Basic BCeID only                 |
      | Parent for Minor     | Basic BCeID only                 |

  # Representative information validation

  @C21
  Scenario Outline: Representative information fields are mandatory
    When I say the account is for "<context>"
    And I enter my details as the representative but leave "<field>" blank
    And I continue past the questions
    Then the error summary lists only "<message>"
    And I am still asked who the account is for

    Examples:
      | context              | field        | message                  |
      | Legal Representative | First name   | Enter your first name.   |
      | Legal Representative | Last name    | Enter your last name.    |
      | Legal Representative | Phone number | Enter your phone number. |
      | Parent for Minor     | First name   | Enter your first name.   |
      | Parent for Minor     | Last name    | Enter your last name.    |
      | Parent for Minor     | Phone number | Enter your phone number. |
