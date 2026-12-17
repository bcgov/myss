namespace Myss.Api.BusPassV2
{
    using System.Collections.Generic;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.AspNetCore.Http;
    using Myss.Api.Models;

    /// <summary>
    /// The Bus Pass V2 submission flow: validate, store, hand to ICM through the
    /// middleware, record what came back.
    /// </summary>
    public interface IBusPassV2SubmissionService
    {
        /// <summary>Submits a Bus Pass V2 request.</summary>
        /// <param name="request">The submission payload.</param>
        /// <param name="documents">
        /// The supporting documents, empty for none. They are scanned and stored
        /// with the submission, and sent to ICM with the request.
        /// </param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>
        /// The stored submission with ICM's answer, or the validation failures that
        /// stopped it being stored. A failed hand-off is reported in the outcome.
        /// </returns>
        /// <exception cref="Myss.Common.Attachments.VirusScanUnavailableException">
        /// The documents could not be scanned; nothing was stored or sent.
        /// </exception>
        Task<BusPassSubmissionResultModel> SubmitAsync(
            FormSubmissionRequestModel request,
            IReadOnlyList<IFormFile> documents,
            CancellationToken cancellationToken);
    }
}
