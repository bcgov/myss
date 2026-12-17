namespace Myss.AdminApi.Tests
{
    using System.Net;
    using System.Net.Http.Json;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Microsoft.Extensions.DependencyInjection;
    using Microsoft.Extensions.DependencyInjection.Extensions;
    using Myss.AdminApi.Providers;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.AdminApi.Tests.TestSupport;
    using Myss.Common.Auth;

    /// <summary>
    /// The form editor's routes under <c>/v1/forms</c> through the real pipeline (routing,
    /// authentication and the admin policy), with the content engine faked.
    /// </summary>
    public class FormsEndpointTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private const string FormPath = "/v1/forms/bc-bus-pass";

        private readonly WebApplicationFactory<Startup> _factory;
        private readonly FakeFormSpecAdminProvider _provider = new();

        /// <summary>Initializes a new instance of the <see cref="FormsEndpointTests"/> class.</summary>
        /// <param name="factory">The injected in-memory host factory.</param>
        public FormsEndpointTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
        }

        [Fact]
        public async Task NoToken_Is401_OnEveryRoute()
        {
            HttpClient client = Client(mockAuth: false);

            foreach (HttpRequestMessage request in EveryRoute(persona: null))
            {
                using HttpResponseMessage response = await client.SendAsync(request);
                Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            }

            AssertNothingReachedTheContentEngine();
        }

        [Theory]
        [InlineData("alice")]
        [InlineData("bceid")]
        [InlineData("workernoidir")]
        [InlineData("worker")]
        [InlineData("idironly")]
        public async Task ACallerWithoutTheAdminRoleAndAnIdirIdentity_Is403_OnEveryRoute(string persona)
        {
            HttpClient client = Client();

            foreach (HttpRequestMessage request in EveryRoute(persona))
            {
                using HttpResponseMessage response = await client.SendAsync(request);
                Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            }

            AssertNothingReachedTheContentEngine();
        }

        [Fact]
        public async Task AnAdmin_ListsTheForms()
        {
            using HttpResponseMessage response = await Client().SendAsync(Request(HttpMethod.Get, "/v1/forms", "admin"));

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        private static IEnumerable<HttpRequestMessage> EveryRoute(string? persona) =>
        [
            Request(HttpMethod.Get, "/v1/forms", persona),
            Request(HttpMethod.Get, $"{FormPath}/draft", persona),
            Request(HttpMethod.Get, $"{FormPath}/versions/1", persona),
            Request(HttpMethod.Put, $"{FormPath}/draft", persona, JsonContent.Create(new { })),
            Request(HttpMethod.Post, $"{FormPath}/publish", persona),
        ];

        private static HttpRequestMessage Request(HttpMethod method, string path, string? persona, HttpContent? content = null)
        {
            HttpRequestMessage request = new(method, path) { Content = content };
            if (persona is not null)
            {
                request.Headers.Add(MockAuthenticationHandler.PersonaHeader, persona);
            }

            return request;
        }

        private void AssertNothingReachedTheContentEngine()
        {
            Assert.Empty(_provider.GetDraftCalls);
            Assert.Empty(_provider.GetVersionCalls);
            Assert.Empty(_provider.SaveDraftCalls);
            Assert.Empty(_provider.PublishCalls);
        }

        private HttpClient Client(bool mockAuth = true)
        {
            string enabled = mockAuth ? "true" : "false";
            return _factory
                .WithWebHostBuilder(builder =>
                {
                    builder.UseMockAuthSettings(allowMockAuth: enabled, environmentName: "test", mockAuth: enabled);
                    builder.ConfigureServices(services =>
                    {
                        services.RemoveAll<IFormSpecAdminProvider>();
                        services.AddSingleton<IFormSpecAdminProvider>(_provider);
                    });
                })
                .CreateClient();
        }
    }
}
