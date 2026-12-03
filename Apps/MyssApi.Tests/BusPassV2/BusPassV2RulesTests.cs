namespace Myss.Api.Tests.BusPassV2
{
    using System.Text.Json;
    using Myss.Api.BusPassV2;
    using Myss.Api.Models;
    using Myss.FormSpec;

    /// <summary>
    /// Tests for <see cref="BusPassV2Rules"/>: the V2 cross-field rules, on the
    /// V2 form's shape (one date of birth field, the flat service request radio).
    /// </summary>
    public class BusPassV2RulesTests
    {
        private static readonly DateOnly Today = new(2026, 9, 10);

        [Fact]
        public void CompleteAnswers_Pass()
        {
            Assert.Empty(Validate(NewApplicant()));
        }

        [Fact]
        public void NeitherSinNorAccountNumber_IsRefusedOnTheSin()
        {
            var answers = NewApplicant();
            answers.Remove("socialInsuranceNumber");

            ValidationErrorModel error = Assert.Single(Validate(answers));
            Assert.Equal("socialInsuranceNumber", error.Field);
            Assert.Equal(BusPassErrorKeywords.IdentifierRequired, error.Keyword);
        }

        [Fact]
        public void AccountNumberAlone_SatisfiesTheIdentifierRule()
        {
            var answers = NewApplicant();
            answers.Remove("socialInsuranceNumber");
            answers["busPassAccountNumber"] = "123456789";

            Assert.Empty(Validate(answers));
        }

        [Theory]
        [InlineData("2010-02-31", BusPassErrorKeywords.DateOfBirthInvalid)]
        [InlineData("not a date", BusPassErrorKeywords.DateOfBirthInvalid)]
        [InlineData("2027-01-01", BusPassErrorKeywords.DateOfBirthInFuture)]
        [InlineData("2010-09-11", BusPassErrorKeywords.Under16)]
        public void ABadDateOfBirth_IsRefusedOnTheDateField(string dateOfBirth, string keyword)
        {
            var answers = NewApplicant();
            answers["dateOfBirth"] = dateOfBirth;

            ValidationErrorModel error = Assert.Single(Validate(answers));
            Assert.Equal("dateOfBirth", error.Field);
            Assert.Equal(keyword, error.Keyword);
        }

        [Fact]
        public void TheSixteenthBirthday_IsAccepted()
        {
            var answers = NewApplicant();
            answers["dateOfBirth"] = "2010-09-10";

            Assert.Empty(Validate(answers));
        }

        [Fact]
        public void PreferringEmailWithoutAnAddress_IsRefused()
        {
            var answers = NewApplicant();
            answers["preferredCommunication"] = "email";
            answers.Remove("email");

            ValidationErrorModel error = Assert.Single(Validate(answers));
            Assert.Equal("email", error.Field);
            Assert.Equal(BusPassErrorKeywords.EmailRequiredForEmailContact, error.Keyword);
        }

        [Fact]
        public void AnEmailConfirmationMismatch_IsLeftToTheSpec()
        {
            var answers = NewApplicant();
            answers["emailVerification"] = "ada@exampel.com";

            Assert.Empty(Validate(answers));
        }

        [Fact]
        public void AServiceTypeTheFormDoesNotOffer_IsRefused()
        {
            var answers = NewApplicant();
            answers["serviceRequestType"] = "unknown";

            ValidationErrorModel error = Assert.Single(Validate(answers));
            Assert.Equal("serviceRequestType", error.Field);
            Assert.Equal(BusPassErrorKeywords.RequestTypeInvalid, error.Keyword);
        }

        [Fact]
        public void AMissingServiceType_IsTheSpecsJob()
        {
            var answers = NewApplicant();
            answers.Remove("serviceRequestType");

            Assert.Empty(Validate(answers));
        }

        private static IReadOnlyList<ValidationErrorModel> Validate(Dictionary<string, object?> answers)
        {
            using JsonDocument doc = JsonSerializer.SerializeToDocument(answers);
            return BusPassV2Rules.Validate(doc.RootElement.Clone(), Today);
        }

        private static Dictionary<string, object?> NewApplicant() => new()
        {
            ["serviceRequestType"] = "newApplication",
            ["eligibilityAcknowledged"] = true,
            ["eligibilityCategory"] = "over65",
            ["socialInsuranceNumber"] = "046 454 286",
            ["firstName"] = "Ada",
            ["lastName"] = "Lovelace",
            ["dateOfBirth"] = "1950-12-10",
            ["phoneNumber"] = "(250) 555-0199",
            ["phoneType"] = "home",
            ["email"] = "ada@example.com",
            ["emailVerification"] = "ada@example.com",
            ["preferredCommunication"] = "phone",
            ["streetAddress1"] = "501 Belleville St",
            ["city"] = "Victoria",
            ["province"] = "BC",
            ["postalCode"] = "V8V 1X4",
            ["mailingAddressDifferent"] = "no",
        };
    }
}
