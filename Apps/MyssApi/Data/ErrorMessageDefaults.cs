namespace Myss.Api.Data
{
    using System;
    using System.Collections.Generic;

    /// <summary>
    /// The compiled wording for every stable error keyword: what MyssApi serves
    /// when the content engine cannot be read, and the text a catalogue row
    /// starts from on a fresh database.
    /// </summary>
    /// <remarks>
    /// <para>
    /// The live catalogue is the <c>error-message</c> collection in Strapi,
    /// read through <see cref="Myss.Api.Providers.StrapiErrorMessageProvider"/>
    /// and overlaid on this table keyword by keyword. A keyword the catalogue
    /// has no row for keeps the wording here, so nothing ever goes unworded.
    /// </para>
    /// <para>
    /// These values MUST stay identical to <c>Shared/validation/error-messages.json</c>,
    /// the contract shared with the Strapi seed
    /// (<c>Apps/MyssContent/src/lib/error-message-seed-data.ts</c>). The test
    /// suite links that file and fails on any divergence. The rules for what
    /// belongs in the catalogue, and why <c>FORM.FIELD.REQUIRED</c> is absent,
    /// are in the shared file's header.
    /// </para>
    /// </remarks>
    public static class ErrorMessageDefaults
    {
        /// <summary>Gets the compiled wording, keyed by keyword.</summary>
        public static IReadOnlyDictionary<string, string> Messages { get; } =
            new Dictionary<string, string>(StringComparer.Ordinal)
            {
                ["IDA.SIN.WRONG_LENGTH"] = "A Social Insurance Number must be 9 digits.",
                ["IDA.SIN.INVALID_CHECKSUM"] = "That Social Insurance Number is not valid. Check the digits and try again.",
                ["IDA.EMAIL.INVALID_FORMAT"] = "Enter an email address in the format name@example.com.",
                ["IDA.EMAIL.MISMATCH"] = "The two email addresses do not match.",
                ["IDA.PHONE.INVALID_FORMAT"] = "Phone number is invalid",
                ["IDA.POSTAL_CODE.INVALID_FORMAT"] = "Enter a postal code in the format A1A 1A1.",
                ["FORM.DATE.INVALID"] = "Enter a valid date.",
                ["FORM.DATE.MONTH_REQUIRED"] = "A birth month is required",
                ["FORM.DATE.DAY_REQUIRED"] = "A birth day is required",
                ["FORM.DATE.DAY_INVALID"] = "Invalid Day",
                ["FORM.DATE.YEAR_REQUIRED"] = "A birth year is required",
                ["FORM.DATE.YEAR_INVALID"] = "Invalid Year",
                ["FORM.FIELD.PATTERN"] = "This answer is not in the expected format.",
                ["FORM.FIELD.MIN_LENGTH"] = "This answer is too short.",
                ["FORM.FIELD.MAX_LENGTH"] = "This answer is too long.",
                ["FORM.FIELD.MIN"] = "This number is too small.",
                ["FORM.FIELD.MAX"] = "This number is too large.",
                ["FORM.FIELD.ROW_COUNT_MISMATCH"] = "The number of entries does not match the number you entered.",
                ["REGISTRATION.DOB.INVALID"] = "Enter a valid date of birth.",
                ["REGISTRATION.DOB.FUTURE"] = "Date of birth cannot be in the future.",
                ["REGISTRATION.GENDER.UNKNOWN"] = "Choose one of the listed options.",
                ["REGISTRATION.EMAIL.NOT_VERIFIED"] = "Verify your email address before you complete your registration.",
                ["REGISTRATION.CONTEXT.REQUIRED"] = "Select the option that describes you.",
                ["REGISTRATION.CONTEXT.UNKNOWN"] = "Select one of the options shown.",
                ["REGISTRATION.CONTEXT.SIGN_IN_NOT_ALLOWED"] = "To create an account for someone else, sign in with Basic BCeID.",
                ["REGISTRATION.HELPER.AUTHORIZATION_REQUIRED"] = "Select whether we may share your information with this person.",
                ["REGISTRATION.DOCUMENT.CONSENT_REQUIRED"] = "Attach your signed Consent to Disclosure of Information form.",
                ["REGISTRATION.DOCUMENT.TOO_MANY"] = "Attach no more than 5 documents.",
                ["REGISTRATION.DOCUMENT.NOT_FOUND"] = "One of the attached documents could not be found. Remove it and attach it again.",
                ["ACCOUNT.PHONE.TYPE_UNKNOWN"] = "Choose a phone type: home, cell, work or message.",
                ["ACCOUNT.PHONE.DUPLICATE_TYPE"] = "You can have one phone number of each type. Choose a different type.",
                ["ACCOUNT.PHONE.TOO_MANY"] = "You can have up to 4 phone numbers, one of each type.",
                ["ACCOUNT.PHONE.REQUIRED"] = "At least one phone number is required.",
                ["IDA.PIN.INVALID_FORMAT"] = "Enter a 4-digit PIN using numbers only.",
                ["IDA.PIN.MISMATCH"] = "The two PINs do not match.",
                ["ACCOUNT.PIN.INCORRECT"] = "The current PIN is not correct.",
                ["ACCOUNT.PIN.NOT_AVAILABLE"] = "A PIN is only used when you sign in with Basic BCeID.",
                ["ACCOUNT.EMAIL.ADDRESS_REJECTED"] = "We could not send an email to that address. Check it and try again.",
                ["BUSPASS.REQUEST.TYPE_INVALID"] = "Select a valid service type",
                ["BUSPASS.IDENTITY.IDENTIFIER_REQUIRED"] = "A Social Insurance Number or bus pass account number is required",
                ["BUSPASS.DOB.INVALID"] = "Enter a valid date of birth",
                ["BUSPASS.DOB.FUTURE"] = "The date of birth cannot be in the future",
                ["BUSPASS.DOB.UNDER_16"] = "You must be at least 16",
                ["BUSPASS.CONTACT.EMAIL_REQUIRED"] = "An email address is required when email is the preferred means of communication",
                ["BUSPASS.CONTACT.EMAIL_MISMATCH"] = "The two email addresses do not match",
                ["BUSPASS.SUBMIT.REJECTED"] = "The BC Bus Pass Program could not accept this request. Check that the details you entered match what the ministry has on file, or contact the program for help.",
                ["BUSPASS.SUBMIT.RATE_LIMITED"] = "Too many requests have been sent from your connection in a short time. Wait a few minutes and try again.",
            }.AsReadOnly();
    }
}
