namespace Icm.Api.Tests.Api
{
    using System.Net;
    using Icm.Api;
    using Icm.Api.Contracts;
    using Icm.Api.Models;
    using Icm.Api.Tests.TestDoubles;
    using Refit;

    /// <summary>
    /// Checks the requests <see cref="ICaseApi"/> actually puts on the wire against
    /// <c>docs/integration/sit1/CaseContact_OpenApi.json</c> and ICM's hierarchical example.
    /// </summary>
    public class CaseApiTests
    {
        private static readonly Uri BaseAddress = new("https://icm.example.gov.bc.ca:8443/gov/v1.0");

        private static (ICaseApi Api, RecordingHttpMessageHandler Handler) CreateApi()
        {
            RecordingHttpMessageHandler handler = new(HttpStatusCode.OK, "{}");
            HttpClient httpClient = new(handler) { BaseAddress = BaseAddress };
            return (RestService.For<ICaseApi>(httpClient, IcmRefitSettings.Create()), handler);
        }

        private static string Parameter(RecordingHttpMessageHandler handler, string name)
        {
            // AbsoluteUri, not Query or ToString(): those can show an unescaped form that
            // is not what goes on the wire.
            string sent = handler.Request!.RequestUri!.AbsoluteUri;
            int start = sent.IndexOf(name + "=", StringComparison.Ordinal);
            Assert.True(start >= 0, $"{name} was not sent: {sent}");
            return Uri.UnescapeDataString(sent[(start + name.Length + 1)..].Split('&')[0]);
        }

        [Fact]
        public async Task SearchAsync_ReadsTheCaseContactComponent_WithItsSpacesEscapedAndTheTrailingSlash()
        {
            (ICaseApi api, RecordingHttpMessageHandler handler) = CreateApi();

            await api.SearchAsync("t", null, new SiebelHierarchyQuery());

            Assert.Equal(HttpMethod.Get, handler.Request!.Method);
            Assert.Equal(
                "/gov/v1.0/data/ICM%20Case%20Contact/HLS%20Case%20Contact/",
                handler.Request.RequestUri!.AbsolutePath);
        }

        [Fact]
        public async Task EveryCallIdentifiesItselfTheSameTwoWays()
        {
            (ICaseApi api, RecordingHttpMessageHandler handler) = CreateApi();

            await api.SearchAsync("token-abc", "IDIR\\SOMEONE", new SiebelHierarchyQuery());

            Assert.Equal("Bearer", handler.Request!.Headers.Authorization!.Scheme);
            Assert.Equal("token-abc", handler.Request.Headers.Authorization.Parameter);
            Assert.Equal(
                "IDIR\\SOMEONE",
                Assert.Single(handler.Request.Headers.GetValues(IServiceRequestApi.TrustedUserNameHeader)));
        }

        [Fact]
        public async Task TheHierarchyTravelsAsTheMapperBuiltIt_EncodedAsOneParameter()
        {
            (ICaseApi api, RecordingHttpMessageHandler handler) = CreateApi();
            SiebelHierarchyQuery query = CaseMapper.ToSiebel(new CaseContactQuery { ContactId = "1-4O7WG8K" });

            await api.SearchAsync("t", null, query);

            // Its quotes, braces, spaces and colons must not split or end the parameter.
            Assert.Equal(query.QueryHierarchy, Parameter(handler, "QueryHierarchy"));
            Assert.Equal("Y", Parameter(handler, "uniformresponse"));
            Assert.Equal("100", Parameter(handler, "PageSize"));
            Assert.Equal("Catalog", Parameter(handler, "ViewMode"));
            string sent = handler.Request!.RequestUri!.AbsoluteUri;
            Assert.DoesNotContain("searchspec=", sent, StringComparison.Ordinal);
            Assert.DoesNotContain("StartRowNum", sent, StringComparison.Ordinal);
        }
    }
}
