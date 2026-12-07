import { Then } from "../fixtures";
import { expectNoWcagViolations } from "../support/accessibility";

// Automated rules cover part of WCAG 2.1 AA; the rest needs a person.
Then("the page passes the automated WCAG 2.1 AA checks", async ({ page }) => {
  await expectNoWcagViolations(page);
});
