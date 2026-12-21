namespace Icm.Api.Repositories
{
    using System.Collections.Generic;
    using System.Net;
    using System.Net.Http;
    using System.Threading;
    using System.Threading.Tasks;
    using Icm.Api.Contracts;
    using Icm.Api.Models;
    using Refit;

    /// <summary><see cref="ICaseRepository"/> over ICM's Siebel REST API.</summary>
    /// <remarks>
    /// Thin by design, like <see cref="ContactRepository"/>: call, check the status, map.
    /// The ICM user every call acts as is fixed for the lifetime of the repository, for
    /// the reason <see cref="ServiceRequestRepository"/> gives.
    /// </remarks>
    public class CaseRepository : ICaseRepository
    {
        private readonly ICaseApi _api;
        private readonly string? _trustedUserName;

        /// <summary>Initializes a new instance of the <see cref="CaseRepository"/> class.</summary>
        /// <param name="httpClient">
        /// The client to send on. Its <see cref="HttpClient.BaseAddress"/> must be the ICM
        /// base URL including the version prefix, e.g.
        /// <c>https://icmsit1.api.gov.bc.ca/gov/v1.0</c>.
        /// </param>
        /// <param name="trustedUserName">
        /// The ICM user every call through this repository acts as, sent as
        /// <c>X-ICM-TrustedUserName</c>. Null sends no header.
        /// </param>
        public CaseRepository(HttpClient httpClient, string? trustedUserName = null)
            : this(RestService.For<ICaseApi>(httpClient, IcmRefitSettings.Create()), trustedUserName)
        {
        }

        /// <summary>
        /// Initializes a new instance of the <see cref="CaseRepository"/> class over a
        /// specific transport. For tests.
        /// </summary>
        /// <param name="api">The transport.</param>
        /// <param name="trustedUserName">The ICM user calls act as.</param>
        internal CaseRepository(ICaseApi api, string? trustedUserName = null)
        {
            _api = api;
            _trustedUserName = trustedUserName;
        }

        /// <inheritdoc/>
        /// <remarks>
        /// One request, never a second page. MEASURED on SIT1 on 2026-12-17, ICM ignores
        /// <c>StartRowNum</c> on a hierarchical read — every "next page" repeats the first
        /// rows, without their nested case — so following <c>lastpage</c> would return
        /// duplicates. A page of <see cref="CaseMapper.PageSize"/> rows covers any real
        /// person or household; if ICM says there is more, that is reported as a failure
        /// rather than returned as a silently partial answer.
        /// </remarks>
        public async Task<IReadOnlyList<CaseContact>> SearchAsync(
            string bearerToken,
            CaseContactQuery query,
            CancellationToken cancellationToken = default)
        {
            // Built before the call so a refused query never reaches the network.
            SiebelHierarchyQuery siebelQuery = CaseMapper.ToSiebel(query);

            using IApiResponse<SiebelCaseContactListResponse> response = await _api
                .SearchAsync(bearerToken, _trustedUserName, siebelQuery, cancellationToken)
                .ConfigureAwait(false);

            // The 404 is the one ICM uses for no match (MEASURED on SIT1 2026-12-17:
            // {"ERROR":"There is no data for the requested resource"}); the 204 is documented.
            if (response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.NotFound)
            {
                return [];
            }

            await response.EnsureSuccessStatusCodeAsync().ConfigureAwait(false);

            if (response.Content is not { Items: not null } body)
            {
                throw new IcmResponseException(
                    "ICM answered the case contact search with success but returned no rows.");
            }

            if (!body.IsLastPage)
            {
                throw new IcmResponseException(
                    $"ICM has more than {CaseMapper.PageSize} case contact rows for this search, and a "
                    + "hierarchical read cannot be paged. Narrow the search.");
            }

            return CaseMapper.ToModel(body);
        }
    }
}
