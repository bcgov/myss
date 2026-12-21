// The palette's address section: the bus pass form's residential address, with
// the address lookup on line 1, and a mailing address shown when it differs.
// It drops in as a fieldset without a legend, which draws no border, so the
// questions look the same as if they were added one by one.

const BC_PROVINCE = {
  pattern: "^(BC|British Columbia)$",
  customMessage: "An address in BC is required",
};
const POSTAL_CODE_PATTERN = "^[A-Za-z][0-9][A-Za-z] ?[0-9][A-Za-z][0-9]$";

const showWhenMailingDiffers = {
  show: true,
  when: "mailingAddressDifferent",
  eq: "yes",
};

function addressQuestions(prefix: "" | "mailing", extra: object) {
  const key = (name: string) =>
    prefix ? `${prefix}${name[0].toUpperCase()}${name.slice(1)}` : name;
  return [
    {
      type: "bcgovAddressAutocomplete",
      key: key("streetAddress1"),
      label: "Street address line 1",
      input: true,
      validate: { required: true },
      errors: { required: "An address is required" },
      addressFields: {
        line2: key("streetAddress2"),
        city: key("city"),
        province: key("province"),
        postalCode: key("postalCode"),
      },
      ...extra,
    },
    {
      type: "textfield",
      key: key("streetAddress2"),
      label: "Street address line 2",
      input: true,
      ...extra,
    },
    {
      type: "textfield",
      key: key("city"),
      label: "City",
      input: true,
      validate: { required: true },
      errors: { required: "A city is required" },
      ...extra,
    },
    {
      type: "textfield",
      key: key("province"),
      label: "Province",
      input: true,
      validate: { required: true, ...BC_PROVINCE },
      errors: { required: "A province is required" },
      ...extra,
    },
    {
      type: "textfield",
      key: key("postalCode"),
      label: "Postal code",
      input: true,
      validateOn: "blur",
      validate: { required: true, pattern: POSTAL_CODE_PATTERN },
      errors: {
        required: "A postal code is required",
        pattern: "Invalid postal code format",
      },
      properties: { myssValidator: "postalCode" },
      ...extra,
    },
  ];
}

/** The section the palette's "Address lookup" entry adds. */
export const ADDRESS_BLOCK_SCHEMA = {
  type: "fieldset",
  key: "addressInformation",
  legend: "",
  label: "Address information",
  input: false,
  components: [
    {
      type: "content",
      key: "addressInformationHeading",
      html: "<h2>Enter your address information</h2>",
      input: false,
    },
    {
      type: "content",
      key: "residentialAddressHeading",
      html: "<h3>Residential address</h3>",
      input: false,
    },
    ...addressQuestions("", {}),
    {
      type: "radio",
      key: "mailingAddressDifferent",
      label: "Is your residential address different from your mailing address?",
      input: true,
      values: [
        { label: "No", value: "no" },
        { label: "Yes", value: "yes" },
      ],
    },
    {
      type: "content",
      key: "mailingAddressHeading",
      html: "<h3>Mailing address</h3>",
      input: false,
      conditional: showWhenMailingDiffers,
    },
    ...addressQuestions("mailing", { conditional: showWhenMailingDiffers }),
  ],
};
