import { Form } from "@formio/react";
import type {
  FormType,
  JSON as FormioJson,
} from "@formio/react/lib/components/Form";
import { render } from "vitest-browser-react";
import { describe, expect, it, vi } from "vitest";

import "@formio/js/dist/formio.form.min.css";
import { registerBcgovComponents } from "./bcgovComponents";
import { nextTicked } from "./selectBoxes";

// A question answered by ticking any of its options (MYSS-400), as a citizen
// meets it: one design system checkbox per option, an answer of one boolean
// per option, an optional "None of the above" that stands alone, and follow-up
// questions that hang off single options.

registerBcgovComponents();

const spec = {
  display: "form",
  components: [
    {
      type: "selectboxes",
      key: "needs",
      label: "What do you need help with?",
      input: true,
      validate: { required: true },
      properties: { myssExclusive: "none" },
      values: [
        { label: "Food", value: "food" },
        { label: "Shelter", value: "shelter" },
        { label: "None of the above", value: "none" },
      ],
    },
    {
      type: "textfield",
      key: "foodDetails",
      label: "Tell us about your food needs",
      input: true,
      validate: { required: true },
      conditional: { show: true, when: "needs", eq: "food" },
    },
    {
      type: "textfield",
      key: "shelterDetails",
      label: "Tell us about your shelter needs",
      input: true,
      conditional: { show: true, when: "needs", eq: "shelter" },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
} as unknown as FormType;

async function renderForm(
  options: Record<string, unknown> = { noAlerts: true },
  data?: { [key: string]: FormioJson },
) {
  const submissions: Record<string, unknown>[] = [];
  const screen = await render(
    <Form
      src={spec}
      options={options}
      submission={data ? { data } : undefined}
      onSubmit={(submission: { data: Record<string, unknown> }) => {
        submissions.push(submission.data);
      }}
    />,
  );
  await expect
    .element(screen.getByRole("checkbox", { name: "Food" }))
    .toBeVisible();
  return { screen, submissions };
}

describe("checkbox group (selectboxes)", () => {
  it("draws a design system checkbox per option under the question", async () => {
    const { screen } = await renderForm();

    const group = screen.getByRole("group", {
      name: /What do you need help with\?/,
    });
    await expect.element(group).toBeVisible();
    expect(
      group.element().closest(".bcds-react-aria-CheckboxGroup"),
    ).not.toBeNull();
    for (const name of ["Food", "Shelter", "None of the above"]) {
      await expect
        .element(screen.getByRole("checkbox", { name }))
        .toHaveAttribute("name", "data[needs]");
    }
    await expect.element(screen.getByText("(required)")).toBeVisible();
  });

  it("keeps every ticked option and submits one boolean per option", async () => {
    const { screen, submissions } = await renderForm();

    await screen.getByText("Food", { exact: true }).click();
    await screen.getByText("Shelter", { exact: true }).click();
    await expect
      .element(screen.getByRole("checkbox", { name: "Food" }))
      .toBeChecked();
    await expect
      .element(screen.getByRole("checkbox", { name: "Shelter" }))
      .toBeChecked();

    await screen
      .getByRole("textbox", { name: "Tell us about your food needs" })
      .fill("Groceries");
    await screen.getByRole("button", { name: "Submit" }).click();

    await vi.waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions[0]).toMatchObject({
      needs: { food: true, shelter: true, none: false },
      foodDetails: "Groceries",
    });
  });

  it("drops only the option that is unticked", async () => {
    const { screen } = await renderForm();

    await screen.getByText("Food", { exact: true }).click();
    await screen.getByText("Shelter", { exact: true }).click();
    await screen.getByText("Food", { exact: true }).click();

    await expect
      .element(screen.getByRole("checkbox", { name: "Food" }))
      .not.toBeChecked();
    await expect
      .element(screen.getByRole("checkbox", { name: "Shelter" }))
      .toBeChecked();
  });

  it("asks for a tick when the question is required", async () => {
    const { screen, submissions } = await renderForm();

    await screen.getByRole("button", { name: "Submit" }).click();

    await expect
      .element(screen.getByText(/What do you need help with\? is required/))
      .toBeVisible();
    expect(submissions).toHaveLength(0);

    // One tick is enough, and the message clears at once.
    await screen.getByText("Shelter", { exact: true }).click();
    await vi.waitFor(() =>
      expect(document.body.textContent).not.toMatch(/is required/),
    );
  });

  it("shows the follow-up of each ticked option and hides it when unticked", async () => {
    const { screen, submissions } = await renderForm();
    const food = screen.getByRole("textbox", {
      name: "Tell us about your food needs",
    });
    const shelter = screen.getByRole("textbox", {
      name: "Tell us about your shelter needs",
    });

    await expect.element(food).not.toBeInTheDocument();
    await screen.getByText("Food", { exact: true }).click();
    await screen.getByText("Shelter", { exact: true }).click();
    await expect.element(food).toBeVisible();
    await expect.element(shelter).toBeVisible();

    // Unticked, the required food follow-up is gone and no longer blocks.
    await screen.getByText("Food", { exact: true }).click();
    await expect.element(food).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Submit" }).click();
    await vi.waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions[0]?.foodDetails).toBeFalsy();
  });

  it("ticks the exclusive option alone, and clears it when another is ticked", async () => {
    const { screen } = await renderForm();
    const food = screen.getByRole("checkbox", { name: "Food" });
    const shelter = screen.getByRole("checkbox", { name: "Shelter" });
    const none = screen.getByRole("checkbox", { name: "None of the above" });

    await screen.getByText("Food", { exact: true }).click();
    await screen.getByText("Shelter", { exact: true }).click();
    await screen.getByText("None of the above").click();
    await expect.element(none).toBeChecked();
    await expect.element(food).not.toBeChecked();
    await expect.element(shelter).not.toBeChecked();

    await screen.getByText("Shelter", { exact: true }).click();
    await expect.element(shelter).toBeChecked();
    await expect.element(none).not.toBeChecked();
  });

  it("shows a saved answer's ticks again, and lets them be changed", async () => {
    const { screen } = await renderForm(
      { noAlerts: true },
      { needs: { food: false, shelter: true, none: false } },
    );

    const shelter = screen.getByRole("checkbox", { name: "Shelter" });
    await expect.element(shelter).toBeChecked();
    await expect
      .element(screen.getByRole("checkbox", { name: "Food" }))
      .not.toBeChecked();

    await screen.getByText("Shelter", { exact: true }).click();
    await expect.element(shelter).not.toBeChecked();
  });

  it("is disabled in read-only mode", async () => {
    const { screen } = await renderForm(
      { readOnly: true, noAlerts: true },
      { needs: { food: true, shelter: false, none: false } },
    );

    const food = screen.getByRole("checkbox", { name: "Food" });
    await expect.element(food).toBeDisabled();
    await expect.element(food).toBeChecked();
  });
});

describe("nextTicked", () => {
  it("keeps a change that does not touch the exclusive option", () => {
    expect(nextTicked(["a"], ["a", "b"], "none")).toEqual(["a", "b"]);
    expect(nextTicked(["a", "b"], ["b"], "none")).toEqual(["b"]);
    expect(nextTicked(["a"], ["a", "none"], undefined)).toEqual(["a", "none"]);
  });

  it("leaves the exclusive option alone when it is ticked", () => {
    expect(nextTicked(["a", "b"], ["a", "b", "none"], "none")).toEqual([
      "none",
    ]);
  });

  it("drops the exclusive option when another is ticked", () => {
    expect(nextTicked(["none"], ["none", "a"], "none")).toEqual(["a"]);
  });
});
