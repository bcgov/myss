import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { userEvent } from "@vitest/browser/context";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { AccountPayload, PhoneInput } from "@/api/account";
import { loadPageStyles } from "@/testing/pageStyles";
import { phoneDigits } from "@myss/formio/phone";
import AccountInfoPage from "./AccountInfoPage";

// Account Info (MYSS-271, PIN management MYSS-258) against a stand-in for the
// account API that keeps state: reads serve the account, writes change it the
// way the API does. Phone numbers are in the 555-01xx range reserved for
// fiction.

function account(overrides: Partial<AccountPayload> = {}): AccountPayload {
  return {
    caseNumber: "CASE_NUMBER_PLACEHOLDER",
    clientName: "Alex Deer",
    familyMembers: ["FAMILY_MEMBERS_PLACEHOLDER"],
    email: "alex@example.com",
    emailVerified: true,
    pendingEmail: null,
    phones: [{ number: "2505550123", type: "Home" }],
    mailingAddressLines: ["MAILING_ADDRESS_PLACEHOLDER"],
    monthlyReportReminder: false,
    pinStatus: "Set",
    ...overrides,
  };
}

type Answer = { status: number; body: unknown };

interface Stub {
  account: AccountPayload;
  /** A canned answer for the next write; consumed once. */
  nextWrite?: Answer;
  /** A canned answer for the read. */
  read?: Answer;
  /** The answer to a PIN reset request (MYSS-36); a sent email by default. */
  resetRequest?: Answer;
  /** A canned answer for the next email call (MYSS-305); consumed once. */
  nextEmail?: Answer;
  /**
   * The feature flags `GET /v1/features` answers with. Unset, the call fails,
   * and a flag that cannot be read counts as on.
   */
  features?: Record<string, boolean>;
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubApi(stub: Stub) {
  const writes: Array<{ route: string; body: unknown }> = [];
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url.endsWith("/v1/pin-reset/requests") && method === "POST") {
      writes.push({ route: "pin-reset", body: null });
      const answer = stub.resetRequest ?? {
        status: 200,
        body: { payload: { expiresAt: "2026-10-20T23:45:00Z" } },
      };
      return json(answer.status, answer.body);
    }
    if (url.endsWith("/v1/features") && stub.features) {
      return json(200, { payload: stub.features });
    }
    // The email change, resend and cancel (MYSS-305), behaving as the API
    // does: a verified address waits as pending, an unverified one is replaced.
    const emailRoute =
      /\/v1\/account\/(email(?:\/verification-requests|\/pending)?)$/.exec(
        url,
      )?.[1];
    if (emailRoute) {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      writes.push({ route: `${method} ${emailRoute}`, body });
      if (stub.nextEmail) {
        const answer = stub.nextEmail;
        stub.nextEmail = undefined;
        return json(answer.status, answer.body);
      }
      if (emailRoute === "email") {
        stub.account = stub.account.emailVerified
          ? { ...stub.account, pendingEmail: body.email }
          : { ...stub.account, email: body.email };
      } else if (emailRoute === "email/pending") {
        stub.account = { ...stub.account, pendingEmail: null };
      }
      return json(200, { payload: stub.account });
    }
    if (url.endsWith("/v1/account") && method === "GET") {
      return stub.read
        ? json(stub.read.status, stub.read.body)
        : json(200, { payload: stub.account });
    }
    const route = /\/v1\/account\/(phones|notification-preferences|pin)$/.exec(
      url,
    )?.[1];
    if (route && method === "PUT") {
      const body = JSON.parse(String(init?.body));
      writes.push({ route, body });
      if (stub.nextWrite) {
        const answer = stub.nextWrite;
        stub.nextWrite = undefined;
        return json(answer.status, answer.body);
      }
      if (route === "phones") {
        stub.account = {
          ...stub.account,
          phones: (body.phones as PhoneInput[]).map((phone) => ({
            number: phoneDigits(phone.number)!,
            type: phone.type,
          })),
        };
      } else if (route === "pin") {
        // The PIN itself is never in a response; only that one is set.
        stub.account = { ...stub.account, pinStatus: "Set" };
      } else {
        stub.account = { ...stub.account, ...body };
      }
      return json(200, { payload: stub.account });
    }
    throw new Error(`Unexpected fetch in test: ${method} ${url}`);
  });
  return writes;
}

function renderPage(at = "/account") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[at]}>
        <AccountInfoPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AccountInfoPage", () => {
  it("shows the case lines, contact details, PIN and reminder sections", async () => {
    stubApi({ account: account() });
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("heading", { level: 1, name: "Account Info" }))
      .toBeVisible();
    await expect
      .element(screen.getByText("CASE_NUMBER_PLACEHOLDER"))
      .toBeVisible();
    await expect.element(screen.getByText("Alex Deer")).toBeVisible();
    await expect
      .element(screen.getByText("FAMILY_MEMBERS_PLACEHOLDER"))
      .toBeVisible();

    await expect
      .element(screen.getByRole("textbox", { name: "Email Address" }))
      .toHaveValue("alex@example.com");
    const phone = screen.getByRole("group", { name: "Phone number 1" });
    await expect
      .element(phone.getByRole("textbox", { name: "Phone Number" }))
      .toHaveValue("(250) 555-0123");
    await expect
      .element(phone.getByRole("textbox", { name: "Type" }))
      .toHaveValue("Home Phone");
    await expect
      .element(screen.getByRole("textbox", { name: "Mailing Address" }))
      .toHaveValue("MAILING_ADDRESS_PLACEHOLDER");

    await expect
      .element(screen.getByRole("button", { name: "Change my PIN" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Reset PIN" }))
      .toBeVisible();
    await expect.element(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("leaves out the case number line for a citizen with no case", async () => {
    stubApi({ account: account({ caseNumber: null, familyMembers: [] }) });
    const screen = await renderPage();

    await expect.element(screen.getByText("Alex Deer")).toBeVisible();
    await expect
      .element(screen.getByText("Case Number:"))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByText("Case Family Members:"))
      .not.toBeInTheDocument();
  });

  it("keeps the current email and mailing address read-only", async () => {
    stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();

    await expect
      .element(
        screen.getByRole("textbox", { name: "Email Address", exact: true }),
      )
      .toHaveAttribute("readonly");
    await expect
      .element(screen.getByRole("textbox", { name: "Mailing Address" }))
      .toHaveAttribute("readonly");
  });

  it("edits, adds and saves phone numbers, then confirms", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    const first = screen.getByRole("group", { name: "Phone number 1" });
    await first
      .getByRole("textbox", { name: "Phone Number" })
      .fill(" 604 555 0199 ");
    await screen.getByRole("button", { name: "Add phone number" }).click();
    const second = screen.getByRole("group", { name: "Phone number 2" });
    await second
      .getByRole("textbox", { name: "Phone Number" })
      .fill("250-555-0124");
    await expect
      .element(second.getByRole("textbox", { name: "Phone Number" }))
      .toHaveValue("(250) 555-0124");
    // A new row offers the first free type; choose another.
    await second.getByRole("button", { name: /Type/ }).click();
    await screen.getByRole("option", { name: "Work Phone" }).click();
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByText("Your contact information has been updated."))
      .toBeVisible();
    expect(writes).toEqual([
      {
        route: "phones",
        body: {
          phones: [
            { number: "(604) 555-0199", type: "Home" },
            { number: "(250) 555-0124", type: "Work" },
          ],
        },
      },
    ]);
    const saved = screen.getByRole("group", { name: "Phone number 2" });
    await expect
      .element(saved.getByRole("textbox", { name: "Phone Number" }))
      .toHaveValue("(250) 555-0124");
    await expect
      .element(saved.getByRole("textbox", { name: "Type" }))
      .toHaveValue("Work Phone");
    await expect
      .element(screen.getByRole("button", { name: "Edit contact information" }))
      .toHaveFocus();
  });

  it("refuses a number that is not ten digits before sending it", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    const number = screen
      .getByRole("group", { name: "Phone number 1" })
      .getByRole("textbox", { name: "Phone Number" });
    await number.fill("555-0123");
    await screen.getByRole("button", { name: "Save" }).click();

    // Focus lands on the summary, and each entry takes you to its field.
    await expect
      .element(screen.getByRole("heading", { name: "There is a problem" }))
      .toHaveFocus();
    await screen
      .getByRole("button", {
        name: "Phone number 1: Phone number is invalid",
      })
      .click();
    await expect.element(number).toHaveFocus();
    await expect.element(number).toHaveAttribute("aria-invalid", "true");
    expect(writes).toEqual([]);
  });

  it("takes you from the summary to an invalid phone type", async () => {
    stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen.getByRole("button", { name: "Add phone number" }).click();
    const second = screen.getByRole("group", { name: "Phone number 2" });
    await second
      .getByRole("textbox", { name: "Phone Number" })
      .fill("250-555-0124");
    await second.getByRole("button", { name: /Type/ }).click();
    await screen.getByRole("option", { name: "Home Phone" }).click();
    await screen.getByRole("button", { name: "Save" }).click();

    await screen
      .getByRole("button", { name: /^Phone number 2: You can have one/ })
      .click();
    await expect
      .element(second.getByRole("button", { name: /Type/ }))
      .toHaveFocus();
  });

  it("shows the API's field errors when it refuses the list", async () => {
    stubApi({
      account: account(),
      nextWrite: {
        status: 422,
        body: {
          payload: [
            {
              field: "phones[0].number",
              keyword: "IDA.PHONE.INVALID_FORMAT",
              message: "That number was refused upstream.",
            },
          ],
        },
      },
    });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen
      .getByRole("group", { name: "Phone number 1" })
      .getByRole("textbox", { name: "Phone Number" })
      .fill("604 555 0199");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(
        screen.getByRole("button", {
          name: "Phone number 1: That number was refused upstream.",
        }),
      )
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "There is a problem" }))
      .toHaveFocus();
    await expect
      .element(screen.getByRole("button", { name: "Save" }))
      .toBeVisible();
  });

  it("says so when a save fails for another reason", async () => {
    stubApi({ account: account(), nextWrite: { status: 500, body: {} } });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen
      .getByRole("group", { name: "Phone number 1" })
      .getByRole("textbox", { name: "Phone Number" })
      .fill("604 555 0199");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Your changes were not saved.");
  });

  it("closes without a write when nothing changed", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("button", { name: "Edit contact information" }))
      .toHaveFocus();
    expect(writes).toEqual([]);
    expect(
      screen.getByText("Your contact information has been updated.").query(),
    ).toBeNull();
  });

  // MYSS-320, scenario 1: with more than one, a number can be removed.
  it("removes one of several numbers and saves the rest", async () => {
    const writes = stubApi({
      account: account({
        phones: [
          { number: "2505550123", type: "Home" },
          { number: "2505550124", type: "Cell" },
        ],
      }),
    });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen.getByRole("button", { name: "Remove phone number 1" }).click();
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByText("Your contact information has been updated."))
      .toBeVisible();
    expect(writes).toEqual([
      {
        route: "phones",
        body: { phones: [{ number: "(250) 555-0124", type: "Cell" }] },
      },
    ]);
  });

  // MYSS-320, scenario 2: the only number cannot be removed.
  it("keeps the only number and says one is required", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen.getByRole("button", { name: "Remove phone number 1" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("At least one phone number is required.");
    await expect
      .element(screen.getByRole("group", { name: "Phone number 1" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "There is a problem" }))
      .toHaveFocus();

    // The summary's entry goes to Add phone number, the way to fix it.
    await screen
      .getByRole("button", { name: /At least one phone number is required/ })
      .click();
    await expect
      .element(screen.getByRole("button", { name: "Add phone number" }))
      .toHaveFocus();

    // The number is unchanged, so Save closes the form without a write.
    await screen.getByRole("button", { name: "Save" }).click();
    await expect
      .element(screen.getByRole("button", { name: "Edit contact information" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("group", { name: "Phone number 1" }))
      .toBeVisible();
    expect(writes).toEqual([]);
  });

  // MYSS-320, scenario 3: add the new number first, then the old one can go.
  it("removes the original once a new number has been added", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen.getByRole("button", { name: "Add phone number" }).click();
    await userEvent.fill(
      screen
        .getByRole("group", { name: "Phone number 2" })
        .getByRole("textbox", { name: "Phone Number" }),
      "6045550199",
    );
    await screen.getByRole("button", { name: "Save" }).click();
    await expect
      .element(screen.getByText("Your contact information has been updated."))
      .toBeVisible();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen.getByRole("button", { name: "Remove phone number 1" }).click();
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByText("Your contact information has been updated."))
      .toBeVisible();
    expect(writes.at(-1)).toEqual({
      route: "phones",
      body: { phones: [{ number: "(604) 555-0199", type: "Cell" }] },
    });
  });

  // An account from before phones were required has none, and must add one.
  it("asks an account with no number to add one before it saves", async () => {
    const writes = stubApi({ account: account({ phones: [] }) });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("At least one phone number is required.");
    expect(writes).toEqual([]);
  });

  it("discards changes on Cancel", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await screen
      .getByRole("group", { name: "Phone number 1" })
      .getByRole("textbox", { name: "Phone Number" })
      .fill("604 555 0199");
    await screen.getByRole("button", { name: "Cancel" }).click();

    await expect
      .element(
        screen
          .getByRole("group", { name: "Phone number 1" })
          .getByRole("textbox", { name: "Phone Number" }),
      )
      .toHaveValue("(250) 555-0123");
    expect(writes).toEqual([]);
  });

  it("saves the monthly report reminder when the box changes", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await userEvent.click(screen.getByText(/Please send me a reminder/));

    await expect
      .element(screen.getByText("Your preference has been saved."))
      .toBeVisible();
    await expect.element(screen.getByRole("checkbox")).toBeChecked();
    expect(writes).toEqual([
      {
        route: "notification-preferences",
        body: { monthlyReportReminder: true },
      },
    ]);
  });

  it("says so when the account cannot be loaded", async () => {
    stubApi({ account: account(), read: { status: 403, body: {} } });
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Could not load your account");
  });
});

describe("Contact information layout", () => {
  let initial = { width: 0, height: 0 };

  beforeAll(loadPageStyles);

  beforeEach(() => {
    initial = { width: window.innerWidth, height: window.innerHeight };
  });

  afterEach(async () => {
    await page.viewport(initial.width, initial.height);
  });

  /** Where the first number's two fields sit, read-only or in edit mode. */
  function phoneFields(screen: Awaited<ReturnType<typeof renderPage>>) {
    const phone = screen.getByRole("group", { name: "Phone number 1" });
    const number = phone
      .getByRole("textbox", { name: "Phone Number" })
      .element();
    const type =
      phone.getByRole("button", { name: /Type/ }).query() ??
      phone.getByRole("textbox", { name: "Type" }).element();
    const field = (control: Element) =>
      control
        .closest(".bcds-react-aria-TextField, .bcds-react-aria-Select")!
        .getBoundingClientRect();
    return { number: field(number), type: field(type) };
  }

  // 320 less the dashboard frame's 16-pixel gutters: what the page gets on
  // the narrowest phone.
  it("puts the phone type under the number, both full width, on a phone", async () => {
    await page.viewport(288, 640);
    stubApi({ account: account() });
    const screen = await renderPage();
    const section = screen.getByRole("region", { name: "Contact Information" });
    await expect.element(section).toBeVisible();

    for (const mode of ["read-only", "edit"]) {
      if (mode === "edit") {
        await screen
          .getByRole("button", { name: "Edit contact information" })
          .click();
        await expect
          .element(screen.getByRole("button", { name: "Save" }))
          .toBeVisible();
      }
      const { number, type } = phoneFields(screen);
      const width = section.element().getBoundingClientRect().width;
      expect(type.top, mode).toBeGreaterThanOrEqual(number.bottom);
      expect(number.width, mode).toBeCloseTo(width, 0);
      expect(type.width, mode).toBeCloseTo(width, 0);
      const root = document.documentElement;
      expect(root.scrollWidth, mode).toBeLessThanOrEqual(root.clientWidth);
    }
  });

  it("keeps the phone type beside the number on a desktop", async () => {
    await page.viewport(1280, 800);
    stubApi({ account: account() });
    const screen = await renderPage();
    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await expect
      .element(screen.getByRole("button", { name: "Save" }))
      .toBeVisible();

    const { number, type } = phoneFields(screen);
    expect(type.left).toBeGreaterThanOrEqual(number.right);
    expect(type.top).toBeCloseTo(number.top, 0);
  });
});

describe("PIN management", () => {
  // Masked inputs have no textbox role; their labels end in "(required)".
  const pinInput = (
    screen: Awaited<ReturnType<typeof renderPage>>,
    label: string,
  ) => screen.getByLabelText(new RegExp(`^${label}`));

  it("is not shown to a citizen whose sign-in has no PIN", async () => {
    stubApi({ account: account({ pinStatus: "NotApplicable" }) });
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("heading", { name: "Contact Information" }))
      .toBeVisible();
    expect(
      screen.getByRole("heading", { name: "PIN management" }).query(),
    ).toBeNull();
  });

  it("changes the PIN with the current one, then closes and confirms", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Change my PIN" }).click();
    await userEvent.fill(pinInput(screen, "Current PIN"), "4821");
    await userEvent.fill(pinInput(screen, "New PIN"), "7350");
    await userEvent.fill(pinInput(screen, "Confirm New PIN"), "7350");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByText("Your PIN has been changed."))
      .toBeVisible();
    expect(writes).toEqual([
      {
        route: "pin",
        body: { currentPin: "4821", newPin: "7350", confirmPin: "7350" },
      },
    ]);
    expect(
      screen.getByRole("form", { name: "Change your PIN" }).query(),
    ).toBeNull();
    await expect
      .element(screen.getByRole("button", { name: "Change my PIN" }))
      .toHaveFocus();
  });

  it("lets a BCeID citizen without a PIN create one, with no current PIN", async () => {
    const writes = stubApi({ account: account({ pinStatus: "NotSet" }) });
    const screen = await renderPage();

    expect(
      screen.getByRole("button", { name: "Reset PIN" }).query(),
    ).toBeNull();
    await screen.getByRole("button", { name: "Create a PIN" }).click();
    expect(pinInput(screen, "Current PIN").query()).toBeNull();
    await userEvent.fill(pinInput(screen, "New PIN"), "4821");
    await userEvent.fill(pinInput(screen, "Confirm New PIN"), "4821");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByText("Your PIN has been created."))
      .toBeVisible();
    expect(writes).toEqual([
      { route: "pin", body: { newPin: "4821", confirmPin: "4821" } },
    ]);
    await expect
      .element(screen.getByRole("button", { name: "Change my PIN" }))
      .toBeVisible();
  });

  it("refuses a new PIN that is not confirmed, before sending it", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Change my PIN" }).click();
    await userEvent.fill(pinInput(screen, "Current PIN"), "4821");
    await userEvent.fill(pinInput(screen, "New PIN"), "7350");
    await userEvent.fill(pinInput(screen, "Confirm New PIN"), "7351");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Confirm New PIN: The two PINs do not match.");
    expect(writes).toEqual([]);
  });

  it("refuses a PIN that is not four digits, and leads from the summary to it", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Change my PIN" }).click();
    await userEvent.fill(pinInput(screen, "Current PIN"), "4821");
    await userEvent.fill(pinInput(screen, "New PIN"), "73a");
    await userEvent.fill(pinInput(screen, "Confirm New PIN"), "73a");
    await screen.getByRole("button", { name: "Save" }).click();

    const link = screen.getByRole("button", {
      name: "New PIN: Enter a 4-digit PIN using numbers only.",
    });
    await link.click();
    await expect.element(pinInput(screen, "New PIN")).toHaveFocus();
    expect(writes).toEqual([]);
  });

  it("refuses a PIN that is too long rather than cutting it short", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Change my PIN" }).click();
    await userEvent.fill(pinInput(screen, "Current PIN"), "4821");
    await userEvent.fill(pinInput(screen, "New PIN"), "73501");
    await userEvent.fill(pinInput(screen, "Confirm New PIN"), "73501");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect.element(pinInput(screen, "New PIN")).toHaveValue("73501");
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("New PIN: Enter a 4-digit PIN using numbers only.");
    expect(writes).toEqual([]);
  });

  it("shows a wrong current PIN on its field and clears it", async () => {
    stubApi({
      account: account(),
      nextWrite: {
        status: 422,
        body: {
          payload: [
            {
              field: "currentPin",
              keyword: "ACCOUNT.PIN.INCORRECT",
              message: "The current PIN is not correct.",
            },
          ],
        },
      },
    });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Change my PIN" }).click();
    await userEvent.fill(pinInput(screen, "Current PIN"), "0000");
    await userEvent.fill(pinInput(screen, "New PIN"), "7350");
    await userEvent.fill(pinInput(screen, "Confirm New PIN"), "7350");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Current PIN: The current PIN is not correct.");
    await expect.element(pinInput(screen, "Current PIN")).toHaveValue("");
  });

  it("says how long to wait once too many wrong PINs lock it", async () => {
    stubApi({
      account: account(),
      nextWrite: {
        status: 429,
        body: {
          title: "Too many incorrect PINs.",
          detail:
            "You entered an incorrect PIN too many times. Try again in 15 minutes.",
          keyword: "ACCOUNT.PIN.LOCKED",
        },
      },
    });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Change my PIN" }).click();
    await userEvent.fill(pinInput(screen, "Current PIN"), "0000");
    await userEvent.fill(pinInput(screen, "New PIN"), "7350");
    await userEvent.fill(pinInput(screen, "Confirm New PIN"), "7350");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "You entered an incorrect PIN too many times. Try again in 15 minutes.",
      );
    await expect
      .element(screen.getByRole("button", { name: "Save" }))
      .toBeDisabled();
  });

  it("closes without saving on Cancel", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Change my PIN" }).click();
    await userEvent.fill(pinInput(screen, "Current PIN"), "4821");
    await screen.getByRole("button", { name: "Cancel" }).click();

    await expect
      .element(screen.getByRole("button", { name: "Change my PIN" }))
      .toBeVisible();
    expect(writes).toEqual([]);
  });

  it("emails a reset link on Reset PIN and says where it went", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Reset PIN" }).click();

    await expect
      .element(
        screen.getByText(
          /^We sent a link to reset your PIN to alex@example\.com\. It works once and expires at /,
        ),
      )
      .toBeVisible();
    expect(writes).toEqual([{ route: "pin-reset", body: null }]);
  });

  it("says an email already went out when asked again too soon", async () => {
    stubApi({
      account: account(),
      resetRequest: {
        status: 429,
        body: {
          title: "A reset email was sent recently.",
          detail:
            "We just sent you a reset email. Check your inbox, or try again in 45 seconds.",
          keyword: "ACCOUNT.PIN_RESET.TOO_SOON",
        },
      },
    });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Reset PIN" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "We just sent you a reset email. Check your inbox, or try again in 45 seconds.",
      );
    expect(screen.getByText(/We could not send the email/).query()).toBeNull();
  });

  it("says so when the reset email could not be sent", async () => {
    stubApi({
      account: account(),
      resetRequest: {
        status: 503,
        body: {
          title: "The reset email could not be sent.",
          detail: "Try again in a few minutes.",
          keyword: "ACCOUNT.PIN_RESET.EMAIL_NOT_SENT",
        },
      },
    });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Reset PIN" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "We could not send the email. Try again in a few minutes.",
      );
  });
});

describe("Email address", () => {
  it("offers one edit action for the whole section", async () => {
    stubApi({ account: account() });
    const screen = await renderPage();

    const section = screen.getByRole("region", { name: "Contact Information" });
    await expect
      .element(
        section.getByRole("button", { name: "Edit contact information" }),
      )
      .toBeVisible();
    expect(section.getByRole("button", { name: /^Edit/ }).all()).toHaveLength(
      1,
    );
  });

  it("changes the address to pending and says the current one stays in use", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await expect
      .element(screen.getByRole("textbox", { name: /^New Email Address/ }))
      .toHaveFocus();
    await userEvent.fill(
      screen.getByRole("textbox", { name: /^New Email Address/ }),
      "alex.new@example.com",
    );
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByText("Verification pending"))
      .toBeVisible();
    await expect
      .element(
        screen.getByText(
          "We sent a link to alex.new@example.com. Until you follow it, we will keep using alex@example.com.",
        ),
      )
      .toBeVisible();
    expect(writes).toEqual([
      { route: "PUT email", body: { email: "alex.new@example.com" } },
    ]);
    await expect
      .element(screen.getByRole("button", { name: "Edit contact information" }))
      .toHaveFocus();
  });

  it("saves a new address and phone numbers together", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await userEvent.fill(
      screen.getByRole("textbox", { name: /^New Email Address/ }),
      "alex.new@example.com",
    );
    await screen
      .getByRole("group", { name: "Phone number 1" })
      .getByRole("textbox", { name: "Phone Number" })
      .fill("604 555 0199");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByText("Your contact information has been updated."))
      .toBeVisible();
    await expect
      .element(screen.getByText("Verification pending"))
      .toBeVisible();
    await expect
      .element(
        screen
          .getByRole("group", { name: "Phone number 1" })
          .getByRole("textbox", { name: "Phone Number" }),
      )
      .toHaveValue("(604) 555-0199");
    expect(writes).toEqual([
      {
        route: "phones",
        body: { phones: [{ number: "(604) 555-0199", type: "Home" }] },
      },
      { route: "PUT email", body: { email: "alex.new@example.com" } },
    ]);
  });

  it("keeps the form open when the phones saved but the address was refused", async () => {
    const writes = stubApi({
      account: account(),
      nextEmail: { status: 503, body: { detail: "Try again later." } },
    });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await userEvent.fill(
      screen.getByRole("textbox", { name: /^New Email Address/ }),
      "alex.new@example.com",
    );
    await screen
      .getByRole("group", { name: "Phone number 1" })
      .getByRole("textbox", { name: "Phone Number" })
      .fill("604 555 0199");
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Your email address was not changed.");

    // A retry sends only the address; the phones are already saved.
    await screen.getByRole("button", { name: "Save" }).click();
    await expect
      .element(screen.getByText("Verification pending"))
      .toBeVisible();
    expect(writes.map((write) => write.route)).toEqual([
      "phones",
      "PUT email",
      "PUT email",
    ]);
  });

  it("refuses an invalid address before sending it", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await userEvent.fill(
      screen.getByRole("textbox", { name: /^New Email Address/ }),
      "not-an-address",
    );
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(
        screen.getByText(
          "Enter an email address in the format name@example.com.",
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "There is a problem" }))
      .toHaveFocus();
    expect(writes).toEqual([]);
  });

  // MYSS-326: symbols after the domain were let through to the email service,
  // whose refusal read as "try again in a few minutes".
  it("refuses symbols in the domain as an invalid address, before sending", async () => {
    const writes = stubApi({ account: account() });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await userEvent.fill(
      screen.getByRole("textbox", { name: /^New Email Address/ }),
      "alex@gov.bc.ca&&&&",
    );
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(
        screen.getByText(
          "Enter an email address in the format name@example.com.",
          { exact: true },
        ),
      )
      .toBeVisible();
    expect(writes).toEqual([]);
  });

  it("shows the API's field error", async () => {
    stubApi({
      account: account(),
      nextEmail: {
        status: 422,
        body: {
          payload: [
            {
              field: "email",
              keyword: "IDA.EMAIL.INVALID_FORMAT",
              message: "That address cannot be used.",
            },
          ],
        },
      },
    });
    const screen = await renderPage();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await userEvent.fill(
      screen.getByRole("textbox", { name: /^New Email Address/ }),
      "alex.new@example.com",
    );
    await screen.getByRole("button", { name: "Save" }).click();

    await expect
      .element(
        screen.getByRole("button", {
          name: "New Email Address: That address cannot be used.",
        }),
      )
      .toBeVisible();
    await expect
      .element(
        screen.getByText("That address cannot be used.", { exact: true }),
      )
      .toBeVisible();
  });

  it("resends the link and cancels a pending change", async () => {
    const writes = stubApi({
      account: account({ pendingEmail: "alex.new@example.com" }),
    });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Resend link" }).click();
    await expect
      .element(
        screen.getByText("We sent a new link. Earlier links no longer work."),
      )
      .toBeVisible();

    await screen.getByRole("button", { name: "Cancel change" }).click();
    await expect
      .element(screen.getByText("Verification pending"))
      .not.toBeInTheDocument();
    expect(writes).toEqual([
      { route: "POST email/verification-requests", body: null },
      { route: "DELETE email/pending", body: null },
    ]);
  });

  it("says when a link went out too recently to send another", async () => {
    stubApi({
      account: account({ pendingEmail: "alex.new@example.com" }),
      nextEmail: {
        status: 429,
        body: {
          detail:
            "We just sent you a verification email. Check your inbox, or try again in 45 seconds.",
          keyword: "ACCOUNT.EMAIL.TOO_SOON",
        },
      },
    });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Resend link" }).click();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "We just sent you a verification email. Check your inbox, or try again in 45 seconds.",
      );
  });

  it("shows the address read-only while EmailVerification is off", async () => {
    stubApi({
      account: account({ emailVerified: false }),
      features: { EmailVerification: false, PinReset: true, AccountInfo: true },
    });
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("textbox", { name: "Email Address" }))
      .toHaveValue("alex@example.com");
    expect(screen.getByText("Email address not verified").query()).toBeNull();

    await screen
      .getByRole("button", { name: "Edit contact information" })
      .click();
    await expect
      .element(screen.getByRole("button", { name: "Save" }))
      .toBeVisible();
    expect(
      screen.getByRole("textbox", { name: /^New Email Address/ }).query(),
    ).toBeNull();
  });

  it("shows an unverified address from registration with Resend but no Cancel", async () => {
    stubApi({ account: account({ emailVerified: false }) });
    const screen = await renderPage();

    await expect
      .element(screen.getByText("Email address not verified"))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Resend link" }))
      .toBeVisible();
    expect(
      screen.getByRole("button", { name: "Cancel change" }).query(),
    ).toBeNull();
  });
});

describe("After a PIN reset", () => {
  it("says the PIN was reset when reached from the reset", async () => {
    stubApi({ account: account() });
    const screen = await renderPage("/account?pinReset=done");

    await expect
      .element(screen.getByText("Your PIN has been reset."))
      .toBeVisible();
  });

  it("says nothing of it otherwise", async () => {
    stubApi({ account: account() });
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("heading", { name: "Contact Information" }))
      .toBeVisible();
    expect(screen.getByText("Your PIN has been reset.").query()).toBeNull();
  });
});
