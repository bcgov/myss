namespace Myss.AdminApi.BusPassV2
{
    using System;
    using System.Collections.Generic;
    using System.Text.Json;
    using Myss.Common.BusPass;
    using Myss.Common.BusPassV2;

    /// <summary>
    /// Builds the V2 PDF template data for a Bus Pass V2 submission, using
    /// <see cref="BusPassV2PdfFieldMap"/>. Copied from V1's <c>BusPassPdfDataBuilder</c>
    /// at V1 spec v9 (ADR-0011).
    /// </summary>
    public static class BusPassV2PdfDataBuilder
    {
        /// <summary>Maps a submission's answers to the data Carbone merges into the V2 template.</summary>
        /// <param name="answers">The submitted answers, keyed by component key.</param>
        /// <returns>The template data object.</returns>
        public static Dictionary<string, object?> Build(JsonElement answers)
        {
            var data = new Dictionary<string, object?>();

            foreach ((string answerKey, string templateKey) in BusPassV2PdfFieldMap.PassthroughFields)
            {
                data[templateKey] = ReadRaw(answers, answerKey);
            }

            foreach ((string key, IReadOnlyDictionary<string, string> labels) in BusPassV2PdfFieldMap.CodedValueLabels)
            {
                string? raw = BusPassV2Answers.GetString(answers, key);
                data[key] = raw is null ? null : labels.GetValueOrDefault(raw, raw);
            }

            data["dateOfBirth"] = BusPassV2Answers.TryGetDateOfBirth(answers, out DateOnly date)
                ? $"{date.Day:00} {BusPassV2PdfFieldMap.MonthNames[date.Month - 1]} {date.Year}"
                : string.Empty;
            ApplyRequestType(answers, data);
            ApplyMailingAddress(answers, data);

            return data;
        }

        /// <summary>
        /// The service request as display text and as the booleans the template's
        /// Carbone <c>ifEQ</c> markers switch on, so they never match display wording.
        /// </summary>
        private static void ApplyRequestType(JsonElement answers, Dictionary<string, object?> data)
        {
            bool known = BusPassV2Answers.TryGetRequestType(answers, out BusPassRequestType requestType);

            data["isNewApplicant"] = known && requestType == BusPassRequestType.NewApplication;
            data["isAddressUpdate"] = known && requestType == BusPassRequestType.AddressUpdate;
            data["isReplacementRequest"] = known && requestType == BusPassRequestType.Replacement;

            if (!known)
            {
                return;
            }

            data["applicantCategory"] = requestType == BusPassRequestType.NewApplication
                ? "New applicant"
                : "Existing client - address change or replacement pass";
            data["existingClientReason"] = requestType switch
            {
                BusPassRequestType.AddressUpdate => "Moved - address update",
                BusPassRequestType.Replacement => "Lost or stolen pass - replacement requested",
                _ => null,
            };
        }

        /// <summary>
        /// Without a different mailing address, the residential address is what gets
        /// mailed to.
        /// </summary>
        private static void ApplyMailingAddress(JsonElement answers, Dictionary<string, object?> data)
        {
            if (BusPassV2Answers.GetString(answers, BusPassV2Answers.MailingAddressDifferent) == "yes")
            {
                return;
            }

            data["mailingStreetAddress1"] = ReadRaw(answers, BusPassV2Answers.StreetAddress1);
            data["mailingStreetAddress2"] = ReadRaw(answers, BusPassV2Answers.StreetAddress2);
            data["mailingCity"] = ReadRaw(answers, BusPassV2Answers.City);
            data["mailingProvince"] = ReadRaw(answers, BusPassV2Answers.Province);
            data["mailingPostalCode"] = ReadRaw(answers, BusPassV2Answers.PostalCode);
        }

        private static object? ReadRaw(JsonElement answers, string key)
        {
            if (!answers.TryGetProperty(key, out JsonElement value))
            {
                return null;
            }

            return value.ValueKind switch
            {
                JsonValueKind.String => value.GetString(),
                JsonValueKind.True or JsonValueKind.False => value.GetBoolean(),
                JsonValueKind.Number => value.GetDouble(),
                _ => null,
            };
        }
    }
}
