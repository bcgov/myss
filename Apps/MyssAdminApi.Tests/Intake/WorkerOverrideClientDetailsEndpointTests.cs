namespace Myss.AdminApi.Tests.Intake
{
    using System.Net;
    using System.Net.Http.Json;
    using System.Text.Json;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.AdminApi.Tests.TestSupport;
    using Myss.Data;
    using Myss.Data.Intake;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// Worker override client details (MYSS-392) over real HTTP: the worker
    /// enters the client's details before the Application for Assistance, as a
    /// citizen gives theirs at registration, so the form itself can be the same
    /// for both. The details are checked at the start, kept on the draft,
    /// editable while it can change, and the submit makes the account from them.
    /// </summary>
    public class WorkerOverrideClientDetailsEndpointTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private const string Route = "/v1/intake/worker-override/applications";
        private const string QueueRoute = "/v1/intake/review/applications";
        private const string DraftsRoute = "/v1/intake/worker-override/applications/drafts";

        // The form as a citizen gets it: no email, phone, date of birth or SIN.
        private const string Spec = """
        {
          "display": "form",
          "components": [
            { "type": "textfield", "key": "housing", "input": true, "validate": { "required": true } },
            { "type": "button", "key": "submit", "action": "submit", "input": true }
          ]
        }
        """;

        private static readonly object Answers = new { housing = "Renting", submit = true };

        private readonly WebApplicationFactory<Startup> _factory;
        private readonly FakeFormSpecProvider _provider = new();

        /// <summary>Initializes a new instance of the <see cref="WorkerOverrideClientDetailsEndpointTests"/> class.</summary>
        /// <param name="factory">The injected in-memory host factory.</param>
        public WorkerOverrideClientDetailsEndpointTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
            _provider.LatestResult = FakeFormSpecProvider.Spec(IntakeFormSpecIds.ApplicationForAssistance, 1, Spec);
            _provider.VersionResult = FakeFormSpecProvider.Spec(IntakeFormSpecIds.ApplicationForAssistance, 1, Spec);
        }

        [Fact]
        public async Task TheStart_KeepsTheClientsDetails_Normalized_AndMakesNoAccountYet()
        {
            using CitizenAndStaffTestHost host = NewHost();

            using HttpResponseMessage start = await host.Send("worker", HttpMethod.Post, Route, JsonContent.Create(Client()));

            Assert.Equal(HttpStatusCode.Created, start.StatusCode);
            JsonElement client = (await Payload(start)).GetProperty("client");
            Assert.Equal("Ada", client.GetProperty("firstName").GetString());
            Assert.Equal("Lovelace", client.GetProperty("lastName").GetString());
            Assert.Equal("ada@example.com", client.GetProperty("email").GetString());
            Assert.Equal("2505550199", client.GetProperty("phone").GetString());
            Assert.Equal("1990-01-01", client.GetProperty("dateOfBirth").GetString());
            Assert.Equal("050082833", client.GetProperty("sin").GetString());
            Assert.Empty(await host.Profiles());
        }

        [Fact]
        public async Task AStartWithBadDetails_IsRefusedFieldByField_AndStartsNothing()
        {
            using CitizenAndStaffTestHost host = NewHost();

            using HttpResponseMessage start = await host.Send(
                "worker",
                HttpMethod.Post,
                Route,
                JsonContent.Create(Client(firstName: " ", phone: "555", sin: "123 456", dateOfBirth: "1990-02-30")));

            Assert.Equal(HttpStatusCode.UnprocessableEntity, start.StatusCode);
            List<(string Field, string Keyword)> errors = Errors(await Payload(start));
            Assert.Contains(("firstName", ValidationKeywords.FieldRequired), errors);
            Assert.Contains(errors, e => e.Field == "phone");
            Assert.Contains(errors, e => e.Field == "sin");
            Assert.Contains(("dateOfBirth", ValidationKeywords.DateInvalid), errors);
            using HttpResponseMessage drafts = await host.Send("worker", HttpMethod.Get, DraftsRoute);
            Assert.Empty((await Payload(drafts)).EnumerateArray());
        }

        [Fact]
        public async Task TheSubmit_MakesTheAccountFromTheDetails_OnAFormWithoutThem()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host, Client());

            using HttpResponseMessage submit = await host.Send("worker", HttpMethod.Post, $"{Route}/{id}/submit", AnswersAt(1));

            Assert.Equal(HttpStatusCode.OK, submit.StatusCode);
            MyssUserProfile account = Assert.Single(await host.Profiles());
            Assert.Equal(account.Id, (await Payload(submit)).GetProperty("accountId").GetGuid());
            Assert.Equal(ProfileOrigins.WorkerOverride, account.Origin);
            Assert.Equal("Ada", account.FirstName);
            Assert.Equal("Lovelace", account.LastName);
            Assert.Equal(new DateOnly(1990, 1, 1), account.DateOfBirth);
            Assert.Equal("ada@example.com", account.Email);
            Assert.Equal("2505550199", Assert.Single(account.Phones).Number);
            Assert.Equal("050082833", account.Sin);
        }

        [Fact]
        public async Task TheSin_MayBeLeftOut()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host, Client(sin: null));

            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/submit", AnswersAt(1)));

            Assert.Null(Assert.Single(await host.Profiles()).Sin);
        }

        [Fact]
        public async Task AnyWorker_MayCorrectTheDetails_AndTheSubmitUsesTheCorrection()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host, Client());

            using HttpResponseMessage save = await host.Send(
                "admin", HttpMethod.Put, $"{Route}/{id}/client", ClientAt(1, Client(lastName: "King")));

            Assert.Equal(HttpStatusCode.OK, save.StatusCode);
            JsonElement saved = await Payload(save);
            Assert.Equal(2, saved.GetProperty("version").GetInt32());
            Assert.Equal("King", saved.GetProperty("client").GetProperty("lastName").GetString());

            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/submit", AnswersAt(2)));
            Assert.Equal("King", Assert.Single(await host.Profiles()).LastName);
        }

        [Fact]
        public async Task ACorrectionWithBadDetails_IsRefused_AndKeepsWhatWasThere()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host, Client());

            using HttpResponseMessage save = await host.Send(
                "worker", HttpMethod.Put, $"{Route}/{id}/client", ClientAt(1, Client(email: "not-an-email")));
            using HttpResponseMessage read = await host.Send("worker", HttpMethod.Get, $"{Route}/{id}");

            Assert.Equal(HttpStatusCode.UnprocessableEntity, save.StatusCode);
            Assert.Equal("email", Assert.Single(Errors(await Payload(save))).Field);
            JsonElement draft = await Payload(read);
            Assert.Equal(1, draft.GetProperty("version").GetInt32());
            Assert.Equal("ada@example.com", draft.GetProperty("client").GetProperty("email").GetString());
        }

        [Fact]
        public async Task AStaleCorrection_IsAConflict()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host, Client());
            await Ok(host.Send("worker", HttpMethod.Put, $"{Route}/{id}/answers", AnswersAt(1)));

            using HttpResponseMessage stale = await host.Send(
                "admin", HttpMethod.Put, $"{Route}/{id}/client", ClientAt(1, Client(lastName: "King")));

            Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
            Assert.Equal(IntakeKeywords.Conflict, await Keyword(stale));
        }

        [Fact]
        public async Task ASubmittedApplicationsDetails_CannotBeChanged()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host, Client());
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/submit", AnswersAt(1)));

            using HttpResponseMessage save = await host.Send(
                "worker", HttpMethod.Put, $"{Route}/{id}/client", ClientAt(2, Client(lastName: "King")));

            Assert.Equal(HttpStatusCode.Conflict, save.StatusCode);
            Assert.Equal(IntakeKeywords.NotEditable, await Keyword(save));
            Assert.Equal("Lovelace", Assert.Single(await host.Profiles()).LastName);
        }

        [Fact]
        public async Task AReturnedApplicationsDetails_MayBeCorrected_AndTheAccountKeepsUp()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Start(host, Client());
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/submit", AnswersAt(1)));
            await Ok(host.Send("admin", HttpMethod.Post, $"{QueueRoute}/{id}/review", StreamVersion(1)));
            await Ok(host.Send("admin", HttpMethod.Post, $"{QueueRoute}/{id}/request-more-info", StreamVersion(2)));

            await Ok(host.Send("worker", HttpMethod.Put, $"{Route}/{id}/client", ClientAt(2, Client(email: "ada.king@example.com"))));
            using HttpResponseMessage resubmit = await host.Send("worker", HttpMethod.Post, $"{Route}/{id}/submit", AnswersAt(3));

            Assert.Equal(HttpStatusCode.OK, resubmit.StatusCode);
            Assert.Equal(ApplicationStatusCodes.Resubmitted, (await Payload(resubmit)).GetProperty("status").GetString());
            Assert.Equal("ada.king@example.com", Assert.Single(await host.Profiles()).Email);
        }

        [Fact]
        public async Task TheDraftList_NamesTheClientFromTheDetails()
        {
            using CitizenAndStaffTestHost host = NewHost();
            await Start(host, Client());

            using HttpResponseMessage list = await host.Send("worker", HttpMethod.Get, DraftsRoute);

            Assert.Equal("Ada Lovelace", Assert.Single((await Payload(list)).EnumerateArray()).GetProperty("clientName").GetString());
        }

        [Fact]
        public async Task ADraftStartedWithoutDetails_HasNone_AndTakesThemFromItsAnswers()
        {
            using CitizenAndStaffTestHost host = NewHost();

            using HttpResponseMessage start = await host.Send("worker", HttpMethod.Post, Route);

            Assert.Equal(HttpStatusCode.Created, start.StatusCode);
            Assert.Equal(JsonValueKind.Null, (await Payload(start)).GetProperty("client").ValueKind);
        }

        [Theory]
        [InlineData("alice")]
        [InlineData("workernoidir")]
        public async Task OnlyAWorkerWithIdir_MayCorrectTheDetails(string persona)
        {
            using CitizenAndStaffTestHost host = NewHost(["alice"]);
            Guid id = await Start(host, Client());

            using HttpResponseMessage save = await host.Send(persona, HttpMethod.Put, $"{Route}/{id}/client", ClientAt(1, Client()));

            Assert.Equal(HttpStatusCode.Forbidden, save.StatusCode);
        }

        /// <summary>
        /// The client's details, with any given changed; a null SIN leaves it
        /// out. Synthetic: the SIN passes Luhn and belongs to no one.
        /// </summary>
        private static Dictionary<string, string?> Client(
            string firstName = "Ada",
            string lastName = "Lovelace",
            string email = " ada@example.com ",
            string phone = "(250) 555-0199",
            string dateOfBirth = "1990-01-01",
            string? sin = "050 082 833") => new()
            {
                ["firstName"] = firstName,
                ["lastName"] = lastName,
                ["email"] = email,
                ["phone"] = phone,
                ["dateOfBirth"] = dateOfBirth,
                ["sin"] = sin,
            };

        private static JsonContent AnswersAt(int version) => JsonContent.Create(new { version, answers = Answers });

        private static JsonContent ClientAt(int version, object client) => JsonContent.Create(new { version, client });

        private static JsonContent StreamVersion(int streamVersion) => JsonContent.Create(new { streamVersion });

        private static async Task<Guid> Start(CitizenAndStaffTestHost host, object client)
        {
            using HttpResponseMessage response = await host.Send("worker", HttpMethod.Post, Route, JsonContent.Create(client));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return (await Payload(response)).GetProperty("id").GetGuid();
        }

        private static async Task Ok(Task<HttpResponseMessage> send)
        {
            using HttpResponseMessage response = await send;
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        private static List<(string Field, string Keyword)> Errors(JsonElement payload) =>
            payload.EnumerateArray()
                .Select(e => (e.GetProperty("field").GetString() ?? string.Empty, e.GetProperty("keyword").GetString() ?? string.Empty))
                .ToList();

        private static async Task<JsonElement> Payload(HttpResponseMessage response)
        {
            using JsonDocument body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return body.RootElement.GetProperty("payload").Clone();
        }

        private static async Task<string?> Keyword(HttpResponseMessage response)
        {
            using JsonDocument body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return body.RootElement.GetProperty("keyword").GetString();
        }

        private CitizenAndStaffTestHost NewHost(IReadOnlyList<string>? registered = null) =>
            new(_factory, _provider, registered ?? [], mockAuth: true);
    }
}
