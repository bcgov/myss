namespace Icm.Api.Tests.Services
{
    using Icm.Api.Models;
    using Icm.Api.Services;
    using Icm.Api.Tests.TestDoubles;

    /// <summary>
    /// The service adds one thing to the repository — the token — so that is what these
    /// check.
    /// </summary>
    public class CaseServiceTests
    {
        private static readonly OAuthClientCredentials Credentials = new()
        {
            TokenUrl = new Uri("https://login.example.gov.bc.ca/realms/a/token"),
            ClientId = "myss-icm",
            ClientSecret = "s3cr3t",
        };

        [Fact]
        public async Task ASearchPassesTheTokenAndTheQueryThrough()
        {
            FakeTokenRepository endpoint = new();
            using OAuthTokenService tokenService = new(endpoint);
            CaseContactQuery query = new() { ContactId = "1-4O7WG8K" };
            RecordingCaseRepository repository = new()
            {
                SearchResult = [new CaseContact { Id = "1-4O88XAJ", Case = new Case { Id = "1-4O88X92" } }],
            };
            CaseService service = new(repository, tokenService, Credentials);

            CaseContact row = Assert.Single(await service.SearchAsync(query));
            Assert.Equal("1-4O88X92", row.Case!.Id);

            (string token, CaseContactQuery sent) = Assert.Single(repository.Calls);
            Assert.Equal("token-1", token);
            Assert.Same(query, sent);
            Assert.Equal(1, endpoint.CallCount);
        }

        [Fact]
        public async Task ARefusedArgumentCostsNoTokenRequest()
        {
            // Everything the mapper refuses — not only null — is refused before the token
            // is asked for, so a caller's mistake never reaches the authorization server,
            // let alone ICM.
            FakeTokenRepository endpoint = new();
            using OAuthTokenService tokenService = new(endpoint);
            RecordingCaseRepository repository = new();
            CaseService service = new(repository, tokenService, Credentials);

            await Assert.ThrowsAsync<ArgumentNullException>(() => service.SearchAsync(null!));
            await Assert.ThrowsAsync<ArgumentException>(() => service.SearchAsync(new CaseContactQuery()));
            await Assert.ThrowsAsync<ArgumentException>(
                () => service.SearchAsync(new CaseContactQuery { Relationship = "Key player" }));
            await Assert.ThrowsAsync<ArgumentException>(() => service.SearchAsync(new CaseContactQuery { CaseId = " " }));
            await Assert.ThrowsAsync<ArgumentException>(
                () => service.SearchAsync(new CaseContactQuery { ContactId = "x\" OR [Type] LIKE \"*" }));

            Assert.Equal(0, endpoint.CallCount);
            Assert.Empty(repository.Calls);
        }

        [Fact]
        public void TheConstructorRefusesMissingCollaborators()
        {
            FakeTokenRepository endpoint = new();
            using OAuthTokenService tokenService = new(endpoint);
            RecordingCaseRepository repository = new();

            Assert.Throws<ArgumentNullException>(() => new CaseService(null!, tokenService, Credentials));
            Assert.Throws<ArgumentNullException>(() => new CaseService(repository, null!, Credentials));
            Assert.Throws<ArgumentNullException>(() => new CaseService(repository, tokenService, null!));
        }
    }
}
