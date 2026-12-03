namespace Myss.Api.Tests.BusPassV2
{
    using System.Text.Json;
    using Myss.Api.BusPassV2;
    using Myss.Api.Models;
    using Myss.Common.BusPass;

    /// <summary>
    /// Tests for <see cref="BusPassV2ApplicationMapper"/>: V2 answers in, the
    /// middleware's request out.
    /// </summary>
    public class BusPassV2ApplicationMapperTests
    {
        private static readonly Guid SubmissionId = Guid.Parse("11111111-2222-3333-4444-555555555555");

        [Fact]
        public void ACompleteNewApplication_IsMappedFieldByField()
        {
            BusPassApplicationModel request = Build("""
                {
                  "serviceRequestType": "newApplication",
                  "eligibilityAcknowledged": true,
                  "eligibilityCategory": "firstNations",
                  "socialInsuranceNumber": "046 454 286",
                  "firstName": "Ada",
                  "lastName": "Lovelace",
                  "dateOfBirth": "1950-12-10",
                  "phoneNumber": "(250) 555-0199",
                  "phoneType": "cell",
                  "leaveMessage": true,
                  "email": "ada@example.com",
                  "preferredCommunication": "email",
                  "streetAddress1": "501 Belleville St",
                  "city": "Victoria",
                  "province": "British Columbia",
                  "postalCode": "V8V 1X4",
                  "mailingAddressDifferent": "no"
                }
                """);

            Assert.Equal("11111111-2222-3333-4444-555555555555", request.SubmissionKey);
            Assert.Equal(BusPassRequestType.NewApplication, request.RequestType);
            Assert.Equal(BusPassApplicantType.FirstNations, request.ApplicantType);
            Assert.True(request.AcknowledgedEligibilityCriteria);
            Assert.Null(request.AcknowledgedPassCancellation);
            Assert.Equal("046454286", request.SocialInsuranceNumber);
            Assert.Equal(new DateOnly(1950, 12, 10), request.DateOfBirth);
            Assert.Equal("2505550199", request.PhoneNumber);
            Assert.Equal(BusPassPhoneType.Cell, request.PhoneType);
            Assert.True(request.LeaveMessageAllowed);
            Assert.Equal(BusPassContactMethod.Email, request.PreferredContactMethod);
            Assert.Equal("BC", request.ResidentialAddress!.Province);
            Assert.Null(request.MailingAddress);
        }

        [Fact]
        public void AReplacement_CarriesTheCancellationAcknowledgement_AndNoNewApplicantFacts()
        {
            BusPassApplicationModel request = Build("""
                {"serviceRequestType":"replacement","acknowledgedPassCancellation":true,"eligibilityCategory":"over65","eligibilityAcknowledged":true}
                """);

            Assert.Equal(BusPassRequestType.Replacement, request.RequestType);
            Assert.True(request.AcknowledgedPassCancellation);
            Assert.Null(request.ApplicantType);
            Assert.Null(request.AcknowledgedEligibilityCriteria);
        }

        [Fact]
        public void ADifferentMailingAddress_IsSent()
        {
            BusPassApplicationModel request = Build("""
                {"serviceRequestType":"addressUpdate","mailingAddressDifferent":"yes","mailingStreetAddress1":"PO Box 1","mailingCity":"Victoria","mailingProvince":"BC","mailingPostalCode":"V8W 1A1"}
                """);

            Assert.Equal(BusPassRequestType.AddressUpdate, request.RequestType);
            Assert.Equal("PO Box 1", request.MailingAddress!.Line1);
            Assert.Equal("V8W 1A1", request.MailingAddress.PostalCode);
        }

        private static BusPassApplicationModel Build(string json)
        {
            using JsonDocument doc = JsonDocument.Parse(json);
            return BusPassV2ApplicationMapper.Build(SubmissionId, doc.RootElement.Clone());
        }
    }
}
