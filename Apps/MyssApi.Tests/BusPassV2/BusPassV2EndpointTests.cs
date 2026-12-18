namespace Myss.Api.Tests.BusPassV2
{
    using System.Net;
    using System.Net.Http.Json;
    using System.Text.Json;
    using Microsoft.AspNetCore.Hosting;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Configuration;
    using Microsoft.Extensions.DependencyInjection;
    using Microsoft.Extensions.DependencyInjection.Extensions;
    using Myss.Api.Configuration;
    using Myss.Api.Data;
    using Myss.Api.Providers;
    using Myss.Api.Tests.TestDoubles;
    using Myss.Common.Attachments;
    using Myss.Common.BusPassV2;
    using Myss.Common.Content;
    using Myss.Common.Storage;
    using Myss.Data;
    using Myss.Data.Attachments;

    /// <summary>
    /// The Bus Pass V2 endpoint over real HTTP: public while <c>BusPassV2</c> is on,
    /// absent while it is off, and V1 unaffected either way.
    /// </summary>
    public class BusPassV2EndpointTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private const string V1Route = "/v1/bus-pass/submissions";
        private const string V2Route = "/v1/bus-pass/v2/submissions";
        private const string DocumentsRoute = "/v1/bus-pass/v2/submissions/with-documents";
        private const string V2SpecRoute = "/v1/forms/bc-bus-pass-v2/spec";

        // V1 from spec v9 and V2's first version ask the same questions, so one
        // spec and one set of answers serve both.
        private const string Spec = """
        {
          "display": "form",
          "components": [
            { "type": "radio", "key": "serviceRequestType", "input": true, "validate": { "required": true } },
            { "type": "checkbox", "key": "eligibilityAcknowledged", "input": true },
            { "type": "radio", "key": "eligibilityCategory", "input": true },
            { "type": "textfield", "key": "socialInsuranceNumber", "input": true },
            { "type": "textfield", "key": "firstName", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "lastName", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "dateOfBirth", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "phoneNumber", "input": true, "validate": { "required": true } },
            { "type": "radio", "key": "preferredCommunication", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "streetAddress1", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "city", "input": true, "validate": { "required": true } },
            { "type": "textfield", "key": "postalCode", "input": true, "validate": { "required": true } },
            { "type": "button", "key": "submit", "action": "submit", "input": true }
          ]
        }
        """;

        private readonly WebApplicationFactory<Startup> _factory;
        private readonly FakeFormSpecProvider _specProvider = new();
        private readonly FakeBusPassSubmissionProvider _middleware = new();
        private readonly FakeVirusScanProvider _scanner = new();
        private readonly InMemoryFileStorageProvider _storage = new();

        /// <summary>Initializes a new instance of the <see cref="BusPassV2EndpointTests"/> class.</summary>
        /// <param name="factory">The injected in-memory host factory.</param>
        public BusPassV2EndpointTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
            _specProvider.VersionResult = FakeFormSpecProvider.Spec(BusPassV2Form.FormSpecId, 1, Spec);
            _specProvider.LatestResult = _specProvider.VersionResult;
        }

        [Fact]
        public async Task V2_IsSubmittedAnonymously_AndStoredAsTheV2Form()
        {
            HttpClient client = CreateClient(busPassV2: true);

            using HttpResponseMessage response = await client.PostAsJsonAsync(V2Route, Body(version: 1));

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            JsonElement payload = await Payload(response);
            Assert.Equal("Accepted", payload.GetProperty("outcome").GetString());
            Assert.Equal(BusPassV2Form.FormSpecId, payload.GetProperty("formSpecId").GetString());
            Assert.Single(_middleware.Submitted);
        }

        [Fact]
        public async Task V2_RefusesARuleFailure_With422()
        {
            HttpClient client = CreateClient(busPassV2: true);
            var answers = Answers();
            answers.Remove("socialInsuranceNumber");

            using HttpResponseMessage response = await client.PostAsJsonAsync(
                V2Route,
                new { formSpecVersion = 1, answers });

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            Assert.Empty(_middleware.Submitted);
        }

        [Fact]
        public async Task V2Spec_IsReadableAnonymously_WhileBusPassV2IsOn()
        {
            HttpClient client = CreateClient(busPassV2: true);

            using HttpResponseMessage response = await client.GetAsync(V2SpecRoute);

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        [Fact]
        public async Task WhileBusPassV2IsOff_V2IsAbsent_AndV1StillWorks()
        {
            HttpClient client = CreateClient(busPassV2: false);

            using HttpResponseMessage v2 = await client.PostAsJsonAsync(V2Route, Body(version: 1));
            using HttpResponseMessage v2Spec = await client.GetAsync(V2SpecRoute);
            using HttpResponseMessage v1 = await client.PostAsJsonAsync(V1Route, Body(version: 9));

            Assert.Equal(HttpStatusCode.NotFound, v2.StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, v2Spec.StatusCode);
            Assert.Equal(HttpStatusCode.OK, v1.StatusCode);
            Assert.Equal("bc-bus-pass", (await Payload(v1)).GetProperty("formSpecId").GetString());
            Assert.Single(_middleware.Submitted);
        }

        [Fact]
        public async Task WhileBusPassIsOff_BothVersionsAreAbsent_EvenWithBusPassV2On()
        {
            HttpClient client = CreateClient(busPassV2: true, busPass: false);

            using HttpResponseMessage v1 = await client.PostAsJsonAsync(V1Route, Body(version: 9));
            using HttpResponseMessage v2 = await client.PostAsJsonAsync(V2Route, Body(version: 1));
            using HttpResponseMessage documents = await client.PostAsync(
                DocumentsRoute, Form(JsonSerializer.Serialize(Body(version: 1)), "proof.pdf"));
            using HttpResponseMessage v2Spec = await client.GetAsync(V2SpecRoute);

            Assert.Equal(HttpStatusCode.NotFound, v1.StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, v2.StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, documents.StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, v2Spec.StatusCode);
            Assert.Empty(_middleware.Submitted);
        }

        [Fact]
        public async Task V2_WithDocuments_IsSubmittedAnonymously_AndSendsThemToIcm()
        {
            HttpClient client = CreateClient(busPassV2: true);

            using HttpResponseMessage response = await client.PostAsync(
                DocumentsRoute, Form(JsonSerializer.Serialize(Body(version: 1)), "proof.pdf", "letter.pdf"));

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("Accepted", (await Payload(response)).GetProperty("outcome").GetString());
            Assert.Equal(
                ["proof.pdf", "letter.pdf"],
                Assert.Single(_middleware.Submitted).Attachments!.Select(file => file.FileName));
            Assert.Equal(2, _storage.Objects.Count);
        }

        [Fact]
        public async Task V2_WithARefusedDocument_Is422_NamingTheField()
        {
            HttpClient client = CreateClient(busPassV2: true);

            using HttpResponseMessage response = await client.PostAsync(
                DocumentsRoute, Form(JsonSerializer.Serialize(Body(version: 1)), "proof.exe"));

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            JsonElement error = Assert.Single((await Payload(response)).EnumerateArray());
            Assert.Equal("supportingDocuments", error.GetProperty("field").GetString());
            Assert.Empty(_middleware.Submitted);
        }

        [Fact]
        public async Task V2_WithDocuments_WhileTheScannerIsDown_Is503_AndNothingIsSent()
        {
            _scanner.Unavailable = true;
            HttpClient client = CreateClient(busPassV2: true);

            using HttpResponseMessage response = await client.PostAsync(
                DocumentsRoute, Form(JsonSerializer.Serialize(Body(version: 1)), "proof.pdf"));

            Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
            using JsonDocument problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.Equal("DOC.SCAN.UNAVAILABLE", problem.RootElement.GetProperty("keyword").GetString());
            Assert.False(problem.RootElement.GetProperty("mayHaveReachedIcm").GetBoolean());
            Assert.Empty(_middleware.Submitted);
        }

        [Theory]
        [InlineData("not json")]
        [InlineData("null")]
        [InlineData("{}")]
        [InlineData("""{"formSpecVersion":1,"answers":[]}""")]
        public async Task V2_WithDocuments_AndAnUnreadableSubmission_Is400(string submission)
        {
            HttpClient client = CreateClient(busPassV2: true);

            using HttpResponseMessage response = await client.PostAsync(DocumentsRoute, Form(submission, "proof.pdf"));

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }

        [Theory]
        [InlineData(false, true)]
        [InlineData(true, false)]
        public async Task V2_WithDocuments_IsAbsent_WhileEitherFlagIsOff(bool busPassV2, bool attachments)
        {
            HttpClient client = CreateClient(busPassV2, attachments);

            using HttpResponseMessage response = await client.PostAsync(
                DocumentsRoute, Form(JsonSerializer.Serialize(Body(version: 1)), "proof.pdf"));

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Empty(_middleware.Submitted);
        }

        private static MultipartFormDataContent Form(string submission, params string[] fileNames)
        {
            var form = new MultipartFormDataContent { { new StringContent(submission), "submission" } };
            foreach (string fileName in fileNames)
            {
                form.Add(new ByteArrayContent("%PDF-1.7 test"u8.ToArray()), "documents", fileName);
            }

            return form;
        }

        private static object Body(int version) => new { formSpecVersion = version, answers = Answers() };

        private static Dictionary<string, object?> Answers() => new()
        {
            ["serviceRequestType"] = "newApplication",
            ["eligibilityAcknowledged"] = true,
            ["eligibilityCategory"] = "over65",
            ["socialInsuranceNumber"] = "046454286",
            ["firstName"] = "Ada",
            ["lastName"] = "Lovelace",
            ["dateOfBirth"] = "1950-12-10",
            ["phoneNumber"] = "2505550199",
            ["preferredCommunication"] = "phone",
            ["streetAddress1"] = "501 Belleville St",
            ["city"] = "Victoria",
            ["postalCode"] = "V8V 1X4",
        };

        private static async Task<JsonElement> Payload(HttpResponseMessage response)
        {
            JsonDocument body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return body.RootElement.GetProperty("payload");
        }

        private HttpClient CreateClient(bool busPassV2, bool attachments = true, bool busPass = true)
        {
            string dbName = Guid.NewGuid().ToString();
            return _factory
                .WithWebHostBuilder(builder =>
                {
                    builder.UseMockAuthSettings(allowMockAuth: "false", environmentName: "test", mockAuth: "false");
                    builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
                        new Dictionary<string, string?>
                        {
                            [$"{FeatureFlags.SectionName}:{FeatureFlags.BusPass}"] = busPass ? "true" : "false",
                            [$"{FeatureFlags.SectionName}:{FeatureFlags.BusPassV2}"] = busPassV2 ? "true" : "false",
                            [$"{FeatureFlags.SectionName}:{FeatureFlags.Attachments}"] = attachments ? "true" : "false",
                        }));

                    builder.ConfigureServices(services =>
                    {
                        ServiceProvider efProvider = new ServiceCollection()
                            .AddEntityFrameworkInMemoryDatabase()
                            .BuildServiceProvider();
                        DbContextOptions<FormsDbContext> options =
                            new DbContextOptionsBuilder<FormsDbContext>()
                                .UseInMemoryDatabase(dbName)
                                .UseInternalServiceProvider(efProvider)
                                .Options;

                        services.RemoveAll<DbContextOptions<FormsDbContext>>();
                        services.RemoveAll<FormsDbContext>();
                        services.AddScoped<FormsDbContext>(_ => new InMemoryFormsDbContext(options));

                        DbContextOptions<AttachmentsDbContext> attachmentOptions =
                            new DbContextOptionsBuilder<AttachmentsDbContext>()
                                .UseInMemoryDatabase(dbName)
                                .UseInternalServiceProvider(efProvider)
                                .Options;
                        services.RemoveAll<DbContextOptions<AttachmentsDbContext>>();
                        services.RemoveAll<AttachmentsDbContext>();
                        services.AddScoped<AttachmentsDbContext>(_ => new AttachmentsDbContext(attachmentOptions));
                        services.RemoveAll<IVirusScanProvider>();
                        services.AddSingleton<IVirusScanProvider>(_scanner);
                        services.RemoveAll<IFileStorageProvider>();
                        services.AddSingleton<IFileStorageProvider>(_storage);

                        services.RemoveAll<IFormSpecProvider>();
                        services.AddSingleton<IFormSpecProvider>(_specProvider);

                        services.RemoveAll<IBusPassSubmissionProvider>();
                        services.AddSingleton<IBusPassSubmissionProvider>(_middleware);

                        services.RemoveAll<IErrorMessageProvider>();
                        services.AddSingleton<IErrorMessageProvider>(new FakeErrorMessageProvider());
                    });
                })
                .CreateClient();
        }
    }
}
