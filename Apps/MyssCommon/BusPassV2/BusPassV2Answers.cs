namespace Myss.Common.BusPassV2
{
    using System;
    using System.Linq;
    using System.Text.Json;
    using Myss.Common.BusPass;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// The Bus Pass V2 form's component keys and the readers shared by MyssApi's V2
    /// rules and mapper and MyssAdminApi's V2 PDF.
    /// </summary>
    /// <remarks>
    /// Copied from V1's <c>BusPassAnswers</c> at V1 spec v9, which V2's first version
    /// starts from, so only that shape is read: one date of birth field and the flat
    /// service request radio. A V2 change to the form's keys is made here, never in V1.
    /// </remarks>
    public static class BusPassV2Answers
    {
        /// <summary>Radio: "addressUpdate", "replacement" or "newApplication".</summary>
        public const string ServiceRequestType = "serviceRequestType";

        /// <summary>Checkbox for new applicants.</summary>
        public const string EligibilityAcknowledged = "eligibilityAcknowledged";

        /// <summary>Checkbox acknowledging cancellation of a lost or stolen pass.</summary>
        public const string AcknowledgedPassCancellation = "acknowledgedPassCancellation";

        /// <summary>Radio for new applicants: "over65", "firstNations" or "neither".</summary>
        public const string EligibilityCategory = "eligibilityCategory";

        /// <summary>Text: the social insurance number.</summary>
        public const string SocialInsuranceNumber = "socialInsuranceNumber";

        /// <summary>Text: the bus pass account number.</summary>
        public const string BusPassAccountNumber = "busPassAccountNumber";

        /// <summary>Text: the first name.</summary>
        public const string FirstName = "firstName";

        /// <summary>Text: the last name.</summary>
        public const string LastName = "lastName";

        /// <summary>Date: date of birth as an ISO date ("1950-12-10").</summary>
        public const string DateOfBirth = "dateOfBirth";

        /// <summary>Text: the phone number.</summary>
        public const string PhoneNumber = "phoneNumber";

        /// <summary>Select: "home", "work" or "cell".</summary>
        public const string PhoneType = "phoneType";

        /// <summary>Checkbox: a message may be left.</summary>
        public const string LeaveMessage = "leaveMessage";

        /// <summary>Email: the notification address.</summary>
        public const string Email = "email";

        /// <summary>Radio: "phone" or "email".</summary>
        public const string PreferredCommunication = "preferredCommunication";

        /// <summary>Text: residential street address, line 1.</summary>
        public const string StreetAddress1 = "streetAddress1";

        /// <summary>Text: residential street address, line 2.</summary>
        public const string StreetAddress2 = "streetAddress2";

        /// <summary>Text: residential city.</summary>
        public const string City = "city";

        /// <summary>Text: residential province.</summary>
        public const string Province = "province";

        /// <summary>Text: residential postal code.</summary>
        public const string PostalCode = "postalCode";

        /// <summary>Radio: "yes" or "no".</summary>
        public const string MailingAddressDifferent = "mailingAddressDifferent";

        /// <summary>Text: mailing street address, line 1.</summary>
        public const string MailingStreetAddress1 = "mailingStreetAddress1";

        /// <summary>Text: mailing street address, line 2.</summary>
        public const string MailingStreetAddress2 = "mailingStreetAddress2";

        /// <summary>Text: mailing city.</summary>
        public const string MailingCity = "mailingCity";

        /// <summary>Text: mailing province.</summary>
        public const string MailingProvince = "mailingProvince";

        /// <summary>Text: mailing postal code.</summary>
        public const string MailingPostalCode = "mailingPostalCode";

        /// <summary>
        /// Reads a text answer, trimmed. Null when absent, blank, or not text; a
        /// number is accepted as its literal text.
        /// </summary>
        /// <param name="answers">The submitted answers.</param>
        /// <param name="key">The component key.</param>
        /// <returns>The trimmed text, or null.</returns>
        public static string? GetString(JsonElement answers, string key)
        {
            if (!answers.TryGetProperty(key, out JsonElement value))
            {
                return null;
            }

            string? text = value.ValueKind switch
            {
                JsonValueKind.String => value.GetString(),
                JsonValueKind.Number => value.GetRawText(),
                _ => null,
            };

            return string.IsNullOrWhiteSpace(text) ? null : text.Trim();
        }

        /// <summary>Reads a checkbox answer. Null when absent or not a boolean.</summary>
        /// <param name="answers">The submitted answers.</param>
        /// <param name="key">The component key.</param>
        /// <returns>The value, or null.</returns>
        public static bool? GetBool(JsonElement answers, string key)
        {
            if (!answers.TryGetProperty(key, out JsonElement value))
            {
                return null;
            }

            return value.ValueKind switch
            {
                JsonValueKind.True => true,
                JsonValueKind.False => false,
                _ => null,
            };
        }

        /// <summary>Keeps only the digits of a masked or formatted number. Null when nothing is left.</summary>
        /// <param name="raw">The value as typed.</param>
        /// <returns>The digits, or null.</returns>
        public static string? Digits(string? raw)
        {
            if (raw is null)
            {
                return null;
            }

            string digits = new(raw.Where(char.IsAsciiDigit).ToArray());
            return digits.Length == 0 ? null : digits;
        }

        /// <summary>Reads the date of birth field.</summary>
        /// <param name="answers">The submitted answers.</param>
        /// <param name="dateOfBirth">The date, when the answer is a real ISO date.</param>
        /// <returns>True when the answer is a real calendar date.</returns>
        public static bool TryGetDateOfBirth(JsonElement answers, out DateOnly dateOfBirth) =>
            IsoDate.TryParse(GetString(answers, DateOfBirth), out dateOfBirth);

        /// <summary>
        /// Normalises the province: the spelled-out name becomes the two-letter
        /// code, anything else passes through.
        /// </summary>
        /// <param name="raw">The value as typed.</param>
        /// <returns>The normalised value.</returns>
        public static string? NormalizeProvince(string? raw) =>
            string.Equals(raw, "British Columbia", StringComparison.OrdinalIgnoreCase) ? "BC" : raw;

        /// <summary>Reads the service request radio.</summary>
        /// <param name="answers">The submitted or stored answers.</param>
        /// <param name="requestType">The request type when the value is one the form offers.</param>
        /// <returns>True when a known request type was supplied.</returns>
        public static bool TryGetRequestType(JsonElement answers, out BusPassRequestType requestType)
        {
            (bool known, requestType) = GetString(answers, ServiceRequestType) switch
            {
                "addressUpdate" => (true, BusPassRequestType.AddressUpdate),
                "replacement" => (true, BusPassRequestType.Replacement),
                "newApplication" => (true, BusPassRequestType.NewApplication),
                _ => (false, default(BusPassRequestType)),
            };

            return known;
        }
    }
}
