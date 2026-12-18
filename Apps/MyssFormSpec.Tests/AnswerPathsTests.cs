namespace Myss.FormSpec.Tests
{
    using System.Text.Json;
    using Myss.FormSpec;

    /// <summary>Reading answers by a review question's path, and comparing them across submissions.</summary>
    public class AnswerPathsTests
    {
        private static readonly JsonElement Answers = JsonDocument.Parse("""
        { "sin": "046454286", "children": [ { "name": "Ann" }, { "name": "Ben" } ] }
        """).RootElement.Clone();

        [Fact]
        public void Resolve_ReadsPlainKeysAndRowPaths()
        {
            Assert.Equal("046454286", AnswerPaths.Resolve(Answers, "sin")!.Value.GetString());
            Assert.Equal("Ben", AnswerPaths.Resolve(Answers, "children[1].name")!.Value.GetString());
            Assert.Null(AnswerPaths.Resolve(Answers, "children[2].name"));
            Assert.Null(AnswerPaths.Resolve(Answers, "nothing"));
            Assert.Equal(2, AnswerPaths.RowCount(Answers, "children"));
            Assert.Equal(0, AnswerPaths.RowCount(Answers, "sin"));
        }

        [Theory]
        [InlineData("\"a\"", "\"a\"", true)]
        [InlineData("\"a\"", "\"b\"", false)]
        [InlineData("null", "\"  \"", true)]
        [InlineData("[]", "null", true)]
        [InlineData("10", "10.0", true)]
        [InlineData("10", "\"10\"", false)]
        [InlineData("[\"f1\",\"f2\"]", "[\"f2\",\"f1\"]", true)]
        [InlineData("[\"f1\",\"f2\"]", "[\"f1\",\"f3\"]", false)]
        [InlineData("[\"f1\"]", "[\"f1\",\"f2\"]", false)]
        [InlineData("{\"a\":1,\"b\":null}", "{\"a\":1}", true)]
        [InlineData("{\"a\":1}", "{\"a\":2}", false)]
        public void Same_ComparesAsAResubmissionDoes(string left, string right, bool same)
        {
            Assert.Equal(same, AnswerPaths.Same(Parse(left), Parse(right)));
        }

        [Fact]
        public void Same_TreatsNoAnswerAsBlank()
        {
            Assert.True(AnswerPaths.Same(null, Parse("\"\"")));
            Assert.False(AnswerPaths.Same(null, Parse("false")));
        }

        private static JsonElement Parse(string json) => JsonDocument.Parse(json).RootElement.Clone();
    }
}
