namespace Myss.AdminApi.BusPassV2
{
    using System.Collections.Generic;

    /// <summary>
    /// Map from Bus Pass V2 answer keys to the V2 PDF template's data properties.
    /// Copied from V1's <c>BusPassPdfFieldMap</c> at V1 spec v9 (ADR-0011).
    /// </summary>
    public static class BusPassV2PdfFieldMap
    {
        /// <summary>The V2 template, embedded from <c>Templates/</c>.</summary>
        public const string TemplateName = "bus-pass-v2.odt";

        /// <summary>Answer keys copied straight into the template data, keyed by the template's tag name.</summary>
        public static readonly IReadOnlyDictionary<string, string> PassthroughFields = new Dictionary<string, string>
        {
            ["socialInsuranceNumber"] = "socialInsuranceNumber",
            ["busPassAccountNumber"] = "busPassAccountNumber",
            ["lastName"] = "lastName",
            ["firstName"] = "firstName",
            ["phoneNumber"] = "phoneNumber",
            ["email"] = "email",
            ["streetAddress1"] = "streetAddress1",
            ["streetAddress2"] = "streetAddress2",
            ["city"] = "city",
            ["province"] = "province",
            ["postalCode"] = "postalCode",
            ["mailingStreetAddress1"] = "mailingStreetAddress1",
            ["mailingStreetAddress2"] = "mailingStreetAddress2",
            ["mailingCity"] = "mailingCity",
            ["mailingProvince"] = "mailingProvince",
            ["mailingPostalCode"] = "mailingPostalCode",
            ["eligibilityAcknowledged"] = "eligibilityAcknowledged",
            ["leaveMessage"] = "leaveMessage",
        };

        /// <summary>Radio/select answer keys whose coded value is shown as its label.</summary>
        public static readonly IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> CodedValueLabels =
            new Dictionary<string, IReadOnlyDictionary<string, string>>
            {
                ["eligibilityCategory"] = new Dictionary<string, string>
                {
                    ["over65"] = "Over 65, within 10-year residency requirement",
                    ["firstNations"] = "First Nations reserve - band office assistance",
                    ["neither"] = "Neither of the above",
                },
                ["phoneType"] = new Dictionary<string, string>
                {
                    ["home"] = "Home",
                    ["work"] = "Work",
                    ["cell"] = "Cell",
                },
                ["preferredCommunication"] = new Dictionary<string, string>
                {
                    ["phone"] = "Phone",
                    ["email"] = "Email",
                },
                ["mailingAddressDifferent"] = new Dictionary<string, string>
                {
                    ["no"] = "No",
                    ["yes"] = "Yes",
                },
            };

        /// <summary>Month names for rendering the date of birth.</summary>
        public static readonly IReadOnlyList<string> MonthNames =
        [
            "January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December",
        ];
    }
}
