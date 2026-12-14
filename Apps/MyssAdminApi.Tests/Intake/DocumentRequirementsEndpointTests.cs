extern alias citizen;

namespace Myss.AdminApi.Tests.Intake
{
    using System.Net;
    using System.Net.Http.Headers;
    using System.Text.Json;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.AdminApi.Tests.TestSupport;

    /// <summary>
    /// The document submission status (MYSS-367): a citizen uploads files for
    /// the form's document questions in MyssApi, and a worker sees here which
    /// were submitted. Nothing but the form names the documents.
    /// </summary>
    public class DocumentRequirementsEndpointTests : IClassFixture<WebApplicationFactory<Startup>>
    {
        private const string Route = "/v1/intake/review/applications";

        private const string FormSpecId = citizen::Myss.Api.Intake.IntakeService.FormSpecId;

        private const string Spec = """
        {
          "display": "form",
          "components": [
            { "type": "textfield", "key": "firstName", "input": true },
            { "type": "bcgovDocumentUpload", "key": "proofOfRent", "label": "Proof of rent", "input": true },
            { "type": "panel", "key": "work", "components": [
              { "type": "bcgovDocumentUpload", "key": "employmentRecord", "label": "Employment record", "input": true }
            ] },
            { "type": "bcgovDocumentUpload", "key": "partnerId", "label": "Partner's ID", "input": true,
              "conditional": { "show": true, "when": "firstName", "eq": "Partnered" } },
            { "type": "bcgovDocumentUpload", "key": "staffOnly", "label": "Staff only", "input": true,
              "properties": { "myssChannels": { "client": { "show": false } } } },
            { "type": "button", "key": "submit", "action": "submit", "input": true }
          ]
        }
        """;

        private readonly WebApplicationFactory<Startup> _factory;
        private readonly FakeFormSpecProvider _provider = new();

        /// <summary>Initializes a new instance of the <see cref="DocumentRequirementsEndpointTests"/> class.</summary>
        /// <param name="factory">The injected in-memory host factory.</param>
        public DocumentRequirementsEndpointTests(WebApplicationFactory<Startup> factory)
        {
            _factory = factory;
            UseSpec(Spec);
        }

        [Fact]
        public async Task EachDocumentTheFormAskedFor_IsListedWithItsStatus_ThenTheGeneralUploader()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            Guid rent = await Upload(host, id, "proofOfRent");
            await host.Submit("alice", id, 1, new { firstName = "Ada" });

            Assert.Equal(
                [("Proof of rent", true), ("Employment record", false), ("Generic Uploader", false)],
                await Statuses(host, id));

            using HttpResponseMessage response = await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/document-requirements");
            JsonElement first = (await Payload(response))[0];
            Assert.Equal("proofOfRent", first.GetProperty("questionKey").GetString());
            Assert.Equal(rent, Assert.Single(first.GetProperty("attachmentIds").EnumerateArray().ToList()).GetGuid());
        }

        [Fact]
        public async Task AGeneralFile_CountsOnlyForTheGeneralUploader()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            await Upload(host, id, questionKey: null);
            await host.Submit("alice", id, 1, new { firstName = "Ada" });

            Assert.Equal(
                [("Proof of rent", false), ("Employment record", false), ("Generic Uploader", true)],
                await Statuses(host, id));
        }

        [Fact]
        public async Task AQuestionTheAnswersShowed_IsListed()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            await host.Submit("alice", id, 1, new { firstName = "Partnered" });

            Assert.Contains(("Partner's ID", false), await Statuses(host, id));
        }

        [Fact]
        public async Task AFormWithNoDocumentQuestions_ListsTheGeneralUploaderAlone()
        {
            UseSpec("""{ "display": "form", "components": [ { "type": "textfield", "key": "firstName", "input": true } ] }""");
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            await host.Submit("alice", id, 1, new { firstName = "Ada" });

            Assert.Equal([("Generic Uploader", false)], await Statuses(host, id));
        }

        [Fact]
        public async Task ADraft_IsNotFound_AndACitizenIsForbidden()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");

            using HttpResponseMessage worker = await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/document-requirements");
            using HttpResponseMessage citizen = await host.Send("alice", HttpMethod.Get, $"{Route}/{id}/document-requirements");

            Assert.Equal(HttpStatusCode.NotFound, worker.StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, citizen.StatusCode);
        }

        [Fact]
        public async Task WhenTheFormCannotBeRead_ItIsABadGateway()
        {
            using CitizenAndStaffTestHost host = NewHost();
            Guid id = await host.Create("alice");
            await host.Submit("alice", id, 1, new { firstName = "Ada" });
            _provider.VersionResult = null;

            using HttpResponseMessage response = await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/document-requirements");

            Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        }

        private static async Task<List<(string Label, bool Submitted)>> Statuses(CitizenAndStaffTestHost host, Guid id)
        {
            using HttpResponseMessage response = await host.Send("worker", HttpMethod.Get, $"{Route}/{id}/document-requirements");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await Payload(response)).EnumerateArray()
                .Select(row => (row.GetProperty("label").GetString()!, row.GetProperty("submitted").GetBoolean()))
                .ToList();
        }

        private static async Task<Guid> Upload(CitizenAndStaffTestHost host, Guid id, string? questionKey)
        {
            var form = new MultipartFormDataContent();
            var file = new ByteArrayContent("%PDF-1.7 doc"u8.ToArray());
            file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
            form.Add(file, "file", "doc.pdf");
            if (questionKey is not null)
            {
                form.Add(new StringContent(questionKey), "questionKey");
            }

            using HttpResponseMessage upload = await host.Send(
                "alice", HttpMethod.Post, $"/v1/intake/applications/{id}/attachments", form);
            Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
            return (await Payload(upload)).GetProperty("id").GetGuid();
        }

        private static async Task<JsonElement> Payload(HttpResponseMessage response)
        {
            using JsonDocument body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return body.RootElement.GetProperty("payload").Clone();
        }

        private void UseSpec(string spec)
        {
            _provider.LatestResult = FakeFormSpecProvider.Spec(FormSpecId, 1, spec);
            _provider.VersionResult = FakeFormSpecProvider.Spec(FormSpecId, 1, spec);
        }

        private CitizenAndStaffTestHost NewHost() => new(_factory, _provider, ["alice", "bob"], mockAuth: true);
    }
}
