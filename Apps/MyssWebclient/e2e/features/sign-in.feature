@sign-in @fakes-sign-in
Feature: Sign in
  A citizen signs in to My Self Serve with a B.C. government ID, and signs out.

  # Agreed with the business as sign-in scenarios 1, 2 and 4 to 6. Scenario 3,
  # a citizen without a MySS account who signs in, is R15 in the registration
  # feature. Scenario 7, an inactive citizen signed out, is not wanted for now.
  # A stand-in plays the identity provider, so every scenario here runs only in
  # the stubbed run.

  @S1
  Scenario: A citizen with a MySS account signs in with BC Services Card and reaches the dashboard
    The dashboard's heading greets the citizen by the full name the sign-in
    gives; the line under it names the first name the account is registered to.

    Given I am a citizen with a BC Services Card and a MySS account
    And I am on the MySS home page
    When I choose to sign in
    And I sign in with BC Services Card
    Then I am taken to my dashboard
    And I am greeted by my first name

  @S2
  Scenario: A citizen with a MySS account signs in with Basic BCeID and reaches the dashboard
    As for BC Services Card.

    Given I am a citizen with a Basic BCeID and a MySS account
    And I am on the MySS home page
    When I choose to sign in
    And I sign in with Basic BCeID
    Then I am taken to my dashboard
    And I am greeted by my first name

  @S4
  Scenario: A visitor who opens a page that needs sign-in is offered the two sign-in buttons, and returns to that page afterwards
    The page asked for is Notifications, a page under development. The dashboard
    would prove nothing: a sign-in lands there when no page was asked for.

    Given I am a citizen with a BC Services Card and a MySS account
    When I open my notifications page
    Then I am offered the sign-in buttons
    When I sign in with BC Services Card
    Then I am back on my notifications page

  @S5
  Scenario: Signing out ends the session and returns to the home page
    Given I am a citizen with a BC Services Card and a MySS account
    And I am on the MySS home page
    When I choose to sign in
    And I sign in with BC Services Card
    Then I am taken to my dashboard
    And I am signed in
    When I sign out
    Then I am back on the MySS home page, signed out
    And MySS signed me out of SiteMinder and the sign-in service
    And I am not signed in
    When I open my dashboard
    Then I am offered the sign-in buttons

  @S6
  Scenario: A refused sign-in returns the citizen to the sign-in buttons, still signed out
    The page says "Sign-in could not be completed" only for a moment, while it
    moves on to the dashboard's address, which offers the sign-in buttons; the
    scenario does not check that message.

    Given I am a citizen with a Basic BCeID and a MySS account
    And my next sign-in will be refused
    And I am on the MySS home page
    When I choose to sign in
    And I sign in with Basic BCeID
    Then the sign-in is refused and I come back to MySS
    And I am offered the sign-in buttons
    And I am not signed in
