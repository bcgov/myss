namespace Icm.Api.Repositories
{
    using System.Collections.Generic;
    using System.Threading;
    using System.Threading.Tasks;
    using Icm.Api.Models;

    /// <summary>Reads ICM cases through the people on them, given a token.</summary>
    /// <remarks>
    /// The data-access boundary for cases, on the same terms as
    /// <see cref="IContactRepository"/>: models in and out, nothing of Siebel's above it,
    /// the token a parameter because ICM applies the calling identity's visibility.
    /// <see cref="Services.ICaseService"/> is the layer that obtains the token; use that
    /// unless the caller already holds one of its own.
    /// </remarks>
    public interface ICaseRepository
    {
        /// <summary>
        /// Searches case memberships: a person's cases, or a case's people. Each row carries
        /// its <see cref="CaseContact.Case"/>, with the case's addresses.
        /// </summary>
        /// <param name="bearerToken">The caller's access token.</param>
        /// <param name="query">The search. A contact id or a case id must be set.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Every matching row, empty when nothing matched.</returns>
        /// <exception cref="System.ArgumentException">
        /// The query has neither a contact id nor a case id, or a criterion that is blank or
        /// not safe to search with. Thrown before anything is sent.
        /// </exception>
        /// <exception cref="Refit.ApiException">ICM answered with a failure status.</exception>
        /// <exception cref="IcmResponseException">
        /// ICM reported success without a usable body, or there were more rows than one
        /// page holds.
        /// </exception>
        Task<IReadOnlyList<CaseContact>> SearchAsync(
            string bearerToken,
            CaseContactQuery query,
            CancellationToken cancellationToken = default);
    }
}
