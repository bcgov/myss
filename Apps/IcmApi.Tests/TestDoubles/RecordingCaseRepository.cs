namespace Icm.Api.Tests.TestDoubles
{
    using Icm.Api.Models;
    using Icm.Api.Repositories;

    /// <summary>Records the token and query each search arrived with.</summary>
    internal sealed class RecordingCaseRepository : ICaseRepository
    {
        private readonly List<(string Token, CaseContactQuery Query)> _calls = [];

        public IReadOnlyList<(string Token, CaseContactQuery Query)> Calls => _calls;

        public IReadOnlyList<CaseContact> SearchResult { get; set; } = [];

        public Task<IReadOnlyList<CaseContact>> SearchAsync(
            string bearerToken, CaseContactQuery query, CancellationToken cancellationToken = default)
        {
            _calls.Add((bearerToken, query));
            return Task.FromResult(SearchResult);
        }
    }
}
