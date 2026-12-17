namespace Myss.AdminApi.Intake
{
    using System;
    using System.Threading;
    using System.Threading.Tasks;
    using Asp.Versioning;
    using Microsoft.AspNetCore.Authorization;
    using Microsoft.AspNetCore.Http;
    using Microsoft.AspNetCore.Mvc;
    using Microsoft.AspNetCore.Routing;
    using Microsoft.Extensions.Logging;
    using Myss.AdminApi.Configuration;
    using Myss.Common.Attachments;
    using Myss.Common.Models;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;

    /// <summary>
    /// The ID documents panel of a worker override application: an Applicant
    /// Override worker or an administrator uploads the applicant's (and partner's) scanned primary
    /// and secondary ID, during or after the application, for an applicant
    /// with no BCeID who cannot upload their own. Uploads go through the same
    /// pipeline as a citizen's (type and size rules, magic bytes, ClamAV scan)
    /// and are owned by the applicant. Every upload, replacement and download
    /// is audited.
    /// </summary>
    [ApiVersion("1.0")]
    [Route("v{version:apiVersion}/intake/worker-override/applications/{id:guid}/id-documents")]
    [ApiController]
    [Authorize(Policy = MyssPolicies.IdDocumentReaderWithIdir)]
    public class IdDocumentsController : ControllerBase
    {
        // The same transport cap as MyssApi's upload, matching clamd's
        // StreamMaxLength (100M); the configured Attachments:MaxSizeBytes is
        // the real limit and is checked by the pipeline.
        private const long TransportLimitBytes = 100L * 1024 * 1024;

        private readonly IIdDocumentsService _service;
        private readonly ILogger<IdDocumentsController> _logger;

        /// <summary>
        /// Initializes a new instance of the <see cref="IdDocumentsController"/> class.
        /// </summary>
        /// <param name="service">Injected ID documents service.</param>
        /// <param name="logger">Injected logger.</param>
        public IdDocumentsController(IIdDocumentsService service, ILogger<IdDocumentsController> logger)
        {
            _service = service;
            _logger = logger;
        }

        /// <summary>
        /// The panel: the current file in each slot, the ID types each slot
        /// takes, and whether the caller may upload.
        /// </summary>
        /// <param name="id">The worker override application.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpGet]
        [Produces("application/json")]
        [EndpointName("GetIdDocuments")]
        [ProducesResponseType(typeof(BaseResponseModel<IdDocumentsPanelModel>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<ActionResult<BaseResponseModel<IdDocumentsPanelModel>>> Get(Guid id, CancellationToken cancellationToken)
        {
            IdDocumentsPanelModel? panel = await _service.GetPanelAsync(id, cancellationToken);
            if (panel is null)
            {
                return NotFound();
            }

            return new BaseResponseModel<IdDocumentsPanelModel> { Payload = panel, DatetimeRequested = DateTime.Now };
        }

        /// <summary>
        /// Uploads a file into a slot (multipart/form-data: <c>person</c>,
        /// <c>slot</c>, <c>idType</c> and <c>file</c>). A file already in the
        /// slot is superseded, not deleted. 201 with the stored document; 422
        /// for an ID type the slot does not take or a refused file; 409 when the
        /// application was withdrawn or decided, or another upload took the slot first; 503 when no scan verdict could be had.
        /// </summary>
        /// <param name="id">The worker override application.</param>
        /// <param name="person">Whose ID: <c>Applicant</c> or <c>Partner</c>.</param>
        /// <param name="slot">The slot: <c>Primary</c> or <c>Secondary</c>.</param>
        /// <param name="idType">The ID type code (required).</param>
        /// <param name="file">The file.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpPost]
        [Authorize(Policy = MyssPolicies.IdDocumentUploaderWithIdir)]
        [Consumes("multipart/form-data")]
        [Produces("application/json")]
        [RequestSizeLimit(TransportLimitBytes)]
        [RequestFormLimits(MultipartBodyLengthLimit = TransportLimitBytes)]
        [EndpointName("UploadIdDocument")]
        [ProducesResponseType(typeof(BaseResponseModel<IdDocumentModel>), StatusCodes.Status201Created)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status413PayloadTooLarge)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status415UnsupportedMediaType)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status503ServiceUnavailable)]
        public async Task<ActionResult<BaseResponseModel<IdDocumentModel>>> Upload(
            Guid id,
            [FromForm] IdDocumentPerson person,
            [FromForm] IdDocumentSlot slot,
            [FromForm] string? idType,
            IFormFile? file,
            CancellationToken cancellationToken)
        {
            if (file is null)
            {
                return Keyworded(StatusCodes.Status400BadRequest, AttachmentErrorKeywords.FileMissing, "No file was sent.");
            }

            IdDocumentUploadResult result;
            try
            {
                await using var stream = file.OpenReadStream();
                result = await _service.UploadAsync(
                    id, person, slot, idType, file.FileName, file.ContentType, file.Length, stream, cancellationToken);
            }
            catch (VirusScanUnavailableException ex)
            {
                _logger.LogError(ex, "ID document refused: no virus-scan verdict available");
                return Keyworded(
                    StatusCodes.Status503ServiceUnavailable,
                    AttachmentErrorKeywords.ScanUnavailable,
                    "The virus scanner is unavailable; the file was not stored. Try again later.");
            }

            switch (result.Outcome)
            {
                case IdDocumentOutcome.Ok:
                    return StatusCode(
                        StatusCodes.Status201Created,
                        new BaseResponseModel<IdDocumentModel> { Payload = result.Document!, DatetimeRequested = DateTime.Now });
                case IdDocumentOutcome.NotFound:
                    return NotFound();
                case IdDocumentOutcome.InvalidIdType:
                    return Keyworded(StatusCodes.Status422UnprocessableEntity, IdDocumentKeywords.IdTypeInvalid, result.Detail!);
                case IdDocumentOutcome.NotEditable:
                    return Keyworded(
                        StatusCodes.Status409Conflict,
                        IntakeKeywords.NotEditable,
                        "This application was withdrawn or decided and no longer takes documents.");
                case IdDocumentOutcome.SlotConflict:
                    return Keyworded(
                        StatusCodes.Status409Conflict,
                        IdDocumentKeywords.SlotConflict,
                        "Another file was uploaded into this slot at the same moment. Reload to see it, then replace it if needed.");
                case IdDocumentOutcome.Rejected:
                    AttachmentRejectionReason reason = result.Rejection!.Value;
                    int status = reason switch
                    {
                        AttachmentRejectionReason.TooLarge => StatusCodes.Status413PayloadTooLarge,
                        AttachmentRejectionReason.TypeNotAllowed => StatusCodes.Status415UnsupportedMediaType,
                        _ => StatusCodes.Status422UnprocessableEntity,
                    };
                    return Keyworded(status, reason.ToKeyword(), result.Detail ?? "The file was not accepted.");
                default:
                    throw new InvalidOperationException($"Unmapped ID document outcome {result.Outcome}.");
            }
        }

        /// <summary>
        /// Downloads a current ID document, as an attachment (never rendered
        /// inline). Audited before the content is sent.
        /// </summary>
        /// <param name="id">The worker override application.</param>
        /// <param name="attachmentId">The document.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpGet("{attachmentId:guid}/content")]
        [EndpointName("DownloadIdDocument")]
        [ProducesResponseType(typeof(FileStreamResult), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Download(Guid id, Guid attachmentId, CancellationToken cancellationToken)
        {
            IdDocumentContent? document = await _service.OpenAsync(id, attachmentId, cancellationToken);
            if (document is null)
            {
                return NotFound();
            }

            Response.Headers["X-Content-Type-Options"] = "nosniff";
            return File(document.Content, document.ContentType, document.FileName);
        }

        private ObjectResult Keyworded(int status, string keyword, string detail)
        {
            ObjectResult problem = Problem(statusCode: status, detail: detail);
            ((ProblemDetails)problem.Value!).Extensions["keyword"] = keyword;
            return problem;
        }
    }

    /// <summary>Stable keywords for ID document refusals.</summary>
    public static class IdDocumentKeywords
    {
        /// <summary>The ID type is missing, or not one the slot takes.</summary>
        public const string IdTypeInvalid = "DOC.ID.TYPE_INVALID";

        /// <summary>Another upload into the same slot was released first.</summary>
        public const string SlotConflict = "DOC.ID.SLOT_CONFLICT";
    }
}
