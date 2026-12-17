namespace Myss.Api.BusPassV2
{
    using System;
    using System.Collections.Generic;
    using System.IO;
    using System.Linq;
    using System.Text.Json;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.AspNetCore.Http;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using Myss.Common.Attachments;
    using Myss.Common.BusPass;
    using Myss.Common.BusPassV2;
    using Myss.Common.Storage;
    using Myss.Data.Attachments;
    using Myss.FormSpec;

    /// <summary>
    /// What a Bus Pass V2 request may carry as supporting documents (MYSS-390).
    /// </summary>
    public static class BusPassV2DocumentRules
    {
        /// <summary>The field the document failures are reported against.</summary>
        public const string Field = "supportingDocuments";

        /// <summary>The most files one request may carry.</summary>
        public const int MaxFiles = 10;

        /// <summary>
        /// The most the files may weigh together. The ICM middleware takes them
        /// base64-encoded, a third larger, in one body that Kestrel refuses past
        /// 30,000,000 bytes: 20 MiB is the round number that fits.
        /// </summary>
        public const long MaxTotalBytes = 20 * 1024 * 1024;

        /// <summary>Documents came with a request that does not ask for any.</summary>
        public const string NotAccepted = "BUSPASS.DOCUMENTS.NOT_ACCEPTED";

        /// <summary>More than <see cref="MaxFiles"/> files.</summary>
        public const string TooMany = "BUSPASS.DOCUMENTS.TOO_MANY";

        /// <summary>The files weigh more than <see cref="MaxTotalBytes"/> together.</summary>
        public const string TotalTooLarge = "BUSPASS.DOCUMENTS.TOTAL_TOO_LARGE";

        // By extension, not by what the browser declares: it declares nothing for a
        // Word file on a device without Word. The content is checked against it.
        private static readonly Dictionary<string, string> ContentTypes = new(StringComparer.OrdinalIgnoreCase)
        {
            [".pdf"] = "application/pdf",
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".doc"] = AttachmentContentTypes.Doc,
            [".docx"] = AttachmentContentTypes.Docx,
        };

        /// <summary>Gets the content types a document may have.</summary>
        public static IReadOnlyList<string> AllowedContentTypes { get; } = [.. ContentTypes.Values.Distinct()];

        /// <summary>The content type a file name's extension stands for.</summary>
        /// <param name="fileName">The file name.</param>
        /// <returns>The type, or one that is not accepted for any other extension.</returns>
        public static string ContentTypeOf(string fileName) =>
            ContentTypes.GetValueOrDefault(Path.GetExtension(fileName), "application/octet-stream");

        /// <summary>Checks the files as a set, before any of them is read.</summary>
        /// <param name="answers">The submitted answers.</param>
        /// <param name="files">The files.</param>
        /// <returns>The failure, or null when the set is acceptable.</returns>
        public static ValidationErrorModel? Check(JsonElement answers, IReadOnlyList<IFormFile> files)
        {
            if (files.Count == 0)
            {
                return null;
            }

            // Only a new applicant over 65 is asked for documents.
            if (!BusPassV2Answers.TryGetRequestType(answers, out BusPassRequestType requestType)
                || requestType != BusPassRequestType.NewApplication
                || BusPassV2Answers.GetString(answers, BusPassV2Answers.EligibilityCategory) != "over65")
            {
                return Error(NotAccepted, "Supporting documents are not accepted for this type of request");
            }

            if (files.Count > MaxFiles)
            {
                return Error(TooMany, $"Attach no more than {MaxFiles} documents");
            }

            return files.Sum(file => file.Length) > MaxTotalBytes
                ? Error(TotalTooLarge, "The documents are too large together. The limit is 20 MB in total")
                : null;
        }

        /// <summary>A failure on the documents.</summary>
        /// <param name="keyword">The stable keyword.</param>
        /// <param name="message">What to tell the applicant.</param>
        /// <returns>The failure.</returns>
        public static ValidationErrorModel Error(string keyword, string message) =>
            new() { Field = Field, Keyword = keyword, Message = message };
    }

    /// <summary>The documents stored for a request, or why one was refused.</summary>
    /// <param name="Stored">The stored documents, in the order they were attached.</param>
    /// <param name="Error">The refusal. Nothing is kept when there is one.</param>
    public sealed record BusPassV2DocumentsResult(
        IReadOnlyList<AttachmentResponseModel> Stored,
        ValidationErrorModel? Error = null);

    /// <summary>Keeps the supporting documents of Bus Pass V2 requests.</summary>
    public interface IBusPassV2DocumentStore
    {
        /// <summary>
        /// Scans and stores the files, all or none. They belong to no submission
        /// until <see cref="LinkAsync"/>.
        /// </summary>
        /// <param name="files">The files.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The stored documents, or the first refusal.</returns>
        /// <exception cref="VirusScanUnavailableException">No scan verdict could be obtained; nothing is kept.</exception>
        Task<BusPassV2DocumentsResult> StoreAsync(IReadOnlyList<IFormFile> files, CancellationToken cancellationToken);

        /// <summary>Records the submission the documents belong to.</summary>
        /// <param name="documents">The stored documents.</param>
        /// <param name="submissionId">The submission.</param>
        /// <returns>A task.</returns>
        Task LinkAsync(IReadOnlyList<AttachmentResponseModel> documents, Guid submissionId);

        /// <summary>Removes documents whose request was not stored. Never throws.</summary>
        /// <param name="documents">The stored documents.</param>
        /// <returns>A task.</returns>
        Task DiscardAsync(IReadOnlyList<AttachmentResponseModel> documents);
    }

    /// <summary>
    /// <see cref="IBusPassV2DocumentStore"/> over the shared upload pipeline, so a
    /// bus pass document meets the same size limit and virus scan as any upload.
    /// </summary>
    public class BusPassV2DocumentStore : IBusPassV2DocumentStore
    {
        private readonly ILogger<BusPassV2DocumentStore> _logger;
        private readonly IAttachmentPipeline _pipeline;
        private readonly AttachmentsDbContext _dbContext;
        private readonly IFileStorageProvider _storage;

        /// <summary>
        /// Initializes a new instance of the <see cref="BusPassV2DocumentStore"/> class.
        /// </summary>
        /// <param name="logger">Injected logger.</param>
        /// <param name="pipeline">Injected upload pipeline.</param>
        /// <param name="dbContext">Injected attachments db context.</param>
        /// <param name="storage">Injected file storage provider.</param>
        public BusPassV2DocumentStore(
            ILogger<BusPassV2DocumentStore> logger,
            IAttachmentPipeline pipeline,
            AttachmentsDbContext dbContext,
            IFileStorageProvider storage)
        {
            _logger = logger;
            _pipeline = pipeline;
            _dbContext = dbContext;
            _storage = storage;
        }

        /// <inheritdoc/>
        public async Task<BusPassV2DocumentsResult> StoreAsync(
            IReadOnlyList<IFormFile> files,
            CancellationToken cancellationToken)
        {
            // The form is anonymous, so the files get an owner of their own. No
            // sign-in has a subject with this prefix, so no citizen route serves them.
            string owner = $"bus-pass-v2/{Guid.NewGuid()}";
            var stored = new List<AttachmentResponseModel>();
            try
            {
                foreach (IFormFile file in files)
                {
                    await using Stream content = file.OpenReadStream();
                    AttachmentUploadResult result = await _pipeline.UploadAsync(
                        new AttachmentUploadRequest
                        {
                            FileName = file.FileName,
                            ContentType = BusPassV2DocumentRules.ContentTypeOf(file.FileName),
                            SizeBytes = file.Length,
                            OwnerSubject = owner,
                            AllowedContentTypes = BusPassV2DocumentRules.AllowedContentTypes,
                        },
                        content,
                        cancellationToken);

                    if (result.Rejection is AttachmentRejectionReason reason)
                    {
                        await DiscardAsync(stored);
                        return new BusPassV2DocumentsResult(
                            [],
                            BusPassV2DocumentRules.Error(
                                reason.ToKeyword(),
                                $"{Path.GetFileName(file.FileName)}: {Explain(reason)}"));
                    }

                    stored.Add(result.Attachment!);
                }
            }
            catch
            {
                await DiscardAsync(stored);
                throw;
            }

            return new BusPassV2DocumentsResult(stored);
        }

        /// <inheritdoc/>
        public async Task LinkAsync(IReadOnlyList<AttachmentResponseModel> documents, Guid submissionId)
        {
            foreach (Attachment row in await RowsAsync(documents))
            {
                row.SubmissionId = submissionId;
            }

            await _dbContext.SaveChangesAsync(CancellationToken.None);
        }

        /// <inheritdoc/>
        public async Task DiscardAsync(IReadOnlyList<AttachmentResponseModel> documents)
        {
            if (documents.Count == 0)
            {
                return;
            }

            try
            {
                foreach (Attachment row in await RowsAsync(documents))
                {
                    await _storage.DeleteAsync(row.StorageKey, CancellationToken.None);
                    _dbContext.Attachments.Remove(row);
                    await _dbContext.SaveChangesAsync(CancellationToken.None);
                }
            }
            catch (Exception ex)
            {
                // The applicant is told why the request was refused, not this.
                _logger.LogError(
                    ex,
                    "Could not remove the documents of a bus pass V2 request that was not stored: {AttachmentIds}",
                    documents.Select(document => document.Id));
            }
        }

        private static string Explain(AttachmentRejectionReason reason) => reason switch
        {
            AttachmentRejectionReason.Empty => "the file is empty",
            AttachmentRejectionReason.TooLarge => "the file is too large. The limit is 5 MB",
            AttachmentRejectionReason.Infected => "the file failed the virus scan",
            _ => "only PDF, PNG, JPEG and Word (DOC or DOCX) files are accepted",
        };

        private Task<List<Attachment>> RowsAsync(IReadOnlyList<AttachmentResponseModel> documents)
        {
            List<Guid> ids = [.. documents.Select(document => document.Id)];
            return _dbContext.Attachments.Where(row => ids.Contains(row.Id)).ToListAsync(CancellationToken.None);
        }
    }
}
