namespace Myss.AdminApi.BusPassV2
{
    using System;
    using System.Threading;
    using System.Threading.Tasks;
    using Asp.Versioning;
    using Microsoft.AspNetCore.Authorization;
    using Microsoft.AspNetCore.Http;
    using Microsoft.AspNetCore.Mvc;
    using Microsoft.AspNetCore.Routing;
    using Myss.AdminApi.Configuration;

    /// <summary>
    /// The Bus Pass V2 request PDF, for staff: a signed-in worker with an IDIR
    /// identity (WorkerWithIdir), as for V1's PDF.
    /// </summary>
    [ApiVersion("1.0")]
    [Route("v{version:apiVersion}/bus-pass/v2")]
    [ApiController]
    [Authorize(Policy = MyssPolicies.WorkerWithIdir)]
    public class BusPassV2SubmissionsController : ControllerBase
    {
        private readonly IBusPassV2PdfService _pdfService;

        /// <summary>
        /// Initializes a new instance of the <see cref="BusPassV2SubmissionsController"/> class.
        /// </summary>
        /// <param name="pdfService">Injected Bus Pass V2 PDF service.</param>
        public BusPassV2SubmissionsController(IBusPassV2PdfService pdfService)
        {
            _pdfService = pdfService;
        }

        /// <summary>Generates the Bus Pass V2 request PDF for a stored V2 submission.</summary>
        /// <param name="id">The submission identifier.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpGet("submissions/{id:guid}/pdf")]
        [EndpointName("GetBusPassV2SubmissionPdf")]
        [Produces("application/pdf")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status403Forbidden)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetSubmissionPdf(Guid id, CancellationToken cancellationToken)
        {
            byte[]? pdf = await _pdfService.GetPdfAsync(id, cancellationToken);
            return pdf is null ? NotFound() : File(pdf, "application/pdf", $"bus-pass-v2-{id:N}.pdf");
        }
    }
}
