import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** The axe rules for WCAG 2.1 levels A and AA. */
const WCAG_21_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

interface KnownDefect {
  readonly rule: string;
  readonly elements: string;
  readonly description: string;
}

/**
 * Defects already known in shared components: the rule is skipped on those
 * elements only and still runs everywhere else. While the defect lasts the
 * report notes it; once it is fixed the check fails, so the entry is removed.
 */
const KNOWN_DEFECTS: readonly KnownDefect[] = [
  {
    rule: "color-contrast",
    elements: '[role="alert"] li > button',
    description:
      "The error summary's entries are danger text on the danger background, about 3.8:1 where AA needs 4.5:1.",
  },
];

/**
 * Runs axe inside the page. By default axe finishes each run in a new blank
 * page, which slows the accessibility scenarios to the edge of the test
 * timeout. Run this way, axe skips frames from other origins, so the check
 * refuses a page with frames.
 */
function axe(page: Page): AxeBuilder {
  return new AxeBuilder({ page }).setLegacyMode();
}

async function noteKnownDefect(page: Page, defect: KnownDefect): Promise<void> {
  if ((await page.locator(defect.elements).count()) === 0) return;
  const { violations } = await axe(page)
    .withRules([defect.rule])
    .include(defect.elements)
    .analyze();
  expect(
    violations,
    `The known defect is fixed; remove its entry: ${defect.description}`,
  ).not.toEqual([]);
  test.info().annotations.push({
    type: "Known accessibility defect",
    description: defect.description,
  });
}

/**
 * Checks the page as it stands against the automated WCAG 2.1 A and AA rules.
 * Any violations are attached to the report in full, and the failure names
 * each rule with the elements that break it.
 */
export async function expectNoWcagViolations(page: Page): Promise<void> {
  expect(
    page.frames(),
    "The page has frames, which these checks do not cover",
  ).toHaveLength(1);
  const knownRules = [...new Set(KNOWN_DEFECTS.map((defect) => defect.rule))];
  const results = [
    await axe(page)
      .withTags(WCAG_21_AA_TAGS)
      .disableRules(knownRules)
      .analyze(),
  ];
  for (const rule of knownRules) {
    const knownElements = KNOWN_DEFECTS.filter(
      (defect) => defect.rule === rule,
    ).map((defect) => defect.elements);
    results.push(
      await axe(page)
        .withRules([rule])
        .exclude(knownElements.join(", "))
        .analyze(),
    );
  }
  const violations = results.flatMap((result) => result.violations);
  if (violations.length > 0) {
    await test.info().attach("WCAG 2.1 AA violations", {
      body: JSON.stringify(violations, null, 2),
      contentType: "application/json",
    });
  }
  expect(
    violations.map(
      (violation) =>
        `${violation.id}: ${violation.help} (${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")})`,
    ),
    "WCAG 2.1 AA violations",
  ).toEqual([]);
  for (const defect of KNOWN_DEFECTS) {
    await noteKnownDefect(page, defect);
  }
}
