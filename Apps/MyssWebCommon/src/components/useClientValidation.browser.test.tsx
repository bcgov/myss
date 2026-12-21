import { describe, expect, it } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useClientValidation } from "./useClientValidation";

async function summaryMessages(messages: string[]): Promise<string[]> {
  const { result, act } = await renderHook(() => useClientValidation());
  await act(() => {
    result.current.onSubmitError(
      messages.map((message, index) => ({
        message,
        ruleName: "required",
        path: `field${index}`,
      })),
    );
  });
  return result.current.error?.errors.map((entry) => entry.message) ?? [];
}

describe("useClientValidation", () => {
  it("lists a message without the markup its field's label carries", async () => {
    expect(
      await summaryMessages([
        'I agree to the <a href="https://example.gov.bc.ca/terms" target="_blank">Terms of Use</a> and <a href="https://example.gov.bc.ca/privacy">Privacy Policy</a>. is required',
      ]),
    ).toEqual(["I agree to the Terms of Use and Privacy Policy. is required"]);
  });

  it("leaves plain text as it is, comparison signs and ampersands included", async () => {
    expect(
      await summaryMessages([
        "First name is required",
        "Ages <19 and >65 only is required",
        "Is your monthly income > $1,000? is required",
        "Terms & Conditions is required",
      ]),
    ).toEqual([
      "First name is required",
      "Ages <19 and >65 only is required",
      "Is your monthly income > $1,000? is required",
      "Terms & Conditions is required",
    ]);
  });

  it("reads an entity in a label as the character it stands for", async () => {
    expect(await summaryMessages(["Terms &amp; Conditions is required"])).toEqual([
      "Terms & Conditions is required",
    ]);
  });

  it("clears the summary when nothing was refused", async () => {
    const { result, act } = await renderHook(() => useClientValidation());
    await act(() => {
      result.current.onSubmitError([]);
    });
    expect(result.current.error).toBeNull();
  });
});
