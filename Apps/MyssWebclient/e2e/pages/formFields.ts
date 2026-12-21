import { expect, type Locator, type Page } from "@playwright/test";

export interface DateParts {
  readonly year: string;
  readonly month: string;
  readonly day: string;
}

/**
 * Types into a field and moves focus away, retrying until the field keeps
 * the text: a validation redraw right after an earlier answer can drop
 * what was typed. `shown` is the value as the field formats it.
 */
export async function enterText(
  field: Locator,
  text: string,
  shown = text,
): Promise<void> {
  await expect(async () => {
    await field.fill(text);
    await field.blur();
    await expect(field).toHaveValue(shown, { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

/** Fills a date question's month list and day and year fields. */
export async function enterDate(
  page: Page,
  group: Locator,
  date: DateParts,
): Promise<void> {
  const month = group.getByRole("button", { name: /Month/ });
  await expect(async () => {
    await month.click();
    await page
      .getByRole("option", { name: date.month, exact: true })
      .click({ timeout: 2_000 });
    await expect(month).toContainText(date.month, { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await enterText(group.getByRole("textbox", { name: "Day" }), date.day);
  await enterText(group.getByRole("textbox", { name: "Year" }), date.year);
}
