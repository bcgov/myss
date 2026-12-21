namespace Icm.Api.Tests.Repositories
{
    using System.Net;
    using Icm.Api.Models;
    using Icm.Api.Repositories;
    using Icm.Api.Tests.TestDoubles;
    using Refit;

    /// <summary>
    /// The case repository over the real Refit stack and canned responses: what ICM's
    /// status codes, and its <c>lastpage</c>, become for a caller.
    /// </summary>
    public class CaseRepositoryTests
    {
        private static readonly Uri BaseAddress = new("https://icm.example.gov.bc.ca:8443/gov/v1.0");

        private static CaseContactQuery Query => new() { CaseId = "1-4O88X92" };

        private static (CaseRepository Repository, RecordingHttpMessageHandler Handler) Create(
            HttpStatusCode statusCode = HttpStatusCode.OK,
            string? responseJson = "{}",
            string? trustedUserName = null)
        {
            RecordingHttpMessageHandler handler = new(statusCode, responseJson);
            HttpClient httpClient = new(handler) { BaseAddress = BaseAddress };
            return (new CaseRepository(httpClient, trustedUserName), handler);
        }

        [Fact]
        public async Task SearchAsync_MapsEveryRowWithItsCase()
        {
            (CaseRepository repository, RecordingHttpMessageHandler handler) = Create(
                responseJson: """
                    {
                      "lastpage": "true",
                      "items": [
                        { "Id": "1-4O88XAI", "Type": "Son", "Case Id": "1-4O88X92", "Contact Id": "1-4O7WG1L",
                          "HLS Case": [ { "Id": "1-4O88X92", "Streamline Appn Flag": "Y", "ICM Case Address": [] } ] },
                        { "Id": "1-4O88X9W", "Type": "Key player", "Case Id": "1-4O88X92", "Contact Id": "1-4O7WG5L",
                          "HLS Case": [ { "Id": "1-4O88X92", "Streamline Appn Flag": "Y" } ] }
                      ],
                      "Link": [ { "rel": "self", "href": "https://icm/list", "name": "HLS Case Contact" } ]
                    }
                    """,
                trustedUserName: "IDIR\\SOMEONE");

            IReadOnlyList<CaseContact> rows = await repository.SearchAsync("t", Query);

            Assert.Equal(["Son", "Key player"], rows.Select(row => row.Relationship));
            Assert.All(rows, row => Assert.True(row.Case!.IsStreamlinedApplication));
            Assert.Equal("IDIR\\SOMEONE", handler.Request!.Headers.GetValues("X-ICM-TrustedUserName").Single());
        }

        [Fact]
        public async Task SearchAsync_ReadsTheSingleRowShapeToo()
        {
            // Without uniformresponse a single row is an object; the library always sends
            // it, but the Link at the root is an object in ICM's own example.
            (CaseRepository repository, _) = Create(
                responseJson: """
                    { "lastpage": "true", "items": [ { "Id": "1-A" } ],
                      "Link": { "rel": "self", "href": "https://icm/list", "name": "HLS Case Contact" } }
                    """);

            Assert.Equal("1-A", Assert.Single(await repository.SearchAsync("t", Query)).Id);
        }

        [Theory]
        [InlineData(HttpStatusCode.NoContent)]
        [InlineData(HttpStatusCode.NotFound)]
        public async Task SearchAsync_TurnsNoMatchIntoAnEmptyList(HttpStatusCode statusCode)
        {
            // The 404 is what ICM sends (MEASURED 2026-12-17); the 204 is documented.
            (CaseRepository repository, _) = Create(
                statusCode,
                statusCode == HttpStatusCode.NotFound
                    ? """{"ERROR":"There is no data for the requested resource"}"""
                    : null);

            Assert.Empty(await repository.SearchAsync("t", Query));
        }

        [Theory]
        [InlineData("false")]
        [InlineData(null)]
        public async Task SearchAsync_RefusesAPartialAnswer(string? lastPage)
        {
            // A hierarchical read cannot be paged (MEASURED 2026-12-17), so "more to come"
            // is a failure, not something to follow or drop.
            string flag = lastPage is null ? string.Empty : $"\"lastpage\": \"{lastPage}\",";
            (CaseRepository repository, _) = Create(responseJson: $$"""{ {{flag}} "items": [ { "Id": "1-A" } ] }""");

            IcmResponseException exception = await Assert.ThrowsAsync<IcmResponseException>(
                () => repository.SearchAsync("t", Query));
            Assert.Contains("100", exception.Message, StringComparison.Ordinal);
        }

        [Theory]
        [InlineData(null)]
        [InlineData("{}")]
        public async Task SearchAsync_ThrowsWhenIcmClaimsSuccessButReturnsNoRows(string? responseJson)
        {
            (CaseRepository repository, _) = Create(responseJson: responseJson);

            await Assert.ThrowsAsync<IcmResponseException>(() => repository.SearchAsync("t", Query));
        }

        [Theory]
        [InlineData(HttpStatusCode.Unauthorized)]
        [InlineData(HttpStatusCode.Forbidden)]
        [InlineData(HttpStatusCode.InternalServerError)]
        public async Task SearchAsync_ThrowsOnARealFailure(HttpStatusCode statusCode)
        {
            (CaseRepository repository, _) = Create(statusCode, """{"message":"nope"}""");

            Assert.Equal(statusCode, (await Assert.ThrowsAsync<ApiException>(
                () => repository.SearchAsync("t", Query))).StatusCode);
        }

        [Fact]
        public async Task ARefusedQueryNeverReachesTheNetwork()
        {
            (CaseRepository repository, RecordingHttpMessageHandler handler) = Create();

            await Assert.ThrowsAsync<ArgumentException>(() => repository.SearchAsync("t", new CaseContactQuery()));
            await Assert.ThrowsAsync<ArgumentException>(
                () => repository.SearchAsync("t", new CaseContactQuery { ContactId = "x\" OR \"1\" = \"1" }));

            Assert.Null(handler.Request);
        }
    }
}
