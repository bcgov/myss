import { expect } from "@playwright/test";

import { Given, Then, When } from "../fixtures";
import { DASHBOARD_PATH, NOTIFICATIONS_PATH } from "../pages/DashboardPage";
import { APP_RELOAD_TIMEOUT_MS } from "../pages/timeouts";
import { citizen } from "../support/identities";
import { storedSignIns } from "../support/oidcSession";

Given("my next sign-in will be refused", async ({ identityProvider }) => {
  identityProvider.refuseNextSignIn();
});

// --- Signed in -----------------------------------------------------------------

Then("I am taken to my dashboard", async ({ page, dashboard }) => {
  await dashboard.waitForSignedIn(dashboard.greeting());
  await expect(page).toHaveURL(new RegExp(`${DASHBOARD_PATH}$`));
});

Then("I am greeted by my first name", async ({ dashboard }) => {
  await expect(dashboard.greeting()).toHaveText(
    `Hello ${citizen.firstName} ${citizen.lastName}`,
  );
  await expect(dashboard.registeredTo(citizen.firstName)).toBeVisible();
});

Then("I am signed in", async ({ page }) => {
  expect(await storedSignIns(page), "One signed-in user is kept").toBe(1);
});

When("I open my notifications page", async ({ dashboard }) => {
  await dashboard.openNotifications();
});

Then("I am back on my notifications page", async ({ page, dashboard }) => {
  await dashboard.waitForSignedIn(dashboard.sectionHeading("Notifications"));
  await expect(page).toHaveURL(new RegExp(`${NOTIFICATIONS_PATH}$`));
});

// --- Refused -------------------------------------------------------------------

// With no page asked for, the app returns from a refused sign-in to the
// dashboard's address, whose guard offers the sign-in buttons.
Then(
  "the sign-in is refused and I come back to MySS",
  async ({ page, identityProvider }) => {
    await identityProvider.lastAuthorization();
    await expect(page).toHaveURL(new RegExp(`${DASHBOARD_PATH}$`), {
      timeout: APP_RELOAD_TIMEOUT_MS,
    });
    expect(identityProvider.signedIn, "No sign-in was completed").toBeNull();
  },
);

// --- Signed out ----------------------------------------------------------------

Then("I am offered the sign-in buttons", async ({ signInOptions }) => {
  await signInOptions.waitForSignInButtons();
});

Then("I am not signed in", async ({ page }) => {
  expect(await storedSignIns(page), "No signed-in user is kept").toBe(0);
});

When("I sign out", async ({ dashboard }) => {
  await dashboard.signOut();
});

Then(
  "I am back on the MySS home page, signed out",
  async ({ page, home, baseURL }) => {
    await home.waitForSignedOut();
    expect(page.url()).toBe(new URL("/", baseURL).href);
  },
);

// Sign-out goes through SiteMinder's log-off, which goes on to the realm's
// logout, which returns to the home page.
Then(
  "MySS signed me out of SiteMinder and the sign-in service",
  async ({ identityProvider, baseURL }) => {
    expect(
      identityProvider.signOuts,
      "The app signs out through SiteMinder once",
    ).toHaveLength(1);
    const siteMinder = new URL(identityProvider.signOuts[0]);
    expect(siteMinder.pathname).toBe("/clp-cgi/logoff.cgi");
    expect(siteMinder.searchParams.get("retnow")).toBe("1");
    const realmLogout = new URL(siteMinder.searchParams.get("returl") ?? "");
    expect(realmLogout.pathname).toMatch(/\/protocol\/openid-connect\/logout$/);
    expect(realmLogout.searchParams.get("post_logout_redirect_uri")).toBe(
      new URL("/", baseURL).href,
    );
    expect(realmLogout.searchParams.get("id_token_hint")).toBeTruthy();
    expect(identityProvider.signedIn, "The sign-in service's session has ended").toBeNull();
  },
);

When("I open my dashboard", async ({ dashboard }) => {
  await dashboard.openDashboard();
});
