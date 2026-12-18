namespace Icm.Api.Host.Tests
{
    using System.Net;
    using Icm.Api.Host.Configuration;
    using Icm.Api.Host.Tests.TestDoubles;
    using Microsoft.AspNetCore.Hosting;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Microsoft.AspNetCore.TestHost;
    using Microsoft.Extensions.Configuration;
    using Microsoft.Extensions.DependencyInjection;

    /// <summary>
    /// <c>Icm:Workspace</c>: every call on the host's ICM client goes to that Siebel
    /// workspace, nothing changes without it, and a name that could reshape the query
    /// stops the host at startup.
    /// </summary>
    public class IcmWorkspaceConfigurationTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private readonly WebApplicationFactory<Startup> _factory;

        public IcmWorkspaceConfigurationTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
        }

        [Fact]
        public async Task AConfiguredWorkspaceReachesEveryIcmCall()
        {
            string? query = await SendThroughIcmClientAsync(workspace: "dev_myss_poc", version: "1");

            Assert.Equal("?x=1&workspace=dev_myss_poc&version=1", query);
        }

        [Fact]
        public async Task WithoutAWorkspaceTheCallIsUntouched()
        {
            // Blanked explicitly, not left unset: the factory boots as Development, which
            // loads the user-secret store this project shares with IcmApi.Console.
            string? query = await SendThroughIcmClientAsync(workspace: string.Empty, version: string.Empty);

            Assert.Equal("?x=1", query);
        }

        [Fact]
        public void AWorkspaceNameThatCouldReshapeTheQuery_RefusesToStart()
        {
            WebApplicationFactory<Startup> factory = _factory.WithWebHostBuilder(builder =>
            {
                builder.UseIcmSettings();
                builder.UseMockAuthSettings("true", "local", "true");
                builder.UseWorkspace("dev&version=2", version: null);
            });

            Assert.ThrowsAny<ArgumentException>(() => factory.CreateClient());
        }

        private async Task<string?> SendThroughIcmClientAsync(string workspace, string? version)
        {
            QueryRecorder recorder = new();
            WebApplicationFactory<Startup> factory = _factory.WithWebHostBuilder(builder =>
            {
                builder.UseIcmSettings();
                builder.UseMockAuthSettings("true", "local", "true");
                builder.UseWorkspace(workspace, version);
                builder.ConfigureTestServices(services => services
                    .AddHttpClient(IcmClientServiceExtensions.IcmHttpClientName)
                    .ConfigurePrimaryHttpMessageHandler(() => recorder));
            });

            using HttpClient icm = factory.Services
                .GetRequiredService<IHttpClientFactory>()
                .CreateClient(IcmClientServiceExtensions.IcmHttpClientName);
            using HttpResponseMessage response = await icm.GetAsync(new Uri("data/ICMContact/ICMContact/?x=1", UriKind.Relative));

            return recorder.Query;
        }

        private sealed class QueryRecorder : HttpMessageHandler
        {
            public string? Query { get; private set; }

            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Query = request.RequestUri?.Query;
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NoContent));
            }
        }
    }

    internal static class WorkspaceHostExtensions
    {
        public static IWebHostBuilder UseWorkspace(this IWebHostBuilder builder, string workspace, string? version) =>
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Icm:Workspace"] = workspace,
                ["Icm:WorkspaceVersion"] = version ?? string.Empty,
            }));
    }
}
