namespace Myss.AdminApi.Tests.BusPassV2
{
    using System.Text;
    using System.Text.Json;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging.Abstractions;
    using Myss.AdminApi.BusPassV2;
    using Myss.AdminApi.Providers;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.Common.BusPassV2;
    using Myss.Data;

    /// <summary>
    /// Tests for <see cref="BusPassV2PdfService"/> and <see cref="BusPassV2PdfDataBuilder"/>:
    /// only V2 submissions are rendered, into V2's own template.
    /// </summary>
    public class BusPassV2PdfServiceTests
    {
        private const string Answers = """
            {
              "serviceRequestType": "replacement",
              "acknowledgedPassCancellation": true,
              "firstName": "Ada",
              "lastName": "Lovelace",
              "dateOfBirth": "1950-12-10",
              "phoneType": "cell",
              "streetAddress1": "501 Belleville St",
              "city": "Victoria",
              "province": "BC",
              "postalCode": "V8V 1X4",
              "mailingAddressDifferent": "no"
            }
            """;

        private readonly RecordingPdfProvider _pdfProvider = new();

        [Fact]
        public async Task AV2Submission_IsRenderedIntoTheEmbeddedV2Template()
        {
            using FormsDbContext db = NewDb();
            Guid id = await Seed(db, BusPassV2Form.FormSpecId);

            byte[]? pdf = await NewService(db).GetPdfAsync(id, CancellationToken.None);

            Assert.Equal("%PDF-fake"u8.ToArray(), pdf);
            Assert.Equal("PK"u8.ToArray(), _pdfProvider.LastTemplate![..2]);
        }

        [Theory]
        [InlineData("bc-bus-pass")]
        [InlineData("poc-test-form")]
        public async Task AnyOtherFormsSubmission_IsNotFound_AndNothingIsRendered(string formSpecId)
        {
            using FormsDbContext db = NewDb();
            Guid id = await Seed(db, formSpecId);

            byte[]? pdf = await NewService(db).GetPdfAsync(id, CancellationToken.None);

            Assert.Null(pdf);
            Assert.Equal(0, _pdfProvider.Calls);
        }

        [Fact]
        public void TheTemplateData_DescribesTheRequestAndFallsBackToTheResidentialAddress()
        {
            using JsonDocument answers = JsonDocument.Parse(Answers);

            Dictionary<string, object?> data = BusPassV2PdfDataBuilder.Build(answers.RootElement);

            Assert.Equal("10 December 1950", data["dateOfBirth"]);
            Assert.Equal(true, data["isReplacementRequest"]);
            Assert.Equal(false, data["isNewApplicant"]);
            Assert.Equal("Lost or stolen pass - replacement requested", data["existingClientReason"]);
            Assert.Equal("Cell", data["phoneType"]);
            Assert.Equal("501 Belleville St", data["mailingStreetAddress1"]);
        }

        private static FormsDbContext NewDb()
        {
            DbContextOptions<FormsDbContext> options = new DbContextOptionsBuilder<FormsDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .Options;
            return new InMemoryFormsDbContext(options);
        }

        private static async Task<Guid> Seed(FormsDbContext db, string formSpecId)
        {
            var submission = new FormSubmission
            {
                Id = Guid.NewGuid(),
                FormSpecId = formSpecId,
                FormSpecVersion = 1,
                Answers = JsonDocument.Parse(Answers),
                SubmittedAt = DateTimeOffset.UtcNow,
            };
            db.FormSubmissions.Add(submission);
            await db.SaveChangesAsync();
            return submission.Id;
        }

        private BusPassV2PdfService NewService(FormsDbContext db) =>
            new(NullLogger<BusPassV2PdfService>.Instance, db, _pdfProvider, new EmbeddedTemplateProvider());

        private sealed class RecordingPdfProvider : IPdfProvider
        {
            public int Calls { get; private set; }

            public byte[]? LastTemplate { get; private set; }

            public Task<byte[]> GenerateFromOdtAsync(byte[] odtTemplate, object data, CancellationToken cancellationToken)
            {
                Calls++;
                LastTemplate = odtTemplate;
                return Task.FromResult(Encoding.ASCII.GetBytes("%PDF-fake"));
            }
        }
    }
}
