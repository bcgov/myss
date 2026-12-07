import { readFileSync } from "node:fs";

// The one fictitious client every bus pass scenario uses. Its SIN comes from
// the validation vectors the C# and TypeScript rules share, none of which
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

export interface Address {
  readonly street: string;
  readonly city: string;
  readonly province: string;
  readonly postalCode: string;
}

const residentialAddress: Address = {
  // A public building, so a Canada Post lookup finds it.
  street: "501 Belleville St",
  city: "Victoria",
  province: "BC",
  postalCode: "V8V 2L8",
};

const mailingAddress: Address = {
  street: "PO Box 100 Stn Main",
  city: "Victoria",
  province: "BC",
  postalCode: "V8W 2L9",
};

const plainSin = vectors.sin.valid.find((vector) =>
  /^\d{9}$/.test(vector.value),
);
if (!plainSin) {
  throw new Error("The validation vectors hold no valid SIN of plain digits");
}

export const busPassClient = {
  sin: plainSin.value,
  // Names allow letters, spaces, hyphens and apostrophes only.
  firstName: "Endtoend",
  lastName: "Testclient",
  // Over 65, for the new applicant's age category.
  dateOfBirth: { year: "1950", month: "January", day: "1" },
  dateOfBirthSent: "1950-01-01",
  // 555-01xx numbers are reserved for fiction; the field shows and sends them formatted.
  phone: "2505550100",
  phoneShown: "(250) 555-0100",
  email: "myss-e2e@example.com",
  residentialAddress,
  mailingAddress,
};
