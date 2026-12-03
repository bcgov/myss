namespace Myss.Api.Tests.BusPassV2
{
    using System.Text.Json;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging.Abstractions;
    using Myss.Api.BusPassV2;
    using Myss.Api.Data;
    using Myss.Api.Models;
    using Myss.Api.Providers;
    using Myss.Api.Services;
    using Myss.Api.Tests.TestDoubles;
    using Myss.Api.Tests.TestSupport;
    using Myss.Common.BusPassV2;
    using Myss.Data;

    /// <summary>
    /// Tests for <see cref="BusPassV2SubmissionService"/>: a V2 request is checked
    /// against the V2 spec and rules, stored under the V2 form id, and dispatched
    /// with the same started-then-closing record as V1.
    /// </summary>
    public class BusPassV2SubmissionServiceTests
    {
        private const string Spec = """
        {
          "display": "form",
          "components": [
            { "type": "radio", "key": "serviceRequestType", "input": true, "validate": { "required": true } },
            { "type": "checkbox", "key": "eligibilityAcknowledged", "input": true },
            { "type": "radio", "key": "eligibilityCategory", "input": true },
            { "type": "textfield", "key": "socialInsuranceNumber", "input": true },
            { "type": "textfield", "key": "busPassAccountNumber", "input": true },
            { "type": "textfield", "key": "firstName", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "lastName", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "dateOfBirth", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "phoneNumber", "input": true, "validate": { "required": true } },
            { "type": "select", "key": "phoneType", "input": true, "validate": { "required": true } },
            { "type": "radio", "key": "preferredCommunication", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "streetAddress1", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "city", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "province", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "postalCode", "input": true, "validate": { "required": true } },
            { "type": "radio", "key": "mailingAddressDifferent", "input": true },
            { "type": "button", "key": "submit", "action": "submit", "input": true }
          ]
        }
        """;

        private static readonly DateTimeOffset Now = new(2026, 9, 10, 12, 0, 0, TimeSpan.Zero);

        private readonly FakeFormSpecProvider _specProvider = new();
        private readonly FakeBusPassSubmissionProvider _middleware = new();
        private readonly FakeCorrelationIdAccessor _correlation = new("req-123");
        private readonly FakeTimeProvider _clock = new(Now);

        /// <summary>Initializes a new instance of the <see cref="BusPassV2SubmissionServiceTests"/> class.</summary>
        public BusPassV2SubmissionServiceTests()
        {
            _specProvider.VersionResult = FakeFormSpecProvider.Spec(BusPassV2Form.FormSpecId, 1, Spec);
        }

        [Fact]
        public async Task Accepted_IsStoredUnderTheV2Form_WithAStartedThenAcceptedEvent()
        {
            using FormsDbContext db = NewDb();

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(Request(NewApplicant()), CancellationToken.None);

            BusPassSubmissionResponseModel response = result.Response!;
            Assert.Equal(BusPassSubmissionOutcome.Accepted, response.Outcome);
            Assert.Equal(BusPassV2Form.FormSpecId, response.FormSpecId);
            Assert.Equal([(BusPassV2Form.FormSpecId, 1)], _specProvider.VersionCalls);

            FormSubmission submission = Assert.Single(await db.FormSubmissions.ToListAsync());
            Assert.Equal(BusPassV2Form.FormSpecId, submission.FormSpecId);
            Assert.Equal(
                [BusPassDispatchEventType.Started, BusPassDispatchEventType.Accepted],
                (await Events(db)).Select(e => e.Type).ToArray());

            BusPassApplicationModel sent = Assert.Single(_middleware.Submitted);
            Assert.Equal(new DateOnly(1950, 12, 10), sent.DateOfBirth);
        }

        [Fact]
        public async Task MiddlewareUnavailable_KeepsTheSubmissionAndRecordsTheFailure()
        {
            using FormsDbContext db = NewDb();
            _middleware.Failure = new IcmApiUnavailableException("The ICM middleware could not be reached.")
            {
                Keyword = "ICM.BUSPASS.TIMEOUT",
                MayHaveReachedIcm = true,
            };

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(Request(NewApplicant()), CancellationToken.None);

            Assert.Equal(BusPassSubmissionOutcome.Failed, result.Response!.Outcome);
            Assert.Equal(BusPassErrorKeywords.IcmUnavailable, result.Response.Keyword);
            Assert.True(result.Response.MayHaveReachedIcm);
            Assert.Single(await db.FormSubmissions.ToListAsync());
            Assert.Equal(BusPassDispatchEventType.Failed, (await Events(db))[^1].Type);
        }

        [Fact]
        public async Task RuleFailure_StoresNothingAndSendsNothing()
        {
            using FormsDbContext db = NewDb();
            var answers = NewApplicant();
            answers.Remove("socialInsuranceNumber");

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(Request(answers), CancellationToken.None);

            Assert.False(result.IsValid);
            Assert.Contains(result.Errors, e => e.Keyword == BusPassErrorKeywords.IdentifierRequired);
            Assert.Empty(await db.FormSubmissions.ToListAsync());
            Assert.Empty(_middleware.Submitted);
        }

        private static FormSubmissionRequestModel Request(Dictionary<string, object?> answers)
        {
            using JsonDocument doc = JsonSerializer.SerializeToDocument(answers);
            return new FormSubmissionRequestModel { FormSpecVersion = 1, Answers = doc.RootElement.Clone() };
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
            ["preferredCommunication"] = "phone",
            ["streetAddress1"] = "501 Belleville St",
            ["city"] = "Victoria",
            ["province"] = "BC",
            ["postalCode"] = "V8V 1X4",
            ["mailingAddressDifferent"] = "no",
        };

        private static FormsDbContext NewDb()
        {
            DbContextOptions<FormsDbContext> options = new DbContextOptionsBuilder<FormsDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .Options;
            return new InMemoryFormsDbContext(options);
        }

        private static Task<List<BusPassDispatchEvent>> Events(FormsDbContext db) =>
            db.BusPassDispatchEvents.OrderBy(e => e.OccurredAt).ThenBy(e => e.Type).ToListAsync();

        private BusPassV2SubmissionService NewService(FormsDbContext db)
        {
            var caller = new StubCurrentUserAccessor("test-subject");
            var forms = new FormsService(
                NullLogger<FormsService>.Instance,
                db,
                _specProvider,
                caller,
                new FakeErrorMessageProvider(),
                new PinHasher(),
                TestEmailVerification.NewService(db, caller, new FakeEmailProvider()),
                TestFeatures.AllOn(),
                new FakeContactMatchProvider(),
                new FakeAccountCreationService());

            return new BusPassV2SubmissionService(
                NullLogger<BusPassV2SubmissionService>.Instance,
                db,
                forms,
                _middleware,
                _correlation,
                _clock);
        }
    }
}
