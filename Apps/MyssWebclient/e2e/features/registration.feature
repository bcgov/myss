@registration
Feature: MySS Account Registration
  A citizen without a MySS account signs in with a B.C. government ID, then
  creates the account in three steps: their information, a verified email
  address, and a review with the consent and, with Basic BCeID, a PIN.

  # The scenario titles come from the business's test script. Where the product
  # differs from the script, the scenario checks what the product does and says
  # how it differs. The people who sign in are the fictitious citizens in
  # e2e/support/identities.ts. In the stubbed run a stand-in plays the identity
  # provider; a scenario that needs a signed-in citizen is tagged @fakes-sign-in.

  Background:
    Given I am on the MySS home page

  @R1
  Scenario: Verify Create Account option is displayed
    Then I am offered the option to create an account

  @R2
  Scenario: Verify available account creation methods
    MySS first asks who the account is for. For an account for oneself, both
    sign-in options are offered.

    When I choose to create an account
    And I continue past the questions
    Then I am offered registration with BC Services Card and Basic BCeID

  @R3
  Scenario: Register using BCSC authentication
    The provider's own page is outside MySS. The scenario checks that MySS sends
    the browser there to sign in with BC Services Card, and to come back to MySS.

    When I choose to create an account
    And I continue past the questions
    And I register with BC Services Card
    Then I am sent to sign in with BC Services Card

  @R4
  Scenario: Register using Basic BCeID authentication
    The provider's own page is outside MySS. The scenario checks that MySS sends
    the browser there to sign in with Basic BCeID, and to come back to MySS.

    When I choose to create an account
    And I continue past the questions
    And I register with Basic BCeID
    Then I am sent to sign in with Basic BCeID

  @R5 @fakes-sign-in
  Scenario: Continue registration after successful BCSC authentication
    The demographic information screen is "Step 1: Provide your information".
    BC Services Card releases the name, phone number, date of birth and gender,
    which are filled in and locked, and the email, which can be changed.

    Given I am a citizen with a BC Services Card and no MySS account
    When I choose to create an account
    And I continue past the questions
    And I register with BC Services Card
    Then I am asked to provide my information
    And the page says I am signed in with my BC Services Card
    And my name, phone number, date of birth and gender are filled in and locked
    And my email is filled in and can be changed

  @R6 @fakes-sign-in
  Scenario: Continue registration after successful BCeID authentication
    Basic BCeID releases one full name and the email. The name is split into
    first and last name, and both can be changed, because the split is a guess.

    Given I am a citizen with a Basic BCeID and no MySS account
    When I choose to create an account
    And I continue past the questions
    And I register with Basic BCeID
    Then I am asked to provide my information
    And the page says I am signed in with my BCeID
    And my name is filled in from my full name and can be changed
    And my email is filled in and can be changed

  @R7 @fakes-sign-in
  Scenario: Verify required demographic information fields
    The form also asks for a phone number and gender, which the script does not list.

    Given I have signed in with Basic BCeID to create an account for myself
    Then each of these fields is marked as required:
      | First name                    |
      | Last name                     |
      | Email                         |
      | Phone number                  |
      | Date of birth                 |
      | Gender                        |
      | Social Insurance Number (SIN) |

  @R8 @fakes-sign-in
  Scenario: Enter required demographic information
    Only the email address is sent at this point, so that the link can be
    emailed; the answers stay in the page until "Complete registration". The next
    step is "Verify your email"; the consent is in the step after it, "Review and
    submit".

    Given I have signed in with Basic BCeID to create an account for myself
    When I enter the information my sign-in did not provide
    And I continue to the next step
    Then I am asked to verify my email
    And a verification link is sent to my email address
    When I follow the link in the verification email
    And I continue to the next step
    Then I am asked to review and submit
    And no registration has been sent

  @R9 @fakes-sign-in
  Scenario Outline: Required demographic fields must be completed
    Basic BCeID fills in the name and email, so the scenario clears them.

    Given I have signed in with Basic BCeID to create an account for myself
    When I enter my information but leave "<field>" blank
    And I continue to the next step
    Then the error summary lists only "<field> is required"
    And I am still asked to provide my information

    Examples:
      | field                         |
      | First name                    |
      | Last name                     |
      | Date of birth                 |
      | Email                         |
      | Social Insurance Number (SIN) |

  @R10 @fakes-sign-in
  Scenario: Invalid email entered
    Given I have signed in with Basic BCeID to create an account for myself
    When I enter the information my sign-in did not provide
    And I change my email to "not-an-email"
    And I continue to the next step
    Then the error summary lists only "Email must be a valid email."
    And I am still asked to provide my information

  @R11 @fakes-sign-in
  Scenario: Review consent and declaration
    "Review and submit" holds one consent, with links to the Terms of Use and the
    Privacy Policy. There is no separate declaration.

    Given I have signed in with Basic BCeID to create an account for myself
    When I provide my information and verify my email
    Then I am asked to review and submit
    And I am asked to agree to the Terms of Use and Privacy Policy

  @R12 @fakes-sign-in
  Scenario: Attempt registration without accepting consent
    The error summary names the consent by its label. It currently shows the
    label's link markup as text, which is reported as a defect; the scenario
    checks the refusal, not that wording.

    Given I have signed in with Basic BCeID to create an account for myself
    When I provide my information and verify my email
    And I create my PIN
    And I complete my registration
    Then I am told I must agree to the Terms of Use and Privacy Policy
    And I am still asked to review and submit
    And no registration has been sent

  @R13 @fakes-sign-in @submits
  Scenario: Successfully create profile using BCSC
    The API creates the profile and links it to the sign-in; its own tests check
    that. The browser checks what it sent. The page confirms the registration and
    offers a button back to the MySS homepage instead of going to the dashboard,
    because the new account takes a few minutes to be ready.

    Given I have signed in with BC Services Card to create an account for myself
    When I provide my information and verify my email
    And I agree to the Terms of Use and Privacy Policy
    And I complete my registration
    Then my account registration is complete
    And the registration sent carries my information
    And the registration sent is for an account for myself
    And no PIN is sent with the registration
    And I stay on the confirmation once MySS finds my new account

  @R14 @fakes-sign-in @submits
  Scenario: Successfully create profile using Basic BCeID
    As for BC Services Card, with the PIN that only Basic BCeID users create.

    Given I have signed in with Basic BCeID to create an account for myself
    When I provide my information and verify my email
    And I create my PIN
    And I agree to the Terms of Use and Privacy Policy
    And I complete my registration
    Then my account registration is complete
    And I am told my PIN has been created
    And the registration sent carries my information
    And the registration sent is for an account for myself
    And the registration sent carries the PIN I created
    And I stay on the confirmation once MySS finds my new account

  @R15 @fakes-sign-in
  Scenario: Redirect non-registered user to registration flow
    Signing in from the home page names no one else, so the form opens at once
    for an account for oneself, without asking who the account is for.

    Given I am a citizen with a Basic BCeID and no MySS account
    When I choose to sign in
    And I sign in with Basic BCeID
    Then I am asked to provide my information
    And the page says I am signed in with my BCeID
    And I am not asked who the account is for

  @R16 @fakes-sign-in @submits
  Scenario Outline: Profile is linked to authentication provider
    The browser can check only that the registration carries the token of the
    sign-in used. The API links the profile to that identity; its own tests
    check the link.

    Given I have signed in with <provider> to create an account for myself
    When I complete my registration with everything it asks for
    Then the registration sent carries my <provider> sign-in

    Examples:
      | provider         |
      | BC Services Card |
      | Basic BCeID      |
