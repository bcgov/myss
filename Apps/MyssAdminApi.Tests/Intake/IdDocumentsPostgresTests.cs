extern alias citizen;

namespace Myss.AdminApi.Tests.Intake
{
    using System.Text.Json;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Configuration;
    using Microsoft.Extensions.Logging.Abstractions;
    using Microsoft.Extensions.Options;
    using Myss.AdminApi.Intake;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.Common.Attachments;
    using Myss.Common.Auth;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;
    using MigrationRunner = citizen::Myss.Api.Configuration.MigrationRunner;

    /// <summary>
    /// ID document uploads against a real Postgres (set MYSS_TEST_POSTGRES),
    /// where the in-memory store cannot show the outcome: the partial unique
    /// index on the current file per slot, the release transaction the audit
    /// record joins, and a replacement that must leave the slot before the
    /// new file enters it. Migrates the database first, as MyssApi's
    /// Postgres tests do; every row is keyed by a fresh application id.
    /// </summary>
    public class IdDocumentsPostgresTests
    {
        private static readonly byte[] Pdf = "%PDF-1.7 scanned licence"u8.ToArray();

        private readonly InMemoryFileStorageProvider _storage = new();

        [PostgresFact]
        public async Task TwoUploadsRacingIntoOneSlot_OneWins_AndTheLosersAuditRecordRollsBack()
        {
            await MigrateAsync();
            Guid id = await NewApplicationAsync();

            // Both uploads are scanned at once, so each is quarantined while the
            // other looks for an earlier file: neither sees one.
            var barrier = new BothScanning();
            Task<IdDocumentUploadResult> first = UploadAsync(id, "BC_ID_CARD", barrier);
            Task<IdDocumentUploadResult> second = UploadAsync(id, "CANADIAN_PASSPORT", barrier);
            IdDocumentUploadResult[] results = await Task.WhenAll(first, second);

            Assert.Single(results, r => r.Outcome == IdDocumentOutcome.Ok);
            Assert.Single(results, r => r.Outcome == IdDocumentOutcome.SlotConflict);

            await using AttachmentsDbContext attachments = Attachments();
            List<Attachment> rows = await attachments.Attachments.AsNoTracking()
                .Where(a => a.IdSlot != null && a.OwnerSubject == Owner(id))
                .ToListAsync();
            Attachment released = Assert.Single(rows, r => r.Status == AttachmentStatus.Released);
            Attachment lost = Assert.Single(rows, r => r.Status == AttachmentStatus.Quarantined);

            // Only the winner's record: the loser's was in the transaction the
            // index refused.
            await using PlatformDbContext platform = Platform();
            AuditRecord audit = Assert.Single(await platform.AuditRecords.AsNoTracking()
                .Where(a => a.ApplicationId == id)
                .ToListAsync());
            Assert.Equal(released.Id, audit.AttachmentId);

            // The loser's scanned copy is gone from the store.
            Assert.DoesNotContain(lost.StorageKey, _storage.Keys);
            Assert.Contains(released.StorageKey, _storage.Keys);
        }

        [PostgresFact]
        public async Task AReplacement_SupersedesTheEarlierFile_UnderTheUniqueIndex()
        {
            await MigrateAsync();
            Guid id = await NewApplicationAsync();

            IdDocumentUploadResult first = await UploadAsync(id, "BC_ID_CARD");
            IdDocumentUploadResult second = await UploadAsync(id, "CANADIAN_PASSPORT");

            Assert.Equal(IdDocumentOutcome.Ok, first.Outcome);
            Assert.Equal(IdDocumentOutcome.Ok, second.Outcome);
            Assert.Equal(first.Document!.Id, second.Replaced);

            await using AttachmentsDbContext attachments = Attachments();
            Attachment old = await attachments.Attachments.AsNoTracking().SingleAsync(a => a.Id == first.Document.Id);
            Assert.Equal(AttachmentStatus.Superseded, old.Status);
            Assert.Equal(second.Document!.Id, old.SupersededById);

            await using PlatformDbContext platform = Platform();
            Assert.Equal(
                [AuditActions.IdDocumentUploaded, AuditActions.IdDocumentReplaced],
                await platform.AuditRecords.AsNoTracking()
                    .Where(a => a.ApplicationId == id)
                    .OrderBy(a => a.OccurredAt)
                    .Select(a => a.Action)
                    .ToListAsync());
        }

        private static string ConnectionString => PostgresFactAttribute.ConnectionString!;

        private static string Owner(Guid id) => $"worker-override:test-{id}";

        private static Task MigrateAsync()
        {
            IConfiguration configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:FormsDb"] = ConnectionString })
                .Build();
            return MigrationRunner.RunAsync(configuration, NullLoggerFactory.Instance, CancellationToken.None)
                .ContinueWith(t => Assert.Equal(0, t.Result), TaskScheduler.Default);
        }

        private static AttachmentsDbContext Attachments() =>
            new(new DbContextOptionsBuilder<AttachmentsDbContext>().UseNpgsql(ConnectionString).Options);

        private static PlatformDbContext Platform() =>
            new(new DbContextOptionsBuilder<PlatformDbContext>().UseNpgsql(ConnectionString).Options);

        private static IntakeDbContext Intake() =>
            new(new DbContextOptionsBuilder<IntakeDbContext>().UseNpgsql(ConnectionString).Options);

        private static async Task<Guid> NewApplicationAsync()
        {
            Guid id = Guid.NewGuid();
            await using IntakeDbContext intake = Intake();
            intake.Applications.Add(new ApplicationAnswers
            {
                Id = id,
                OwnerSubject = Owner(id),
                FormSpecId = IntakeFormSpecIds.ApplicationForAssistance,
                Channel = RequestChannels.WorkerOverride,
                FormSpecVersion = 1,
                Answers = JsonDocument.Parse("{}"),
                Version = 1,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow,
            });
            await intake.SaveChangesAsync();
            return id;
        }

        /// <summary>
        /// One upload as one request would make it: its own scope of contexts,
        /// with the event store and the audit log sharing one platform context,
        /// as they do in the API.
        /// </summary>
        private async Task<IdDocumentUploadResult> UploadAsync(Guid id, string idType, IVirusScanProvider? scanner = null)
        {
            await using AttachmentsDbContext attachments = Attachments();
            await using PlatformDbContext platform = Platform();
            await using IntakeDbContext intake = Intake();
            var correlation = new NoCorrelationId();
            var pipeline = new AttachmentPipeline(
                NullLogger<AttachmentPipeline>.Instance,
                attachments,
                scanner ?? new CleanScan(),
                _storage,
                Options.Create(new AttachmentsConfig()));
            var service = new IdDocumentsService(
                NullLogger<IdDocumentsService>.Instance,
                intake,
                attachments,
                new EventStore(platform, correlation, TimeProvider.System),
                pipeline,
                _storage,
                new AuditLog(platform, correlation, TimeProvider.System),
                new AoWorker());
            return await service.UploadAsync(
                id,
                IdDocumentPerson.Applicant,
                IdDocumentSlot.Primary,
                idType,
                "licence.pdf",
                "application/pdf",
                Pdf.Length,
                new MemoryStream(Pdf),
                CancellationToken.None);
        }

        private sealed class CleanScan : IVirusScanProvider
        {
            public Task<VirusScanResult> ScanAsync(Stream content, CancellationToken cancellationToken) =>
                Task.FromResult(new VirusScanResult(IsClean: true));
        }

        /// <summary>A clean scan that waits until two uploads are both scanning.</summary>
        private sealed class BothScanning : IVirusScanProvider
        {
            private readonly Barrier _barrier = new(2);

            public Task<VirusScanResult> ScanAsync(Stream content, CancellationToken cancellationToken) =>
                Task.Run(
                    () =>
                    {
                        _barrier.SignalAndWait(TimeSpan.FromSeconds(10), cancellationToken);
                        return new VirusScanResult(IsClean: true);
                    },
                    cancellationToken);
        }

        private sealed class NoCorrelationId : ICorrelationIdAccessor
        {
            public string? CorrelationId => null;
        }

        private sealed class AoWorker : ICurrentUserAccessor
        {
            public CurrentUser User { get; } = new()
            {
                IsAuthenticated = true,
                Subject = "mock-ao-worker",
                IdirUsername = "MAOWORKER",
                Roles = [MyssRoles.Worker, MyssRoles.ApplicantOverride],
            };
        }
    }

    /// <summary>A fact that runs only when MYSS_TEST_POSTGRES names a Postgres database.</summary>
    public sealed class PostgresFactAttribute : FactAttribute
    {
        /// <summary>The environment variable holding the connection string.</summary>
        public const string ConnectionStringVariable = "MYSS_TEST_POSTGRES";

        /// <summary>Initializes a new instance of the <see cref="PostgresFactAttribute"/> class.</summary>
        public PostgresFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(ConnectionString))
            {
                Skip = $"Set {ConnectionStringVariable} to a Postgres connection string to run this test.";
            }
        }

        /// <summary>Gets the configured connection string, or null.</summary>
        public static string? ConnectionString => Environment.GetEnvironmentVariable(ConnectionStringVariable);
    }
}
