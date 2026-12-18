extern alias citizen;

namespace Myss.AdminApi.Tests.Intake
{
    using System.Net;
    using System.Net.Http.Headers;
    using System.Net.Http.Json;
    using System.Text.Json;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.AdminApi.Tests.TestSupport;
    using Myss.Data;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;
    using Myss.Data.Platform;

    /// <summary>
    /// The worker assessment workspace and its marks (R1 to R9, R14) over real
    /// HTTP: each file starts as a citizen's in MyssApi and is assessed here.
    /// All data is synthetic.
    /// </summary>
    public class AssessmentEndpointTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private const string Route = "/v1/intake/review/applications";

        private const string FormSpecId = citizen::Myss.Api.Intake.IntakeService.FormSpecId;

        private const string Spec = """
        {
          "display": "form",
          "components": [
            { "type": "textfield", "key": "firstName", "label": "First name", "input": true,
              "properties": { "eligibilityCategory": "Identity" } },
            { "type": "radio", "key": "rents", "label": "Do you rent?", "input": true,
              "values": [ { "label": "Yes, I rent", "value": "yes" }, { "label": "No", "value": "no" } ],
              "properties": { "eligibilityCategory": "Shelter" } },
            { "type": "textfield", "key": "landlord", "label": "Landlord", "input": true,
              "conditional": { "show": true, "when": "rents", "eq": "yes" },
              "properties": { "eligibilityCategory": "Shelter" } },
            { "type": "bcgovDocumentUpload", "key": "lease", "label": "Lease", "input": true,
              "properties": { "eligibilityCategory": "Shelter" } },
            { "type": "textfield", "key": "lastName", "label": "Last name", "input": true,
              "properties": { "eligibilityCategory": "Identity" } },
            { "type": "textfield", "key": "nickname", "label": "Nickname", "input": true },
            { "type": "number", "key": "childCount", "label": "Number of children", "input": true,
              "properties": { "eligibilityCategory": "Family" } },
            { "type": "bcgovRepeatSection", "key": "children", "label": "Children",
              "properties": { "myssRepeatCount": "childCount", "myssRowLabel": "Child" },
              "components": [
                { "type": "textfield", "key": "childName", "label": "Child's name", "input": true,
                  "properties": { "eligibilityCategory": "Family" } }
              ] },
            { "type": "button", "key": "submit", "action": "submit", "input": true }
          ]
        }
        """;

        private const string Untagged = """
        {
          "display": "form",
          "components": [
            { "type": "textfield", "key": "firstName", "label": "First name", "input": true },
            { "type": "textfield", "key": "lastName", "label": "Last name", "input": true },
            { "type": "button", "key": "submit", "action": "submit", "input": true }
          ]
        }
        """;

        private static readonly object Answers = new
        {
            firstName = "Ada",
            lastName = "Lovelace",
            rents = "no",
            childCount = 2,
            children = new[] { new { childName = "Ann" }, new { childName = "Ben" } },
        };

        private readonly WebApplicationFactory<Startup> _factory;
        private readonly FakeFormSpecProvider _provider = new();

        /// <summary>Initializes a new instance of the <see cref="AssessmentEndpointTests"/> class.</summary>
        /// <param name="factory">The injected in-memory host factory.</param>
        public AssessmentEndpointTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
            UseSpec(Spec);
        }

        [Fact]
        public async Task AnUnknownApplication_ADraft_AndAnUnknownSubmission_AreNotFound()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid draft = await host.Create("alice");
            Guid id = await Submitted(host);

            Assert.Equal(HttpStatusCode.NotFound, (await host.Send("worker", HttpMethod.Get, $"{Route}/{Guid.NewGuid()}/workspace")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await host.Send("worker", HttpMethod.Get, $"{Route}/{draft}/workspace")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/workspace?submission=2")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/workspace?submission=0")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await MarkAs(host, "worker", draft, "firstName", "VERIFIED", 1)).StatusCode);
        }

        [Fact]
        public async Task ACitizen_CannotOpenTheWorkspace()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Submitted(host);

            Assert.Equal(HttpStatusCode.Forbidden, (await host.Send("alice", HttpMethod.Get, $"{Route}/{id}/workspace")).StatusCode);
        }

        [Fact]
        public async Task AFormThatCannotBeRead_IsABadGateway()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Submitted(host);
            _provider.VersionResult = null;

            Assert.Equal(HttpStatusCode.BadGateway, (await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/workspace")).StatusCode);
        }

        [Fact]
        public async Task ACaseNobodyPickedUp_CanBeReadAndPickedUp_ButNotMarked()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Submitted(host);

            JsonElement workspace = await Workspace(host, "worker", id);

            Assert.Equal(id, workspace.GetProperty("id").GetGuid());
            Assert.Equal(ApplicationReference.From(id), workspace.GetProperty("referenceNumber").GetString());
            Assert.Equal(ApplicationStatusCodes.Submitted, workspace.GetProperty("status").GetString());
            Assert.Equal(1, workspace.GetProperty("streamVersion").GetInt32());
            Assert.Equal(JsonValueKind.Null, workspace.GetProperty("assignee").ValueKind);
            Assert.False(workspace.GetProperty("assignedToMe").GetBoolean());
            Assert.True(workspace.GetProperty("canPickUp").GetBoolean());
            Assert.False(workspace.GetProperty("canMark").GetBoolean());
            Assert.False(workspace.GetProperty("canAddNote").GetBoolean());
            Assert.Equal(1, workspace.GetProperty("submission").GetInt32());
            Assert.True(workspace.GetProperty("isLatest").GetBoolean());
            Assert.Single(workspace.GetProperty("submissions").EnumerateArray());

            using HttpResponseMessage refused = await MarkAs(host, "worker", id, "firstName", "VERIFIED", 1);
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Equal(IntakeKeywords.ReviewNotAllowed, await Keyword(refused));
        }

        [Fact]
        public async Task TheOverview_ShowsContactByEmailWithoutAPhone_AndTheApplicantAsSubmitter()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Submitted(host);

            JsonElement workspace = await Workspace(host, "worker", id);

            JsonElement contact = workspace.GetProperty("contact");
            Assert.Equal("alice Tester", contact.GetProperty("name").GetString());
            Assert.Equal("EMAIL", contact.GetProperty("method").GetString());
            Assert.Equal("alice@example.com", contact.GetProperty("value").GetString());
            Assert.Equal("APPLICANT", workspace.GetProperty("submittedBy").GetProperty("kind").GetString());
            Assert.Equal(JsonValueKind.Null, workspace.GetProperty("submittedBy").GetProperty("idir").ValueKind);
            Assert.Equal(workspace.GetProperty("submittedAt").GetDateTimeOffset(), workspace.GetProperty("updatedAt").GetDateTimeOffset());
        }

        [Fact]
        public async Task TheOverview_PrefersAPhoneNumber()
        {
            using CitizenAndStaffTestHost host = NewHost();
            await host.AddProfiles(new MyssUserProfile
            {
                Id = Guid.NewGuid(),
                Subject = "mock-carol",
                FirstName = "Carol",
                LastName = "Example",
                DateOfBirth = new DateOnly(1990, 1, 1),
                Email = "carol@example.com",
                Phone = "250-555-0100",
                Sin = null,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow,
            });
            Guid id = await host.Create("carol");
            await host.Submit("carol", id, 1, Answers);

            JsonElement contact = (await Workspace(host, "worker", id)).GetProperty("contact");

            Assert.Equal("Carol Example", contact.GetProperty("name").GetString());
            Assert.Equal("PHONE", contact.GetProperty("method").GetString());
            Assert.Equal("250-555-0100", contact.GetProperty("value").GetString());
        }

        [Fact]
        public async Task Sections_GroupByCategoryInFirstAppearanceOrder_WithOtherLast_AndShowAnswersAsText()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await Submitted(host);

            JsonElement[] sections = [.. (await Workspace(host, "worker", id)).GetProperty("sections").EnumerateArray()];

            Assert.Equal(["Identity", "Shelter", "Family", "Other"], sections.Select(s => s.GetProperty("title").GetString()!));
            Assert.All(sections, s => Assert.Equal("TO_DO", s.GetProperty("status").GetString()));
            Assert.Equal(["firstName", "lastName"], Keys(sections[0]));

            // The landlord question was hidden by the applicant's answer.
            Assert.Equal(["rents", "lease"], Keys(sections[1]));
            JsonElement rents = sections[1].GetProperty("items")[0];
            Assert.Equal("Do you rent?", rents.GetProperty("label").GetString());
            Assert.Equal("No", rents.GetProperty("value").GetString());
            Assert.Equal("ANSWER", rents.GetProperty("kind").GetString());
            Assert.Equal(JsonValueKind.Null, rents.GetProperty("mark").ValueKind);
            JsonElement lease = sections[1].GetProperty("items")[1];
            Assert.Equal("DOCUMENTS", lease.GetProperty("kind").GetString());
            Assert.Empty(lease.GetProperty("files").EnumerateArray());
            Assert.Equal(JsonValueKind.Null, lease.GetProperty("value").ValueKind);

            Assert.Equal(["childCount", "children[0].childName", "children[1].childName"], Keys(sections[2]));
            JsonElement second = sections[2].GetProperty("items")[2];
            Assert.Equal("Child 2", second.GetProperty("rowLabel").GetString());
            Assert.Equal("Ben", second.GetProperty("value").GetString());

            JsonElement nickname = Assert.Single(sections[3].GetProperty("items").EnumerateArray());
            Assert.Equal(JsonValueKind.Null, nickname.GetProperty("value").ValueKind);
            Assert.Equal(JsonValueKind.Null, nickname.GetProperty("rowLabel").ValueKind);
        }

        [Fact]
        public async Task AFormWithNoCategories_IsOneApplicationSection()
        {
            UseSpec(Untagged);
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            await host.Submit("alice", id, 1, new { firstName = "Ada", lastName = "Lovelace" });

            JsonElement section = Assert.Single((await Workspace(host, "worker", id)).GetProperty("sections").EnumerateArray());

            Assert.Equal("Application", section.GetProperty("title").GetString());
            Assert.Equal(["firstName", "lastName"], Keys(section));
        }

        [Fact]
        public async Task ADocumentQuestion_ListsItsFiles_AndSaysWhenOneIsNoLongerAvailable()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            Guid file = await Upload(host, id, "lease");
            await host.Submit("alice", id, 1, Answers);

            JsonElement before = LeaseItem(await Workspace(host, "worker", id));
            await host.SetAttachmentStatus(file, AttachmentStatus.Superseded);
            JsonElement after = LeaseItem(await Workspace(host, "worker", id));

            JsonElement listed = Assert.Single(before.GetProperty("files").EnumerateArray());
            Assert.Equal(file.ToString(), listed.GetProperty("id").GetString());
            Assert.Equal("lease.pdf", listed.GetProperty("fileName").GetString());
            Assert.True(listed.GetProperty("available").GetBoolean());
            Assert.False(Assert.Single(after.GetProperty("files").EnumerateArray()).GetProperty("available").GetBoolean());
        }

        [Fact]
        public async Task TheAssignee_SetsReplacesAndClearsAMark_WithWhoAndWhen_AndTheSectionStatusFollows()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);

            JsonElement set = await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            JsonElement item = Item(set, "firstName");
            Assert.Equal("VERIFIED", item.GetProperty("mark").GetString());
            Assert.Equal("MWORKER", item.GetProperty("markedBy").GetString());
            Assert.NotEqual(JsonValueKind.Null, item.GetProperty("markedAt").ValueKind);
            Assert.Equal("IN_PROGRESS", Section(set, "Identity").GetProperty("status").GetString());
            Assert.True(set.GetProperty("canMark").GetBoolean());

            JsonElement both = await Marked(host, "worker", id, "lastName", "VERIFIED", 1);
            Assert.Equal("VERIFIED", Section(both, "Identity").GetProperty("status").GetString());

            JsonElement replaced = await Marked(host, "worker", id, "lastName", "MISSING_INFORMATION", 1);
            Assert.Equal("MISSING_INFORMATION", Item(replaced, "lastName").GetProperty("mark").GetString());
            Assert.Equal("NEEDS_ATTENTION", Section(replaced, "Identity").GetProperty("status").GetString());

            JsonElement cleared = await Marked(host, "worker", id, "lastName", null, 1);
            Assert.Equal(JsonValueKind.Null, Item(cleared, "lastName").GetProperty("mark").ValueKind);
            Assert.Equal(JsonValueKind.Null, Item(cleared, "lastName").GetProperty("markedBy").ValueKind);

            // A reload shows the same.
            Assert.Equal("VERIFIED", Item(await Workspace(host, "worker", id), "firstName").GetProperty("mark").GetString());
            Assert.Equal(6, await host.CountEvents(id));
        }

        [Fact]
        public async Task SendingTheCurrentMarkAgain_AppendsNothing()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            int events = await host.CountEvents(id);

            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            await Marked(host, "worker", id, "nickname", null, 1);

            Assert.Equal(events, await host.CountEvents(id));
        }

        [Fact]
        public async Task ADocumentQuestion_And_ARepeatedAnswer_AreMarkedLikeAnyOther()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);

            await Marked(host, "worker", id, "lease", "MISSING_INFORMATION", 1);
            JsonElement workspace = await Marked(host, "worker", id, "children[1].childName", "VERIFIED", 1);

            Assert.Equal("MISSING_INFORMATION", Item(workspace, "lease").GetProperty("mark").GetString());
            Assert.Equal("VERIFIED", Item(workspace, "children[1].childName").GetProperty("mark").GetString());
            Assert.Equal(JsonValueKind.Null, Item(workspace, "children[0].childName").GetProperty("mark").ValueKind);
        }

        [Theory]
        [InlineData("firstName", "verified")]
        [InlineData("firstName", "DONE")]
        [InlineData("", "VERIFIED")]
        [InlineData("noSuchQuestion", "VERIFIED")]
        [InlineData("landlord", "VERIFIED")]
        [InlineData("children[2].childName", "VERIFIED")]
        [InlineData("submit", "VERIFIED")]
        public async Task AnUnknownMark_OrAKeyNotShownOnTheSubmission_IsABadRequest(string key, string mark)
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            int events = await host.CountEvents(id);

            using HttpResponseMessage response = await MarkAs(host, "worker", id, key, mark, 1);

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal(events, await host.CountEvents(id));
        }

        [Fact]
        public async Task AMarkOnASubmissionThatDoesNotExist_IsABadRequest()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);

            Assert.Equal(HttpStatusCode.BadRequest, (await MarkAs(host, "worker", id, "firstName", "VERIFIED", 2)).StatusCode);
        }

        [Fact]
        public async Task AnotherWorker_SeesTheMarksAndWhoHasTheCase_ButCannotChangeThem()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);

            JsonElement theirs = await Workspace(host, "admin", id);
            using HttpResponseMessage refused = await MarkAs(host, "admin", id, "firstName", "INCORRECT", 1);

            Assert.Equal("MWORKER", theirs.GetProperty("assignee").GetString());
            Assert.False(theirs.GetProperty("assignedToMe").GetBoolean());
            Assert.False(theirs.GetProperty("canMark").GetBoolean());
            Assert.False(theirs.GetProperty("canPickUp").GetBoolean());
            Assert.Equal("VERIFIED", Item(theirs, "firstName").GetProperty("mark").GetString());
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Equal(IntakeKeywords.AssignedToAnother, await Keyword(refused));
            Assert.True((await Workspace(host, "worker", id)).GetProperty("assignedToMe").GetBoolean());
        }

        [Fact]
        public async Task AfterARelease_TheMarksStay_AndTheNextWorkerCanChangeThem()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/release", Version(3)));

            using HttpResponseMessage released = await MarkAs(host, "worker", id, "firstName", "INCORRECT", 1);
            Assert.Equal(IntakeKeywords.ReviewNotAllowed, await Keyword(released));

            await Ok(host.Send("admin", HttpMethod.Post, $"{Route}/{id}/review", Version(4)));
            JsonElement theirs = await Workspace(host, "admin", id);
            Assert.Equal("VERIFIED", Item(theirs, "firstName").GetProperty("mark").GetString());
            Assert.Equal("MWORKER", Item(theirs, "firstName").GetProperty("markedBy").GetString());

            JsonElement changed = await Marked(host, "admin", id, "firstName", "INCORRECT", 1);
            Assert.Equal("INCORRECT", Item(changed, "firstName").GetProperty("mark").GetString());
            Assert.Equal("MADMIN", Item(changed, "firstName").GetProperty("markedBy").GetString());
        }

        [Fact]
        public async Task ACaseThatIsNoLongerUnderReview_IsReadOnly()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/escalate", Version(3)));

            JsonElement workspace = await Workspace(host, "worker", id);
            using HttpResponseMessage refused = await MarkAs(host, "worker", id, "firstName", "INCORRECT", 1);

            Assert.False(workspace.GetProperty("canMark").GetBoolean());
            Assert.Equal("VERIFIED", Item(workspace, "firstName").GetProperty("mark").GetString());
            Assert.Equal(IntakeKeywords.ReviewNotAllowed, await Keyword(refused));
        }

        [Fact]
        public async Task AResubmission_KeepsUnchangedMarks_ClearsChangedOnes_AndRefusesMarksOnTheEarlierSubmission()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            await Marked(host, "worker", id, "lastName", "INCORRECT", 1);
            await Resubmit(host, id, new { firstName = "Ada", lastName = "King", rents = "no", childCount = 2, children = new[] { new { childName = "Ann" }, new { childName = "Ben" } } });
            int pickUpVersion = (await Workspace(host, "worker", id)).GetProperty("streamVersion").GetInt32();
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/review", Version(pickUpVersion)));

            JsonElement latest = await Workspace(host, "worker", id);
            Assert.Equal(2, latest.GetProperty("submission").GetInt32());
            Assert.Equal(2, latest.GetProperty("submissions").GetArrayLength());
            Assert.Equal("VERIFIED", Item(latest, "firstName").GetProperty("mark").GetString());
            Assert.Equal(JsonValueKind.Null, Item(latest, "lastName").GetProperty("mark").ValueKind);

            using HttpResponseMessage stale = await MarkAs(host, "worker", id, "lastName", "VERIFIED", 1);
            Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
            Assert.Equal(IntakeKeywords.SubmissionSuperseded, await Keyword(stale));

            JsonElement earlier = await Workspace(host, "worker", id, submission: 1);
            Assert.False(earlier.GetProperty("isLatest").GetBoolean());
            Assert.False(earlier.GetProperty("canMark").GetBoolean());
            Assert.Equal(1, earlier.GetProperty("submission").GetInt32());
            Assert.Equal("Lovelace", Item(earlier, "lastName").GetProperty("value").GetString());
            Assert.Equal("INCORRECT", Item(earlier, "lastName").GetProperty("mark").GetString());
            Assert.Equal("MWORKER", Item(earlier, "lastName").GetProperty("markedBy").GetString());
        }

        [Fact]
        public async Task TwoResubmissions_AreEachKept_WithTheirOwnMarks()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            await Resubmit(host, id, Answers);
            await PickUpAgain(host, id);
            await Marked(host, "worker", id, "lastName", "INCORRECT", 2);
            await Resubmit(host, id, new { firstName = "Augusta", lastName = "Lovelace", rents = "no", childCount = 2, children = new[] { new { childName = "Ann" }, new { childName = "Ben" } } });

            JsonElement third = await Workspace(host, "worker", id);
            JsonElement second = await Workspace(host, "worker", id, submission: 2);
            JsonElement first = await Workspace(host, "worker", id, submission: 1);

            Assert.Equal([1, 2, 3], third.GetProperty("submissions").EnumerateArray().Select(s => s.GetProperty("number").GetInt32()));
            Assert.Equal(JsonValueKind.Null, Item(third, "firstName").GetProperty("mark").ValueKind);
            Assert.Equal("INCORRECT", Item(third, "lastName").GetProperty("mark").GetString());
            Assert.Equal("VERIFIED", Item(second, "firstName").GetProperty("mark").GetString());
            Assert.Equal("INCORRECT", Item(second, "lastName").GetProperty("mark").GetString());
            Assert.Equal(JsonValueKind.Null, Item(first, "lastName").GetProperty("mark").ValueKind);
        }

        [Fact]
        public async Task RemovingARepeatedRow_ClearsTheMarksOfTheRowsThatMoved()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "children[0].childName", "VERIFIED", 1);
            await Marked(host, "worker", id, "children[1].childName", "VERIFIED", 1);
            await Resubmit(host, id, new { firstName = "Ada", lastName = "Lovelace", rents = "no", childCount = 1, children = new[] { new { childName = "Ben" } } });

            JsonElement latest = await Workspace(host, "worker", id);

            Assert.Equal(JsonValueKind.Null, Item(latest, "children[0].childName").GetProperty("mark").ValueKind);
            Assert.DoesNotContain(Items(latest), i => i.GetProperty("key").GetString() == "children[1].childName");
        }

        [Fact]
        public async Task LatestUpdates_ListHistoryNotesAndChangedAnswers_NewestFirst_ButNotMarks()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);
            await Marked(host, "worker", id, "firstName", "VERIFIED", 1);
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/notes", JsonContent.Create(new { streamVersion = 3, text = "Called the applicant." })));
            await Resubmit(host, id, new { firstName = "Ada", lastName = "King", rents = "yes", landlord = "Acme", childCount = 2, children = new[] { new { childName = "Ann" }, new { childName = "Ben" } } });

            JsonElement workspace = await Workspace(host, "worker", id);
            JsonElement[] updates = [.. workspace.GetProperty("updates").EnumerateArray()];

            Assert.Equal(
                ["ANSWERS_CHANGED", "HISTORY", "HISTORY", "NOTE", "HISTORY", "HISTORY"],
                updates.Select(u => u.GetProperty("kind").GetString()));
            Assert.Equal(ApplicationHistoryCodes.Resubmit, updates[1].GetProperty("code").GetString());
            Assert.Equal("APPLICANT", updates[0].GetProperty("actor").GetProperty("kind").GetString());
            Assert.Equal(
                [("Do you rent?", "No", "Yes, I rent"), ("Landlord", null, "Acme"), ("Last name", "Lovelace", "King")],
                updates[0].GetProperty("changes").EnumerateArray().Select(c => (
                    c.GetProperty("label").GetString()!,
                    c.GetProperty("from").GetString(),
                    c.GetProperty("to").GetString())));
            Assert.Equal(ApplicationHistoryCodes.RequestMoreInfo, updates[2].GetProperty("code").GetString());
            Assert.Equal("Called the applicant.", updates[3].GetProperty("text").GetString());
            Assert.Equal("MWORKER", updates[3].GetProperty("actor").GetProperty("idir").GetString());
            Assert.Equal(updates[0].GetProperty("occurredAt").GetDateTimeOffset(), workspace.GetProperty("updatedAt").GetDateTimeOffset());
            Assert.Equal("Called the applicant.", Assert.Single(workspace.GetProperty("notes").EnumerateArray()).GetProperty("text").GetString());
        }

        [Fact]
        public async Task LatestUpdates_CountTheFilesASubmissionAdded()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            await Upload(host, id, "lease");
            await Upload(host, id, questionKey: null);
            await host.Submit("alice", id, 1, Answers);

            JsonElement[] updates = [.. (await Workspace(host, "worker", id)).GetProperty("updates").EnumerateArray()];

            JsonElement added = Assert.Single(updates, u => u.GetProperty("kind").GetString() == "DOCUMENTS_ADDED");
            Assert.Equal(2, added.GetProperty("documentCount").GetInt32());
            Assert.Equal("APPLICANT", added.GetProperty("actor").GetProperty("kind").GetString());
        }

        [Fact]
        public async Task AMarkThatLosesARace_IsCheckedAgainAndSaved()
        {
            RacingEventStore.Interloper = (store, id, version) =>
                store.AppendAsync(id, version, [new NotePayload { Text = "At the same moment." }.ToEvent()], "worker:MWORKER", CancellationToken.None);
            using CitizenAndStaffTestHost host = NewRacingHost();
            Guid id = await PickedUp(host);

            JsonElement workspace = await Marked(host, "worker", id, "firstName", "VERIFIED", 1);

            Assert.Equal("VERIFIED", Item(workspace, "firstName").GetProperty("mark").GetString());
            Assert.Equal(
                [ApplicationEventTypes.Submitted, ApplicationEventTypes.PickedUp, ApplicationEventTypes.NoteAdded, ApplicationEventTypes.AnswerMarked],
                await host.EventTypes(id));
        }

        [Fact]
        public async Task AMarkThatLosesARaceToARelease_IsRefused()
        {
            RacingEventStore.Interloper = (store, id, version) =>
                store.AppendAsync(id, version, [new MarkerPayload().ToEvent(ApplicationEventTypes.Released)], "worker:MWORKER", CancellationToken.None);
            using CitizenAndStaffTestHost host = NewRacingHost();
            Guid id = await PickedUp(host);

            using HttpResponseMessage refused = await MarkAs(host, "worker", id, "firstName", "VERIFIED", 1);

            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Equal(IntakeKeywords.ReviewNotAllowed, await Keyword(refused));
            Assert.DoesNotContain(ApplicationEventTypes.AnswerMarked, await host.EventTypes(id));
        }

        [Fact]
        public async Task AnotherAssigneesRefusal_NamesThatWorker()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await PickedUp(host);

            using HttpResponseMessage refused = await MarkAs(host, "admin", id, "firstName", "VERIFIED", 1);

            using JsonDocument body = JsonDocument.Parse(await refused.Content.ReadAsStringAsync());
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Contains("MWORKER", body.RootElement.GetProperty("detail").GetString(), StringComparison.Ordinal);
        }

        [Fact]
        public async Task AWorkerOverrideSubmission_IsSubmittedByThatWorker()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.InsertApplication("worker-override:client-1", IntakeFormSpecIds.ApplicationForAssistance, "worker-override");
            await host.AppendEvents(id, "worker:MAOWORKER", SubmittedEvent("""{"firstName":"Ada"}"""));

            JsonElement workspace = await Workspace(host, "worker", id);

            JsonElement by = workspace.GetProperty("submittedBy");
            Assert.Equal("WORKER", by.GetProperty("kind").GetString());
            Assert.Equal("MAOWORKER", by.GetProperty("idir").GetString());
            Assert.Equal("WORKER", workspace.GetProperty("submissions")[0].GetProperty("submittedBy").GetProperty("kind").GetString());
        }

        [Theory]
        [InlineData(true, "client@example.com", "PHONE", "250-555-0111")]
        [InlineData(false, "client@example.com", "EMAIL", "client@example.com")]
        [InlineData(false, "", null, null)]
        public async Task Contact_FallsBackFromThePhoneListToEmailToNothing(bool phones, string email, string? method, string? value)
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid profileId = Guid.NewGuid();
            MyssUserProfile profile = new()
            {
                Id = profileId,
                Subject = "worker-override:client-2",
                FirstName = "Client",
                LastName = "Two",
                DateOfBirth = new DateOnly(1990, 1, 1),
                Email = email,
                Sin = null,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow,
            };
            if (phones)
            {
                profile.Phones.Add(new MyssUserPhone { Id = Guid.NewGuid(), ProfileId = profileId, Number = "250-555-0122", Position = 1 });
                profile.Phones.Add(new MyssUserPhone { Id = Guid.NewGuid(), ProfileId = profileId, Number = "250-555-0111", Position = 0 });
            }

            await host.AddProfiles(profile);
            Guid id = await host.InsertApplication("worker-override:client-2", IntakeFormSpecIds.ApplicationForAssistance, "worker-override");
            await host.AppendEvents(id, "worker:MAOWORKER", SubmittedEvent("""{"firstName":"Ada"}"""));

            JsonElement contact = (await Workspace(host, "worker", id)).GetProperty("contact");

            Assert.Equal("Client Two", contact.GetProperty("name").GetString());
            Assert.Equal(method, contact.GetProperty("method").GetString());
            Assert.Equal(value, contact.GetProperty("value").GetString());
        }

        [Fact]
        public async Task AnIdDocumentAWorkerUploaded_IsAnAddedDocument_UnlessItWasNeverReleased()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.InsertApplication("worker-override:client-3", IntakeFormSpecIds.ApplicationForAssistance, "worker-override");
            await host.AppendEvents(id, "worker:MAOWORKER", SubmittedEvent("""{"firstName":"Ada"}"""));
            DateTimeOffset at = new(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);
            foreach ((AttachmentStatus status, int minutes) in new[]
            {
                (AttachmentStatus.Released, 1), (AttachmentStatus.Superseded, 2), (AttachmentStatus.Quarantined, 3), (AttachmentStatus.Rejected, 4),
            })
            {
                await host.AddAttachment(IdDocument(id, "worker-override:client-3", status, at.AddMinutes(minutes)));
            }

            JsonElement[] added = [.. (await Workspace(host, "worker", id)).GetProperty("updates").EnumerateArray()
                .Where(u => u.GetProperty("kind").GetString() == "DOCUMENTS_ADDED")];

            Assert.Equal([at.AddMinutes(2), at.AddMinutes(1)], added.Select(u => u.GetProperty("occurredAt").GetDateTimeOffset()));
            Assert.All(added, u =>
            {
                Assert.Equal(1, u.GetProperty("documentCount").GetInt32());
                Assert.Equal("WORKER", u.GetProperty("actor").GetProperty("kind").GetString());
                Assert.Equal("MAOWORKER", u.GetProperty("actor").GetProperty("idir").GetString());
            });
        }

        [Fact]
        public async Task FilesAreNotCountedAsAdded_WhenTheEarlierSubmissionRecordedNone()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.InsertApplication("mock-alice", FormSpecId, "client");
            Guid file = Guid.NewGuid();
            await host.AppendEvents(id, "applicant:mock-alice", SubmittedEvent("""{"firstName":"Ada"}""", attachmentIds: null));
            await host.AppendEvents(id, "applicant:mock-alice", SubmittedEvent("""{"firstName":"Ada"}""", ApplicationEventTypes.Resubmitted, [file]));

            JsonElement[] updates = [.. (await Workspace(host, "worker", id)).GetProperty("updates").EnumerateArray()];

            Assert.DoesNotContain(updates, u => u.GetProperty("kind").GetString() == "DOCUMENTS_ADDED");
        }

        [Fact]
        public async Task AChangedDocumentQuestion_IsInTheChangeList_AndADeletedFileSaysSo()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.InsertApplication("mock-alice", FormSpecId, "client");
            Guid kept = Guid.NewGuid();
            Guid deleted = Guid.NewGuid();
            Guid added = Guid.NewGuid();
            await host.AddAttachment(Supporting(id, kept, "lease-2025.pdf"));
            await host.AddAttachment(Supporting(id, added, "lease-2026.pdf"));
            await host.AppendEvents(id, "applicant:mock-alice", SubmittedEvent($$"""{"firstName":"Ada","rents":"no","lease":["{{kept}}","{{deleted}}"]}"""));
            await host.AppendEvents(id, "applicant:mock-alice", SubmittedEvent($$"""{"firstName":"Ada","rents":"no","lease":["{{kept}}","{{added}}"]}""", ApplicationEventTypes.Resubmitted));

            JsonElement update = (await Workspace(host, "worker", id)).GetProperty("updates").EnumerateArray()
                .Single(u => u.GetProperty("kind").GetString() == "ANSWERS_CHANGED");

            JsonElement change = Assert.Single(update.GetProperty("changes").EnumerateArray());
            Assert.Equal("Lease", change.GetProperty("label").GetString());
            Assert.Equal("lease-2025.pdf, File no longer available", change.GetProperty("from").GetString());
            Assert.Equal("lease-2025.pdf, lease-2026.pdf", change.GetProperty("to").GetString());
        }

        [Fact]
        public async Task ReadingAndMarking_WriteNoAnswerNoteKeyOrMarkToTheLogs()
        {
            const string Answer = "Zyxquorble-Answer-7731";
            const string NoteText = "Quokkafern-Note-5521";
            const string Key = "qkeyZeta9931";
            UseSpec($$"""
            { "display": "form", "components": [
              { "type": "textfield", "key": "{{Key}}", "label": "Distinctive", "input": true },
              { "type": "button", "key": "submit", "action": "submit", "input": true }
            ] }
            """);
            CapturingLogs logs = new();
            using CitizenAndStaffTestHost host = new(_factory, _provider, ["alice"], mockAuth: true, logs: logs);
            Guid id = await host.Create("alice");
            await host.Submit("alice", id, 1, new Dictionary<string, string> { [Key] = Answer });
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/review", Version(1)));
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/notes", JsonContent.Create(new { streamVersion = 2, text = NoteText })));
            logs.Clear();

            await Workspace(host, "worker", id);
            await Marked(host, "worker", id, Key, "INCORRECT", 1);
            await Marked(host, "worker", id, Key, "MISSING_INFORMATION", 1);
            using HttpResponseMessage refused = await MarkAs(host, "admin", id, Key, "VERIFIED", 1);
            await Workspace(host, "worker", id, submission: 1);

            string written = logs.Text;
            Assert.Contains("marked an answer", written, StringComparison.Ordinal);
            foreach (string secret in new[] { Answer, NoteText, Key, "INCORRECT", "MISSING_INFORMATION", "VERIFIED" })
            {
                Assert.DoesNotContain(secret, written, StringComparison.Ordinal);
            }
        }

        private static DomainEvent SubmittedEvent(string answers, string type = ApplicationEventTypes.Submitted, IReadOnlyList<Guid>? attachmentIds = null) =>
            new SubmittedPayload
            {
                FormSpecVersion = 1,
                Answers = JsonDocument.Parse(answers).RootElement.Clone(),
                AttachmentIds = attachmentIds,
            }.ToEvent(type);

        private static Attachment IdDocument(Guid applicationId, string owner, AttachmentStatus status, DateTimeOffset at) => new()
        {
            Id = Guid.NewGuid(),
            OwnerSubject = owner,
            FileName = "licence.pdf",
            ContentType = "application/pdf",
            SizeBytes = 8,
            StorageKey = Guid.NewGuid().ToString(),
            Status = status,
            SubmissionId = applicationId,
            UploadedAt = at,
            UploadedByIdir = "MAOWORKER",
            IdPerson = IdDocumentPerson.Applicant,
            IdSlot = IdDocumentSlot.Primary,
            IdType = "BC_ID_CARD",
        };

        private static Attachment Supporting(Guid applicationId, Guid id, string fileName) => new()
        {
            Id = id,
            OwnerSubject = "mock-alice",
            FileName = fileName,
            ContentType = "application/pdf",
            SizeBytes = 8,
            StorageKey = id.ToString(),
            Status = AttachmentStatus.Released,
            SubmissionId = applicationId,
            QuestionKey = "lease",
            UploadedAt = DateTimeOffset.UtcNow,
        };

        private static JsonElement LeaseItem(JsonElement workspace) => Item(workspace, "lease");

        private static IEnumerable<JsonElement> Items(JsonElement workspace) =>
            workspace.GetProperty("sections").EnumerateArray().SelectMany(s => s.GetProperty("items").EnumerateArray());

        private static JsonElement Item(JsonElement workspace, string key) =>
            Items(workspace).Single(i => i.GetProperty("key").GetString() == key);

        private static JsonElement Section(JsonElement workspace, string title) =>
            workspace.GetProperty("sections").EnumerateArray().Single(s => s.GetProperty("title").GetString() == title);

        private static string[] Keys(JsonElement section) =>
            [.. section.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("key").GetString()!)];

        private static async Task<Guid> Submitted(CitizenAndStaffTestHost host)
        {
            Guid id = await host.Create("alice");
            await host.Submit("alice", id, 1, Answers);
            return id;
        }

        private static async Task<Guid> PickedUp(CitizenAndStaffTestHost host)
        {
            Guid id = await Submitted(host);
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/review", Version(1)));
            return id;
        }

        private static async Task PickUpAgain(CitizenAndStaffTestHost host, Guid id)
        {
            int version = (await Workspace(host, "worker", id)).GetProperty("streamVersion").GetInt32();
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/review", Version(version)));
        }

        /// <summary>Returns the application to the applicant, who submits these answers again.</summary>
        private static async Task Resubmit(CitizenAndStaffTestHost host, Guid id, object answers)
        {
            int version = (await Workspace(host, "worker", id)).GetProperty("streamVersion").GetInt32();
            await Ok(host.Send("worker", HttpMethod.Post, $"{Route}/{id}/request-more-info", Version(version)));
            using HttpResponseMessage mine = await host.Send("alice", HttpMethod.Get, $"/v1/intake/applications/{id}");
            int rowVersion = (await Payload(mine)).GetProperty("version").GetInt32();
            await host.Submit("alice", id, rowVersion, answers);
        }

        private static async Task<Guid> Upload(CitizenAndStaffTestHost host, Guid id, string? questionKey)
        {
            var form = new MultipartFormDataContent();
            var file = new ByteArrayContent("%PDF-1.7 doc"u8.ToArray());
            file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
            form.Add(file, "file", questionKey is null ? "other.pdf" : $"{questionKey}.pdf");
            if (questionKey is not null)
            {
                form.Add(new StringContent(questionKey), "questionKey");
            }

            using HttpResponseMessage upload = await host.Send("alice", HttpMethod.Post, $"/v1/intake/applications/{id}/attachments", form);
            Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
            return (await Payload(upload)).GetProperty("id").GetGuid();
        }

        private static async Task<JsonElement> Workspace(CitizenAndStaffTestHost host, string persona, Guid id, int? submission = null)
        {
            string query = submission is null ? string.Empty : $"?submission={submission}";
            using HttpResponseMessage response = await host.Send(persona, HttpMethod.Get, $"{Route}/{id}/workspace{query}");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return await Payload(response);
        }

        private static Task<HttpResponseMessage> MarkAs(CitizenAndStaffTestHost host, string persona, Guid id, string key, string? mark, int submission) =>
            host.Send(persona, HttpMethod.Post, $"{Route}/{id}/marks", JsonContent.Create(new { key, mark, submission }));

        private static async Task<JsonElement> Marked(CitizenAndStaffTestHost host, string persona, Guid id, string key, string? mark, int submission)
        {
            using HttpResponseMessage response = await MarkAs(host, persona, id, key, mark, submission);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return await Payload(response);
        }

        private static JsonContent Version(int streamVersion) => JsonContent.Create(new { streamVersion });

        private static async Task Ok(Task<HttpResponseMessage> send)
        {
            using HttpResponseMessage response = await send;
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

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

        private void UseSpec(string spec)
        {
            _provider.LatestResult = FakeFormSpecProvider.Spec(FormSpecId, 1, spec);
            _provider.VersionResult = FakeFormSpecProvider.Spec(FormSpecId, 1, spec);
        }

        private CitizenAndStaffTestHost NewHost() => new(_factory, _provider, ["alice", "bob"], mockAuth: true);

        private CitizenAndStaffTestHost NewRacingHost() =>
            new(_factory, _provider, ["alice", "bob"], mockAuth: true, eventStore: inner => new RacingEventStore(inner));

        /// <summary>Keeps every log entry written through ILogger: its message, its values and any exception.</summary>
        private sealed class CapturingLogs : Microsoft.Extensions.Logging.ILoggerProvider
        {
            private readonly System.Collections.Concurrent.ConcurrentQueue<string> _entries = new();

            public string Text => string.Join("\n", _entries);

            public void Clear() => _entries.Clear();

            public Microsoft.Extensions.Logging.ILogger CreateLogger(string categoryName) => new Logger(_entries);

            public void Dispose()
            {
            }

            private sealed class Logger(System.Collections.Concurrent.ConcurrentQueue<string> entries) : Microsoft.Extensions.Logging.ILogger
            {
                public IDisposable? BeginScope<TState>(TState state)
                    where TState : notnull => null;

                public bool IsEnabled(Microsoft.Extensions.Logging.LogLevel logLevel) => true;

                public void Log<TState>(
                    Microsoft.Extensions.Logging.LogLevel logLevel,
                    Microsoft.Extensions.Logging.EventId eventId,
                    TState state,
                    Exception? exception,
                    Func<TState, Exception?, string> formatter)
                {
                    string values = state is IEnumerable<KeyValuePair<string, object?>> pairs
                        ? string.Join(" ", pairs.Select(p => $"{p.Key}={p.Value}"))
                        : string.Empty;
                    entries.Enqueue($"{formatter(state, exception)} {values} {exception}");
                }
            }
        }

        /// <summary>
        /// Lets another write land just before the first mark is appended, so
        /// the mark's append finds the stream moved on.
        /// </summary>
        private sealed class RacingEventStore(IEventStore inner) : IEventStore
        {
            private static int _raced;

            public static Func<IEventStore, Guid, int, Task<int>>? Interloper
            {
                get;
                set
                {
                    field = value;
                    _raced = 0;
                }
            }

            public async Task<int> AppendAsync(Guid streamId, int expectedVersion, IReadOnlyList<DomainEvent> events, string actor, CancellationToken cancellationToken)
            {
                if (events.Any(e => e.Type == ApplicationEventTypes.AnswerMarked)
                    && Interloper is not null
                    && Interlocked.Exchange(ref _raced, 1) == 0)
                {
                    await Interloper(inner, streamId, expectedVersion);
                }

                return await inner.AppendAsync(streamId, expectedVersion, events, actor, cancellationToken);
            }

            public Task<EventStream> LoadAsync(Guid streamId, CancellationToken cancellationToken) => inner.LoadAsync(streamId, cancellationToken);

            public Task<IReadOnlyDictionary<Guid, EventStream>> LoadManyAsync(IReadOnlyCollection<Guid> streamIds, CancellationToken cancellationToken) =>
                inner.LoadManyAsync(streamIds, cancellationToken);
        }
    }
}
