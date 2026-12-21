namespace Myss.FormSpec.Tests
{
    using System.Text.Json;
    using Myss.FormSpec;

    /// <summary>
    /// The questions a worker reviews (worker assessment tool R4, R5, R7):
    /// which are listed, how answers read, how they group into sections, and
    /// how a section's status follows from its marks. All data is synthetic.
    /// </summary>
    public class ReviewQuestionsTests
    {
        private const string Category = ReviewQuestions.DefaultCategoryProperty;

        private static readonly JsonElement TaggedSpec = Json("""
        {
          "display": "wizard",
          "components": [
            { "type": "panel", "key": "page1", "components": [
              { "type": "textfield", "key": "firstName", "label": "<strong>First</strong> name", "input": true,
                "properties": { "eligibilityCategory": "Identity" } },
              { "type": "number", "key": "rent", "label": "Monthly rent", "input": true,
                "properties": { "eligibilityCategory": " Shelter " } },
              { "type": "textfield", "key": "nickname", "label": "Nickname", "input": true }
            ] },
            { "type": "panel", "key": "page2", "components": [
              { "type": "textfield", "key": "sin", "label": "SIN", "input": true,
                "properties": { "eligibilityCategory": "identity" } },
              { "type": "bcgovDocumentUpload", "key": "lease", "label": "Lease", "input": true,
                "properties": { "eligibilityCategory": "Shelter" } },
              { "type": "textfield", "key": "blankCategory", "label": "Blank", "input": true,
                "properties": { "eligibilityCategory": "   " } },
              { "type": "textfield", "key": "hiddenTagged", "label": "Hidden", "input": true, "hidden": true,
                "properties": { "eligibilityCategory": "Assets" } },
              { "type": "textfield", "key": "car", "label": "Car", "input": true,
                "conditional": { "show": true, "when": "rent", "eq": "1" },
                "properties": { "eligibilityCategory": "Assets" } },
              { "type": "button", "key": "submit", "input": true }
            ] }
          ]
        }
        """);

        [Fact]
        public void Group_FollowsTheOrderCategoriesFirstAppear_WithOtherLast_AndDropsCategoriesNothingShowed()
        {
            IReadOnlyList<ReviewSection> sections = Sections(TaggedSpec, """{ "firstName": "Ada", "rent": 900, "sin": "046454286", "lease": ["f1"] }""");

            Assert.Equal(["Identity", "Shelter", "Other"], sections.Select(s => s.Title));
            Assert.Equal(["firstName", "sin"], sections[0].Questions.Select(q => q.Key));
            Assert.Equal(["rent", "lease"], sections[1].Questions.Select(q => q.Key));
            Assert.Equal(["nickname", "blankCategory"], sections[2].Questions.Select(q => q.Key));
            Assert.Equal(["category-identity", "category-shelter", "other"], sections.Select(s => s.Id));
        }

        [Fact]
        public void Group_ShowsACategoryWhenAQuestionInItShows()
        {
            IReadOnlyList<ReviewSection> sections = Sections(TaggedSpec, """{ "rent": 1 }""");

            Assert.Equal(["Identity", "Shelter", "Assets", ReviewQuestions.OtherTitle], sections.Select(s => s.Title));
        }

        [Fact]
        public void AFormWithNoCategories_IsOneApplicationSection()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "textfield", "key": "a", "label": "A", "input": true },
              { "type": "textfield", "key": "b", "label": "B", "input": true }
            ] }
            """);

            ReviewSection section = Assert.Single(Sections(spec, "{}"));

            Assert.Equal(ReviewQuestions.ApplicationTitle, section.Title);
            Assert.Equal(["a", "b"], section.Questions.Select(q => q.Key));
        }

        [Fact]
        public void NoQuestions_NoSections()
        {
            Assert.Empty(ReviewQuestions.Group([]));
        }

        [Fact]
        public void TheCategoryPropertyName_IsTheCallers()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "textfield", "key": "a", "input": true, "properties": { "section": "Income", "eligibilityCategory": "Other thing" } }
            ] }
            """);

            ReviewQuestion question = Assert.Single(ReviewQuestions.List(spec, Json("{}"), "section"));

            Assert.Equal("Income", question.Category);
        }

        [Fact]
        public void HiddenQuestions_AreLeftOut_ByFlag_ByContainer_AndByConditional()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "radio", "key": "rents", "label": "Rents?", "input": true, "values": [ { "label": "Yes", "value": "yes" } ] },
              { "type": "textfield", "key": "landlord", "label": "Landlord", "input": true,
                "conditional": { "show": true, "when": "rents", "eq": "yes" } },
              { "type": "panel", "key": "staff", "hidden": true, "components": [
                { "type": "textfield", "key": "inner", "input": true }
              ] },
              { "type": "textfield", "key": "flagged", "hidden": true, "input": true },
              { "type": "hidden", "key": "tracking", "input": true },
              { "type": "content", "key": "intro", "html": "<p>Hi</p>" }
            ] }
            """);

            Assert.Equal(["rents"], Keys(spec, """{ "rents": "no", "inner": "x", "flagged": "y", "tracking": "z" }"""));
            Assert.Equal(["rents", "landlord"], Keys(spec, """{ "rents": "yes" }"""));
        }

        [Fact]
        public void Labels_ArePlainText_AndFallBackToTheKey()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "textfield", "key": "a", "label": "<p>Your <em>legal</em>&nbsp;name &amp; <scr<script>ipt>initials</p>", "input": true },
              { "type": "textfield", "key": "b", "input": true }
            ] }
            """);

            IReadOnlyList<ReviewQuestion> questions = ReviewQuestions.List(spec, Json("{}"), Category);

            Assert.Equal("Your legal name & iptinitials", questions[0].Label);
            Assert.Equal("b", questions[1].Label);
        }

        [Fact]
        public void Answers_ReadAsTheWorkerShouldSeeThem()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "bcgovRadio", "key": "gender", "input": true, "values": [ { "label": "Woman/Girl", "value": "woman" } ] },
              { "type": "radio", "key": "kids", "input": true, "values": [ { "label": "<b>Ten</b>", "value": "10" } ] },
              { "type": "select", "key": "relationship", "input": true, "data": { "values": [ { "label": "Single", "value": "single" } ] } },
              { "type": "select", "key": "langs", "multiple": true, "input": true, "data": { "values": [
                { "label": "English", "value": "en" }, { "label": "French", "value": "fr" } ] } },
              { "type": "selectboxes", "key": "needs", "input": true, "values": [
                { "label": "Food", "value": "food" }, { "label": "Shelter", "value": "shelter" } ] },
              { "type": "selectboxes", "key": "noneTicked", "input": true, "values": [ { "label": "Food", "value": "food" } ] },
              { "type": "checkbox", "key": "agree", "input": true },
              { "type": "checkbox", "key": "disagree", "input": true },
              { "type": "number", "key": "count", "input": true },
              { "type": "currency", "key": "income", "input": true },
              { "type": "datetime", "key": "born", "input": true },
              { "type": "textfield", "key": "moved", "input": true, "properties": { "myssValidator": "date" } },
              { "type": "day", "key": "arrived", "input": true },
              { "type": "textfield", "key": "blank", "input": true },
              { "type": "textfield", "key": "missing", "input": true },
              { "type": "radio", "key": "unlisted", "input": true, "values": [ { "label": "A", "value": "a" } ] }
            ] }
            """);
            JsonElement answers = Json("""
            {
              "gender": "woman", "kids": 10, "relationship": "single", "langs": ["fr", "en"],
              "needs": { "food": true, "shelter": false }, "noneTicked": { "food": false },
              "agree": true, "disagree": false, "count": 12345.5, "income": 1500,
              "born": "1990-01-02T00:00:00-08:00", "moved": "2024-12-31", "arrived": "03/04/2020",
              "blank": "  ", "unlisted": "zzz"
            }
            """);

            Dictionary<string, string?> values = ReviewQuestions.List(spec, answers, Category).ToDictionary(q => q.Key, q => q.Value);

            Assert.Equal("Woman/Girl", values["gender"]);
            Assert.Equal("Ten", values["kids"]);
            Assert.Equal("Single", values["relationship"]);
            Assert.Equal("French, English", values["langs"]);
            Assert.Equal("Food", values["needs"]);
            Assert.Null(values["noneTicked"]);
            Assert.Equal("Yes", values["agree"]);
            Assert.Equal("No", values["disagree"]);
            Assert.Equal("12,345.5", values["count"]);
            Assert.Equal("$1,500.00", values["income"]);
            Assert.Equal("January 2, 1990", values["born"]);
            Assert.Equal("December 31, 2024", values["moved"]);
            Assert.Equal("March 4, 2020", values["arrived"]);
            Assert.Null(values["blank"]);
            Assert.Null(values["missing"]);
            Assert.Equal("zzz", values["unlisted"]);
        }

        [Fact]
        public void ADocumentQuestion_CarriesItsFileIds_AndNoValue()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "bcgovDocumentUpload", "key": "lease", "label": "Lease", "input": true },
              { "type": "bcgovDocumentUpload", "key": "payslip", "label": "Payslip", "input": true }
            ] }
            """);

            IReadOnlyList<ReviewQuestion> questions = ReviewQuestions.List(spec, Json("""{ "lease": ["f1", "f2"] }"""), Category);

            Assert.True(questions[0].IsDocuments);
            Assert.Null(questions[0].Value);
            Assert.Equal(["f1", "f2"], questions[0].FileIds);
            Assert.True(questions[1].IsDocuments);
            Assert.Empty(questions[1].FileIds);
        }

        [Fact]
        public void ARepeatSection_GivesEachRowItsOwnQuestions_NamedByRow()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "number", "key": "childCount", "label": "Children", "input": true },
              { "type": "bcgovRepeatSection", "key": "children", "label": "Children",
                "properties": { "myssRepeatCount": "childCount", "myssRowLabel": "Child", "eligibilityCategory": "Family" },
                "components": [
                  { "type": "textfield", "key": "childFirstName", "label": "First name", "input": true,
                    "properties": { "eligibilityCategory": "Family" } },
                  { "type": "radio", "key": "inSchool", "label": "In school?", "input": true,
                    "values": [ { "label": "Yes", "value": "yes" } ] },
                  { "type": "textfield", "key": "school", "label": "School", "input": true,
                    "conditional": { "show": true, "when": "inSchool", "eq": "yes" } }
                ] }
            ] }
            """);

            IReadOnlyList<ReviewQuestion> questions = ReviewQuestions.List(spec, Json("""
            { "childCount": 2, "children": [
              { "childFirstName": "Ann", "inSchool": "no" },
              { "childFirstName": "Ben", "inSchool": "yes", "school": "Elm" }
            ] }
            """), Category);

            Assert.Equal(
                ["childCount", "children[0].childFirstName", "children[0].inSchool", "children[1].childFirstName", "children[1].inSchool", "children[1].school"],
                questions.Select(q => q.Key));
            Assert.Null(questions[0].RowLabel);
            Assert.Equal("Child 1", questions[1].RowLabel);
            Assert.Equal("Child 2", questions[5].RowLabel);
            Assert.Equal("Elm", questions[5].Value);
            Assert.Equal("Family", questions[3].Category);
        }

        [Fact]
        public void ARepeatSectionWithoutARowLabel_UsesItsLabel()
        {
            JsonElement spec = Json("""
            { "components": [
              { "type": "bcgovRepeatSection", "key": "kids", "label": "Kid",
                "components": [ { "type": "textfield", "key": "name", "input": true } ] }
            ] }
            """);

            ReviewQuestion question = Assert.Single(ReviewQuestions.List(spec, Json("""{ "kids": [ { "name": "A" } ] }"""), Category));

            Assert.Equal("Kid 1", question.RowLabel);
        }

        [Theory]
        [InlineData(new[] { "", "" }, ReviewSectionStatuses.ToDo)]
        [InlineData(new[] { "VERIFIED", "" }, ReviewSectionStatuses.InProgress)]
        [InlineData(new[] { "INCORRECT", "" }, ReviewSectionStatuses.InProgress)]
        [InlineData(new[] { "VERIFIED", "VERIFIED" }, ReviewSectionStatuses.Verified)]
        [InlineData(new[] { "VERIFIED", "INCORRECT" }, ReviewSectionStatuses.NeedsAttention)]
        [InlineData(new[] { "MISSING_INFORMATION", "VERIFIED" }, ReviewSectionStatuses.NeedsAttention)]
        public void ASectionsStatus_FollowsItsMarks(string[] marks, string expected)
        {
            Assert.Equal(expected, ReviewSectionStatuses.Of(marks.Select(m => m.Length == 0 ? null : m)));
        }

        [Fact]
        public void OnlyTheThreeMarksAreKnown()
        {
            Assert.True(ReviewMarks.IsKnown("VERIFIED"));
            Assert.True(ReviewMarks.IsKnown("INCORRECT"));
            Assert.True(ReviewMarks.IsKnown("MISSING_INFORMATION"));
            Assert.False(ReviewMarks.IsKnown("verified"));
            Assert.False(ReviewMarks.IsKnown(null));
        }

        private static IReadOnlyList<ReviewSection> Sections(JsonElement spec, string answers) =>
            ReviewQuestions.Group(ReviewQuestions.List(spec, Json(answers), Category));

        private static string[] Keys(JsonElement spec, string answers) =>
            [.. ReviewQuestions.List(spec, Json(answers), Category).Select(q => q.Key)];

        private static JsonElement Json(string json) => JsonDocument.Parse(json).RootElement.Clone();
    }
}
