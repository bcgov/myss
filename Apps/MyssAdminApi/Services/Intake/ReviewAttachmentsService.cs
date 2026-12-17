namespace Myss.AdminApi.Intake
{
    using System;
    using System.Collections.Generic;
    using System.IO;
    using System.Linq;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using System.Text.Json;
    using System.Text.Json.Serialization;
    using Microsoft.Extensions.Logging;
    using Myss.AdminApi.Configuration;
    using Myss.AdminApi.Providers;
    using Myss.Common.Auth;
    using Myss.Common.Content;
    using Myss.Common.Storage;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;

    /// <summary>
    /// A supporting document as a worker sees it on the review screen.
    /// </summary>
    public class ReviewAttachmentModel
    {
        /// <summary>Gets or sets the attachment identifier.</summary>
        public required Guid Id { get; set; }

        /// <summary>Gets or sets the original filename, for display.</summary>
        public required string FileName { get; set; }

        /// <summary>Gets or sets the content type.</summary>
        public required string ContentType { get; set; }

        /// <summary>Gets or sets the content size in bytes.</summary>
        public required long SizeBytes { get; set; }

        /// <summary>Gets or sets when it was added.</summary>
        public required DateTimeOffset UploadedAt { get; set; }

        /// <summary>
        /// Gets or sets whose ID this is, when it is an ID document an AO worker
        /// uploaded (null for the applicant's own supporting documents).
        /// </summary>
        [JsonConverter(typeof(JsonStringEnumConverter<IdDocumentPerson>))]
        public IdDocumentPerson? IdPerson { get; set; }

        /// <summary>Gets or sets the ID document slot, set with <see cref="IdPerson"/>.</summary>
        [JsonConverter(typeof(JsonStringEnumConverter<IdDocumentSlot>))]
        public IdDocumentSlot? IdSlot { get; set; }

        /// <summary>Gets or sets the ID type's label, set with <see cref="IdPerson"/>.</summary>
        public string? IdTypeLabel { get; set; }

        /// <summary>
        /// Gets or sets whether the caller may download it: always for a supporting
        /// document, only with the AO, REVIEWER or ADMIN role for an ID document.
        /// </summary>
        public required bool CanDownload { get; set; }
    }

    /// <summary>
    /// One row of the document submission status: a document upload question on
    /// the application's form, or the general uploader.
    /// </summary>
    public class ReviewDocumentRequirementModel
    {
        /// <summary>Gets or sets the question's key; null for the general uploader.</summary>
        public string? QuestionKey { get; set; }

        /// <summary>Gets or sets the label as authored on the form, which may carry markup.</summary>
        public required string Label { get; set; }

        /// <summary>Gets a value indicating whether at least one document was submitted for it.</summary>
        public bool Submitted => AttachmentIds.Count > 0;

        /// <summary>Gets or sets the submitted documents, oldest first.</summary>
        public required IReadOnlyList<Guid> AttachmentIds { get; set; }
    }

    /// <summary>What reading an application's document requirements came to.</summary>
    /// <param name="Requirements">The requirements, when they could be read.</param>
    /// <param name="SpecUnavailable">True when the content engine could not supply the application's form.</param>
    public sealed record ReviewDocumentRequirementsResult(
        IReadOnlyList<ReviewDocumentRequirementModel>? Requirements,
        bool SpecUnavailable = false);

    /// <summary>
    /// One supporting document opened for download.
    /// </summary>
    /// <param name="FileName">The original filename.</param>
    /// <param name="ContentType">The content type.</param>
    /// <param name="Content">The content; the caller disposes it.</param>
    public sealed record ReviewAttachmentContent(string FileName, string ContentType, Stream Content);

    /// <summary>What opening a document came to.</summary>
    /// <param name="Content">The document, when it may be served.</param>
    /// <param name="Forbidden">True when it is an ID document and the caller lacks the role.</param>
    public sealed record ReviewAttachmentOpenResult(ReviewAttachmentContent? Content, bool Forbidden = false)
    {
        /// <summary>Gets the result for no such document.</summary>
        public static ReviewAttachmentOpenResult NotFound { get; } = new(Content: null);
    }

    /// <summary>
    /// The supporting documents an applicant added to a submitted
    /// application: the list for the review screen, and the file itself.
    /// </summary>
    public interface IReviewAttachmentsService
    {
        /// <summary>
        /// Lists the documents on a submitted application, oldest first.
        /// </summary>
        /// <param name="applicationId">The application.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The documents, or null when the application is not one a worker can see.</returns>
        Task<IReadOnlyList<ReviewAttachmentModel>?> ListAsync(Guid applicationId, CancellationToken cancellationToken);

        /// <summary>
        /// Lists what documents a submitted application's form asked for and
        /// whether each was submitted: every document upload question the
        /// applicant's answers showed, in form order, then the general uploader.
        /// </summary>
        /// <param name="applicationId">The application.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The requirements; none when the application is not one a worker can see.</returns>
        Task<ReviewDocumentRequirementsResult> ListRequirementsAsync(Guid applicationId, CancellationToken cancellationToken);

        /// <summary>
        /// Opens one document on a submitted application.
        /// </summary>
        /// <param name="applicationId">The application.</param>
        /// <param name="attachmentId">The document.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The document, or why not.</returns>
        Task<ReviewAttachmentOpenResult> OpenAsync(Guid applicationId, Guid attachmentId, CancellationToken cancellationToken);
    }

    /// <summary>
    /// Reads the attachments schema (shared model in MyssData, migrated by
    /// MyssApi) and the object store. Read-only: workers never change an
    /// applicant's documents here. Only released (scanned clean) files are
    /// listed, and only on applications that have been submitted and are in a
    /// form the review queue takes, so a draft's files stay private to the
    /// applicant. ID documents an AO worker uploaded on a worker override
    /// application are listed with them; downloading one takes the AO,
    /// REVIEWER or ADMIN role and writes an audit record first.
    /// </summary>
    public class ReviewAttachmentsService : IReviewAttachmentsService
    {
        /// <summary>The general uploader's row; that uploader is not a question on the form, so it has no authored label.</summary>
        private const string GeneralUploaderLabel = "Generic Uploader";

        private readonly ILogger<ReviewAttachmentsService> _logger;
        private readonly IntakeDbContext _intakeDbContext;
        private readonly AttachmentsDbContext _attachmentsDbContext;
        private readonly IEventStore _eventStore;
        private readonly IFileStorageProvider _fileStorageProvider;
        private readonly ICurrentUserAccessor _currentUserAccessor;
        private readonly IAuditLog _auditLog;
        private readonly IFormSpecProvider _formSpecProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="ReviewAttachmentsService"/> class.
        /// </summary>
        /// <param name="logger">Injected Logger Provider.</param>
        /// <param name="intakeDbContext">Injected intake context.</param>
        /// <param name="attachmentsDbContext">Injected attachments context.</param>
        /// <param name="eventStore">Injected event store.</param>
        /// <param name="fileStorageProvider">Injected object store.</param>
        /// <param name="currentUserAccessor">Injected caller accessor.</param>
        /// <param name="auditLog">Injected audit log.</param>
        /// <param name="formSpecProvider">Injected form spec provider.</param>
        public ReviewAttachmentsService(
            ILogger<ReviewAttachmentsService> logger,
            IntakeDbContext intakeDbContext,
            AttachmentsDbContext attachmentsDbContext,
            IEventStore eventStore,
            IFileStorageProvider fileStorageProvider,
            ICurrentUserAccessor currentUserAccessor,
            IAuditLog auditLog,
            IFormSpecProvider formSpecProvider)
        {
            _logger = logger;
            _intakeDbContext = intakeDbContext;
            _attachmentsDbContext = attachmentsDbContext;
            _eventStore = eventStore;
            _fileStorageProvider = fileStorageProvider;
            _currentUserAccessor = currentUserAccessor;
            _auditLog = auditLog;
            _formSpecProvider = formSpecProvider;
        }

        /// <inheritdoc/>
        public async Task<IReadOnlyList<ReviewAttachmentModel>?> ListAsync(
            Guid applicationId,
            CancellationToken cancellationToken)
        {
            (ApplicationAnswers Row, ApplicationState State)? found = await FindSubmittedAsync(applicationId, cancellationToken);
            if (found is null)
            {
                return null;
            }

            List<Attachment> attachments = await Released(found.Value.Row, found.Value.State)
                .ToListAsync(cancellationToken);
            bool readsIds = ReadsIdDocuments();

            // ID documents first (applicant, then partner; primary, then
            // secondary), then the applicant's own documents in the order added.
            return attachments
                .OrderBy(a => a.IdSlot is null)
                .ThenBy(a => a.IdPerson)
                .ThenBy(a => a.IdSlot)
                .ThenBy(a => a.UploadedAt)
                .Select(a => new ReviewAttachmentModel
                {
                    Id = a.Id,
                    FileName = a.FileName,
                    ContentType = a.ContentType,
                    SizeBytes = a.SizeBytes,
                    UploadedAt = a.UploadedAt,
                    IdPerson = a.IdPerson,
                    IdSlot = a.IdSlot,
                    IdTypeLabel = a.IdSlot is null ? null : IdDocumentTypes.LabelOf(a.IdType),
                    CanDownload = a.IdSlot is null || readsIds,
                })
                .ToList();
        }

        /// <inheritdoc/>
        public async Task<ReviewDocumentRequirementsResult> ListRequirementsAsync(
            Guid applicationId,
            CancellationToken cancellationToken)
        {
            (ApplicationAnswers Row, ApplicationState State)? found = await FindSubmittedAsync(applicationId, cancellationToken);
            if (found is null)
            {
                return new ReviewDocumentRequirementsResult(null);
            }

            (ApplicationAnswers row, ApplicationState state) = found.Value;
            FormSpecModel? published = await _formSpecProvider.GetVersionAsync(row.FormSpecId, row.FormSpecVersion, cancellationToken);
            if (published is null)
            {
                return new ReviewDocumentRequirementsResult(null, SpecUnavailable: true);
            }

            // ID documents are an AO worker's, not something the form asked
            // the applicant for, so they count towards no row.
            var documents = await Released(row, state)
                .Where(a => a.IdSlot == null)
                .OrderBy(a => a.UploadedAt)
                .Select(a => new { a.Id, a.QuestionKey })
                .ToListAsync(cancellationToken);
            ILookup<string, Guid> byQuestion = documents
                .Where(d => d.QuestionKey is not null)
                .ToLookup(d => d.QuestionKey!, d => d.Id);

            // A question the applicant's answers hid was not asked of them. It
            // still shows when they uploaded a file before hiding it.
            JsonElement spec = ChannelSpec.Resolve(published, row.Channel).Spec;
            List<ReviewDocumentRequirementModel> requirements = DocumentUploads
                .Find(spec, state.Submitted!.Answers)
                .Where(q => q.Visible || byQuestion.Contains(q.Key))
                .Select(q => new ReviewDocumentRequirementModel
                {
                    QuestionKey = q.Key,
                    Label = q.Label,
                    AttachmentIds = byQuestion[q.Key].ToList(),
                })
                .ToList();
            requirements.Add(new ReviewDocumentRequirementModel
            {
                Label = GeneralUploaderLabel,
                AttachmentIds = documents.Where(d => d.QuestionKey is null).Select(d => d.Id).ToList(),
            });
            return new ReviewDocumentRequirementsResult(requirements);
        }

        /// <inheritdoc/>
        public async Task<ReviewAttachmentOpenResult> OpenAsync(
            Guid applicationId,
            Guid attachmentId,
            CancellationToken cancellationToken)
        {
            (ApplicationAnswers Row, ApplicationState State)? found = await FindSubmittedAsync(applicationId, cancellationToken);
            if (found is null)
            {
                return ReviewAttachmentOpenResult.NotFound;
            }

            Attachment? attachment = await Released(found.Value.Row, found.Value.State)
                .SingleOrDefaultAsync(a => a.Id == attachmentId, cancellationToken);
            if (attachment is null)
            {
                return ReviewAttachmentOpenResult.NotFound;
            }

            string? idir = _currentUserAccessor.User.IdirUsername;
            if (attachment.IdSlot is not null && (!ReadsIdDocuments() || string.IsNullOrWhiteSpace(idir)))
            {
                return new ReviewAttachmentOpenResult(null, Forbidden: true);
            }

            Stream? content = await _fileStorageProvider.GetAsync(attachment.StorageKey, cancellationToken);
            if (content is null)
            {
                _logger.LogError(
                    "Attachment {AttachmentId} on application {ApplicationId} is released but its content is missing",
                    attachment.Id,
                    applicationId);
                return ReviewAttachmentOpenResult.NotFound;
            }

            if (attachment.IdSlot is not null)
            {
                // Audited once the file is found and before it is served: a
                // missing file is not a download, and a download that cannot
                // be recorded does not happen.
                try
                {
                    await _auditLog.RecordAsync(
                        idir!,
                        AuditActions.IdDocumentDownloaded,
                        applicationId,
                        attachment.Id,
                        cancellationToken);
                }
                catch
                {
                    await content.DisposeAsync();
                    throw;
                }
            }

            // Who opened which applicant document is worth an audit line.
            _logger.LogInformation(
                "Worker {Idir} opened attachment {AttachmentId} on application {ApplicationId}",
                _currentUserAccessor.User.IdirUsername,
                attachment.Id,
                applicationId);
            return new ReviewAttachmentOpenResult(
                new ReviewAttachmentContent(attachment.FileName, attachment.ContentType, content));
        }

        private IQueryable<Attachment> Released(ApplicationAnswers row, ApplicationState state)
        {
            // The owner check keeps a file someone else linked to this id
            // (they cannot: the citizen API checks ownership) out regardless.
            IQueryable<Attachment> query = _attachmentsDbContext.Attachments
                .AsNoTracking()
                .Where(a => a.SubmissionId == row.Id
                    && a.OwnerSubject == row.OwnerSubject
                    && a.Status == AttachmentStatus.Released);

            // Only the files the latest submit recorded. Events written before
            // documents were recorded have no list; those show every file. ID
            // documents are not the applicant's to submit: an AO worker adds
            // them during or after the submit, and the current one in each
            // slot (released, not superseded) always shows.
            IReadOnlyList<Guid>? recorded = state.Submitted?.AttachmentIds;
            return recorded is null ? query : query.Where(a => a.IdSlot != null || recorded.Contains(a.Id));
        }

        private bool ReadsIdDocuments() =>
            IdDocumentRoles.Read.Any(_currentUserAccessor.User.Roles.Contains);

        private async Task<(ApplicationAnswers Row, ApplicationState State)?> FindSubmittedAsync(
            Guid id,
            CancellationToken cancellationToken)
        {
            ApplicationAnswers? row = await _intakeDbContext.Applications
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    a => a.Id == id && ReviewService.QueuedForms.Contains(a.FormSpecId),
                    cancellationToken);
            if (row is null)
            {
                return null;
            }

            ApplicationState state = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            return state.SubmittedAt is null ? null : (row, state);
        }
    }
}
