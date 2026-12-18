namespace Myss.FormSpec
{
    using System;
    using System.Collections.Generic;
    using System.Globalization;
    using System.Linq;
    using System.Text.Json;

    /// <summary>A path split into its parts.</summary>
    /// <param name="Key">The top-level key: the question's, or the repeat section's.</param>
    /// <param name="Row">The row, from 0, inside a repeat section; null otherwise.</param>
    /// <param name="Field">The field inside the row; null outside a repeat section.</param>
    public sealed record AnswerPath(string Key, int? Row, string? Field);

    /// <summary>
    /// Reads an answer by the path a review question is keyed by (<c>sin</c>,
    /// or <c>children[1].childFirstName</c> in a repeat section), and compares
    /// two answers the way a resubmission is compared: no answer, null and
    /// blank text are the same, and a list of strings (a document question's
    /// file ids) is compared without regard to order.
    /// </summary>
    public static class AnswerPaths
    {
        /// <summary>Splits a path.</summary>
        /// <param name="path">The path.</param>
        /// <returns>The parts; a path that is not a row path is read as a plain key.</returns>
        public static AnswerPath Parse(string path)
        {
            ArgumentNullException.ThrowIfNull(path);
            int open = path.IndexOf('[', StringComparison.Ordinal);
            int close = path.IndexOf("].", StringComparison.Ordinal);
            if (open > 0
                && close > open
                && int.TryParse(path[(open + 1)..close], NumberStyles.None, CultureInfo.InvariantCulture, out int row)
                && close + 2 < path.Length)
            {
                return new AnswerPath(path[..open], row, path[(close + 2)..]);
            }

            return new AnswerPath(path, null, null);
        }

        /// <summary>Reads the answer at a path.</summary>
        /// <param name="answers">The answers object.</param>
        /// <param name="path">The path.</param>
        /// <returns>The answer, or null when there is none.</returns>
        public static JsonElement? Resolve(JsonElement answers, string path)
        {
            AnswerPath parsed = Parse(path);
            if (parsed.Row is not int row)
            {
                return Get(answers, parsed.Key);
            }

            JsonElement? rowValue = RowOf(answers, parsed.Key, row);
            return rowValue is JsonElement found ? Get(found, parsed.Field!) : null;
        }

        /// <summary>The number of rows a repeat section's answer holds; 0 when it has none.</summary>
        /// <param name="answers">The answers object.</param>
        /// <param name="key">The repeat section's key.</param>
        /// <returns>The row count.</returns>
        public static int RowCount(JsonElement answers, string key) =>
            Get(answers, key) is JsonElement { ValueKind: JsonValueKind.Array } rows ? rows.GetArrayLength() : 0;

        /// <summary>One row of a repeat section's answer.</summary>
        /// <param name="answers">The answers object.</param>
        /// <param name="key">The repeat section's key.</param>
        /// <param name="row">The row, from 0.</param>
        /// <returns>The row, or null when there is no such row.</returns>
        public static JsonElement? RowOf(JsonElement answers, string key, int row) =>
            Get(answers, key) is JsonElement { ValueKind: JsonValueKind.Array } rows && row >= 0 && row < rows.GetArrayLength()
                ? rows[row]
                : null;

        /// <summary>Whether two answers are the same, as a resubmission compares them.</summary>
        /// <param name="left">One answer; null for none.</param>
        /// <param name="right">The other.</param>
        /// <returns>True when they are the same.</returns>
        public static bool Same(JsonElement? left, JsonElement? right)
        {
            bool leftBlank = left is not JsonElement l || IsBlank(l);
            bool rightBlank = right is not JsonElement r || IsBlank(r);
            if (leftBlank || rightBlank)
            {
                return leftBlank && rightBlank;
            }

            return SameValue(left!.Value, right!.Value);
        }

        private static bool SameValue(JsonElement left, JsonElement right)
        {
            if (left.ValueKind == JsonValueKind.Number && right.ValueKind == JsonValueKind.Number)
            {
                return left.TryGetDecimal(out decimal a) && right.TryGetDecimal(out decimal b)
                    ? a == b
                    : string.Equals(left.GetRawText(), right.GetRawText(), StringComparison.Ordinal);
            }

            if (left.ValueKind != right.ValueKind)
            {
                return false;
            }

            switch (left.ValueKind)
            {
                case JsonValueKind.String:
                    return string.Equals(left.GetString(), right.GetString(), StringComparison.Ordinal);

                case JsonValueKind.Array:
                    {
                        List<JsonElement> a = [.. left.EnumerateArray()];
                        List<JsonElement> b = [.. right.EnumerateArray()];
                        if (a.Count != b.Count)
                        {
                            return false;
                        }

                        if (a.All(e => e.ValueKind == JsonValueKind.String) && b.All(e => e.ValueKind == JsonValueKind.String))
                        {
                            return a.Select(e => e.GetString()!).Order(StringComparer.Ordinal)
                                .SequenceEqual(b.Select(e => e.GetString()!).Order(StringComparer.Ordinal), StringComparer.Ordinal);
                        }

                        return a.Zip(b).All(pair => Same(pair.First, pair.Second));
                    }

                case JsonValueKind.Object:
                    {
                        HashSet<string> names = [.. left.EnumerateObject().Select(p => p.Name), .. right.EnumerateObject().Select(p => p.Name)];
                        return names.All(name => Same(Get(left, name), Get(right, name)));
                    }

                default:
                    return true;
            }
        }

        private static JsonElement? Get(JsonElement element, string key) =>
            element.ValueKind == JsonValueKind.Object && element.TryGetProperty(key, out JsonElement value) ? value : null;

        private static bool IsBlank(JsonElement value) =>
            value.ValueKind switch
            {
                JsonValueKind.Null or JsonValueKind.Undefined => true,
                JsonValueKind.String => string.IsNullOrWhiteSpace(value.GetString()),
                JsonValueKind.Array => value.GetArrayLength() == 0,
                _ => false,
            };
    }
}
