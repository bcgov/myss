namespace Myss.Api.Tests.BusPassV2
{
    using System.Text.Json;
    using Myss.Api.BusPassV2;
    using Myss.Api.Models;
    using Myss.FormSpec;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// Bus Pass V2 as a citizen meets it: the spec validator and V2's rules together,
    /// against V2's spec exactly as Strapi seeds it (linked from MyssContent by the
    /// csproj), so the seeded form and V2's code cannot drift apart unnoticed.
    /// </summary>
    public class BusPassV2SeededSpecTests
    {
        private static readonly DateOnly Today = new(2026, 9, 10);

        [Theory]
        [InlineData("newApplication")]
        [InlineData("addressUpdate")]
        [InlineData("replacement")]
        public void ACompleteRequest_Passes(string serviceRequestType)
        {
            Assert.Empty(Run(Request(serviceRequestType)));
        }

        [Fact]
        public void AReplacementWithoutTheCancellationAcknowledgement_IsRefusedOnce()
        {
            var answers = Request("replacement");
            answers.Remove("acknowledgedPassCancellation");

            ValidationErrorModel error = Assert.Single(Run(answers));
            Assert.Equal("acknowledgedPassCancellation", error.Field);
            Assert.Equal(ValidationKeywords.FieldRequired, error.Keyword);
        }

        [Fact]
        public void AFutureDateOfBirth_IsRefusedOnceOnTheDateField()
        {
            var answers = Request("newApplication");
            answers["dateOfBirth"] = "2027-01-01";

            ValidationErrorModel error = Assert.Single(Run(answers));
            Assert.Equal("dateOfBirth", error.Field);
            Assert.Equal(BusPassErrorKeywords.DateOfBirthInFuture, error.Keyword);
        }

        [Fact]
        public void AnEmailConfirmationMismatch_IsRefusedOnceByTheSpec()
        {
            var answers = Request("newApplication");
            answers["emailVerification"] = "ada@exampel.com";

            ValidationErrorModel error = Assert.Single(Run(answers));
            Assert.Equal("emailVerification", error.Field);
        }

        [Fact]
        public void EveryContactChoice_MapsToAContactMethod()
        {
            foreach (string choice in new[] { "phone", "email" })
            {
                var answers = Request("newApplication");
                answers["preferredCommunication"] = choice;
                Assert.Empty(Run(answers));

                using JsonDocument doc = JsonSerializer.SerializeToDocument(answers);
                Assert.NotNull(BusPassV2ApplicationMapper.Build(Guid.NewGuid(), doc.RootElement.Clone()).PreferredContactMethod);
            }
        }

        private static IReadOnlyList<ValidationErrorModel> Run(Dictionary<string, object?> answers)
        {
            using JsonDocument spec = JsonDocument.Parse(File.ReadAllText(SpecPath()));
            using JsonDocument doc = JsonSerializer.SerializeToDocument(answers);
            JsonElement root = doc.RootElement.Clone();

            IReadOnlyList<ValidationErrorModel> specErrors = FormSpecValidator.Validate(spec.RootElement, root);
            IReadOnlyList<ValidationErrorModel> ruleErrors = BusPassV2Rules.Validate(root, Today);
            return FormSpecValidator.OnePerField([.. specErrors, .. ruleErrors]);
        }

        private static string SpecPath()
        {
            string path = Path.Combine(AppContext.BaseDirectory, "bus-pass-specs", "bus-pass-v2-form.json");
            if (!File.Exists(path))
            {
                throw new FileNotFoundException(
                    "The seeded Bus Pass V2 spec was not copied beside the test assembly. Check the " +
                    "<Content Include=\"..\\MyssContent\\src\\lib\\bus-pass-specs\\*.json\"> item in MyssApi.Tests.csproj.",
                    path);
            }

            return path;
        }

        private static Dictionary<string, object?> Request(string serviceRequestType)
        {
            var answers = new Dictionary<string, object?>
            {
                ["serviceRequestType"] = serviceRequestType,
                ["socialInsuranceNumber"] = "046454286",
                ["firstName"] = "Ada",
                ["lastName"] = "Lovelace",
                ["dateOfBirth"] = "1950-12-10",
                ["phoneNumber"] = "(250) 555-0199",
                ["phoneType"] = "home",
                ["leaveMessage"] = true,
                ["email"] = "ada@example.com",
                ["emailVerification"] = "ada@example.com",
                ["preferredCommunication"] = "phone",
                ["streetAddress1"] = "501 Belleville St",
                ["city"] = "Victoria",
                ["province"] = "BC",
                ["postalCode"] = "V8V1X4",
                ["mailingAddressDifferent"] = "no",
                ["submit"] = true,
            };

            if (serviceRequestType == "newApplication")
            {
                answers["eligibilityAcknowledged"] = true;
                answers["eligibilityCategory"] = "over65";
            }

            if (serviceRequestType == "replacement")
            {
                answers["acknowledgedPassCancellation"] = true;
            }

            return answers;
        }
    }
}
