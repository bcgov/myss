namespace Icm.Api
{
    using System.Threading;
    using System.Threading.Tasks;
    using Icm.Api.Contracts;
    using Refit;

    /// <summary>
    /// The ICM (Siebel) case API: <c>data/ICM Case Contact/HLS Case Contact</c>, read
    /// hierarchically so each person-to-case row carries its case (<c>HLS Case</c>) and the
    /// case's address (<c>ICM Case Address</c>). Described by
    /// <c>docs/integration/sit1/CaseContact_OpenApi.json</c> and its two child documents.
    /// </summary>
    /// <remarks>
    /// <para>
    /// <b>Internal</b>, and everything <see cref="IServiceRequestApi"/> says about why — the
    /// token and the trusted user name travelling per call, <see cref="IApiResponse{T}"/>
    /// because the status code is the only thing separating "found nothing" from a failure,
    /// the trailing slash — applies here unchanged.
    /// </para>
    /// <para>
    /// <b>Reads only.</b> The document declares a PUT, a POST and a DELETE on a person's
    /// membership of a case. None is declared here: MySS has no business writing them, and
    /// an operation that does not exist cannot be called by mistake.
    /// </para>
    /// <para>
    /// This replaces <c>data/Cases/Case</c>, which could find a case only from its key
    /// player and had neither the Streamlined Application nor the SD81 flag.
    /// </para>
    /// </remarks>
    [Headers("Accept: application/json")]
    internal interface ICaseApi
    {
        /// <summary>Searches case memberships, each with its case and address nested.</summary>
        /// <param name="bearerToken">The caller's access token.</param>
        /// <param name="trustedUserName">The ICM user the call acts as, or null to send no header.</param>
        /// <param name="query">The hierarchy, its search, the page size and the visibility mode.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns><c>200</c> with the rows, or <c>204</c>/<c>404</c> when nothing matched.</returns>
        [Get("/data/ICM Case Contact/HLS Case Contact/")]
        Task<IApiResponse<SiebelCaseContactListResponse>> SearchAsync(
            [Authorize("Bearer")] string bearerToken,
            [Header(IServiceRequestApi.TrustedUserNameHeader)] string? trustedUserName,
            [Query] SiebelHierarchyQuery query,
            CancellationToken cancellationToken = default);
    }
}
