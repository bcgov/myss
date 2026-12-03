namespace Myss.Api.BusPassV2
{
    using System;
    using System.Text.Json;
    using Myss.Api.Models;
    using Myss.Common.BusPass;
    using Myss.Common.BusPassV2;

    /// <summary>
    /// Turns a stored Bus Pass V2 submission's answers into the request the ICM
    /// middleware accepts. Copied from V1's <c>BusPassApplicationMapper</c> at V1
    /// spec v9; V2 sends the same middleware request until its integration changes.
    /// </summary>
    /// <remarks>
    /// Runs on answers <see cref="BusPassV2Rules"/> already accepted, so a missing
    /// conditional value is mapped to null rather than refused.
    /// </remarks>
    public static class BusPassV2ApplicationMapper
    {
        /// <summary>Builds the middleware request from the stored submission.</summary>
        /// <param name="submissionId">The stored submission's id, sent as the submission key.</param>
        /// <param name="answers">The submitted answers, keyed by component key.</param>
        /// <returns>The request to send.</returns>
        public static BusPassApplicationModel Build(Guid submissionId, JsonElement answers)
        {
            BusPassRequestType requestType = BusPassV2Answers.TryGetRequestType(answers, out BusPassRequestType parsed)
                ? parsed
                : BusPassRequestType.NewApplication;
            bool isNewApplicant = requestType == BusPassRequestType.NewApplication;
            bool mailingDiffers = BusPassV2Answers.GetString(answers, BusPassV2Answers.MailingAddressDifferent) == "yes";

            return new BusPassApplicationModel
            {
                SubmissionKey = submissionId.ToString("D"),
                RequestType = requestType,
                ApplicantType = isNewApplicant ? ToApplicantType(answers) : null,
                AcknowledgedEligibilityCriteria = isNewApplicant
                    ? BusPassV2Answers.GetBool(answers, BusPassV2Answers.EligibilityAcknowledged)
                    : null,
                AcknowledgedPassCancellation = requestType == BusPassRequestType.Replacement
                    ? BusPassV2Answers.GetBool(answers, BusPassV2Answers.AcknowledgedPassCancellation)
                    : null,

                SocialInsuranceNumber = BusPassV2Answers.Digits(BusPassV2Answers.GetString(answers, BusPassV2Answers.SocialInsuranceNumber)),
                BusPassAccountNumber = BusPassV2Answers.Digits(BusPassV2Answers.GetString(answers, BusPassV2Answers.BusPassAccountNumber)),
                FirstName = BusPassV2Answers.GetString(answers, BusPassV2Answers.FirstName),
                LastName = BusPassV2Answers.GetString(answers, BusPassV2Answers.LastName),
                DateOfBirth = BusPassV2Answers.TryGetDateOfBirth(answers, out DateOnly dateOfBirth) ? dateOfBirth : null,

                PhoneNumber = BusPassV2Answers.Digits(BusPassV2Answers.GetString(answers, BusPassV2Answers.PhoneNumber)),
                PhoneType = ToPhoneType(answers),
                LeaveMessageAllowed = BusPassV2Answers.GetBool(answers, BusPassV2Answers.LeaveMessage),
                EmailAddress = BusPassV2Answers.GetString(answers, BusPassV2Answers.Email),
                PreferredContactMethod = ToContactMethod(answers),

                ResidentialAddress = new BusPassAddressModel
                {
                    Line1 = BusPassV2Answers.GetString(answers, BusPassV2Answers.StreetAddress1),
                    Line2 = BusPassV2Answers.GetString(answers, BusPassV2Answers.StreetAddress2),
                    City = BusPassV2Answers.GetString(answers, BusPassV2Answers.City),
                    Province = BusPassV2Answers.NormalizeProvince(BusPassV2Answers.GetString(answers, BusPassV2Answers.Province)),
                    PostalCode = BusPassV2Answers.GetString(answers, BusPassV2Answers.PostalCode),
                },
                MailingAddress = mailingDiffers
                    ? new BusPassAddressModel
                    {
                        Line1 = BusPassV2Answers.GetString(answers, BusPassV2Answers.MailingStreetAddress1),
                        Line2 = BusPassV2Answers.GetString(answers, BusPassV2Answers.MailingStreetAddress2),
                        City = BusPassV2Answers.GetString(answers, BusPassV2Answers.MailingCity),
                        Province = BusPassV2Answers.NormalizeProvince(BusPassV2Answers.GetString(answers, BusPassV2Answers.MailingProvince)),
                        PostalCode = BusPassV2Answers.GetString(answers, BusPassV2Answers.MailingPostalCode),
                    }
                    : null,
            };
        }

        private static BusPassApplicantType? ToApplicantType(JsonElement answers) =>
            BusPassV2Answers.GetString(answers, BusPassV2Answers.EligibilityCategory) switch
            {
                "over65" => BusPassApplicantType.Over65,
                "firstNations" => BusPassApplicantType.FirstNations,
                "neither" => BusPassApplicantType.Neither,
                _ => null,
            };

        private static BusPassPhoneType? ToPhoneType(JsonElement answers) =>
            BusPassV2Answers.GetString(answers, BusPassV2Answers.PhoneType) switch
            {
                "home" => BusPassPhoneType.Home,
                "work" => BusPassPhoneType.Work,
                "cell" => BusPassPhoneType.Cell,
                _ => null,
            };

        private static BusPassContactMethod? ToContactMethod(JsonElement answers) =>
            BusPassV2Answers.GetString(answers, BusPassV2Answers.PreferredCommunication) switch
            {
                "phone" => BusPassContactMethod.Phone,
                "email" => BusPassContactMethod.Email,
                _ => null,
            };
    }
}
