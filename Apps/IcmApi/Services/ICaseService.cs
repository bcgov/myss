namespace Icm.Api.Services
{
    using System.Collections.Generic;
    using System.Threading;
    using System.Threading.Tasks;
    using Icm.Api.Models;

    /// <summary>ICM case lookup, authenticated on the caller's behalf.</summary>
    /// <remarks>
    /// <b>The thing to inject.</b> Finds a person's cases from the contact id a contact
    /// search returned — whatever their relationship to the case — or lists the people on
    /// a case; each row carries the case, its flags and its address. Together with
    /// <see cref="IContactService"/> that is most of what the legacy INT-331 login call
    /// returned. Reach for <see cref="Repositories.ICaseRepository"/> instead only when the
    /// caller already holds a token of its own.
    /// </remarks>
    public interface ICaseService
    {
        /// <summary>Searches case memberships: a person's cases, or a case's people.</summary>
        /// <param name="query">The search. A contact id or a case id must be set.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Every matching row, empty when nothing matched.</returns>
        /// <exception cref="System.ArgumentException">
        /// The query has neither a contact id nor a case id, or a criterion that is blank or
        /// not safe to search with.
        /// </exception>
        Task<IReadOnlyList<CaseContact>> SearchAsync(
            CaseContactQuery query,
            CancellationToken cancellationToken = default);
    }
}
