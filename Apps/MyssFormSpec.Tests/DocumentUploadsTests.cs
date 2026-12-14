namespace Myss.FormSpec.Tests
{
    using System.Text.Json;
    using Myss.FormSpec;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// Document upload questions: found by type wherever they sit in the form,
    /// answered only by the files linked to them.
    /// </summary>
    public class DocumentUploadsTests
    {
        private static readonly Guid FileId = Guid.Parse("11111111-2222-3333-4444-555555555555");

        private static readonly JsonElement Spec = Json("""
        {
          "display": "wizard",
          "components": [
            { "type": "panel", "key": "page1", "components": [
              { "type": "radio", "key": "rents", "input": true },
              { "type": "bcgovDocumentUpload", "key": "proofOfRent", "label": "Proof of rent", "input": true,
                "validate": { "required": true },
                "conditional": { "show": true, "when": "rents", "eq": "yes" } }
            ] },
            { "type": "panel", "key": "page2", "components": [
              { "type": "columns", "key": "cols", "columns": [
                { "components": [ { "type": "bcgovDocumentUpload", "key": "bankStatement", "input": true } ] }
              ] },
              { "type": "bcgovDocumentUpload", "key": "retired", "label": "Retired", "hidden": true, "input": true }
            ] }
          ]
        }
        """);

        [Theory]
        [InlineData("yes", true)]
        [InlineData("no", false)]
        public void Find_ReadsEveryQuestion_InFormOrder_WithWhetherItShows(string rents, bool visible)
        {
            IReadOnlyList<DocumentUploadQuestion> found = DocumentUploads.Find(Spec, Json($$"""{ "rents": "{{rents}}" }"""));

            Assert.Equal(
                [
                    new DocumentUploadQuestion("proofOfRent", "Proof of rent", visible),
                    new DocumentUploadQuestion("bankStatement", "bankStatement", true),
                    new DocumentUploadQuestion("retired", "Retired", false),
                ],
                found);
        }

        [Fact]
        public void WithFiles_ReplacesWhatTheClientSent()
        {
            JsonElement sent = Json("""{ "rents": "yes", "proofOfRent": ["made-up"], "bankStatement": ["made-up"] }""");

            JsonElement filled = Fill(sent, ("proofOfRent", FileId));

            Assert.Equal("yes", filled.GetProperty("rents").GetString());
            Assert.Equal(FileId, Assert.Single(filled.GetProperty("proofOfRent").EnumerateArray().ToList()).GetGuid());
            Assert.False(filled.TryGetProperty("bankStatement", out _));
        }

        [Theory]
        [InlineData("""{ "rents": "yes" }""", true)]
        [InlineData("""{ "rents": "yes", "proofOfRent": [] }""", true)]
        [InlineData("""{ "rents": "no" }""", false)]
        [InlineData("""{ "rents": "yes", "proofOfRent": ["11111111-2222-3333-4444-555555555555"] }""", false)]
        public void ARequiredQuestion_NeedsAFile_WhileItShows(string answers, bool refused)
        {
            IReadOnlyList<ValidationErrorModel> errors = FormSpecValidator.Validate(Spec, Json(answers));

            Assert.Equal(
                refused ? [("proofOfRent", ValidationKeywords.FieldRequired)] : [],
                errors.Select(e => (e.Field, e.Keyword)));
        }

        [Fact]
        public void AnAnswerThatIsNotAList_IsTheWrongType()
        {
            ValidationErrorModel error = Assert.Single(
                FormSpecValidator.Validate(Spec, Json("""{ "bankStatement": "a.pdf" }""")));

            Assert.Equal(ValidationKeywords.FieldWrongType, error.Keyword);
        }

        private static JsonElement Fill(JsonElement answers, params (string Key, Guid Id)[] files) =>
            DocumentUploads.WithFiles(answers, DocumentUploads.Find(Spec, answers), files.ToLookup(f => f.Key, f => f.Id));

        private static JsonElement Json(string json)
        {
            using JsonDocument document = JsonDocument.Parse(json);
            return document.RootElement.Clone();
        }
    }
}
