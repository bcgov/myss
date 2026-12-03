namespace Myss.Api.BusPassV2
{
    using System;
    using System.Collections.Generic;
    using System.Text.Json;
    using Myss.Api.Models;
    using Myss.Common.BusPassV2;
    using Myss.FormSpec;

    /// <summary>
    /// The Bus Pass V2 rules the Form.io spec cannot express, run server-side
    /// before anything is stored.
    /// </summary>
    /// <remarks>
    /// Copied from V1's <c>BusPassRules</c> at V1 spec v9, which V2's first version
    /// starts from: one date of birth field, and the email confirmation checked by
    /// the spec itself. Only cross-field rules live here; everything a single field
    /// declares is <see cref="FormSpecValidator"/>'s job.
    /// </remarks>
    public static class BusPassV2Rules
    {
        /// <summary>The youngest age the program accepts an applicant at.</summary>
        public const int MinimumAge = 16;

        /// <summary>Checks the answers against the Bus Pass V2 rules.</summary>
        /// <param name="answers">The submitted answers, keyed by component key.</param>
        /// <param name="today">Today's date, for the age rules.</param>
        /// <returns>Every failure, in field order; empty when the answers pass.</returns>
        public static IReadOnlyList<ValidationErrorModel> Validate(JsonElement answers, DateOnly today)
        {
            var errors = new List<ValidationErrorModel>();

            ValidateRequestType(answers, errors);
            ValidateIdentifier(answers, errors);
            ValidateDateOfBirth(answers, today, errors);
            ValidateContact(answers, errors);

            return errors;
        }

        /// <summary>
        /// A service type the form does not offer is a probe, not a mistake; a
        /// missing one is the spec's required rule to report. Refused here because
        /// the mapper would otherwise default it to a new application.
        /// </summary>
        private static void ValidateRequestType(JsonElement answers, List<ValidationErrorModel> errors)
        {
            if (BusPassV2Answers.GetString(answers, BusPassV2Answers.ServiceRequestType) is not null
                && !BusPassV2Answers.TryGetRequestType(answers, out _))
            {
                errors.Add(new ValidationErrorModel
                {
                    Field = BusPassV2Answers.ServiceRequestType,
                    Keyword = BusPassErrorKeywords.RequestTypeInvalid,
                    Message = "Select a valid service type",
                });
            }
        }

        private static void ValidateIdentifier(JsonElement answers, List<ValidationErrorModel> errors)
        {
            string? sin = BusPassV2Answers.Digits(BusPassV2Answers.GetString(answers, BusPassV2Answers.SocialInsuranceNumber));
            string? account = BusPassV2Answers.Digits(BusPassV2Answers.GetString(answers, BusPassV2Answers.BusPassAccountNumber));

            if (sin is null && account is null)
            {
                errors.Add(new ValidationErrorModel
                {
                    Field = BusPassV2Answers.SocialInsuranceNumber,
                    Keyword = BusPassErrorKeywords.IdentifierRequired,
                    Message = "A Social Insurance Number or bus pass account number is required",
                });
            }
        }

        private static void ValidateDateOfBirth(JsonElement answers, DateOnly today, List<ValidationErrorModel> errors)
        {
            if (!BusPassV2Answers.TryGetDateOfBirth(answers, out DateOnly dateOfBirth))
            {
                errors.Add(new ValidationErrorModel
                {
                    Field = BusPassV2Answers.DateOfBirth,
                    Keyword = BusPassErrorKeywords.DateOfBirthInvalid,
                    Message = "Enter a valid date of birth",
                });
                return;
            }

            if (dateOfBirth > today)
            {
                errors.Add(new ValidationErrorModel
                {
                    Field = BusPassV2Answers.DateOfBirth,
                    Keyword = BusPassErrorKeywords.DateOfBirthInFuture,
                    Message = "The date of birth cannot be in the future",
                });
                return;
            }

            if (dateOfBirth > today.AddYears(-MinimumAge))
            {
                errors.Add(new ValidationErrorModel
                {
                    Field = BusPassV2Answers.DateOfBirth,
                    Keyword = BusPassErrorKeywords.Under16,
                    Message = $"You must be at least {MinimumAge}",
                });
            }
        }

        private static void ValidateContact(JsonElement answers, List<ValidationErrorModel> errors)
        {
            bool prefersEmail = BusPassV2Answers.GetString(answers, BusPassV2Answers.PreferredCommunication) == "email";
            if (prefersEmail && BusPassV2Answers.GetString(answers, BusPassV2Answers.Email) is null)
            {
                errors.Add(new ValidationErrorModel
                {
                    Field = BusPassV2Answers.Email,
                    Keyword = BusPassErrorKeywords.EmailRequiredForEmailContact,
                    Message = "An email address is required when email is the preferred means of communication",
                });
            }
        }
    }
}
