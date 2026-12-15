import { validSin } from "./validationVectors";

// The one fictitious client every bus pass scenario uses.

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

export const busPassClient = {
  sin: validSin,
  // Names allow letters, spaces, hyphens and apostrophes only.
  firstName: "Endtoend",
  lastName: "Testclient",
  // Over 65, for the new applicant's age category.
  dateOfBirth: { year: "1950", month: "January", day: "1" },
  dateOfBirthSent: "1950-01-01",
  // 555-01xx numbers are reserved for fiction; the field shows and sends them formatted.
  phone: "2505550100",
  phoneShown: "(250) 555-0100",
  residentialAddress,
  mailingAddress,
};
