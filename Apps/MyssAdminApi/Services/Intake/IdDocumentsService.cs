namespace Myss.AdminApi.Intake
{
    using System;
    using System.Collections.Generic;
    using System.IO;
    using System.Linq;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using Myss.AdminApi.Configuration;
    using Myss.Common.Attachments;
    using Myss.Common.Auth;
    using Myss.Common.Storage;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;
    using Npgsql;

    /// <summary>
    /// An applicant's scanned ID on a worker override application, uploaded by
    /// an Applicant Override worker for an applicant who cannot upload their
    /// own: a primary and a secondary slot for the applicant and for their
    /// partner.
    /// </summary>
    public interface IIdDocumentsService
    {
        /// <summary>The panel: the current file in each slot, and the ID types.</summary>
        /// <param name="applicationId">The worker override application.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The panel, or null when there is no such worker override application.</returns>
        Task<IdDocumentsPanelModel?> GetPanelAsync(Guid applicationId, CancellationToken cancellationToken);

        /// <summary>
        /// Uploads a file into a slot through the shared upload pipeline, as
        /// the applicant's file, replacing (superseding, never deleting) the
        /// slot's earlier file.
        /// </summary>
        /// <param name="applicationId">The worker override application.</param>
        /// <param name="person">Whose ID it is.</param>
        /// <param name="slot">The slot.</param>
        /// <param name="idType">The ID type code.</param>
        /// <param name="fileName">The original filename.</param>
        /// <param name="contentType">The declared content type.</param>
        /// <param name="sizeBytes">The content size in bytes.</param>
        /// <param name="content">The file content.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The outcome.</returns>
        /// <exception cref="VirusScanUnavailableException">No scan verdict; nothing stored.</exception>
        Task<IdDocumentUploadResult> UploadAsync(
            Guid applicationId,
            IdDocumentPerson person,
            IdDocumentSlot slot,
            string? idType,
            string fileName,
            string contentType,
            long sizeBytes,
            Stream content,
            CancellationToken cancellationToken);

        /// <summary>
        /// Opens a current ID document for download, after writing its audit
        /// record.
        /// </summary>
        /// <param name="applicationId">The application.</param>
        /// <param name="attachmentId">The document.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The document, or null when there is no such current ID document.</returns>
        Task<IdDocumentContent?> OpenAsync(Guid applicationId, Guid attachmentId, CancellationToken cancellationToken);
    }

    /// <summary>
    /// <see cref="IIdDocumentsService"/> over the intake schema (which
    /// application, and its state), the shared upload pipeline, and the
    /// platform audit table. The row's owner is the applicant (the
    /// application's worker override subject); the worker is recorded as the
    /// uploader. Every upload, replacement and download writes its audit
    /// record before it takes effect, so an action that cannot be audited does
    /// not happen.
    /// </summary>
    public class IdDocumentsService : IIdDocumentsService
    {
        private readonly ILogger<IdDocumentsService> _logger;
        private readonly IntakeDbContext _intakeDbContext;
        private readonly AttachmentsDbContext _attachmentsDbContext;
        private readonly IEventStore _eventStore;
        private readonly IAttachmentPipeline _pipeline;
        private readonly IFileStorageProvider _fileStorageProvider;
        private readonly IAuditLog _auditLog;
        private readonly ICurrentUserAccessor _currentUserAccessor;

        /// <summary>
        /// Initializes a new instance of the <see cref="IdDocumentsService"/> class.
        /// </summary>
        /// <param name="logger">Injected logger.</param>
        /// <param name="intakeDbContext">Injected intake context.</param>
        /// <param name="attachmentsDbContext">Injected attachments context (the pipeline's own).</param>
        /// <param name="eventStore">Injected event store.</param>
        /// <param name="pipeline">Injected upload pipeline.</param>
        /// <param name="fileStorageProvider">Injected object store.</param>
        /// <param name="auditLog">Injected audit log.</param>
        /// <param name="currentUserAccessor">Injected caller accessor.</param>
        public IdDocumentsService(
            ILogger<IdDocumentsService> logger,
            IntakeDbContext intakeDbContext,
            AttachmentsDbContext attachmentsDbContext,
            IEventStore eventStore,
            IAttachmentPipeline pipeline,
            IFileStorageProvider fileStorageProvider,
            IAuditLog auditLog,
            ICurrentUserAccessor currentUserAccessor)
        {
            _logger = logger;
            _intakeDbContext = intakeDbContext;
            _attachmentsDbContext = attachmentsDbContext;
            _eventStore = eventStore;
            _pipeline = pipeline;
            _fileStorageProvider = fileStorageProvider;
            _auditLog = auditLog;
            _currentUserAccessor = currentUserAccessor;
        }

        /// <inheritdoc/>
        public async Task<IdDocumentsPanelModel?> GetPanelAsync(Guid applicationId, CancellationToken cancellationToken)
        {
            ApplicationAnswers? row = await FindAsync(applicationId, cancellationToken);
            if (row is null)
            {
                return null;
            }

            List<Attachment> current = await Current(row).ToListAsync(cancellationToken);
            return new IdDocumentsPanelModel
            {
                Documents = current
                    .OrderBy(a => a.IdPerson)
                    .ThenBy(a => a.IdSlot)
                    .Select(IdDocumentModel.From)
                    .ToList(),
                PrimaryTypes = IdDocumentTypes.Primary,
                SecondaryTypes = IdDocumentTypes.Secondary,
                CanUpload = IdDocumentRoles.Upload.Any(_currentUserAccessor.User.Roles.Contains),
            };
        }

        /// <inheritdoc/>
        public async Task<IdDocumentUploadResult> UploadAsync(
            Guid applicationId,
            IdDocumentPerson person,
            IdDocumentSlot slot,
            string? idType,
            string fileName,
            string contentType,
            long sizeBytes,
            Stream content,
            CancellationToken cancellationToken)
        {
            string idir = RequireIdir();
            ApplicationAnswers? row = await FindAsync(applicationId, cancellationToken);
            if (row is null)
            {
                return IdDocumentUploadResult.Of(IdDocumentOutcome.NotFound);
            }

            if (!IdDocumentTypes.IsValid(slot, idType))
            {
                return new IdDocumentUploadResult
                {
                    Outcome = IdDocumentOutcome.InvalidIdType,
                    Detail = $"Choose an ID type from the {slot.ToString().ToUpperInvariant()} list.",
                };
            }

            if (!await TakesDocumentsAsync(applicationId, cancellationToken))
            {
                return IdDocumentUploadResult.Of(IdDocumentOutcome.NotEditable);
            }

            Guid? replaced = null;
            AttachmentUploadResult result;
            try
            {
                result = await _pipeline.UploadAsync(
                new AttachmentUploadRequest
                {
                    FileName = fileName,
                    ContentType = contentType,
                    SizeBytes = sizeBytes,
                    OwnerSubject = row.OwnerSubject,
                    SubmissionId = row.Id,
                    UploadedByIdir = idir,
                    IdSlot = slot,
                    IdPerson = person,
                    IdType = idType,
                    BeforeRelease = async (release, ct) =>
                    {
                        Guid? superseded = await ReleaseIntoSlotAsync(release, row, person, slot, idir, ct);
                        if (superseded == Guid.Empty)
                        {
                            return false;
                        }

                        replaced = superseded;
                        return true;
                    },
                },
                content,
                cancellationToken);
            }
            catch (DbUpdateException ex) when (IsSlotTaken(ex))
            {
                // Another upload into this slot was released first. Nothing of
                // this one was released or audited; the stored copy is gone.
                _logger.LogInformation(
                    "Worker {Idir} lost a race for the {Person} {Slot} ID slot on application {ApplicationId}",
                    idir,
                    person,
                    slot,
                    row.Id);
                return IdDocumentUploadResult.Of(IdDocumentOutcome.SlotConflict);
            }

            if (result.Rejection is not null)
            {
                if (result.Rejection == AttachmentRejectionReason.NoLongerAccepted)
                {
                    return IdDocumentUploadResult.Of(IdDocumentOutcome.NotEditable);
                }

                return new IdDocumentUploadResult
                {
                    Outcome = IdDocumentOutcome.Rejected,
                    Rejection = result.Rejection,
                    Detail = result.Detail,
                };
            }

            Attachment stored = await _attachmentsDbContext.Attachments
                .AsNoTracking()
                .SingleAsync(a => a.Id == result.Attachment!.Id, cancellationToken);

            // The replaced id is null for a first upload.
            _logger.LogInformation(
                "Worker {Idir} uploaded {Person} {Slot} ID document {AttachmentId} on application {ApplicationId}, superseding {ReplacedId}",
                idir,
                person,
                slot,
                stored.Id,
                row.Id,
                replaced);

            return new IdDocumentUploadResult
            {
                Outcome = IdDocumentOutcome.Ok,
                Document = IdDocumentModel.From(stored),
                Replaced = replaced,
            };
        }

        /// <summary>
        /// The upload's last step before release, in the pipeline's release
        /// transaction (on Postgres): checks the application still takes ID,
        /// writes the audit record, and supersedes the slot's earlier file, so
        /// all of it commits with the release or not at all.
        /// </summary>
        /// <returns>
        /// <see cref="Guid.Empty"/> when the application no longer takes ID;
        /// otherwise the id of the file it supersedes, or null for none.
        /// </returns>
        private async Task<Guid?> ReleaseIntoSlotAsync(
            AttachmentReleaseContext release,
            ApplicationAnswers row,
            IdDocumentPerson person,
            IdDocumentSlot slot,
            string idir,
            CancellationToken ct)
        {
            // Closed while the file was scanned (withdrawn or decided).
            if (!await TakesDocumentsAsync(row.Id, ct))
            {
                return Guid.Empty;
            }

            Attachment attachment = release.Attachment;
            List<Attachment> earlier = await Current(row)
                .AsTracking()
                .Where(a => a.IdPerson == person && a.IdSlot == slot && a.Id != attachment.Id)
                .ToListAsync(ct);

            await _auditLog.RecordAsync(
                idir,
                earlier.Count > 0 ? AuditActions.IdDocumentReplaced : AuditActions.IdDocumentUploaded,
                row.Id,
                attachment.Id,
                ct,
                release.Transaction);

            // Superseded first, in its own statement: the unique index on the
            // current file per slot is checked row by row, so the old file must
            // leave the slot before the new one enters it.
            foreach (Attachment old in earlier)
            {
                old.Status = AttachmentStatus.Superseded;
                old.SupersededById = attachment.Id;
            }

            if (earlier.Count > 0)
            {
                await _attachmentsDbContext.SaveChangesAsync(ct);
            }

            return earlier.OrderByDescending(a => a.UploadedAt).FirstOrDefault()?.Id;
        }

        /// <inheritdoc/>
        public async Task<IdDocumentContent?> OpenAsync(
            Guid applicationId,
            Guid attachmentId,
            CancellationToken cancellationToken)
        {
            string idir = RequireIdir();
            ApplicationAnswers? row = await FindAsync(applicationId, cancellationToken);
            if (row is null)
            {
                return null;
            }

            Attachment? attachment = await Current(row).SingleOrDefaultAsync(a => a.Id == attachmentId, cancellationToken);
            return attachment is null ? null : await OpenAuditedAsync(attachment, row.Id, idir, cancellationToken);
        }

        /// <summary>
        /// Opens the content, then writes the download's audit record before
        /// handing it out: a missing file is not recorded as downloaded, and a
        /// download that cannot be recorded does not happen.
        /// </summary>
        /// <param name="attachment">A released ID document.</param>
        /// <param name="applicationId">The application it is on.</param>
        /// <param name="idir">The downloading worker's IDIR user name.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The content, or null when the object is missing.</returns>
        private async Task<IdDocumentContent?> OpenAuditedAsync(
            Attachment attachment,
            Guid applicationId,
            string idir,
            CancellationToken cancellationToken)
        {
            Stream? content = await _fileStorageProvider.GetAsync(attachment.StorageKey, cancellationToken);
            if (content is null)
            {
                _logger.LogError(
                    "ID document {AttachmentId} on application {ApplicationId} is released but its content is missing",
                    attachment.Id,
                    applicationId);
                return null;
            }

            try
            {
                await _auditLog.RecordAsync(idir, AuditActions.IdDocumentDownloaded, applicationId, attachment.Id, cancellationToken);
            }
            catch
            {
                await content.DisposeAsync();
                throw;
            }

            return new IdDocumentContent(attachment.FileName, attachment.ContentType, content);
        }

        /// <summary>The application's current ID documents: released, in a slot, the applicant's.</summary>
        private IQueryable<Attachment> Current(ApplicationAnswers row) =>
            _attachmentsDbContext.Attachments
                .AsNoTracking()
                .Where(a => a.SubmissionId == row.Id
                    && a.OwnerSubject == row.OwnerSubject
                    && a.Status == AttachmentStatus.Released
                    && a.IdSlot != null);

        private Task<ApplicationAnswers?> FindAsync(Guid id, CancellationToken cancellationToken) =>
            _intakeDbContext.Applications
                .AsNoTracking()
                .SingleOrDefaultAsync(a => a.Id == id && a.Channel == RequestChannels.WorkerOverride, cancellationToken);

        /// <summary>
        /// ID may be added while the application is open: a draft, or after it
        /// is submitted and until it is decided ("during or after
        /// registration"). Withdrawn, accepted, denied and failed-promotion
        /// applications are closed.
        /// </summary>
        private async Task<bool> TakesDocumentsAsync(Guid applicationId, CancellationToken cancellationToken)
        {
            ApplicationState state = ApplicationProjection.Fold(await _eventStore.LoadAsync(applicationId, cancellationToken));
            return state.Status is ApplicationStatus.Draft
                or ApplicationStatus.Submitted
                or ApplicationStatus.UnderReview
                or ApplicationStatus.Returned
                or ApplicationStatus.Resubmitted
                or ApplicationStatus.Escalated;
        }

        /// <summary>The unique index on the current file per slot refused the release.</summary>
        private static bool IsSlotTaken(DbUpdateException ex) =>
            ex.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "ux_attachments_current_id_document",
            };

        private string RequireIdir()
        {
            CurrentUser user = _currentUserAccessor.User;
            if (!user.IsAuthenticated || string.IsNullOrWhiteSpace(user.IdirUsername))
            {
                throw new InvalidOperationException("An IDIR identity is required for ID documents.");
            }

            return user.IdirUsername;
        }
    }
}
