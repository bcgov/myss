import { Form } from "@formio/react";
import type { FormType, JSON as FormioJson } from "@formio/react/lib/components/Form";
import { render } from "vitest-browser-react";
import { describe, expect, it, vi } from "vitest";

import "@formio/js/dist/formio.form.min.css";
import { registerBcgovComponents } from "./bcgovComponents";

// Questions behind more than one condition, as an applicant or a worker meets them.

registerBcgovComponents();

const LANDLORD = "Landlord's name";

function yesNo(key: string, label: string) {
  return {
    type: "radio",
    key,
    label,
    input: true,
    values: [
      { label: `${label} yes`, value: "yes" },
      { label: `${label} no`, value: "no" },
    ],
  };
}

function when(conjunction: "all" | "any", ...keys: string[]) {
  return {
    show: true,
    conjunction,
    conditions: keys.map((component) => ({ component, operator: "isEqual", value: "yes" })),
  };
}

function landlord(conditional: object) {
  return { type: "textfield", key: "landlord", label: LANDLORD, input: true, validate: { required: true }, conditional };
}

const submitButton = { type: "button", key: "submit", action: "submit", label: "Submit", input: true };

async function renderForm(components: object[], data?: Record<string, FormioJson>, display = "form") {
  const onSubmit = vi.fn();
  const screen = await render(
    <Form
      src={{ display, components } as unknown as FormType}
      submission={data ? { data } : undefined}
      options={{ noAlerts: true }}
      onSubmit={onSubmit}
    />,
  );
  return { screen, onSubmit, field: screen.getByRole("textbox", { name: LANDLORD }) };
}

const questions = [yesNo("rents", "Rents"), yesNo("shares", "Shares")];

describe("a question behind more than one condition", () => {
  it("shows with AND only while every condition is met", async () => {
    const { screen, field } = await renderForm([...questions, landlord(when("all", "rents", "shares")), submitButton]);

    await screen.getByText("Rents yes").click();
    await expect.element(field).not.toBeInTheDocument();
    await screen.getByText("Shares yes").click();
    await expect.element(field).toBeVisible();
    await screen.getByText("Rents no").click();
    await expect.element(field).not.toBeInTheDocument();
  });

  it("shows with OR while any condition is met", async () => {
    const { screen, field } = await renderForm([...questions, landlord(when("any", "rents", "shares")), submitButton]);

    await screen.getByText("Rents no").click();
    await expect.element(field).not.toBeInTheDocument();
    await screen.getByText("Shares yes").click();
    await expect.element(field).toBeVisible();
  });

  it("does not hold up a submit while hidden, and must be answered once shown", async () => {
    const { screen, field, onSubmit } = await renderForm([
      ...questions,
      landlord(when("all", "rents", "shares")),
      submitButton,
    ]);
    const submit = screen.getByRole("button", { name: "Submit" });

    await screen.getByText("Rents yes").click();
    await screen.getByText("Shares yes").click();
    await expect.element(field).toBeVisible();
    await submit.click();
    await expect.element(screen.getByText(`${LANDLORD} is required`).first()).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();

    await screen.getByText("Shares no").click();
    await expect.element(field).not.toBeInTheDocument();
    await submit.click();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0][0].data).not.toHaveProperty("landlord");
  });

  it("shows, with its answer, when a saved application is resumed", async () => {
    const { field } = await renderForm([...questions, landlord(when("all", "rents", "shares")), submitButton], {
      rents: "yes",
      shares: "yes",
      landlord: "Ada",
    });

    await expect.element(field).toHaveValue("Ada");
  });

  it("leaves a page out of a step by step form until its conditions are met", async () => {
    const page = (key: string, components: object[], extra = {}) => ({
      type: "panel",
      key,
      title: `Page ${key}`,
      input: false,
      components,
      ...extra,
    });
    const { screen } = await renderForm(
      [
        page("one", questions),
        page("two", [landlord({})], { conditional: when("all", "rents", "shares") }),
        page("three", [yesNo("last", "Last")]),
      ],
      undefined,
      "wizard",
    );

    await expect.element(screen.getByText("Rents yes")).toBeVisible();
    await expect.element(screen.getByText("Page two")).not.toBeInTheDocument();
    await screen.getByText("Rents yes").click();
    await screen.getByText("Shares yes").click();
    await expect.element(screen.getByText("Page two").first()).toBeInTheDocument();
  });

  it("reads each repeat section row's own answer, and the whole form's", async () => {
    const { screen, field } = await renderForm(
      [
        yesNo("rents", "Rents"),
        { type: "number", key: "count", label: "Count", input: true },
        {
          type: "bcgovRepeatSection",
          key: "rows",
          label: "Rows",
          input: true,
          properties: { myssRepeatCount: "count", myssRepeatMax: 5, myssRowLabel: "Row" },
          components: [yesNo("own", "Own"), landlord(when("all", "rents", "own"))],
        },
        submitButton,
      ],
      { rents: "yes", count: 2, rows: [{ own: "no" }, { own: "yes", landlord: "Ada" }] },
    );

    await expect.element(field).toHaveValue("Ada");
    expect(field.elements()).toHaveLength(1);
    await expect.element(field).toHaveAttribute("name", "data[rows][1][landlord]");
    await screen.getByText("Rents no").click();
    await expect.element(field).not.toBeInTheDocument();
  });
});
