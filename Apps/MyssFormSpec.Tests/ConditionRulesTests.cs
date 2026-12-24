namespace Myss.FormSpec.Tests
{
    using System.Text.Json;
    using System.Text.Json.Nodes;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// A component behind a list of conditions, joined with AND or OR. The cases are those
    /// of <c>Shared/validation/condition-specs.json</c>, which the browser's copy also runs.
    /// </summary>
    public class ConditionRulesTests
    {
        private static readonly JsonElement Shared = JsonDocument.Parse(
            File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "condition-specs.json"))).RootElement;

        public static TheoryData<string> VisibilityCases() => Names("visibilityCases");

        public static TheoryData<string> PublishCases() => Names("publishCases");

        [Fact]
        public void ValidateSpecStructure_AcceptsEverySharedOperator()
        {
            foreach (JsonElement name in Shared.GetProperty("operators").EnumerateArray())
            {
                JsonElement spec = Json($$"""
                    { "components": [ { "type": "radio", "key": "a" }, { "type": "textfield", "key": "x",
                      "conditional": { "conditions": [ { "component": "a", "operator": "{{name.GetString()}}", "value": "1" } ] } } ] }
                    """);

                Assert.Empty(FormSpecValidator.ValidateSpecStructure(spec));
            }
        }

        // The question under test is required and left blank, so it is reported
        // exactly when the conditions show it. Errors on the other questions do not
        // count: a checkbox group refuses the bare list some cases answer it with.
        [Theory]
        [MemberData(nameof(VisibilityCases))]
        public void Validate_RequiresTheQuestionOnlyWhenTheConditionsShowIt(string name)
        {
            JsonElement item = Case("visibilityCases", name);
            JsonObject spec = new()
            {
                ["components"] = new JsonArray(
                    Field("radio", "a"),
                    Field("radio", "b"),
                    Field("number", "n"),
                    Field("checkbox", "c"),
                    Field("selectboxes", "m"),
                    new JsonObject
                    {
                        ["type"] = "textfield",
                        ["key"] = "target",
                        ["validate"] = new JsonObject { ["required"] = true },
                        ["conditional"] = JsonNode.Parse(item.GetProperty("conditional").GetRawText()),
                    }),
            };

            IReadOnlyList<ValidationErrorModel> errors =
                FormSpecValidator.Validate(JsonSerializer.SerializeToElement(spec), item.GetProperty("answers"));

            Assert.Equal(item.GetProperty("visible").GetBoolean(), errors.Any(e => e.Field == "target"));
        }

        [Theory]
        [MemberData(nameof(PublishCases))]
        public void ValidateSpecStructure_ReportsTheSharedCasesProblems(string name)
        {
            JsonElement item = Case("publishCases", name);

            IReadOnlyList<ValidationErrorModel> errors = FormSpecValidator.ValidateSpecStructure(item.GetProperty("spec"));

            Assert.Equal(item.GetProperty("problems").EnumerateArray().Select(p => p.GetString()!), errors.Select(e => e.Message));
            Assert.All(errors, e => Assert.Equal(FormSpecStructureKeywords.ConditionsInvalid, e.Keyword));
            Assert.All(errors, e => Assert.Equal("x", e.Field));
        }

        [Fact]
        public void ValidateSpecStructure_RefusesAConditionOnAQuestionTheFormDoesNotHave()
        {
            ValidationErrorModel error = Assert.Single(FormSpecValidator.ValidateSpecStructure(Json("""
                { "components": [
                  { "type": "radio", "key": "a" },
                  { "type": "textfield", "key": "x", "conditional": { "conjunction": "any", "conditions": [
                    { "component": "a", "operator": "isEqual", "value": "yes" },
                    { "component": "gone", "operator": "isEqual", "value": "yes" } ] } } ] }
                """)));

            Assert.Equal(FormSpecStructureKeywords.ConditionalUnknownField, error.Keyword);
            Assert.Equal("gone", error.Field);
        }

        [Fact]
        public void ValidateSpecStructure_RefusesAConditionOnAQuestionHiddenForTheChannel()
        {
            ValidationErrorModel error = Assert.Single(FormSpecValidator.ValidateSpecStructure(Json("""
                { "components": [
                  { "type": "radio", "key": "a" },
                  { "type": "radio", "key": "b", "properties": { "myssChannels": { "client": { "show": false } } } },
                  { "type": "textfield", "key": "x", "conditional": { "conditions": [
                    { "component": "a", "operator": "isEqual", "value": "yes" },
                    { "component": "b", "operator": "isEqual", "value": "yes" } ] } } ] }
                """)));

            Assert.Equal("\"x\" depends on \"b\", which is hidden for the client channel.", error.Message);
        }

        // AND and OR are mixed by giving a panel one list and its question another.
        [Theory]
        [InlineData("yes", "no", "yes", true)]
        [InlineData("yes", "no", "no", false)]
        [InlineData("no", "yes", "yes", false)]
        public void Validate_AppliesAPanelsConditionsAndItsQuestionsOwn(string a, string b, string c, bool visible)
        {
            JsonElement spec = Json("""
                { "components": [
                  { "type": "radio", "key": "a" }, { "type": "radio", "key": "b" }, { "type": "radio", "key": "c" },
                  { "type": "panel", "key": "p",
                    "conditional": { "conjunction": "all", "conditions": [ { "component": "a", "operator": "isEqual", "value": "yes" } ] },
                    "components": [ { "type": "textfield", "key": "target", "validate": { "required": true },
                      "conditional": { "conjunction": "all", "conditions": [
                        { "component": "b", "operator": "isEqual", "value": "no" },
                        { "component": "c", "operator": "isEqual", "value": "yes" } ] } } ] } ] }
                """);

            IReadOnlyList<ValidationErrorModel> errors =
                FormSpecValidator.Validate(spec, JsonSerializer.SerializeToElement(new { a, b, c }));

            Assert.Equal(visible ? 1 : 0, errors.Count);
        }

        [Fact]
        public void Validate_ReadsARowsConditionsFromTheRowThenTheWholeForm()
        {
            JsonElement spec = Json("""
                { "components": [
                  { "type": "number", "key": "count" }, { "type": "radio", "key": "a" },
                  { "type": "bcgovRepeatSection", "key": "rows", "properties": { "myssRepeatCount": "count" }, "components": [
                    { "type": "radio", "key": "own" },
                    { "type": "textfield", "key": "target", "validate": { "required": true },
                      "conditional": { "conjunction": "all", "conditions": [
                        { "component": "a", "operator": "isEqual", "value": "yes" },
                        { "component": "own", "operator": "isEqual", "value": "yes" } ] } } ] } ] }
                """);

            IReadOnlyList<ValidationErrorModel> errors = FormSpecValidator.Validate(
                spec, Json("""{ "count": 2, "a": "yes", "rows": [ { "own": "no" }, { "own": "yes" } ] }"""));

            Assert.Equal("rows[1].target", Assert.Single(errors).Field);
        }

        [Fact]
        public void TheKeyword_IsTrustedFromAStrapiRefusal()
        {
            Assert.Contains(FormSpecStructureKeywords.ConditionsInvalid, FormSpecStructureKeywords.LifecycleKeywords);
        }

        private static JsonObject Field(string type, string key) => new() { ["type"] = type, ["key"] = key };

        private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;

        private static JsonElement Case(string section, string name) =>
            Shared.GetProperty(section).EnumerateArray().Single(c => c.GetProperty("name").GetString() == name);

        private static TheoryData<string> Names(string section)
        {
            TheoryData<string> names = [];
            foreach (JsonElement item in Shared.GetProperty(section).EnumerateArray())
            {
                names.Add(item.GetProperty("name").GetString()!);
            }

            return names;
        }
    }
}
