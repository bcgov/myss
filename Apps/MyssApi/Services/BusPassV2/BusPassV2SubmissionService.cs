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
    using Microsoft.Extensions.Logging;
    using Myss.Api.Data;
    using Myss.Api.Models;
    using Myss.Api.Providers;
    using Myss.Api.Services;
    using Myss.Common.Attachments;
    using Myss.Common.BusPassV2;
    using Myss.Data;
    using Myss.Data.Platform;
    using Myss.FormSpec;

    /// <summary>
    /// Bus Pass V2 submissions: validate and store through the forms module, then
    /// dispatch to ICM through the middleware and record what happened.
    /// </summary>
    /// <remarks>
    /// Copied from V1's <c>BusPassSubmissionService</c> (ADR-0012), whose remarks
    /// explain the order: the submission and a started event are written before the
    /// non-idempotent call to ICM, the log is append-only, and once stored the
    /// dispatch ignores the request's cancellation. Keep those properties when this
    /// copy changes. Supporting documents (MYSS-390) are scanned and stored before
    /// the submission, so one that is refused leaves nothing behind, and linked to it
    /// before the call to ICM.
    /// </remarks>
    public class BusPassV2SubmissionService : IBusPassV2SubmissionService
    {
        private const int ErrorMessageMaxLength = 1024;

        private readonly ILogger<BusPassV2SubmissionService> _logger;
        private readonly FormsDbContext _dbContext;
        private readonly IFormsService _formsService;
        private readonly IBusPassSubmissionProvider _submissionProvider;
        private readonly IBusPassV2DocumentStore _documentStore;
        private readonly ICorrelationIdAccessor _correlationIdAccessor;
        private readonly TimeProvider _timeProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="BusPassV2SubmissionService"/> class.
        /// </summary>
        /// <param name="logger">Injected Logger Provider.</param>
        /// <param name="dbContext">Injected forms db context.</param>
        /// <param name="formsService">Injected forms service, for validation and storage.</param>
        /// <param name="submissionProvider">Injected boundary to the ICM middleware.</param>
        /// <param name="documentStore">Injected store for supporting documents.</param>
        /// <param name="correlationIdAccessor">Injected correlation id accessor, to stamp the log.</param>
        /// <param name="timeProvider">Injected clock.</param>
        public BusPassV2SubmissionService(
            ILogger<BusPassV2SubmissionService> logger,
            FormsDbContext dbContext,
            IFormsService formsService,
            IBusPassSubmissionProvider submissionProvider,
            IBusPassV2DocumentStore documentStore,
            ICorrelationIdAccessor correlationIdAccessor,
            TimeProvider timeProvider)
        {
            _logger = logger;
            _dbContext = dbContext;
            _formsService = formsService;
            _submissionProvider = submissionProvider;
            _documentStore = documentStore;
            _correlationIdAccessor = correlationIdAccessor;
            _timeProvider = timeProvider;
        }

        /// <inheritdoc/>
        public async Task<BusPassSubmissionResultModel> SubmitAsync(
            FormSubmissionRequestModel request,
            IReadOnlyList<IFormFile> documents,
            CancellationToken cancellationToken)
        {
            DateOnly today = DateOnly.FromDateTime(_timeProvider.GetUtcNow().UtcDateTime);

            ValidationErrorModel? documentsError = BusPassV2DocumentRules.Check(request.Answers, documents);
            IReadOnlyList<ValidationErrorModel> Rules(JsonElement answers) =>
                documentsError is null
                    ? BusPassV2Rules.Validate(answers, today)
                    : [.. BusPassV2Rules.Validate(answers, today), documentsError];

            // Answers these rules refuse are refused below without scanning anything.
            IReadOnlyList<AttachmentResponseModel> attachments = [];
            if (documents.Count > 0 && Rules(request.Answers).Count == 0)
            {
                BusPassV2DocumentsResult result = await _documentStore.StoreAsync(documents, cancellationToken);
                if (result.Error is not null)
                {
                    return BusPassSubmissionResultModel.Refused([result.Error]);
                }

                attachments = result.Stored;
            }

            FormSubmissionResultModel stored;
            try
            {
                stored = await _formsService.SubmitAsync(BusPassV2Form.FormSpecId, request, Rules, cancellationToken);
            }
            catch
            {
                await _documentStore.DiscardAsync(attachments);
                throw;
            }

            if (!stored.IsValid)
            {
                await _documentStore.DiscardAsync(attachments);
                return BusPassSubmissionResultModel.Refused(stored.Errors);
            }

            FormSubmissionResponseModel submission = stored.Submission!;
            BusPassApplicationModel application = BusPassV2ApplicationMapper.Build(submission.Id, submission.Answers);
            if (attachments.Count > 0)
            {
                await LinkAsync(attachments, submission.Id);
                application.Attachments = await ToAttachmentsAsync(documents, attachments);
            }

            Guid attemptId = Guid.NewGuid();
            string? requestId = _correlationIdAccessor.CorrelationId;
            await AppendAsync(
                submission.Id,
                attemptId,
                requestId,
                BusPassDispatchEventType.Started,
                cancellationToken: CancellationToken.None);

            BusPassSubmissionOutcomeModel outcome;
            try
            {
                outcome = await _submissionProvider.SubmitAsync(application, CancellationToken.None);
            }
            catch (IcmApiUnavailableException ex)
            {
                await AppendAsync(
                    submission.Id,
                    attemptId,
                    requestId,
                    BusPassDispatchEventType.Failed,
                    errorCode: ex.Keyword,
                    errorMessage: ex.Message,
                    cancellationToken: CancellationToken.None);

                _logger.LogError(
                    ex,
                    "Bus pass V2 submission {SubmissionId} could not be delivered to the ICM middleware (attempt {AttemptId}, {Keyword}, may have reached ICM: {MayHaveReachedIcm})",
                    submission.Id,
                    attemptId,
                    ex.Keyword ?? "no keyword",
                    ex.MayHaveReachedIcm);

                BusPassSubmissionResponseModel failed = ToResponse(
                    submission, BusPassSubmissionOutcome.Failed, null, ex.Keyword, BusPassErrorKeywords.IcmUnavailable);
                failed.MayHaveReachedIcm = ex.MayHaveReachedIcm;
                return BusPassSubmissionResultModel.Completed(failed);
            }

            BusPassDispatchEventType closing = outcome.IsAccepted
                ? BusPassDispatchEventType.Accepted
                : BusPassDispatchEventType.Rejected;
            await AppendAsync(
                submission.Id,
                attemptId,
                requestId,
                closing,
                outcome.ApplicationNumber,
                outcome.ErrorCode,
                outcome.ErrorMessage,
                CancellationToken.None);

            // Ids and codes only; the answers and ICM's free text stay out of the log.
            _logger.LogInformation(
                "Bus pass V2 submission {SubmissionId} dispatched with {DocumentCount} document(s): {Outcome}, reference {ReferenceNumber}, error code {ErrorCode}",
                submission.Id,
                attachments.Count,
                closing,
                outcome.ApplicationNumber ?? "-",
                outcome.ErrorCode ?? "-");

            return outcome.IsAccepted
                ? BusPassSubmissionResultModel.Completed(
                    ToResponse(submission, BusPassSubmissionOutcome.Accepted, outcome.ApplicationNumber, null, null))
                : BusPassSubmissionResultModel.Completed(
                    ToResponse(submission, BusPassSubmissionOutcome.Rejected, outcome.ApplicationNumber, outcome.ErrorCode, BusPassErrorKeywords.Rejected));
        }

        /// <summary>
        /// The documents as the middleware takes them. ICM is given one name per
        /// file: a phone can call every photo "image.jpg".
        /// </summary>
        private static async Task<IReadOnlyList<BusPassAttachmentModel>> ToAttachmentsAsync(
            IReadOnlyList<IFormFile> documents,
            IReadOnlyList<AttachmentResponseModel> stored)
        {
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var attachments = new List<BusPassAttachmentModel>();
            foreach ((IFormFile file, AttachmentResponseModel attachment) in documents.Zip(stored))
            {
                string name = attachment.FileName;
                for (int copy = 2; !names.Add(name); copy++)
                {
                    name = $"{Path.GetFileNameWithoutExtension(attachment.FileName)} ({copy}){Path.GetExtension(attachment.FileName)}";
                }

                using var content = new MemoryStream();
                await file.CopyToAsync(content, CancellationToken.None);
                attachments.Add(new BusPassAttachmentModel { FileName = name, Content = content.ToArray() });
            }

            return attachments;
        }

        private static BusPassSubmissionResponseModel ToResponse(
            FormSubmissionResponseModel submission,
            BusPassSubmissionOutcome outcome,
            string? referenceNumber,
            string? errorCode,
            string? keyword) =>
            new()
            {
                SubmissionId = submission.Id,
                FormSpecId = submission.FormSpecId,
                FormSpecVersion = submission.FormSpecVersion,
                ReferenceNumber = referenceNumber,
                Outcome = outcome,
                Keyword = keyword,
                ErrorCode = errorCode,
            };

        private static string? Truncate(string? text) =>
            text is null || text.Length <= ErrorMessageMaxLength ? text : text[..ErrorMessageMaxLength];

        /// <summary>
        /// Records which submission the documents belong to. The submission is
        /// stored by now, so a failure here is logged and the request still goes
        /// to ICM, documents included.
        /// </summary>
        private async Task LinkAsync(IReadOnlyList<AttachmentResponseModel> attachments, Guid submissionId)
        {
            try
            {
                await _documentStore.LinkAsync(attachments, submissionId);
            }
            catch (Exception ex)
            {
                _logger.LogError(
                    ex,
                    "Could not link documents {AttachmentIds} to bus pass V2 submission {SubmissionId}",
                    attachments.Select(attachment => attachment.Id),
                    submissionId);
            }
        }

        private async Task AppendAsync(
            Guid submissionId,
            Guid attemptId,
            string? requestId,
            BusPassDispatchEventType type,
            string? referenceNumber = null,
            string? errorCode = null,
            string? errorMessage = null,
            CancellationToken cancellationToken = default)
        {
            _dbContext.BusPassDispatchEvents.Add(new BusPassDispatchEvent
            {
                Id = Guid.NewGuid(),
                SubmissionId = submissionId,
                AttemptId = attemptId,
                Type = type,
                OccurredAt = _timeProvider.GetUtcNow(),
                RequestId = requestId,
                ReferenceNumber = referenceNumber,
                ErrorCode = errorCode,
                ErrorMessage = Truncate(errorMessage),
            });
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
    }
}
