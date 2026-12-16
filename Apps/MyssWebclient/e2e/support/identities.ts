import { validSin } from "./validationVectors";

/** Which sign-in the citizen uses. */
export type SignInProvider = "bcServicesCard" | "bceid";

/** A fictitious person who signs in, and what the API says about their account. */
export interface Identity {
  readonly provider: SignInProvider;
  /** The claims the identity provider releases in the token. */
  readonly claims: Readonly<Record<string, string>>;
  readonly hasProfile: boolean;
  readonly profileFirstName?: string;
}

const BCEID_GUID = "0A1B2C3D4E5F60718293A4B5C6D7E8F9";

/** The citizen's name and email, whichever provider releases them. */
export const citizen = {
  firstName: "Endtoend",
  lastName: "Testclient",
  email: "myss-e2e@example.com",
};

/** Basic BCeID releases one full name and an email, and no phone, birthdate or gender. */
export const bceidCitizen: Identity = {
  provider: "bceid",
  claims: {
    sub: "e2e-bceid-0001@bceidboth",
    given_name: `${citizen.firstName} ${citizen.lastName}`,
    email: citizen.email,
    bceid_user_guid: BCEID_GUID,
  },
  hasProfile: false,
};

/** BC Services Card releases separate names and the personal details. */
export const bcServicesCardCitizen: Identity = {
  provider: "bcServicesCard",
  claims: {
    sub: "e2e-bcsc-0001",
    given_names: citizen.firstName,
    family_name: citizen.lastName,
    email: citizen.email,
    birthdate: "1950-01-01",
    phone_number: "250-555-0100",
    gender: "male",
  },
  hasProfile: false,
};

/** The same person once registered. */
export function registered(identity: Identity): Identity {
  return {
    ...identity,
    hasProfile: true,
    profileFirstName: citizen.firstName,
  };
}

/**
 * The rest of what registration asks for, as the citizen enters it and as the
 * page sends it. BC Services Card releases the same phone, birthdate and gender.
 */
export const registrationDetails = {
  sin: validSin,
  // 555-01xx numbers are reserved for fiction.
  phone: "2505550100",
  phoneShown: "(250) 555-0100",
  dateOfBirth: { year: "1950", month: "January", day: "1" },
  dateOfBirthSent: "1950-01-01",
  gender: "Man/Boy",
  genderSent: "man",
  pin: "1357",
};

/** The person a representative makes the account for; nothing is filled in for them. */
export const representedPerson = {
  firstName: "Endtoend",
  lastName: "Represented",
  email: "myss-e2e-represented@example.com",
};

/** Someone making an account for another person. */
export const representative = {
  firstName: "Jane",
  lastName: "Smith",
  phone: "2505550101",
  phoneShown: "(250) 555-0101",
  agency: "Example Trustees",
};
