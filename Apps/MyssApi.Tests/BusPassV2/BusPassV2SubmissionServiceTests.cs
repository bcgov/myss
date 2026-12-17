namespace Myss.Api.Tests.BusPassV2
{
    using System.IO.Compression;
    using System.Text;
    using System.Text.Json;
    using Microsoft.AspNetCore.Http;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging.Abstractions;
    using Microsoft.Extensions.Options;
    using Myss.Api.BusPassV2;
    using Myss.Api.Data;
    using Myss.Api.Models;
    using Myss.Api.Providers;
    using Myss.Api.Services;
    using Myss.Api.Tests.TestDoubles;
    using Myss.Api.Tests.TestSupport;
    using Myss.Common.Attachments;
    using Myss.Common.BusPassV2;
    using Myss.Data;
    using Myss.Data.Attachments;
    using Myss.FormSpec;

    /// <summary>
    /// Tests for <see cref="BusPassV2SubmissionService"/>: a V2 request is checked
    /// against the V2 spec and rules, stored under the V2 form id, and dispatched
    /// with the same started-then-closing record as V1.
    /// </summary>
    public sealed class BusPassV2SubmissionServiceTests : IDisposable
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
        private readonly FakeVirusScanProvider _scanner = new();
        private readonly InMemoryFileStorageProvider _storage = new();
        private readonly AttachmentsDbContext _attachments = new(
            new DbContextOptionsBuilder<AttachmentsDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

        private readonly FakeCorrelationIdAccessor _correlation = new("req-123");
        private readonly FakeTimeProvider _clock = new(Now);

        /// <summary>Initializes a new instance of the <see cref="BusPassV2SubmissionServiceTests"/> class.</summary>
        public BusPassV2SubmissionServiceTests()
        {
            _specProvider.VersionResult = FakeFormSpecProvider.Spec(BusPassV2Form.FormSpecId, 1, Spec);
        }

        /// <inheritdoc/>
        public void Dispose() => _attachments.Dispose();

        [Fact]
        public async Task Accepted_IsStoredUnderTheV2Form_WithAStartedThenAcceptedEvent()
        {
            using FormsDbContext db = NewDb();

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(Request(NewApplicant()), [], CancellationToken.None);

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

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(Request(NewApplicant()), [], CancellationToken.None);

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

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(Request(answers), [], CancellationToken.None);

            Assert.False(result.IsValid);
            Assert.Contains(result.Errors, e => e.Keyword == BusPassErrorKeywords.IdentifierRequired);
            Assert.Empty(await db.FormSubmissions.ToListAsync());
            Assert.Empty(_middleware.Submitted);
        }

        [Fact]
        public async Task Documents_AreStoredAgainstTheSubmission_AndSentToIcm()
        {
            using FormsDbContext db = NewDb();
            IFormFile[] documents =
            [
                File("image.jpg", Jpeg),
                File("image.jpg", [.. Jpeg, 1]),
                File("scan.PNG", Png),
                File("proof.pdf", Pdf),
                File("letter.doc", Doc),
                File("letter.docx", Docx()),
            ];

            BusPassSubmissionResultModel result = await NewService(db)
                .SubmitAsync(Request(NewApplicant()), documents, CancellationToken.None);

            Assert.Equal(BusPassSubmissionOutcome.Accepted, result.Response!.Outcome);
            Guid submissionId = Assert.Single(await db.FormSubmissions.ToListAsync()).Id;
            List<Attachment> rows = await _attachments.Attachments.ToListAsync();
            Assert.Equal(6, rows.Count);
            Assert.All(rows, row => Assert.Equal(submissionId, row.SubmissionId));
            Assert.All(rows, row => Assert.Equal(AttachmentStatus.Released, row.Status));
            Assert.Equal(6, _storage.Objects.Count);
            Assert.Equal(6, _scanner.ScannedPayloads.Count);

            IReadOnlyList<BusPassAttachmentModel> sent = Assert.Single(_middleware.Submitted).Attachments!;
            Assert.Equal(
                ["image.jpg", "image (2).jpg", "scan.PNG", "proof.pdf", "letter.doc", "letter.docx"],
                sent.Select(file => file.FileName));
            Assert.Equal([.. Jpeg, 1], sent[1].Content);
            Assert.Equal(Pdf, sent[3].Content);
        }

        [Fact]
        public async Task WithoutDocuments_NoneAreSent()
        {
            using FormsDbContext db = NewDb();

            await NewService(db).SubmitAsync(Request(NewApplicant()), [], CancellationToken.None);

            Assert.Null(Assert.Single(_middleware.Submitted).Attachments);
        }

        [Theory]
        [InlineData("proof.exe")]
        [InlineData("proof")]
        [InlineData("proof.docx")]
        [InlineData("proof.doc")]
        [InlineData("proof.png")]
        public async Task ADocumentOfAnotherType_RefusesTheRequest_AndKeepsNothing(string fileName)
        {
            using FormsDbContext db = NewDb();

            // The first file is fine and stored; it must go when the second is refused.
            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(
                Request(NewApplicant()), [File("good.pdf", Pdf), File(fileName, Pdf)], CancellationToken.None);

            AssertRefused(result, "DOC.UPLOAD.TYPE_NOT_ALLOWED");
            Assert.StartsWith(fileName, result.Errors[0].Message, StringComparison.Ordinal);
            await AssertNothingKept(db);
        }

        [Fact]
        public async Task AnotherOfficeFile_NamedAsWord_IsRefused()
        {
            using FormsDbContext db = NewDb();

            // Excel 97-2003 shares the container; a .xlsx or any zip shares the other.
            BusPassSubmissionResultModel doc = await NewService(db).SubmitAsync(
                Request(NewApplicant()), [File("a.doc", [.. Doc.Take(8), .. "Workbook"u8])], CancellationToken.None);
            BusPassSubmissionResultModel docx = await NewService(db).SubmitAsync(
                Request(NewApplicant()), [File("a.docx", Zip("[Content_Types].xml", "xl/workbook.xml"))], CancellationToken.None);

            AssertRefused(doc, "DOC.UPLOAD.TYPE_NOT_ALLOWED");
            AssertRefused(docx, "DOC.UPLOAD.TYPE_NOT_ALLOWED");
            await AssertNothingKept(db);
        }

        [Fact]
        public async Task AnInfectedDocument_RefusesTheRequest()
        {
            using FormsDbContext db = NewDb();
            _scanner.Result = new VirusScanResult(IsClean: false);

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(
                Request(NewApplicant()), [File("proof.pdf", Pdf)], CancellationToken.None);

            AssertRefused(result, "DOC.UPLOAD.INFECTED");
            Assert.Empty(await db.FormSubmissions.ToListAsync());
            Assert.Empty(_storage.Objects);
            Assert.Empty(_middleware.Submitted);
        }

        [Fact]
        public async Task ScannerDown_StoresAndSendsNothing()
        {
            using FormsDbContext db = NewDb();
            _scanner.Unavailable = true;

            await Assert.ThrowsAsync<VirusScanUnavailableException>(() => NewService(db).SubmitAsync(
                Request(NewApplicant()), [File("proof.pdf", Pdf)], CancellationToken.None));

            Assert.Empty(await db.FormSubmissions.ToListAsync());
            Assert.Empty(_storage.Objects);
            Assert.Empty(_middleware.Submitted);
        }

        [Theory]
        [InlineData("eligibilityCategory", "firstNations")]
        [InlineData("serviceRequestType", "addressUpdate")]
        public async Task DocumentsWithARequestThatAsksForNone_AreRefusedUnscanned(string key, string value)
        {
            using FormsDbContext db = NewDb();
            Dictionary<string, object?> answers = NewApplicant();
            answers[key] = value;

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(
                Request(answers), [File("proof.pdf", Pdf)], CancellationToken.None);

            Assert.Contains(result.Errors, e => e.Keyword == BusPassV2DocumentRules.NotAccepted);
            Assert.Empty(_scanner.ScannedPayloads);
            await AssertNothingKept(db);
        }

        [Fact]
        public async Task TooManyOrTooLargeTogether_IsRefusedUnscanned()
        {
            using FormsDbContext db = NewDb();
            IFormFile[] eleven = [.. Enumerable.Range(1, 11).Select(i => File($"{i}.pdf", Pdf))];
            IFormFile[] heavy = [.. Enumerable.Range(1, 5).Select(i => File($"{i}.pdf", new byte[(4 * 1024 * 1024) + 1024 * 256]))];

            AssertRefused(
                await NewService(db).SubmitAsync(Request(NewApplicant()), eleven, CancellationToken.None),
                BusPassV2DocumentRules.TooMany);
            AssertRefused(
                await NewService(db).SubmitAsync(Request(NewApplicant()), heavy, CancellationToken.None),
                BusPassV2DocumentRules.TotalTooLarge);

            Assert.Empty(_scanner.ScannedPayloads);
            await AssertNothingKept(db);
        }

        [Fact]
        public async Task AnswersTheSpecRefuses_DiscardTheDocuments()
        {
            using FormsDbContext db = NewDb();
            _specProvider.VersionResult = null;

            BusPassSubmissionResultModel result = await NewService(db).SubmitAsync(
                Request(NewApplicant()), [File("proof.pdf", Pdf)], CancellationToken.None);

            Assert.False(result.IsValid);
            await AssertNothingKept(db);
        }

        [Fact]
        public async Task MiddlewareUnavailable_KeepsTheDocumentsWithTheSubmission()
        {
            using FormsDbContext db = NewDb();
            _middleware.Failure = new IcmApiUnavailableException("The ICM middleware could not be reached.");

            await NewService(db).SubmitAsync(
                Request(NewApplicant()), [File("proof.pdf", Pdf)], CancellationToken.None);

            Guid submissionId = Assert.Single(await db.FormSubmissions.ToListAsync()).Id;
            Assert.Equal(submissionId, Assert.Single(await _attachments.Attachments.ToListAsync()).SubmissionId);
            Assert.Single(_storage.Objects);
        }

        private static byte[] Pdf => "%PDF-1.7 test"u8.ToArray();

        private static byte[] Png => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0];

        private static byte[] Jpeg => [0xFF, 0xD8, 0xFF, 0xE0, 0];

        private static byte[] Doc =>
            [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, .. Encoding.Unicode.GetBytes("WordDocument")];

        private static byte[] Docx() => Zip("[Content_Types].xml", "word/document.xml");

        private static byte[] Zip(params string[] entries)
        {
            using var buffer = new MemoryStream();
            using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
            {
                foreach (string entry in entries)
                {
                    zip.CreateEntry(entry);
                }
            }

            return buffer.ToArray();
        }

        // No declared type, as a browser sends for a Word file it does not know.
        private static FormFile File(string name, byte[] content) =>
            new(new MemoryStream(content), 0, content.Length, "documents", name);

        private static void AssertRefused(BusPassSubmissionResultModel result, string keyword)
        {
            Assert.False(result.IsValid);
            ValidationErrorModel error = Assert.Single(result.Errors);
            Assert.Equal(BusPassV2DocumentRules.Field, error.Field);
            Assert.Equal(keyword, error.Keyword);
        }

        private async Task AssertNothingKept(FormsDbContext db)
        {
            Assert.Empty(await db.FormSubmissions.ToListAsync());
            Assert.Empty(await _attachments.Attachments.ToListAsync());
            Assert.Empty(_storage.Objects);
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
                new BusPassV2DocumentStore(
                    NullLogger<BusPassV2DocumentStore>.Instance,
                    new AttachmentPipeline(
                        NullLogger<AttachmentPipeline>.Instance,
                        _attachments,
                        _scanner,
                        _storage,
                        Options.Create(new AttachmentsConfig())),
                    _attachments,
                    _storage),
                _correlation,
                _clock);
        }
    }
}
