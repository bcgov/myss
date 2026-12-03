namespace Myss.Api.BusPassV2
{
    using System.Threading;
    using System.Threading.Tasks;
    using Myss.Api.Models;

    /// <summary>
    /// The Bus Pass V2 submission flow: validate, store, hand to ICM through the
    /// middleware, record what came back.
    /// </summary>
    public interface IBusPassV2SubmissionService
    {
        /// <summary>Submits a Bus Pass V2 request.</summary>
        /// <param name="request">The submission payload.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>
        /// The stored submission with ICM's answer, or the validation failures that
        /// stopped it being stored. A failed hand-off is reported in the outcome.
        /// </returns>
        Task<BusPassSubmissionResultModel> SubmitAsync(
            FormSubmissionRequestModel request,
            CancellationToken cancellationToken);
    }
}
