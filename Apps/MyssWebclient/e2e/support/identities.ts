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

/** Basic BCeID releases one full name and an email, and no phone, birthdate or gender. */
export const bceidCitizen: Identity = {
  provider: "bceid",
  claims: {
    sub: "e2e-bceid-0001@bceidboth",
    given_name: "Endtoend Testclient",
    email: "myss-e2e@example.com",
    bceid_user_guid: BCEID_GUID,
  },
  hasProfile: false,
};

/** BC Services Card releases separate names and the personal details. */
export const bcServicesCardCitizen: Identity = {
  provider: "bcServicesCard",
  claims: {
    sub: "e2e-bcsc-0001",
    given_names: "Endtoend",
    family_name: "Testclient",
    email: "myss-e2e@example.com",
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
    profileFirstName: "Endtoend",
  };
}
