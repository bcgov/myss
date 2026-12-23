namespace Myss.FormSpec.Tests
{
    using System.Text.Json;
    using Myss.FormSpec;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// Multiple-answer questions (Form.io's <c>selectboxes</c>, MYSS-400): the
    /// answer is one boolean per option; a required question needs one ticked;
    /// an exclusive option is ticked alone; and a follow-up question can hang
    /// off each option.
    /// </summary>
    public class SelectBoxesTests
    {
        private const string Spec = """
        {
          "components": [
            { "type": "selectboxes", "key": "needs", "label": "What do you need help with?", "input": true,
              "validate": { "required": true },
              "properties": { "myssExclusive": "none" },
              "values": [
                { "label": "Food", "value": "food" },
                { "label": "Shelter", "value": "shelter" },
                { "label": "Transport", "value": "transport" },
                { "label": "None of the above", "value": "none" }
              ] },
            { "type": "textfield", "key": "foodDetails", "input": true,
              "validate": { "required": true },
              "conditional": { "show": true, "when": "needs", "eq": "food" } },
            { "type": "textfield", "key": "shelterDetails", "input": true,
              "validate": { "required": true },
              "conditional": { "show": "true", "when": "needs", "eq": "shelter" } },
            { "type": "textfield", "key": "whyNoTransport", "input": true,
              "validate": { "required": true },
              "conditional": { "show": false, "when": "needs", "eq": "transport" } }
          ]
        }
        """;

        [Fact]
        public void Validate_AcceptsOneOrSeveralTickedOptions()
        {
            Assert.Empty(Run(Spec, """
                { "needs": { "food": false, "shelter": false, "transport": true, "none": false } }
                """));
            Assert.Empty(Run(Spec, """
                { "needs": { "food": true, "shelter": true, "transport": true, "none": false },
                  "foodDetails": "Groceries", "shelterDetails": "Rent" }
                """));
        }

        [Fact]
        public void Validate_RequiresATick_WhenTheQuestionIsRequired()
        {
            // Form.io keeps a key for every option, so "nothing ticked" arrives
            // as all false, not as a missing answer.
            ValidationErrorModel error = Assert.Single(Run(Spec, """
                { "needs": { "food": false, "shelter": false, "transport": false, "none": false },
                  "whyNoTransport": "I walk" }
                """));
            Assert.Equal("needs", error.Field);
            Assert.Equal(ValidationKeywords.FieldRequired, error.Keyword);

            Assert.Contains(Run(Spec, """{ "whyNoTransport": "I walk" }"""), e => e.Field == "needs");
        }

        [Fact]
        public void Validate_AllowsNoTick_WhenTheQuestionIsOptional()
        {
            const string spec = """
            {
              "components": [
                { "type": "selectboxes", "key": "needs", "input": true,
                  "values": [ { "label": "Food", "value": "food" } ] }
              ]
            }
            """;

            Assert.Empty(Run(spec, """{ "needs": { "food": false } }"""));
            Assert.Empty(Run(spec, "{}"));
        }

        [Fact]
        public void Validate_ShowsTheFollowUpOfEveryTickedOption()
        {
            // Food and shelter ticked: both follow-ups show and are required.
            IReadOnlyList<ValidationErrorModel> errors = Run(Spec, """
                { "needs": { "food": true, "shelter": true, "transport": true, "none": false } }
                """);

            Assert.Equal(["foodDetails", "shelterDetails"], errors.Select(e => e.Field).Order());
        }

        [Fact]
        public void Validate_HidesTheFollowUp_WhenItsOptionIsUnticked()
        {
            // Shelter unticked: its follow-up is hidden and no longer required.
            Assert.Empty(Run(Spec, """
                { "needs": { "food": true, "shelter": false, "transport": true, "none": false },
                  "foodDetails": "Groceries" }
                """));
        }

        [Fact]
        public void Validate_ReadsAHideOnMatchCondition_AsShownWhileTheOptionIsUnticked()
        {
            Assert.Equal("whyNoTransport", Assert.Single(Run(Spec, """
                { "needs": { "food": false, "shelter": false, "transport": false, "none": true } }
                """)).Field);
            Assert.Empty(Run(Spec, """
                { "needs": { "food": false, "shelter": false, "transport": false, "none": true },
                  "whyNoTransport": "I walk" }
                """));
        }

        [Fact]
        public void Validate_RefusesTheExclusiveOption_TickedWithAnother()
        {
            ValidationErrorModel error = Assert.Single(Run(Spec, """
                { "needs": { "food": false, "shelter": false, "transport": true, "none": true } }
                """));
            Assert.Equal("needs", error.Field);
            Assert.Equal(ValidationKeywords.FieldWrongType, error.Keyword);
        }

        [Fact]
        public void Validate_AcceptsTheExclusiveOption_TickedAlone()
        {
            Assert.Empty(Run(Spec, """
                { "needs": { "food": false, "shelter": false, "transport": false, "none": true },
                  "whyNoTransport": "I walk" }
                """));
        }

        [Theory]
        [InlineData("""["food"]""")]
        [InlineData("\"food\"")]
        [InlineData("""{ "food": "yes" }""")]
        [InlineData("""{ "food": true, "pets": true }""")]
        public void Validate_RefusesAnAnswerTheFormCannotSend(string needs)
        {
            ValidationErrorModel error = Assert.Single(
                Run(Spec, $$"""{ "needs": {{needs}}, "foodDetails": "x", "whyNoTransport": "x" }"""),
                e => e.Field == "needs");
            Assert.Equal(ValidationKeywords.FieldWrongType, error.Keyword);
        }

        [Fact]
        public void Validate_LetsAnUntickedUnknownKeyThrough()
        {
            Assert.Empty(Run(Spec, """
                { "needs": { "transport": true, "retired": false } }
                """));
        }

        [Fact]
        public void Validate_ReadsANumericOptionValue_AsItsKey()
        {
            const string spec = """
            {
              "components": [
                { "type": "selectboxes", "key": "ages", "input": true,
                  "properties": { "myssExclusive": "0" },
                  "values": [ { "label": "Under 10", "value": 10 }, { "label": "None", "value": 0 } ] }
              ]
            }
            """;

            Assert.Empty(Run(spec, """{ "ages": { "10": true, "0": false } }"""));
            Assert.Single(Run(spec, """{ "ages": { "10": true, "0": true } }"""));
        }

        [Fact]
        public void Validate_IgnoresAnExclusiveSetting_ThatNamesNoOption()
        {
            const string spec = """
            {
              "components": [
                { "type": "selectboxes", "key": "needs", "input": true,
                  "properties": { "myssExclusive": "nothing" },
                  "values": [ { "label": "Food", "value": "food" }, { "label": "Shelter", "value": "shelter" } ] }
              ]
            }
            """;

            Assert.Empty(Run(spec, """{ "needs": { "food": true, "shelter": true } }"""));
        }

        [Fact]
        public void IsEmpty_IsTrueOnlyForAnObjectOfFalses()
        {
            Assert.True(SelectBoxes.IsEmpty(Json("""{ "a": false, "b": false }""")));
            Assert.True(SelectBoxes.IsEmpty(Json("{}")));
            Assert.False(SelectBoxes.IsEmpty(Json("""{ "a": false, "b": true }""")));
            Assert.False(SelectBoxes.IsEmpty(Json("""{ "a": "no" }""")));
            Assert.False(SelectBoxes.IsEmpty(Json("[]")));
        }

        private static JsonElement Json(string text)
        {
            using JsonDocument document = JsonDocument.Parse(text);
            return document.RootElement.Clone();
        }

        private static IReadOnlyList<ValidationErrorModel> Run(string specJson, string answersJson)
        {
            using JsonDocument spec = JsonDocument.Parse(specJson);
            using JsonDocument answers = JsonDocument.Parse(answersJson);
            return FormSpecValidator.Validate(spec.RootElement, answers.RootElement);
        }
    }
}
