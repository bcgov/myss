namespace Myss.Api.Tests
{
    using System.Net;
    using System.Net.Http.Json;
    using System.Text.Json;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Myss.Api.Controllers;
    using Myss.Api.Models;
    using Myss.Api.Providers;
    using Myss.Api.Services;
    using Myss.Api.Tests.TestDoubles;
    using Myss.Api.Tests.TestSupport;
    using Myss.Data;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// Account Info over real HTTP (MYSS-271): auth, the caller-only scope, the
    /// placeholder case details, and the two things a citizen may change.
    /// Phone numbers are in the 555-01xx range reserved for fiction.
    /// </summary>
    public class AccountEndpointTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private const string Account = "/v1/account";
        private const string Phones = "/v1/account/phones";
        private const string Preferences = "/v1/account/notification-preferences";
        private const string PinPath = "/v1/account/pin";

        private readonly WebApplicationFactory<Startup> _factory;

        /// <summary>Initializes a new instance of the <see cref="AccountEndpointTests"/> class.</summary>
        /// <param name="factory">The shared host factory.</param>
        public AccountEndpointTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
        }

        [Fact]
        public async Task AnAnonymousCallerIsRefused()
        {
            using IntakeTestHost host = NewHost(registered: [], mockAuth: false);

            using HttpResponseMessage response = await host.Send(null, HttpMethod.Get, Account);

            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }

        [Fact]
        public async Task AWorkerIsRefused()
        {
            using IntakeTestHost host = NewHost(registered: ["worker"]);

            using HttpResponseMessage response = await host.Send("worker", HttpMethod.Get, Account);

            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        [Fact]
        public async Task ACitizenWithNoProfileIsToldToRegister()
        {
            using IntakeTestHost host = NewHost(registered: []);

            using HttpResponseMessage response = await host.Send("alice", HttpMethod.Get, Account);

            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            using JsonDocument body = await Json(response);
            Assert.Equal(AccountController.ProfileRequiredKeyword, body.RootElement.GetProperty("keyword").GetString());
        }

        [Fact]
        public async Task ReturnsTheProfileBesideThePlaceholderCaseDetails()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);

            JsonElement account = await GetAccount(host, "alice");

            Assert.Equal(PlaceholderCaseAccountProvider.CaseNumber, account.GetProperty("caseNumber").GetString());
            Assert.Equal("alice Tester", account.GetProperty("clientName").GetString());
            Assert.Equal("alice@example.com", account.GetProperty("email").GetString());
            Assert.Equal(
                [PlaceholderCaseAccountProvider.FamilyMembers],
                Strings(account.GetProperty("familyMembers")));
            Assert.Equal(
                [PlaceholderCaseAccountProvider.MailingAddress],
                Strings(account.GetProperty("mailingAddressLines")));
            Assert.Equal(0, account.GetProperty("phones").GetArrayLength());
            Assert.False(account.GetProperty("monthlyReportReminder").GetBoolean());
        }

        [Fact]
        public async Task SavesPhoneNumbersAsDigitsInTheOrderGiven()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);

            using HttpResponseMessage response = await host.Send(
                "alice",
                HttpMethod.Put,
                Phones,
                JsonContent.Create(new
                {
                    phones = new[]
                    {
                        new { number = " (2 5 0)  5 5 5 - 0 1 2 3 ", type = "Cell" },
                        new { number = "604.555.0199", type = "home" },
                    },
                }));

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            JsonElement phones = (await GetAccount(host, "alice")).GetProperty("phones");
            Assert.Equal(2, phones.GetArrayLength());
            Assert.Equal("2505550123", phones[0].GetProperty("number").GetString());
            Assert.Equal("Cell", phones[0].GetProperty("type").GetString());
            Assert.Equal("6045550199", phones[1].GetProperty("number").GetString());
            Assert.Equal("Home", phones[1].GetProperty("type").GetString());
        }

        [Fact]
        public async Task ASecondSaveReplacesTheList()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            await PutPhones(host, "alice", new { number = "2505550123", type = "Home" }, new { number = "2505550124", type = "Work" });

            // Home is kept with a new number: the old row has to go before the
            // new one lands, or the one-per-type index would refuse it.
            using HttpResponseMessage response = await PutPhones(host, "alice", new { number = "2505550125", type = "Home" });

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            JsonElement phones = (await GetAccount(host, "alice")).GetProperty("phones");
            Assert.Equal(1, phones.GetArrayLength());
            Assert.Equal("2505550125", phones[0].GetProperty("number").GetString());
        }

        [Fact]
        public async Task RefusesTheWholeListWithAnErrorForEveryBadField()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            await PutPhones(host, "alice", new { number = "2505550123", type = "Home" });

            using HttpResponseMessage response = await PutPhones(
                host,
                "alice",
                new { number = "555-0123", type = "Home" },
                new { number = "2505550124", type = "Pager" },
                new { number = "2505550125", type = "Home" });

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            using JsonDocument body = await Json(response);
            var errors = body.RootElement.GetProperty("payload").EnumerateArray()
                .Select(e => (e.GetProperty("field").GetString(), e.GetProperty("keyword").GetString()))
                .ToList();
            Assert.Equal(
                [
                    ("phones[0].number", ValidationKeywords.PhoneInvalidFormat),
                    ("phones[1].type", ValidationKeywords.PhoneTypeUnknown),
                    ("phones[2].type", ValidationKeywords.PhoneTypeDuplicate),
                ],
                errors);

            JsonElement phones = (await GetAccount(host, "alice")).GetProperty("phones");
            Assert.Equal("2505550123", Assert.Single(phones.EnumerateArray()).GetProperty("number").GetString());
        }

        [Fact]
        public async Task RefusesALongerListThanThereArePhoneTypes()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            await PutPhones(host, "alice", new { number = "2505550123", type = "Home" });
            object[] tooMany = [.. Enumerable.Range(0, 1000).Select(i => new { number = "2505550123", type = "Home" })];

            using HttpResponseMessage response = await PutPhones(host, "alice", tooMany);

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            using JsonDocument body = await Json(response);
            JsonElement error = Assert.Single(body.RootElement.GetProperty("payload").EnumerateArray());
            Assert.Equal("phones", error.GetProperty("field").GetString());
            Assert.Equal(ValidationKeywords.PhoneTooMany, error.GetProperty("keyword").GetString());

            JsonElement phones = (await GetAccount(host, "alice")).GetProperty("phones");
            Assert.Equal("2505550123", Assert.Single(phones.EnumerateArray()).GetProperty("number").GetString());
        }

        [Fact]
        public void TheLimitIsOneNumberPerPhoneType()
        {
            Assert.Equal(AccountService.MaxPhones, Enum.GetValues<AccountPhoneType>().Length);
        }

        [Fact]
        public async Task ANullEntryIsAFieldErrorNotAServerError()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);

            using HttpResponseMessage response = await host.Send(
                "alice",
                HttpMethod.Put,
                Phones,
                new StringContent("""{"phones":[null]}""", System.Text.Encoding.UTF8, "application/json"));

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            using JsonDocument body = await Json(response);
            var errors = body.RootElement.GetProperty("payload").EnumerateArray()
                .Select(e => (e.GetProperty("field").GetString(), e.GetProperty("keyword").GetString()))
                .ToList();
            Assert.Equal(
                [
                    ("phones[0].number", ValidationKeywords.PhoneInvalidFormat),
                    ("phones[0].type", ValidationKeywords.PhoneTypeUnknown),
                ],
                errors);
        }

        // MYSS-320: the last phone number cannot be removed.
        [Fact]
        public async Task RefusesAnEmptyListAndKeepsTheLastNumber()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            await PutPhones(host, "alice", new { number = "2505550123", type = "Home" });

            using HttpResponseMessage response = await PutPhones(host, "alice");

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            using JsonDocument body = await Json(response);
            JsonElement error = Assert.Single(body.RootElement.GetProperty("payload").EnumerateArray());
            Assert.Equal("phones", error.GetProperty("field").GetString());
            Assert.Equal(ValidationKeywords.PhoneRequired, error.GetProperty("keyword").GetString());
            Assert.Equal("At least one phone number is required.", error.GetProperty("message").GetString());

            JsonElement phones = (await GetAccount(host, "alice")).GetProperty("phones");
            Assert.Equal("2505550123", Assert.Single(phones.EnumerateArray()).GetProperty("number").GetString());
        }

        // MYSS-320: a number can go once another has been saved in its place.
        [Fact]
        public async Task ReplacesTheOnlyNumberWithAnother()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            await PutPhones(host, "alice", new { number = "2505550123", type = "Home" });
            await PutPhones(host, "alice", new { number = "2505550123", type = "Home" }, new { number = "2505550124", type = "Cell" });

            using HttpResponseMessage response = await PutPhones(host, "alice", new { number = "2505550124", type = "Cell" });

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            JsonElement phones = (await GetAccount(host, "alice")).GetProperty("phones");
            Assert.Equal("2505550124", Assert.Single(phones.EnumerateArray()).GetProperty("number").GetString());
        }

        [Fact]
        public async Task OneCitizensChangesNeverReachAnother()
        {
            using IntakeTestHost host = NewHost(registered: ["alice", "bob"]);

            await PutPhones(host, "alice", new { number = "2505550123", type = "Home" });

            Assert.Equal(0, (await GetAccount(host, "bob")).GetProperty("phones").GetArrayLength());
        }

        [Fact]
        public async Task ABodyWithoutTheReminderFlagIsRefusedNotReadAsFalse()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            using HttpResponseMessage on = await host.Send(
                "alice", HttpMethod.Put, Preferences, JsonContent.Create(new { monthlyReportReminder = true }));
            Assert.Equal(HttpStatusCode.OK, on.StatusCode);

            using HttpResponseMessage response = await host.Send(
                "alice", HttpMethod.Put, Preferences, JsonContent.Create(new { }));

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.True((await GetAccount(host, "alice")).GetProperty("monthlyReportReminder").GetBoolean());
        }

        [Fact]
        public async Task SavesTheMonthlyReportReminder()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);

            using HttpResponseMessage on = await host.Send(
                "alice", HttpMethod.Put, Preferences, JsonContent.Create(new { monthlyReportReminder = true }));

            Assert.Equal(HttpStatusCode.OK, on.StatusCode);
            Assert.True((await GetAccount(host, "alice")).GetProperty("monthlyReportReminder").GetBoolean());

            using HttpResponseMessage off = await host.Send(
                "alice", HttpMethod.Put, Preferences, JsonContent.Create(new { monthlyReportReminder = false }));

            Assert.Equal(HttpStatusCode.OK, off.StatusCode);
            Assert.False((await GetAccount(host, "alice")).GetProperty("monthlyReportReminder").GetBoolean());
        }

        [Fact]
        public async Task ABceidCitizenWithoutAPinIsOfferedOne_AndCanCreateIt()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            Assert.Equal("NotSet", (await GetAccount(host, "alice")).GetProperty("pinStatus").GetString());

            using HttpResponseMessage response = await PutPin(host, "alice", new { newPin = "4821", confirmPin = "4821" });

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            string body = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain("4821", body, StringComparison.Ordinal);
            using JsonDocument json = JsonDocument.Parse(body);
            Assert.Equal("Set", json.RootElement.GetProperty("payload").GetProperty("pinStatus").GetString());
        }

        [Fact]
        public async Task ChangingAPinNeedsTheCurrentOne()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            await PutPin(host, "alice", new { newPin = "4821", confirmPin = "4821" });

            using HttpResponseMessage wrong = await PutPin(host, "alice", new { currentPin = "0000", newPin = "7350", confirmPin = "7350" });
            using HttpResponseMessage right = await PutPin(host, "alice", new { currentPin = "4821", newPin = "7350", confirmPin = "7350" });

            Assert.Equal(HttpStatusCode.UnprocessableEntity, wrong.StatusCode);
            using JsonDocument body = await Json(wrong);
            JsonElement error = Assert.Single(body.RootElement.GetProperty("payload").EnumerateArray());
            Assert.Equal("currentPin", error.GetProperty("field").GetString());
            Assert.Equal(ValidationKeywords.PinIncorrect, error.GetProperty("keyword").GetString());
            Assert.Equal(HttpStatusCode.OK, right.StatusCode);
        }

        [Fact]
        public async Task RefusesANewPinThatIsNotConfirmed()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);

            using HttpResponseMessage response = await PutPin(host, "alice", new { newPin = "4821", confirmPin = "4822" });

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            using JsonDocument body = await Json(response);
            JsonElement error = Assert.Single(body.RootElement.GetProperty("payload").EnumerateArray());
            Assert.Equal("confirmPin", error.GetProperty("field").GetString());
            Assert.Equal(ValidationKeywords.PinMismatch, error.GetProperty("keyword").GetString());
            Assert.Equal("NotSet", (await GetAccount(host, "alice")).GetProperty("pinStatus").GetString());
        }

        [Fact]
        public async Task ThreeWrongPinsInARowLockChangePin()
        {
            using IntakeTestHost host = NewHost(registered: ["alice"]);
            await PutPin(host, "alice", new { newPin = "4821", confirmPin = "4821" });
            var guess = new { currentPin = "0000", newPin = "7350", confirmPin = "7350" };
            (await PutPin(host, "alice", guess)).Dispose();
            (await PutPin(host, "alice", guess)).Dispose();

            using HttpResponseMessage third = await PutPin(host, "alice", guess);
            using HttpResponseMessage rightPinWhileLocked = await PutPin(
                host, "alice", new { currentPin = "4821", newPin = "7350", confirmPin = "7350" });

            Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
            Assert.NotNull(third.Headers.RetryAfter);
            using JsonDocument body = await Json(third);
            Assert.Equal(AccountController.PinLockedKeyword, body.RootElement.GetProperty("keyword").GetString());
            Assert.Contains("15 minutes", body.RootElement.GetProperty("detail").GetString(), StringComparison.Ordinal);
            Assert.Equal(HttpStatusCode.TooManyRequests, rightPinWhileLocked.StatusCode);
        }

        [Fact]
        public async Task ABcServicesCardCitizenHasNoPin()
        {
            using IntakeTestHost host = NewHost(registered: ["bcsc"]);
            Assert.Equal("NotApplicable", (await GetAccount(host, "bcsc")).GetProperty("pinStatus").GetString());

            using HttpResponseMessage response = await PutPin(host, "bcsc", new { newPin = "4821", confirmPin = "4821" });

            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            using JsonDocument body = await Json(response);
            Assert.Equal(ValidationKeywords.PinNotAvailable, body.RootElement.GetProperty("keyword").GetString());
        }

        [Fact]
        public async Task AWorkerCannotSetAPin()
        {
            using IntakeTestHost host = NewHost(registered: ["worker"]);

            using HttpResponseMessage response = await PutPin(host, "worker", new { newPin = "4821", confirmPin = "4821" });

            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        private static Task<HttpResponseMessage> PutPin(IntakeTestHost host, string persona, object body)
        {
            return host.Send(persona, HttpMethod.Put, PinPath, JsonContent.Create(body));
        }

        private static async Task<JsonDocument> Json(HttpResponseMessage response)
        {
            return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        }

        private static string[] Strings(JsonElement array)
        {
            return [.. array.EnumerateArray().Select(e => e.GetString() ?? string.Empty)];
        }

        private static async Task<JsonElement> GetAccount(IntakeTestHost host, string persona)
        {
            using HttpResponseMessage response = await host.Send(persona, HttpMethod.Get, Account);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            using JsonDocument body = await Json(response);
            return body.RootElement.GetProperty("payload").Clone();
        }

        private static Task<HttpResponseMessage> PutPhones(IntakeTestHost host, string persona, params object[] phones)
        {
            return host.Send(persona, HttpMethod.Put, Phones, JsonContent.Create(new { phones }));
        }

        private IntakeTestHost NewHost(IReadOnlyList<string> registered, bool mockAuth = true)
        {
            return new IntakeTestHost(_factory, new FakeFormSpecProvider(), registered, mockAuth);
        }
    }
}
