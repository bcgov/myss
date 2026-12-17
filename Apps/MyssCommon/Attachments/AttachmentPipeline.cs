namespace Myss.Common.Attachments
{
    using System;
    using System.Collections.Generic;
    using System.Data.Common;
    using System.IO;
    using System.IO.Compression;
    using System.Linq;
    using System.Text;
    using System.Text.RegularExpressions;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.EntityFrameworkCore.Storage;
    using Microsoft.Extensions.Logging;
    using Microsoft.Extensions.Options;
    using Myss.Common.Storage;
    using Myss.Data.Attachments;

    /// <summary>
    /// What an upload is: the file, whose it is, and what it is for.
    /// </summary>
    public sealed class AttachmentUploadRequest
    {
        /// <summary>Gets the original filename, for display.</summary>
        public required string FileName { get; init; }

        /// <summary>Gets the declared content type.</summary>
        public required string ContentType { get; init; }

        /// <summary>Gets the content size in bytes.</summary>
        public required long SizeBytes { get; init; }

        /// <summary>
        /// Gets the identity subject that owns the file: the caller for a
        /// citizen upload, the applicant for a worker's upload on their behalf.
        /// </summary>
        public required string OwnerSubject { get; init; }

        /// <summary>
        /// Gets the application the file is added to, if any. The link is set
        /// only when the file is released, so a quarantined row never belongs
        /// to an application.
        /// </summary>
        public Guid? SubmissionId { get; init; }

        /// <summary>
        /// Gets the content types this upload may have, where they differ from
        /// the configured ones. Null takes <see cref="AttachmentsConfig.AllowedContentTypes"/>.
        /// </summary>
        public IReadOnlyList<string>? AllowedContentTypes { get; init; }

        /// <summary>Gets the key of the document upload question the file answers, if any.</summary>
        public string? QuestionKey { get; init; }

        /// <summary>Gets the IDIR user name of the worker uploading for the owner, if any.</summary>
        public string? UploadedByIdir { get; init; }

        /// <summary>Gets the ID document slot the file fills, if it is an ID document.</summary>
        public IdDocumentSlot? IdSlot { get; init; }

        /// <summary>Gets whose ID the file is. Set with <see cref="IdSlot"/>.</summary>
        public IdDocumentPerson? IdPerson { get; init; }

        /// <summary>Gets the kind of ID. Set with <see cref="IdSlot"/>.</summary>
        public string? IdType { get; init; }

        /// <summary>
        /// Gets the last step before release, run after the scan and store
        /// with the attachment about to be released. False (for example, the
        /// application was submitted meanwhile) removes the stored copy and
        /// refuses the upload as <see cref="AttachmentRejectionReason.NoLongerAccepted"/>.
        /// On a relational database it runs inside the transaction that
        /// releases the file (<see cref="AttachmentReleaseContext.Transaction"/>),
        /// so what it writes there commits with the release or not at all. An
        /// exception rolls that back, removes the stored copy and leaves the
        /// row quarantined: nothing is released.
        /// </summary>
        public Func<AttachmentReleaseContext, CancellationToken, Task<bool>>? BeforeRelease { get; init; }
    }

    /// <summary>
    /// What <see cref="AttachmentUploadRequest.BeforeRelease"/> is given.
    /// </summary>
    /// <param name="Attachment">The attachment about to be released, tracked by the pipeline's context.</param>
    /// <param name="Transaction">
    /// The release transaction on the attachments context's connection, or
    /// null on a provider without transactions (the in-memory test store).
    /// Another context on the same database joins it to commit with the release.
    /// </param>
    public sealed record AttachmentReleaseContext(Attachment Attachment, DbTransaction? Transaction);

    /// <summary>
    /// The one upload pipeline both APIs run (validate -> quarantined row ->
    /// virus scan -> object store -> release), so a worker's upload meets
    /// exactly the rules a citizen's does.
    /// </summary>
    public interface IAttachmentPipeline
    {
        /// <summary>
        /// Validates, virus-scans and stores a file.
        /// </summary>
        /// <param name="request">The upload.</param>
        /// <param name="content">The file content.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The stored attachment, or the rejection reason.</returns>
        /// <exception cref="VirusScanUnavailableException">
        /// Thrown when no scan verdict could be obtained; the file is not
        /// stored, and its row stays quarantined for reconciliation.
        /// </exception>
        Task<AttachmentUploadResult> UploadAsync(
            AttachmentUploadRequest request,
            Stream content,
            CancellationToken cancellationToken);
    }

    /// <summary>
    /// The attachments pipeline: validate -> insert row (quarantined) ->
    /// scan -> store -> release. The row goes in before the scan, so a crash
    /// leaves a quarantined row we can find later instead of an orphaned
    /// object in the bucket. A file the scan flags keeps its row as an audit
    /// record; its content never reaches the store.
    /// </summary>
    public partial class AttachmentPipeline : IAttachmentPipeline
    {
        private readonly ILogger<AttachmentPipeline> _logger;
        private readonly AttachmentsDbContext _dbContext;
        private readonly IVirusScanProvider _virusScanProvider;
        private readonly IFileStorageProvider _fileStorageProvider;
        private readonly AttachmentsConfig _config;

        /// <summary>
        /// Initializes a new instance of the <see cref="AttachmentPipeline"/> class.
        /// </summary>
        /// <param name="logger">Injected Logger Provider.</param>
        /// <param name="dbContext">Injected attachments db context.</param>
        /// <param name="virusScanProvider">Injected virus scan provider.</param>
        /// <param name="fileStorageProvider">Injected file storage provider.</param>
        /// <param name="config">Injected attachment acceptance rules.</param>
        public AttachmentPipeline(
            ILogger<AttachmentPipeline> logger,
            AttachmentsDbContext dbContext,
            IVirusScanProvider virusScanProvider,
            IFileStorageProvider fileStorageProvider,
            IOptions<AttachmentsConfig> config)
        {
            _logger = logger;
            _dbContext = dbContext;
            _virusScanProvider = virusScanProvider;
            _fileStorageProvider = fileStorageProvider;
            _config = config.Value;
        }

        /// <inheritdoc/>
        public async Task<AttachmentUploadResult> UploadAsync(
            AttachmentUploadRequest request,
            Stream content,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            ArgumentNullException.ThrowIfNull(content);

            if (request.SizeBytes <= 0)
            {
                return AttachmentUploadResult.Rejected(
                    AttachmentRejectionReason.Empty, "The file is empty.");
            }

            if (request.SizeBytes > _config.MaxSizeBytes)
            {
                return AttachmentUploadResult.Rejected(
                    AttachmentRejectionReason.TooLarge,
                    $"The file exceeds the maximum size of {_config.MaxSizeBytes} bytes.");
            }

            IReadOnlyList<string> allowed = request.AllowedContentTypes ?? _config.AllowedContentTypes;
            if (!allowed.Contains(request.ContentType, StringComparer.OrdinalIgnoreCase))
            {
                return AttachmentUploadResult.Rejected(
                    AttachmentRejectionReason.TypeNotAllowed,
                    $"Content type '{request.ContentType}' is not accepted. Accepted: {string.Join(", ", allowed)}.");
            }

            // Buffer the file once so we sniff, scan and store the same bytes.
            // Size is already capped above.
            using var buffer = new MemoryStream();
            await content.CopyToAsync(buffer, cancellationToken);

            // Check the magic bytes; the browser's Content-Type header is
            // caller-supplied and not to be trusted on its own. Accepting it
            // unchecked was a confirmed defect in the legacy upload path.
            if (!MatchesSignature(request.ContentType, buffer))
            {
                return AttachmentUploadResult.Rejected(
                    AttachmentRejectionReason.TypeNotAllowed,
                    $"The file content does not match the declared type '{request.ContentType}'.");
            }

            // Write the row first; it stays quarantined until the file is
            // scanned clean and actually stored.
            var attachment = new Attachment
            {
                Id = Guid.NewGuid(),
                OwnerSubject = request.OwnerSubject,
                FileName = TrimFileName(request.FileName),
                ContentType = request.ContentType,
                SizeBytes = buffer.Length,
                StorageKey = string.Empty,
                Status = AttachmentStatus.Quarantined,
                UploadedAt = DateTimeOffset.UtcNow,
                QuestionKey = request.QuestionKey,
                UploadedByIdir = request.UploadedByIdir,
                IdSlot = request.IdSlot,
                IdPerson = request.IdPerson,
                IdType = request.IdType,
            };
            attachment.StorageKey = BuildStorageKey(attachment.OwnerSubject, attachment.Id, request.FileName);
            _dbContext.Attachments.Add(attachment);
            await _dbContext.SaveChangesAsync(cancellationToken);

            // If the scanner is down this throws and the row stays
            // quarantined, which is the state we want: no verdict yet.
            buffer.Position = 0;
            VirusScanResult verdict = await _virusScanProvider.ScanAsync(buffer, cancellationToken);
            if (!verdict.IsClean)
            {
                attachment.Status = AttachmentStatus.Rejected;
                attachment.ScanSignature = verdict.Signature;
                await _dbContext.SaveChangesAsync(cancellationToken);

                // Don't log the filename; it may contain PII.
                _logger.LogWarning(
                    "Rejected infected attachment {AttachmentId} for {OwnerSubject}: {Signature}",
                    attachment.Id,
                    attachment.OwnerSubject,
                    verdict.Signature);
                return AttachmentUploadResult.Rejected(
                    AttachmentRejectionReason.Infected,
                    $"The file was flagged by the virus scan ({verdict.Signature}).");
            }

            buffer.Position = 0;
            attachment.ETag = await _fileStorageProvider.PutAsync(
                attachment.StorageKey, buffer, request.ContentType, cancellationToken);

            if (request.BeforeRelease is null)
            {
                attachment.Status = AttachmentStatus.Released;
                attachment.SubmissionId = request.SubmissionId;
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            else if (!await ReleaseWithCheckAsync(request, attachment, cancellationToken))
            {
                // The application may have been submitted while this file
                // was scanned and stored. If so it no longer takes files:
                // remove the stored copy and drop the row rather than release
                // a file the submit did not record.
                await _fileStorageProvider.DeleteAsync(attachment.StorageKey, cancellationToken);
                _dbContext.Attachments.Remove(attachment);
                await _dbContext.SaveChangesAsync(cancellationToken);
                return AttachmentUploadResult.Rejected(
                    AttachmentRejectionReason.NoLongerAccepted,
                    "The application can no longer be changed, so the file was not added.");
            }

            _logger.LogInformation(
                "Released attachment {AttachmentId} ({SizeBytes} bytes, {ContentType}) for {OwnerSubject}",
                attachment.Id,
                attachment.SizeBytes,
                attachment.ContentType,
                attachment.OwnerSubject);

            return AttachmentUploadResult.Accepted(AttachmentResponseModel.From(attachment));
        }

        /// <summary>
        /// Runs the caller's last step and the release in one transaction
        /// (when the provider has them). False: the caller refused; nothing
        /// was released and the caller's writes were rolled back. On an
        /// exception the transaction is rolled back, the stored copy removed
        /// and the row left quarantined, then the exception goes on.
        /// </summary>
        private async Task<bool> ReleaseWithCheckAsync(
            AttachmentUploadRequest request,
            Attachment attachment,
            CancellationToken cancellationToken)
        {
            IDbContextTransaction? transaction = _dbContext.Database.IsRelational()
                ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
                : null;
            try
            {
                bool accepted = await request.BeforeRelease!(
                    new AttachmentReleaseContext(attachment, transaction?.GetDbTransaction()),
                    cancellationToken);
                if (!accepted)
                {
                    if (transaction is not null)
                    {
                        await transaction.RollbackAsync(cancellationToken);
                    }

                    return false;
                }

                attachment.Status = AttachmentStatus.Released;
                attachment.SubmissionId = request.SubmissionId;
                await _dbContext.SaveChangesAsync(cancellationToken);
                if (transaction is not null)
                {
                    await transaction.CommitAsync(cancellationToken);
                }

                return true;
            }
            catch
            {
                if (transaction is not null)
                {
                    await transaction.RollbackAsync(CancellationToken.None);
                }

                // Whatever the caller changed is not in the database: forget
                // it, so nothing saved later carries it.
                _dbContext.ChangeTracker.Clear();

                // The content was stored before the check: take it out again,
                // so a quarantined row never has a scanned file behind it.
                try
                {
                    await _fileStorageProvider.DeleteAsync(attachment.StorageKey, CancellationToken.None);
                }
                catch (Exception cleanup)
                {
                    _logger.LogError(
                        cleanup,
                        "Could not remove the stored copy of unreleased attachment {AttachmentId}",
                        attachment.Id);
                }

                throw;
            }
            finally
            {
                if (transaction is not null)
                {
                    await transaction.DisposeAsync();
                }
            }
        }

        /// <summary>
        /// Magic-byte check for the declared content type. A type with no
        /// check here is rejected, not waved through.
        /// </summary>
        private static bool MatchesSignature(string contentType, MemoryStream content)
        {
            ReadOnlySpan<byte> head = content.GetBuffer().AsSpan(0, (int)content.Length);
            return contentType.ToLowerInvariant() switch
            {
                "application/pdf" => head.Length >= 5 && head[..5].SequenceEqual("%PDF-"u8),
                "image/png" => head.Length >= 8
                    && head[..8].SequenceEqual((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
                "image/jpeg" => head.Length >= 3 && head[0] == 0xFF && head[1] == 0xD8 && head[2] == 0xFF,
                AttachmentContentTypes.Doc => IsDoc(head),
                AttachmentContentTypes.Docx => IsDocx(content),
                _ => false,
            };
        }

        /// <summary>
        /// Word 97-2003: an OLE container, as old Excel files and installers
        /// are too, so it must also name Word's own stream (in UTF-16).
        /// </summary>
        private static bool IsDoc(ReadOnlySpan<byte> content) =>
            content.StartsWith((ReadOnlySpan<byte>)[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])
            && content.IndexOf(Encoding.Unicode.GetBytes("WordDocument")) >= 0;

        /// <summary>
        /// Word since 2007: a zip, so it must also hold the document part. Only
        /// the zip's directory is read; nothing is unpacked.
        /// </summary>
        private static bool IsDocx(MemoryStream content)
        {
            try
            {
                content.Position = 0;
                using var zip = new ZipArchive(content, ZipArchiveMode.Read, leaveOpen: true);
                return zip.GetEntry("[Content_Types].xml") is not null && zip.GetEntry("word/document.xml") is not null;
            }
            catch (InvalidDataException)
            {
                return false;
            }
        }

        /// <summary>
        /// Object key = owner prefix + attachment id + original extension (if
        /// it's a plain one). The filename itself never ends up in the key.
        /// </summary>
        private static string BuildStorageKey(string ownerSubject, Guid id, string fileName)
        {
            string owner = UnsafeKeyCharacters().Replace(ownerSubject, "-");
            string extension = Path.GetExtension(fileName).ToLowerInvariant();
            if (!SafeExtension().IsMatch(extension))
            {
                extension = string.Empty;
            }

            return $"{owner}/{id}{extension}";
        }

        private static string TrimFileName(string fileName)
        {
            // Drop any path that came with the filename and fit it to the
            // column.
            string name = Path.GetFileName(fileName);
            return name.Length <= 255 ? name : name[^255..];
        }

        [GeneratedRegex("[^A-Za-z0-9@._-]")]
        private static partial Regex UnsafeKeyCharacters();

        [GeneratedRegex(@"^\.[a-z0-9]{1,10}$")]
        private static partial Regex SafeExtension();
    }
}
