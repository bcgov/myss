namespace Icm.Api.Tests.Repositories
{
    using Icm.Api.Models;
    using Icm.Api.Repositories;
    using Icm.Api.Tests.TestDoubles;

    /// <summary>
    /// The workspace handler over the real Refit stack: the parameter reaches every call,
    /// and nothing Refit already put on the URL is disturbed on the way.
    /// </summary>
    public class IcmWorkspaceHandlerTests
    {
        private static readonly Uri BaseAddress = new("https://icm.example.gov.bc.ca/gov/v1.0");

        // Synthetic, in the measured shape, with all three characters (+ / =) that a
        // careless rebuild of the query string would mangle.
        private const string Did = "MYSS+synthetic/DID0123456789abcdefghijklmno=";

        private static (HttpClient Client, RecordingHttpMessageHandler Recorder) Create(string workspace, string? version)
        {
            RecordingHttpMessageHandler recorder = new(responseJson: """{ "items": [] }""");
            IcmWorkspaceHandler handler = new(workspace, version) { InnerHandler = recorder };
            return (new HttpClient(handler) { BaseAddress = BaseAddress }, recorder);
        }

        [Fact]
        public async Task ASearchCarriesTheWorkspace_AndKeepsItsOwnQueryIntact()
        {
            (HttpClient client, RecordingHttpMessageHandler recorder) = Create("dev_myss_poc", "1");
            ContactRepository repository = new(client);

            await repository.SearchAsync("t", new ContactQuery { BcServicesCardDid = Did });

            Uri sent = recorder.Request!.RequestUri!;
            Assert.Equal("icm.example.gov.bc.ca", sent.Authority);
            Assert.Equal("/gov/v1.0/data/ICMContact/ICMContact/", sent.AbsolutePath);
            Assert.EndsWith("&workspace=dev_myss_poc&version=1", sent.Query, StringComparison.Ordinal);

            // The DID's + / = still encoded: decoded, a + would reach ICM as a space.
            Assert.Contains(Uri.EscapeDataString($"\"{Did}\""), sent.Query, StringComparison.Ordinal);
            Assert.Contains(
                $"searchspec=[ICM BCSC DID] = \"{Did}\"",
                Uri.UnescapeDataString(sent.Query),
                StringComparison.Ordinal);
        }

        [Fact]
        public async Task TheVersionIsLeftOff_WhenNoneIsGiven()
        {
            // MEASURED 2026-12-02: ICM serves the workspace without one.
            (HttpClient client, RecordingHttpMessageHandler recorder) = Create("dev_myss_poc", " ");

            await client.GetAsync(new Uri("data/ICMContact/ICMContact/describe", UriKind.Relative));

            Assert.Equal("?workspace=dev_myss_poc", recorder.Request!.RequestUri!.Query);
        }

        [Fact]
        public async Task ARequestThatAlreadyNamesAWorkspaceIsLeftAlone()
        {
            (HttpClient client, RecordingHttpMessageHandler recorder) = Create("dev_myss_poc", "1");

            await client.GetAsync(new Uri("data/ICMContact/ICMContact/?Workspace=other&x=1", UriKind.Relative));

            Assert.Equal("?Workspace=other&x=1", recorder.Request!.RequestUri!.Query);
        }

        [Theory]
        [InlineData("dev poc")]
        [InlineData("dev&version=2")]
        [InlineData("dev%26x")]
        [InlineData("")]
        public void ANameThatCouldReshapeTheQueryIsRefused(string workspace)
        {
            Assert.ThrowsAny<ArgumentException>(() => new IcmWorkspaceHandler(workspace));
            Assert.ThrowsAny<ArgumentException>(() => new IcmWorkspaceHandler("dev_myss_poc", workspace.Length == 0 ? "1&x" : workspace));
        }
    }
}
