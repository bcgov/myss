namespace Myss.AdminApi.Tests.Intake
{
    using System.Net;
    using System.Net.Http.Headers;
    using System.Net.Http.Json;
    using System.Text;
    using System.Text.Json;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.AdminApi.Tests.TestSupport;
    using Myss.Common.Attachments;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;
    using Myss.Data.Platform;

    /// <summary>
    /// ID documents on a worker override application, over real HTTP: an
    /// Applicant Override worker or an administrator uploads the applicant's (and partner's)
    /// scanned primary and secondary ID, during or after the application,
    /// through the shared upload pipeline; the applicant owns the file and
    /// the worker is recorded; a replacement supersedes rather than deletes;
    /// download takes the AO, REVIEWER or ADMIN role; and every upload, replacement
    /// and download is audited first.
    /// </summary>
    public class IdDocumentsEndpointTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private const string Route = "/v1/intake/worker-override/applications";
        private const string ReviewRoute = "/v1/intake/review/applications";

        private const string Spec = """
        {
          "display": "form",
          "components": [
            { "type": "textfield", "key": "firstName", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "lastName", "input": true, "validate": { "required": true } },
            { "type": "email", "key": "email", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "phone", "input": true, "validate": { "required": true }, "properties": { "myssValidator": "phone" } },
            { "type": "datetime", "key": "dateOfBirth", "input": true, "validate": { "required": true }, "properties": { "myssValidator": "date" } },
            { "type": "textfield", "key": "sin", "input": true, "validate": { "required": true }, "properties": { "myssValidator": "sin" } },
            { "type": "button", "key": "submit", "action": "submit", "input": true }
          ]
        }
        """;

        // Synthetic: the SIN passes Luhn and belongs to no one.
        private static readonly object Client = new
        {
            firstName = "Ada",
            lastName = "Lovelace",
            email = "ada@example.com",
            phone = "(250) 555-0199",
            dateOfBirth = "1990-01-01",
            sin = "050 082 833",
            submit = true,
        };

        private static readonly byte[] Pdf = "%PDF-1.7 scanned licence"u8.ToArray();

        private readonly WebApplicationFactory<Startup> _factory;
        private readonly FakeFormSpecProvider _provider = new();

        /// <summary>Initializes a new instance of the <see cref="IdDocumentsEndpointTests"/> class.</summary>
        /// <param name="factory">The injected in-memory host factory.</param>
        public IdDocumentsEndpointTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
            _provider.LatestResult = FakeFormSpecProvider.Spec(IntakeFormSpecIds.ApplicationForAssistance, 1, Spec);
            _provider.VersionResult = FakeFormSpecProvider.Spec(IntakeFormSpecIds.ApplicationForAssistance, 1, Spec);
        }

        [Fact]
        public async Task AnAoWorker_UploadsTheApplicantsPrimaryId_OwnedByTheApplicant_AndAudited()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);

            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", "BC_DRIVERS_LICENCE"));

            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            JsonElement doc = await Payload(response);
            Assert.Equal("Applicant", doc.GetProperty("person").GetString());
            Assert.Equal("Primary", doc.GetProperty("slot").GetString());
            Assert.Equal("BC_DRIVERS_LICENCE", doc.GetProperty("idType").GetString());
            Assert.Equal("BC driver's licence", doc.GetProperty("idTypeLabel").GetString());
            Assert.Equal("MAOWORKER", doc.GetProperty("uploadedBy").GetString());

            Attachment row = Assert.Single(await host.AttachmentRows(id));
            Assert.Equal(await host.OwnerOf(id), row.OwnerSubject);
            Assert.Equal("MAOWORKER", row.UploadedByIdir);
            Assert.Equal(AttachmentStatus.Released, row.Status);

            AuditRecord audit = Assert.Single(await host.AuditRecords());
            Assert.Equal(AuditActions.IdDocumentUploaded, audit.Action);
            Assert.Equal("MAOWORKER", audit.ActorIdir);
            Assert.Equal(id, audit.ApplicationId);
            Assert.Equal(row.Id, audit.AttachmentId);
        }

        [Fact]
        public async Task AnAdmin_UploadsAnIdDocument_RecordedAndAuditedUnderTheirIdir()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);

            using HttpResponseMessage response = await host.Send(
                "admin", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", "BC_ID_CARD"));

            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            Assert.Equal("MADMIN", (await Payload(response)).GetProperty("uploadedBy").GetString());
            Attachment row = Assert.Single(await host.AttachmentRows(id));
            Assert.Equal("MADMIN", row.UploadedByIdir);
            AuditRecord audit = Assert.Single(await host.AuditRecords());
            Assert.Equal(AuditActions.IdDocumentUploaded, audit.Action);
            Assert.Equal("MADMIN", audit.ActorIdir);
        }

        [Fact]
        public async Task AReplacement_SupersedesTheEarlierFile_AndKeepsIt()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            Guid first = await Uploaded(host, id, "Applicant", "Primary", "BC_DRIVERS_LICENCE");

            Guid second = await Uploaded(host, id, "Applicant", "Primary", "CANADIAN_PASSPORT");

            IReadOnlyList<Attachment> rows = await host.AttachmentRows(id);
            Assert.Equal(2, rows.Count);
            Attachment old = rows.Single(r => r.Id == first);
            Assert.Equal(AttachmentStatus.Superseded, old.Status);
            Assert.Equal(second, old.SupersededById);
            Assert.Equal(AttachmentStatus.Released, rows.Single(r => r.Id == second).Status);

            JsonElement panel = await Panel(host, id);
            JsonElement current = Assert.Single(panel.GetProperty("documents").EnumerateArray());
            Assert.Equal(second, current.GetProperty("id").GetGuid());

            Assert.Equal(
                [AuditActions.IdDocumentUploaded, AuditActions.IdDocumentReplaced],
                (await host.AuditRecords()).Select(a => a.Action));

            // The superseded file is no longer served.
            using HttpResponseMessage gone = await host.Send(
                "aoworker", HttpMethod.Get, $"{Route}/{id}/id-documents/{first}/content");
            Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
        }

        [Fact]
        public async Task EachPersonAndSlot_IsItsOwn()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);

            await Uploaded(host, id, "Applicant", "Primary", "BC_DRIVERS_LICENCE");
            await Uploaded(host, id, "Applicant", "Secondary", "BANK_CARD");
            await Uploaded(host, id, "Partner", "Primary", "CANADIAN_PASSPORT");
            await Uploaded(host, id, "Partner", "Secondary", "OTHER");

            JsonElement panel = await Panel(host, id);
            Assert.Equal(4, panel.GetProperty("documents").GetArrayLength());
            Assert.True(panel.GetProperty("canUpload").GetBoolean());
            Assert.All(await host.AttachmentRows(id), r => Assert.Equal(AttachmentStatus.Released, r.Status));
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        [InlineData("BANK_CARD")]
        [InlineData("NOT_A_TYPE")]
        public async Task AnIdTypeTheSlotDoesNotTake_IsRefused_BeforeAnythingIsStored(string? idType)
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);

            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", idType));

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            Assert.Equal("DOC.ID.TYPE_INVALID", await Keyword(response));
            Assert.Empty(await host.AttachmentRows(id));
            Assert.Empty(await host.AuditRecords());
        }

        [Fact]
        public async Task AnInfectedFile_IsRejectedByTheSharedPipeline_AndNeverReleasedOrAudited()
        {
            using CitizenAndStaffTestHost host = NewHost(scanner: new FlagEverything());
            Guid id = await Start(host);

            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", "BC_ID_CARD"));

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            Assert.Equal("DOC.UPLOAD.INFECTED", await Keyword(response));
            // Never linked: the link is set only on release.
            Attachment row = Assert.Single(await AllRows(host));
            Assert.Equal(AttachmentStatus.Rejected, row.Status);
            Assert.Empty(await host.AuditRecords());
        }

        [Fact]
        public async Task AFileWhoseBytesAreNotItsDeclaredType_IsRefused()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);

            using HttpResponseMessage response = await host.Send(
                "aoworker",
                HttpMethod.Post,
                $"{Route}/{id}/id-documents",
                Upload("Applicant", "Primary", "BC_ID_CARD", content: "not a pdf"u8.ToArray()));

            Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
            Assert.Equal("DOC.UPLOAD.TYPE_NOT_ALLOWED", await Keyword(response));
            Assert.Empty(await AllRows(host));
        }

        [Fact]
        public async Task WhenTheAuditRecordCannotBeWritten_TheFileIsNotReleased()
        {
            using CitizenAndStaffTestHost host = NewHost(auditLog: new BrokenAuditLog());
            Guid id = await Start(host);

            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", "BC_ID_CARD"));

            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
            Attachment row = Assert.Single(await AllRows(host));
            Assert.Equal(AttachmentStatus.Quarantined, row.Status);
            Assert.Null(row.SubmissionId);

            // The scanned copy is taken out again: a quarantined row never has
            // a file behind it.
            Assert.Empty(host.StoredKeys);
        }

        [Fact]
        public async Task WhenTheAuditRecordCannotBeWritten_AReplacementLeavesTheEarlierFileCurrent()
        {
            var audit = new SwitchableAuditLog();
            using CitizenAndStaffTestHost host = NewHost(auditLog: audit);
            Guid id = await Start(host);
            Guid first = await Uploaded(host, id, "Applicant", "Primary", "BC_ID_CARD");

            audit.Broken = true;
            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", "CANADIAN_PASSPORT"));

            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
            JsonElement current = Assert.Single((await Panel(host, id)).GetProperty("documents").EnumerateArray());
            Assert.Equal(first, current.GetProperty("id").GetGuid());
            Assert.Single(host.StoredKeys);
        }

        [Fact]
        public async Task AMissingFile_IsNotRecordedAsDownloaded()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            Guid doc = await Uploaded(host, id, "Applicant", "Primary", "BC_ID_CARD");
            await host.LoseStoredObject(Assert.Single(host.StoredKeys));

            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Get, $"{Route}/{id}/id-documents/{doc}/content");

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.DoesNotContain(await host.AuditRecords(), a => a.Action == AuditActions.IdDocumentDownloaded);
        }

        [Theory]
        [InlineData("accept")]
        [InlineData("deny")]
        public async Task ADecidedApplication_TakesNoMoreId(string decision)
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            await Submit(host, id);
            await Decide(host, id, decision);

            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", "BC_ID_CARD"));

            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal(IntakeKeywords.NotEditable, await Keyword(response));
            Assert.Empty(await AllRows(host));
        }

        [Fact]
        public async Task AnApplicationUnderReview_StillTakesId()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            await Submit(host, id);
            await Decide(host, id, decision: null);

            await Uploaded(host, id, "Applicant", "Primary", "BC_ID_CARD");
        }

        [Theory]
        [InlineData("worker")]
        [InlineData("reviewer")]
        [InlineData("idironly")]
        [InlineData("workernoidir")]
        public async Task OnlyTheAoAndAdminRoles_MayUpload(string persona)
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);

            using HttpResponseMessage response = await host.Send(
                persona, HttpMethod.Post, $"{Route}/{id}/id-documents", Upload("Applicant", "Primary", "BC_ID_CARD"));

            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            Assert.Empty(await AllRows(host));
        }

        [Theory]
        [InlineData("aoworker", HttpStatusCode.OK, "MAOWORKER")]
        [InlineData("reviewer", HttpStatusCode.OK, "MREVIEWER")]
        [InlineData("admin", HttpStatusCode.OK, "MADMIN")]
        [InlineData("worker", HttpStatusCode.Forbidden, null)]
        [InlineData("idironly", HttpStatusCode.Forbidden, null)]
        [InlineData("workernoidir", HttpStatusCode.Forbidden, null)]
        public async Task DownloadIsForTheAoReviewerAndAdminRoles_AndIsAudited(
            string persona, HttpStatusCode expected, string? actorIdir)
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            Guid doc = await Uploaded(host, id, "Applicant", "Primary", "BC_ID_CARD");

            using HttpResponseMessage response = await host.Send(
                persona, HttpMethod.Get, $"{Route}/{id}/id-documents/{doc}/content");

            Assert.Equal(expected, response.StatusCode);
            IReadOnlyList<AuditRecord> downloads = (await host.AuditRecords())
                .Where(a => a.Action == AuditActions.IdDocumentDownloaded)
                .ToList();
            if (expected == HttpStatusCode.OK)
            {
                Assert.Equal(Pdf, await response.Content.ReadAsByteArrayAsync());
                AuditRecord audit = Assert.Single(downloads);
                Assert.Equal(doc, audit.AttachmentId);
                Assert.Equal(id, audit.ApplicationId);
                Assert.Equal(actorIdir, audit.ActorIdir);
            }
            else
            {
                Assert.Empty(downloads);
            }
        }

        [Fact]
        public async Task IdMayBeAddedAfterTheSubmit_AndTheReviewScreenListsItLabelled()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            Guid primary = await Uploaded(host, id, "Applicant", "Primary", "BC_DRIVERS_LICENCE");
            await Submit(host, id);

            // After the submit, as for a client whose ID arrives later.
            Guid partner = await Uploaded(host, id, "Partner", "Secondary", "BANK_CARD");

            using HttpResponseMessage list = await host.Send("reviewer", HttpMethod.Get, $"{ReviewRoute}/{id}/attachments");
            Assert.Equal(HttpStatusCode.OK, list.StatusCode);
            JsonElement[] docs = [.. (await Payload(list)).EnumerateArray()];
            Assert.Equal([primary, partner], docs.Select(d => d.GetProperty("id").GetGuid()));
            Assert.Equal("Applicant", docs[0].GetProperty("idPerson").GetString());
            Assert.Equal("Primary", docs[0].GetProperty("idSlot").GetString());
            Assert.Equal("BC driver's licence", docs[0].GetProperty("idTypeLabel").GetString());
            Assert.Equal("Partner", docs[1].GetProperty("idPerson").GetString());
            Assert.Equal("Secondary", docs[1].GetProperty("idSlot").GetString());
            Assert.All(docs, d => Assert.True(d.GetProperty("canDownload").GetBoolean()));
        }

        [Fact]
        public async Task OnTheReviewScreen_AnIdDownloadTakesTheRole_AndIsAudited()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            Guid doc = await Uploaded(host, id, "Applicant", "Primary", "BC_ID_CARD");
            await Submit(host, id);

            using HttpResponseMessage list = await host.Send("worker", HttpMethod.Get, $"{ReviewRoute}/{id}/attachments");
            JsonElement listed = Assert.Single((await Payload(list)).EnumerateArray());
            Assert.False(listed.GetProperty("canDownload").GetBoolean());

            using HttpResponseMessage refused = await host.Send(
                "worker", HttpMethod.Get, $"{ReviewRoute}/{id}/attachments/{doc}/content");
            using HttpResponseMessage served = await host.Send(
                "reviewer", HttpMethod.Get, $"{ReviewRoute}/{id}/attachments/{doc}/content");

            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
            Assert.Equal(HttpStatusCode.OK, served.StatusCode);
            AuditRecord audit = Assert.Single(await host.AuditRecords(), a => a.Action == AuditActions.IdDocumentDownloaded);
            Assert.Equal("MREVIEWER", audit.ActorIdir);
        }

        [Fact]
        public async Task OnTheReviewScreen_AnAdminMayDownloadAnIdDocument_AndIsAudited()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);
            Guid doc = await Uploaded(host, id, "Applicant", "Primary", "BC_ID_CARD");
            await Submit(host, id);

            using HttpResponseMessage list = await host.Send("admin", HttpMethod.Get, $"{ReviewRoute}/{id}/attachments");
            JsonElement listed = Assert.Single((await Payload(list)).EnumerateArray());
            using HttpResponseMessage served = await host.Send(
                "admin", HttpMethod.Get, $"{ReviewRoute}/{id}/attachments/{doc}/content");

            Assert.True(listed.GetProperty("canDownload").GetBoolean());
            Assert.Equal(HttpStatusCode.OK, served.StatusCode);
            AuditRecord audit = Assert.Single(await host.AuditRecords(), a => a.Action == AuditActions.IdDocumentDownloaded);
            Assert.Equal("MADMIN", audit.ActorIdir);
        }

        [Fact]
        public async Task AnApplicationThatIsNotAWorkerOverride_HasNoIdDocuments()
        {
            using CitizenAndStaffTestHost host = NewHost();

            using HttpResponseMessage panel = await host.Send("aoworker", HttpMethod.Get, $"{Route}/{Guid.NewGuid()}/id-documents");
            using HttpResponseMessage upload = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{Guid.NewGuid()}/id-documents", Upload("Applicant", "Primary", "BC_ID_CARD"));

            Assert.Equal(HttpStatusCode.NotFound, panel.StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, upload.StatusCode);
        }

        [Fact]
        public async Task ThePanel_ListsTheIdTypes_AndWhetherTheCallerMayUpload()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host);

            JsonElement ao = await Panel(host, id, "aoworker");
            JsonElement admin = await Panel(host, id, "admin");
            JsonElement reviewer = await Panel(host, id, "reviewer");
            using HttpResponseMessage plainWorker = await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/id-documents");

            Assert.True(ao.GetProperty("canUpload").GetBoolean());
            Assert.True(admin.GetProperty("canUpload").GetBoolean());
            Assert.False(reviewer.GetProperty("canUpload").GetBoolean());
            Assert.Contains(
                ao.GetProperty("primaryTypes").EnumerateArray(),
                t => t.GetProperty("code").GetString() == "CANADIAN_PASSPORT");
            Assert.Contains(
                ao.GetProperty("secondaryTypes").EnumerateArray(),
                t => t.GetProperty("code").GetString() == "BANK_CARD");
            Assert.Equal(HttpStatusCode.Forbidden, plainWorker.StatusCode);
        }

        private static MultipartFormDataContent Upload(string person, string slot, string? idType, byte[]? content = null)
        {
            var form = new MultipartFormDataContent
            {
                { new StringContent(person), "person" },
                { new StringContent(slot), "slot" },
            };
            if (idType is not null)
            {
                form.Add(new StringContent(idType), "idType");
            }

            var file = new ByteArrayContent(content ?? Pdf);
            file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
            form.Add(file, "file", "licence.pdf");
            return form;
        }

        private static async Task<Guid> Uploaded(CitizenAndStaffTestHost host, Guid id, string person, string slot, string idType)
        {
            using HttpResponseMessage response = await host.Send(
                "aoworker", HttpMethod.Post, $"{Route}/{id}/id-documents", Upload(person, slot, idType));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return (await Payload(response)).GetProperty("id").GetGuid();
        }

        private static async Task<JsonElement> Panel(CitizenAndStaffTestHost host, Guid id, string persona = "aoworker")
        {
            using HttpResponseMessage response = await host.Send(persona, HttpMethod.Get, $"{Route}/{id}/id-documents");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return await Payload(response);
        }

        private static async Task<Guid> Start(CitizenAndStaffTestHost host)
        {
            using HttpResponseMessage response = await host.Send("worker", HttpMethod.Post, Route);
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return (await Payload(response)).GetProperty("id").GetGuid();
        }

        private static async Task Submit(CitizenAndStaffTestHost host, Guid id)
        {
            using HttpResponseMessage response = await host.Send(
                "worker", HttpMethod.Post, $"{Route}/{id}/submit", JsonContent.Create(new { version = 1, answers = Client }));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        /// <summary>Picks the file up as a worker and, given one, decides it.</summary>
        private static async Task Decide(CitizenAndStaffTestHost host, Guid id, string? decision)
        {
            using HttpResponseMessage review = await host.Send(
                "worker", HttpMethod.Post, $"{ReviewRoute}/{id}/review", JsonContent.Create(new { streamVersion = 1 }));
            Assert.Equal(HttpStatusCode.OK, review.StatusCode);
            if (decision is not null)
            {
                using HttpResponseMessage decided = await host.Send(
                    "worker", HttpMethod.Post, $"{ReviewRoute}/{id}/{decision}", JsonContent.Create(new { streamVersion = 2 }));
                Assert.Equal(HttpStatusCode.OK, decided.StatusCode);
            }
        }

        /// <summary>Every attachment row, linked or not (a refused upload is never linked).</summary>
        private static async Task<IReadOnlyList<Attachment>> AllRows(CitizenAndStaffTestHost host) =>
            await host.AttachmentRows(applicationId: null);

        private static async Task<JsonElement> Payload(HttpResponseMessage response)
        {
            using JsonDocument body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return body.RootElement.GetProperty("payload").Clone();
        }

        private static async Task<string?> Keyword(HttpResponseMessage response)
        {
            using JsonDocument body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return body.RootElement.GetProperty("keyword").GetString();
        }

        private CitizenAndStaffTestHost NewHost(IVirusScanProvider? scanner = null, IAuditLog? auditLog = null) =>
            new(_factory, _provider, [], mockAuth: true, staffScanner: scanner, auditLog: auditLog);

        private sealed class FlagEverything : IVirusScanProvider
        {
            public Task<VirusScanResult> ScanAsync(Stream content, CancellationToken cancellationToken) =>
                Task.FromResult(new VirusScanResult(IsClean: false, "Win.Test.EICAR_HDB-1"));
        }

        private sealed class BrokenAuditLog : IAuditLog
        {
            public Task RecordAsync(
                string actorIdir,
                string action,
                Guid? applicationId,
                Guid? attachmentId,
                CancellationToken cancellationToken,
                System.Data.Common.DbTransaction? transaction = null) =>
                throw new InvalidOperationException("The audit table is unavailable.");
        }

        /// <summary>Records nothing, and fails once broken.</summary>
        private sealed class SwitchableAuditLog : IAuditLog
        {
            public bool Broken { get; set; }

            public Task RecordAsync(
                string actorIdir,
                string action,
                Guid? applicationId,
                Guid? attachmentId,
                CancellationToken cancellationToken,
                System.Data.Common.DbTransaction? transaction = null) =>
                Broken ? throw new InvalidOperationException("The audit table is unavailable.") : Task.CompletedTask;
        }
    }
}
