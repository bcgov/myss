import type { Locator, Page } from "@playwright/test";

// The error summary shown above a form when a submit or Continue is refused,
// the same component on every page.

export function errorSummaryHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "There is a problem" });
}

/** The summary's entries, one per problem. */
export function errorSummaryProblems(page: Page): Locator {
  return page
    .getByRole("alert")
    .filter({ has: errorSummaryHeading(page) })
    .getByRole("listitem");
}
