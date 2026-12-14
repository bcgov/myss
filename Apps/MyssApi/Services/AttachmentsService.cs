namespace Myss.Api.Services
{
    using Myss.Common.Storage;
    using Myss.Data.Attachments;
    using System;
    using System.Collections.Generic;
    using System.IO;
    using System.Linq;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using Myss.Common.Attachments;
    using Myss.Common.Auth;

    /// <summary>
    /// Attachments module service for the citizen: uploads go through the
    /// shared <see cref="IAttachmentPipeline"/> (validate -> quarantined row ->
    /// scan -> store -> release, in MyssCommon) as the caller's own files;
    /// lists and removals only ever reach the caller's released rows.
    /// </summary>
    public class AttachmentsService : IAttachmentsService
    {
        private readonly ILogger<AttachmentsService> _logger;
        private readonly AttachmentsDbContext _dbContext;
        private readonly IAttachmentPipeline _pipeline;
        private readonly IFileStorageProvider _fileStorageProvider;
        private readonly ICurrentUserAccessor _currentUserAccessor;

        /// <summary>
        /// Initializes a new instance of the <see cref="AttachmentsService"/> class.
        /// </summary>
        /// <param name="logger">Injected Logger Provider.</param>
        /// <param name="dbContext">Injected attachments db context.</param>
        /// <param name="pipeline">Injected upload pipeline (shared with MyssAdminApi).</param>
        /// <param name="fileStorageProvider">Injected file storage provider.</param>
        /// <param name="currentUserAccessor">Injected caller accessor.</param>
        public AttachmentsService(
            ILogger<AttachmentsService> logger,
            AttachmentsDbContext dbContext,
            IAttachmentPipeline pipeline,
            IFileStorageProvider fileStorageProvider,
            ICurrentUserAccessor currentUserAccessor)
        {
            _logger = logger;
            _dbContext = dbContext;
            _pipeline = pipeline;
            _fileStorageProvider = fileStorageProvider;
            _currentUserAccessor = currentUserAccessor;
        }

        /// <inheritdoc/>
        public Task<AttachmentUploadResult> UploadAsync(
            string fileName,
            string contentType,
            long sizeBytes,
            Stream content,
            CancellationToken cancellationToken,
            Guid? submissionId = null,
            Func<CancellationToken, Task<bool>>? stillAccepting = null,
            string? questionKey = null)
        {
            return _pipeline.UploadAsync(
                new AttachmentUploadRequest
                {
                    FileName = fileName,
                    ContentType = contentType,
                    SizeBytes = sizeBytes,
                    OwnerSubject = _currentUserAccessor.User.Subject,
                    SubmissionId = submissionId,
                    QuestionKey = questionKey,
                    BeforeRelease = stillAccepting is null ? null : (_, ct) => stillAccepting(ct),
                },
                content,
                cancellationToken);
        }

        /// <inheritdoc/>
        public async Task<IReadOnlyList<AttachmentResponseModel>> ListOwnAsync(CancellationToken cancellationToken)
        {
            string subject = _currentUserAccessor.User.Subject;
            return await _dbContext.Attachments
                .AsNoTracking()
                .Where(a => a.OwnerSubject == subject && a.Status == AttachmentStatus.Released)
                .OrderByDescending(a => a.UploadedAt)
                .Select(a => new AttachmentResponseModel
                {
                    Id = a.Id,
                    FileName = a.FileName,
                    ContentType = a.ContentType,
                    SizeBytes = a.SizeBytes,
                    Status = a.Status,
                    SubmissionId = a.SubmissionId,
                    QuestionKey = a.QuestionKey,
                    UploadedAt = a.UploadedAt,
                })
                .ToListAsync(cancellationToken);
        }

        /// <inheritdoc/>
        public async Task<IReadOnlyList<AttachmentResponseModel>> ListForSubmissionAsync(
            Guid submissionId,
            CancellationToken cancellationToken)
        {
            string subject = _currentUserAccessor.User.Subject;
            List<Attachment> rows = await _dbContext.Attachments
                .AsNoTracking()
                .Where(a => a.SubmissionId == submissionId
                    && a.OwnerSubject == subject
                    && a.Status == AttachmentStatus.Released)
                .OrderBy(a => a.UploadedAt)
                .ToListAsync(cancellationToken);
            return rows.Select(ToResponse).ToList();
        }

        /// <inheritdoc/>
        public async Task<bool> DeleteFromSubmissionAsync(
            Guid submissionId,
            Guid attachmentId,
            CancellationToken cancellationToken)
        {
            string subject = _currentUserAccessor.User.Subject;
            Attachment? attachment = await _dbContext.Attachments.SingleOrDefaultAsync(
                a => a.Id == attachmentId
                    && a.SubmissionId == submissionId
                    && a.OwnerSubject == subject
                    && a.Status == AttachmentStatus.Released,
                cancellationToken);
            if (attachment is null)
            {
                return false;
            }

            // Content first: if the store call fails the row is still there
            // and the applicant can try again, rather than a row with no file.
            await _fileStorageProvider.DeleteAsync(attachment.StorageKey, cancellationToken);
            _dbContext.Attachments.Remove(attachment);
            await _dbContext.SaveChangesAsync(cancellationToken);

            _logger.LogInformation(
                "Removed attachment {AttachmentId} from submission {SubmissionId} for {OwnerSubject}",
                attachment.Id,
                submissionId,
                subject);
            return true;
        }

        /// <inheritdoc/>
        public async Task<IReadOnlySet<Guid>> FindReleasedAsync(
            IReadOnlyCollection<Guid> ids,
            string ownerSubject,
            CancellationToken cancellationToken)
        {
            if (ids.Count == 0)
            {
                return new HashSet<Guid>();
            }

            List<Guid> found = await _dbContext.Attachments
                .AsNoTracking()
                .Where(a => ids.Contains(a.Id) && a.OwnerSubject == ownerSubject && a.Status == AttachmentStatus.Released)
                .Select(a => a.Id)
                .ToListAsync(cancellationToken);
            return found.ToHashSet();
        }

        private static AttachmentResponseModel ToResponse(Attachment attachment) => AttachmentResponseModel.From(attachment);
    }
}
