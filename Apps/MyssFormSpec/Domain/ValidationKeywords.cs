namespace Myss.FormSpec.Domain
{
    /// <summary>
    /// Stable keywords accompanying every validation failure.
    /// </summary>
    /// <remarks>
    /// A keyword is the machine-readable half of an error; the message is the
    /// human half. Keeping them separate means the text can later be sourced
    /// from the content engine and translated without changing this code, and
    /// the client can key its WCAG error summary off something that does not
    /// move when wording changes. The scheme is a dotted, domain-scoped
    /// <c>DOMAIN.CONTEXT.NAME</c> (<c>IDA.SIN.INVALID_CHECKSUM</c> and so on),
    /// and a keyword is never reused for a different meaning.
    /// <para>
    /// These strings are a contract shared with the browser implementation via
    /// <c>Shared/validation/validation-vectors.json</c>. Renaming one means
    /// updating that file and the TypeScript side together.
    /// </para>
    /// </remarks>
    public static class ValidationKeywords
    {
        /// <summary>An answer was supplied for a field the spec does not define.</summary>
        public const string FieldUnknown = "FORM.FIELD.UNKNOWN";

        /// <summary>A field the spec marks required has no answer.</summary>
        public const string FieldRequired = "FORM.FIELD.REQUIRED";

        /// <summary>An answer is not the JSON type the component implies.</summary>
        public const string FieldWrongType = "FORM.FIELD.WRONG_TYPE";

        /// <summary>A repeat section's rows do not number what its count question says.</summary>
        public const string FieldRowCountMismatch = "FORM.FIELD.ROW_COUNT_MISMATCH";

        /// <summary>An answer does not match the field's <c>validate.pattern</c>.</summary>
        public const string FieldPattern = "FORM.FIELD.PATTERN";

        /// <summary>An answer is shorter than the field's <c>validate.minLength</c>.</summary>
        public const string FieldMinLength = "FORM.FIELD.MIN_LENGTH";

        /// <summary>An answer is longer than the field's <c>validate.maxLength</c>.</summary>
        public const string FieldMaxLength = "FORM.FIELD.MAX_LENGTH";

        /// <summary>A number is under the field's <c>validate.min</c>.</summary>
        public const string FieldMin = "FORM.FIELD.MIN";

        /// <summary>A number is over the field's <c>validate.max</c>.</summary>
        public const string FieldMax = "FORM.FIELD.MAX";

        /// <summary>A date field, or a day/month/year group, is not a real date.</summary>
        public const string DateInvalid = "FORM.DATE.INVALID";

        /// <summary>The claimed spec version does not exist or is not published.</summary>
        public const string VersionUnknown = "FORM.VERSION.UNKNOWN";

        /// <summary>A SIN was not nine digits.</summary>
        public const string SinWrongLength = "IDA.SIN.WRONG_LENGTH";

        /// <summary>A SIN failed the Luhn mod-10 check.</summary>
        public const string SinInvalidChecksum = "IDA.SIN.INVALID_CHECKSUM";

        /// <summary>An email address is not a recognisable address.</summary>
        public const string EmailInvalidFormat = "IDA.EMAIL.INVALID_FORMAT";

        /// <summary>A confirmation field does not match the address it confirms.</summary>
        public const string EmailMismatch = "IDA.EMAIL.MISMATCH";

        /// <summary>A phone number is not ten digits once formatting is stripped.</summary>
        public const string PhoneInvalidFormat = "IDA.PHONE.INVALID_FORMAT";

        /// <summary>A postal code is not in the Canadian A1A 1A1 format.</summary>
        public const string PostalCodeInvalidFormat = "IDA.POSTAL_CODE.INVALID_FORMAT";

        /// <summary>A registration date of birth is not a valid date.</summary>
        public const string RegistrationDateOfBirthInvalid = "REGISTRATION.DOB.INVALID";

        /// <summary>A registration date of birth must not be in the future.</summary>
        public const string RegistrationDateOfBirthInFuture = "REGISTRATION.DOB.FUTURE";

        /// <summary>A registration gender is not one of the form's gender options.</summary>
        public const string RegistrationGenderUnknown = "REGISTRATION.GENDER.UNKNOWN";

        /// <summary>A registration email address has not been verified by its emailed link (MYSS-295).</summary>
        public const string RegistrationEmailNotVerified = "REGISTRATION.EMAIL.NOT_VERIFIED";

        /// <summary>A registration does not say who the account is for.</summary>
        public const string RegistrationContextRequired = "REGISTRATION.CONTEXT.REQUIRED";

        /// <summary>Who a registration's account is for is not one of the options offered.</summary>
        public const string RegistrationContextUnknown = "REGISTRATION.CONTEXT.UNKNOWN";

        /// <summary>An account for someone else was registered from a sign-in other than Basic BCeID.</summary>
        public const string RegistrationContextSignInNotAllowed = "REGISTRATION.CONTEXT.SIGN_IN_NOT_ALLOWED";

        /// <summary>A citizen registering with help did not say whether the helper is authorized.</summary>
        public const string RegistrationHelperAuthorizationRequired = "REGISTRATION.HELPER.AUTHORIZATION_REQUIRED";

        /// <summary>A citizen who authorized their helper attached no signed consent form.</summary>
        public const string RegistrationDocumentConsentRequired = "REGISTRATION.DOCUMENT.CONSENT_REQUIRED";

        /// <summary>A registration attached more documents of one kind than it allows.</summary>
        public const string RegistrationDocumentTooMany = "REGISTRATION.DOCUMENT.TOO_MANY";

        /// <summary>An attached document is not the citizen's, has not passed its scan, or is already linked to an account.</summary>
        public const string RegistrationDocumentNotFound = "REGISTRATION.DOCUMENT.NOT_FOUND";

        /// <summary>A phone type is not one of Home, Cell, Work or Message.</summary>
        public const string PhoneTypeUnknown = "ACCOUNT.PHONE.TYPE_UNKNOWN";

        /// <summary>Two phone numbers were given the same type.</summary>
        public const string PhoneTypeDuplicate = "ACCOUNT.PHONE.DUPLICATE_TYPE";

        /// <summary>More phone numbers were sent than there are phone types.</summary>
        public const string PhoneTooMany = "ACCOUNT.PHONE.TOO_MANY";

        /// <summary>A save would leave the account with no phone number (MYSS-320).</summary>
        public const string PhoneRequired = "ACCOUNT.PHONE.REQUIRED";

        /// <summary>A PIN is not exactly four numeric digits.</summary>
        public const string PinInvalidFormat = "IDA.PIN.INVALID_FORMAT";

        /// <summary>A PIN and its confirmation do not match.</summary>
        public const string PinMismatch = "IDA.PIN.MISMATCH";

        /// <summary>The current PIN given to change it is not the stored one.</summary>
        public const string PinIncorrect = "ACCOUNT.PIN.INCORRECT";

        /// <summary>A PIN was sent for a sign-in that does not use one (only Basic BCeID does).</summary>
        public const string PinNotAvailable = "ACCOUNT.PIN.NOT_AVAILABLE";

        /// <summary>The email service refused an address the citizen changed to (MYSS-326).</summary>
        public const string EmailAddressRejected = "ACCOUNT.EMAIL.ADDRESS_REJECTED";
    }
}
