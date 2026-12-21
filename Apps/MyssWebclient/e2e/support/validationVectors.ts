import { readFileSync } from "node:fs";

// The validation vectors the C# and TypeScript rules share, none of which
// belongs to a real person.
const vectors = JSON.parse(
  readFileSync(
    new URL(
      "../../../../Shared/validation/validation-vectors.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { sin: { valid: ReadonlyArray<{ value: string }> } };

function plainValidSin(): string {
  const sin = vectors.sin.valid.find((vector) => /^\d{9}$/.test(vector.value));
  if (!sin) {
    throw new Error("The validation vectors hold no valid SIN of plain digits");
  }
  return sin.value;
}

/** A valid SIN, as nine digits. */
export const validSin = plainValidSin();
