namespace Myss.Api.BusPassV2
{
    using System;
    using System.Collections.Generic;
    using System.Text.Json;
    using System.Threading;
    using System.Threading.Tasks;
    using Asp.Versioning;
    using Microsoft.AspNetCore.Authorization;
    using Microsoft.AspNetCore.Http;
    using Microsoft.AspNetCore.Mvc;
    using Microsoft.AspNetCore.RateLimiting;
    using Microsoft.AspNetCore.Routing;
    using Microsoft.Extensions.Logging;
    using Microsoft.FeatureManagement.Mvc;
    using Myss.Api.Configuration;
    using Myss.Api.Models;
    using Myss.Common.Attachments;
    using Myss.Common.Models;
    using Myss.FormSpec;

    /// <summary>
    /// Bus Pass V2 submission endpoint (ADR-0012): public like V1's, and absent (404)
    /// unless both the <c>BusPass</c> and <c>BusPassV2</c> flags are on. Copied from V1's <c>BusPassController</c>;
    /// V2's API changes are made here.
    /// </summary>
    [ApiVersion("1.0")]
    [Route("v{version:apiVersion}/bus-pass/v2")]
    [ApiController]
    [FeatureGate(FeatureFlags.BusPass, FeatureFlags.BusPassV2)]
    public class BusPassV2Controller : Controller
    {
        /// <summary>The documents' limit, plus room for the answers and the multipart framing.</summary>
        private const long DocumentsRequestCeiling = BusPassV2DocumentRules.MaxTotalBytes + (1024 * 1024);

        private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

        private readonly ILogger<BusPassV2Controller> _logger;
        private readonly IBusPassV2SubmissionService _submissionService;

        /// <summary>
        /// Initializes a new instance of the <see cref="BusPassV2Controller"/> class.
        /// </summary>
        /// <param name="logger">Injected logger.</param>
        /// <param name="submissionService">Injected Bus Pass V2 submission service.</param>
        public BusPassV2Controller(ILogger<BusPassV2Controller> logger, IBusPassV2SubmissionService submissionService)
        {
            _logger = logger;
            _submissionService = submissionService;
        }

        /// <summary>
        /// Validates and stores a Bus Pass V2 submission, then hands it to ICM through
        /// the middleware. 200 with the outcome; 422 when validation refused it and
        /// nothing was stored; 503 when it was stored but not delivered, with the
        /// submission id and <c>mayHaveReachedIcm</c>; 429 when one address submits
        /// too often.
        /// </summary>
        /// <param name="request">The submission payload: the spec version rendered and the answers.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpPost("submissions")]
        [AllowAnonymous]
        [EnableRateLimiting(BusPassRateLimit.PolicyName)]
        [Produces("application/json")]
        [EndpointName("SubmitBusPassV2")]
        [ProducesResponseType(typeof(BaseResponseModel<BusPassSubmissionResponseModel>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(BaseResponseModel<IReadOnlyList<ValidationErrorModel>>), StatusCodes.Status422UnprocessableEntity)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
        public async Task<ActionResult<BaseResponseModel<BusPassSubmissionResponseModel>>> Submit(
            [FromBody] FormSubmissionRequestModel request,
            CancellationToken cancellationToken)
        {
            return Respond(await _submissionService.SubmitAsync(request, [], cancellationToken));
        }

        /// <summary>
        /// The same submission with supporting documents (MYSS-390), as
        /// multipart/form-data: <c>submission</c> is the JSON body the route without
        /// documents takes, and each <c>documents</c> part is a file. It answers as
        /// that route does; a refused document is a 422 on <c>supportingDocuments</c>.
        /// 503 with <c>DOC.SCAN.UNAVAILABLE</c> means the virus scanner is down and
        /// nothing was stored or sent. Absent (404) while the <c>Attachments</c> flag
        /// is off, since it needs the scanner and the object store.
        /// </summary>
        /// <param name="submission">The submission payload, as JSON.</param>
        /// <param name="documents">The files.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpPost("submissions/with-documents")]
        [AllowAnonymous]
        [FeatureGate(FeatureFlags.Attachments)]
        [EnableRateLimiting(BusPassRateLimit.PolicyName)]
        [RequestSizeLimit(DocumentsRequestCeiling)]
        [RequestFormLimits(MultipartBodyLengthLimit = DocumentsRequestCeiling)]
        [Consumes("multipart/form-data")]
        [Produces("application/json")]
        [EndpointName("SubmitBusPassV2WithDocuments")]
        [ProducesResponseType(typeof(BaseResponseModel<BusPassSubmissionResponseModel>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(BaseResponseModel<IReadOnlyList<ValidationErrorModel>>), StatusCodes.Status422UnprocessableEntity)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
        public async Task<ActionResult<BaseResponseModel<BusPassSubmissionResponseModel>>> SubmitWithDocuments(
            [FromForm] string submission,
            [FromForm] List<IFormFile> documents,
            CancellationToken cancellationToken)
        {
            FormSubmissionRequestModel? request = null;
            try
            {
                request = JsonSerializer.Deserialize<FormSubmissionRequestModel>(submission, JsonOptions);
            }
            catch (JsonException)
            {
                // Answered below; the exception could quote an answer.
            }

            if (request is null || request.Answers.ValueKind != JsonValueKind.Object)
            {
                return Problem(
                    statusCode: StatusCodes.Status400BadRequest,
                    title: "The request could not be read.",
                    detail: "Send the submission as JSON in the multipart/form-data field 'submission'.");
            }

            try
            {
                return Respond(await _submissionService.SubmitAsync(request, documents ?? [], cancellationToken));
            }
            catch (VirusScanUnavailableException ex)
            {
                _logger.LogError(ex, "Bus pass V2 submission refused: no virus-scan verdict available for its documents");
                ObjectResult problem = Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "The request was not submitted.",
                    detail: "The virus scanner is unavailable, so the documents could not be checked. Try again later.");
                var details = (ProblemDetails)problem.Value!;
                details.Extensions["keyword"] = AttachmentErrorKeywords.ScanUnavailable;
                details.Extensions["mayHaveReachedIcm"] = false;
                return problem;
            }
        }

        private ActionResult<BaseResponseModel<BusPassSubmissionResponseModel>> Respond(BusPassSubmissionResultModel result)
        {
            if (!result.IsValid)
            {
                return UnprocessableEntity(
                    new BaseResponseModel<IReadOnlyList<ValidationErrorModel>>
                    {
                        Payload = result.Errors,
                        DatetimeRequested = DateTime.Now,
                    });
            }

            BusPassSubmissionResponseModel response = result.Response!;
            if (response.Outcome == BusPassSubmissionOutcome.Failed)
            {
                bool mayHaveReachedIcm = response.MayHaveReachedIcm ?? true;
                ObjectResult problem = Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "The request was saved but could not be sent to the ministry.",
                    detail: mayHaveReachedIcm
                        ? "The ministry may already have it. Do not submit it again; quote the submission id if you contact the ministry."
                        : "Try again later. Quote the submission id if you contact the ministry.");
                var details = (ProblemDetails)problem.Value!;
                details.Extensions["keyword"] = response.Keyword;
                details.Extensions["errorCode"] = response.ErrorCode;
                details.Extensions["submissionId"] = response.SubmissionId;
                details.Extensions["mayHaveReachedIcm"] = mayHaveReachedIcm;
                return problem;
            }

            return new BaseResponseModel<BusPassSubmissionResponseModel>
            {
                Payload = response,
                DatetimeRequested = DateTime.Now,
            };
        }
    }
}
