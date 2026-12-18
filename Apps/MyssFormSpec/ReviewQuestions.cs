namespace Myss.FormSpec
{
    using System;
    using System.Collections.Generic;
    using System.Globalization;
    using System.Linq;
    using System.Net;
    using System.Text;
    using System.Text.Json;
    using System.Text.RegularExpressions;

    /// <summary>
    /// One question the applicant's answers showed them, as the validator
    /// found it: the raw component and the raw answer. Formatting is
    /// <see cref="ReviewQuestions"/>'s.
    /// </summary>
    /// <param name="Key">The answer's path: <c>sin</c>, or <c>children[1].childFirstName</c> in a repeat section.</param>
    /// <param name="Type">The component type.</param>
    /// <param name="Component">The component as authored.</param>
    /// <param name="Value">The answer, when the answers hold the key.</param>
    /// <param name="RowIndex">The row, from 0, for a question in a repeat section.</param>
    /// <param name="Section">The repeat section the question sits in, if any.</param>
    internal sealed record ShownQuestion(
        string Key,
        string Type,
        JsonElement Component,
        JsonElement? Value,
        int? RowIndex,
        JsonElement? Section);

    /// <summary>One question a worker reviews: its label and the applicant's answer as text.</summary>
    /// <param name="Key">The answer's path, which a mark names.</param>
    /// <param name="Label">The question's label as plain text; the key when it has none.</param>
    /// <param name="RowLabel">Which row of a repeat section it belongs to, such as "Child 2"; null outside one.</param>
    /// <param name="IsDocuments">Whether it asked for documents.</param>
    /// <param name="Category">The eligibility category; null when it has none.</param>
    /// <param name="Value">The answer as text; null when unanswered, and for a document question.</param>
    /// <param name="FileIds">The submitted files' ids, for a document question; empty otherwise.</param>
    public sealed record ReviewQuestion(
        string Key,
        string Label,
        string? RowLabel,
        bool IsDocuments,
        string? Category,
        string? Value,
        IReadOnlyList<string> FileIds);

    /// <summary>The questions of one eligibility category, in form order.</summary>
    /// <param name="Id">A stable identifier for the section.</param>
    /// <param name="Title">The category, "Other" for questions without one, or "Application" when no question has one.</param>
    /// <param name="Questions">The questions.</param>
    public sealed record ReviewSection(string Id, string Title, IReadOnlyList<ReviewQuestion> Questions);

    /// <summary>The marks a worker can set on an answer. No mark is Not reviewed.</summary>
    public static class ReviewMarks
    {
        /// <summary>The answer was checked and is right.</summary>
        public const string Verified = "VERIFIED";

        /// <summary>The answer was checked and is wrong.</summary>
        public const string Incorrect = "INCORRECT";

        /// <summary>Something is missing for the answer to be checked.</summary>
        public const string MissingInformation = "MISSING_INFORMATION";

        /// <summary>Gets every mark.</summary>
        public static IReadOnlyList<string> All { get; } = [Verified, Incorrect, MissingInformation];

        /// <summary>Whether a value is one of the marks.</summary>
        /// <param name="mark">The value.</param>
        /// <returns>True for a known mark.</returns>
        public static bool IsKnown(string? mark) => mark is not null && All.Contains(mark, StringComparer.Ordinal);
    }

    /// <summary>A section's status, worked out from the marks of its answers.</summary>
    public static class ReviewSectionStatuses
    {
        /// <summary>Every answer is Not reviewed.</summary>
        public const string ToDo = "TO_DO";

        /// <summary>Some answers are marked and some are not.</summary>
        public const string InProgress = "IN_PROGRESS";

        /// <summary>Every answer is Verified.</summary>
        public const string Verified = "VERIFIED";

        /// <summary>Every answer is marked and at least one is Incorrect or Missing information.</summary>
        public const string NeedsAttention = "NEEDS_ATTENTION";

        /// <summary>The status of a section whose answers carry these marks.</summary>
        /// <param name="marks">Each answer's mark; null for Not reviewed.</param>
        /// <returns>One of the statuses.</returns>
        public static string Of(IEnumerable<string?> marks)
        {
            ArgumentNullException.ThrowIfNull(marks);
            List<string?> all = [.. marks];
            if (all.All(m => m is null))
            {
                return ToDo;
            }

            if (all.Any(m => m is null))
            {
                return InProgress;
            }

            return all.All(m => string.Equals(m, ReviewMarks.Verified, StringComparison.Ordinal)) ? Verified : NeedsAttention;
        }
    }

    /// <summary>
    /// The questions a worker reviews on a submission: those the applicant's
    /// answers showed them, in form order, with the answer as text, grouped by
    /// the eligibility category the form gives each one. The category is read
    /// from the component's <c>properties</c> under a name the caller passes,
    /// so the name can change without a code change.
    /// </summary>
    public static partial class ReviewQuestions
    {
        /// <summary>The property name read for a question's category when none is configured.</summary>
        public const string DefaultCategoryProperty = "eligibilityCategory";

        /// <summary>The title of the section of questions without a category.</summary>
        public const string OtherTitle = "Other";

        /// <summary>The title of the one section of a form where no question has a category.</summary>
        public const string ApplicationTitle = "Application";

        /// <summary>A date as a worker reads it, such as "January 2, 2026".</summary>
        private const string LongDate = "MMMM d, yyyy";

        private static readonly CultureInfo Canada = CultureInfo.GetCultureInfo("en-CA");

        /// <summary>
        /// Lists the questions the answers showed, in form order. A question
        /// set hidden, inside a hidden container, or hidden by a simple
        /// conditional is left out; one behind an advanced (JSON logic)
        /// conditional counts as shown.
        /// </summary>
        /// <param name="spec">The form, already resolved for the application's channel.</param>
        /// <param name="answers">The submitted answers.</param>
        /// <param name="categoryProperty">The <c>properties</c> entry that holds a question's category.</param>
        /// <returns>The questions.</returns>
        public static IReadOnlyList<ReviewQuestion> List(JsonElement spec, JsonElement answers, string categoryProperty)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(categoryProperty);
            return FormSpecValidator.FindShownQuestions(spec, answers)
                .Select(q => ToQuestion(q, categoryProperty))
                .ToList();
        }

        /// <summary>
        /// Groups questions into sections: one per category, in the order each
        /// first appears, then "Other" for the questions with none. When no
        /// question has a category there is one section, "Application".
        /// Categories are matched ignoring case; the first spelling names the section.
        /// </summary>
        /// <param name="questions">The questions, in form order.</param>
        /// <returns>The sections; none when there are no questions.</returns>
        public static IReadOnlyList<ReviewSection> Group(IReadOnlyList<ReviewQuestion> questions)
        {
            ArgumentNullException.ThrowIfNull(questions);
            if (questions.Count == 0)
            {
                return [];
            }

            if (questions.All(q => q.Category is null))
            {
                return [new ReviewSection("application", ApplicationTitle, questions)];
            }

            List<(string Title, List<ReviewQuestion> Questions)> categories = [];
            Dictionary<string, List<ReviewQuestion>> byCategory = new(StringComparer.OrdinalIgnoreCase);
            List<ReviewQuestion> other = [];
            foreach (ReviewQuestion question in questions)
            {
                if (question.Category is null)
                {
                    other.Add(question);
                    continue;
                }

                if (!byCategory.TryGetValue(question.Category, out List<ReviewQuestion>? list))
                {
                    list = [];
                    byCategory[question.Category] = list;
                    categories.Add((question.Category, list));
                }

                list.Add(question);
            }

            HashSet<string> ids = new(StringComparer.Ordinal);
            List<ReviewSection> sections = [.. categories.Select(c => new ReviewSection(UniqueId("category-" + Slug(c.Title), ids), c.Title, c.Questions))];
            if (other.Count > 0)
            {
                sections.Add(new ReviewSection(UniqueId("other", ids), OtherTitle, other));
            }

            return sections;
        }

        /// <summary>
        /// A label as plain text: tags removed, entities decoded, and any
        /// <c>&lt;</c> or <c>&gt;</c> left over removed, as the citizen app's
        /// <c>plainText</c> does, with runs of white space made one space.
        /// </summary>
        /// <param name="html">The label as authored.</param>
        /// <returns>The text.</returns>
        public static string PlainText(string? html)
        {
            if (string.IsNullOrEmpty(html))
            {
                return string.Empty;
            }

            string text = Tags().Replace(html, string.Empty);
            text = WebUtility.HtmlDecode(text);
            text = Tags().Replace(text, string.Empty).Replace("<", string.Empty, StringComparison.Ordinal).Replace(">", string.Empty, StringComparison.Ordinal);
            return Spaces().Replace(text, " ").Trim();
        }

        private static ReviewQuestion ToQuestion(ShownQuestion shown, string categoryProperty)
        {
            string fieldKey = ReadString(shown.Component, "key") ?? shown.Key;
            string label = PlainText(ReadString(shown.Component, "label"));
            bool documents = string.Equals(shown.Type, DocumentUploads.ComponentType, StringComparison.Ordinal);
            return new ReviewQuestion(
                shown.Key,
                label.Length > 0 ? label : fieldKey,
                RowLabel(shown),
                documents,
                Category(shown.Component, categoryProperty),
                documents ? null : Display(shown.Type, shown.Component, shown.Value),
                documents ? FileIds(shown.Value) : []);
        }

        /// <summary>
        /// The row's heading as the repeat section draws it: its row label,
        /// else its label, then the row's number from 1.
        /// </summary>
        private static string? RowLabel(ShownQuestion shown)
        {
            if (shown.RowIndex is not int index || shown.Section is not JsonElement section)
            {
                return null;
            }

            string? authored = section.TryGetProperty("properties", out JsonElement properties)
                ? PlainText(ReadString(properties, "myssRowLabel"))
                : null;
            string name = !string.IsNullOrEmpty(authored) ? authored : PlainText(ReadString(section, "label"));
            string number = (index + 1).ToString(CultureInfo.InvariantCulture);
            return name.Length > 0 ? $"{name} {number}" : number;
        }

        private static string? Category(JsonElement component, string categoryProperty)
        {
            if (!component.TryGetProperty("properties", out JsonElement properties)
                || properties.ValueKind != JsonValueKind.Object
                || !properties.TryGetProperty(categoryProperty, out JsonElement value)
                || value.ValueKind != JsonValueKind.String)
            {
                return null;
            }

            string category = value.GetString()!.Trim();
            return category.Length > 0 ? category : null;
        }

        private static List<string> FileIds(JsonElement? value) =>
            value is JsonElement { ValueKind: JsonValueKind.Array } files
                ? [.. files.EnumerateArray().Where(f => f.ValueKind == JsonValueKind.String).Select(f => f.GetString()!)]
                : [];

        /// <summary>
        /// An answer as the worker reads it: an option's label rather than its
        /// stored value, Yes or No for a checkbox, numbers with separators,
        /// dates written out, and null when there is no answer.
        /// </summary>
        private static string? Display(string type, JsonElement component, JsonElement? answer)
        {
            if (answer is not JsonElement value || IsBlank(value))
            {
                return null;
            }

            IReadOnlyList<(string Value, string Label)> options = Options(component);
            if (Typed(type, value, options, out string? typed))
            {
                return typed;
            }

            if (value.ValueKind == JsonValueKind.Array)
            {
                List<string> parts = [.. value.EnumerateArray()
                    .Where(v => !IsBlank(v))
                    .Select(v => Choice(v, options) ?? Scalar(v))];
                return parts.Count > 0 ? string.Join(", ", parts) : null;
            }

            if (value.ValueKind == JsonValueKind.Object)
            {
                return value.GetRawText();
            }

            string? chosen = Choice(value, options);
            if (chosen is not null)
            {
                return chosen;
            }

            string text = Scalar(value);
            bool isDate = type is "datetime" or "date"
                || string.Equals(MyssValidator(component), "date", StringComparison.Ordinal);
            if (isDate && TryIsoDate(text, out DateOnly date))
            {
                return date.ToString(LongDate, CultureInfo.InvariantCulture);
            }

            if (string.Equals(type, "day", StringComparison.Ordinal) && TryDay(text, out DateOnly day))
            {
                return day.ToString(LongDate, CultureInfo.InvariantCulture);
            }

            return text;
        }

        /// <summary>The answers whose type decides their text: checkboxes, ticked boxes, numbers and amounts.</summary>
        private static bool Typed(string type, JsonElement value, IReadOnlyList<(string Value, string Label)> options, out string? text)
        {
            text = null;
            switch (type)
            {
                case "checkbox" when value.ValueKind is JsonValueKind.True or JsonValueKind.False:
                    text = value.ValueKind == JsonValueKind.True ? "Yes" : "No";
                    return true;

                case "selectboxes" when value.ValueKind == JsonValueKind.Object:
                    text = Ticked(value, options);
                    return true;

                case "number":
                    text = TryNumber(value, out decimal number) ? number.ToString("#,##0.##########", Canada) : Scalar(value);
                    return true;

                case "currency":
                    text = TryNumber(value, out decimal amount) ? amount.ToString("C", Canada) : Scalar(value);
                    return true;

                default:
                    return false;
            }
        }

        /// <summary>The labels of the ticked boxes, in the form's order; null when none is ticked.</summary>
        private static string? Ticked(JsonElement value, IReadOnlyList<(string Value, string Label)> options)
        {
            List<string> ticked = [];
            HashSet<string> seen = new(StringComparer.Ordinal);
            foreach ((string optionValue, string optionLabel) in options)
            {
                if (value.TryGetProperty(optionValue, out JsonElement on) && on.ValueKind == JsonValueKind.True)
                {
                    ticked.Add(optionLabel);
                    seen.Add(optionValue);
                }
            }

            ticked.AddRange(value.EnumerateObject()
                .Where(p => p.Value.ValueKind == JsonValueKind.True && !seen.Contains(p.Name))
                .Select(p => p.Name));
            return ticked.Count > 0 ? string.Join(", ", ticked) : null;
        }

        private static string? Choice(JsonElement value, IReadOnlyList<(string Value, string Label)> options)
        {
            if (options.Count == 0)
            {
                return null;
            }

            string text = Scalar(value);
            foreach ((string optionValue, string optionLabel) in options)
            {
                if (string.Equals(optionValue, text, StringComparison.Ordinal))
                {
                    return optionLabel;
                }
            }

            return null;
        }

        /// <summary>
        /// The options a choice offers, from <c>values</c> (radio, selectboxes)
        /// or <c>data.values</c> (select), as the seeded forms author them.
        /// </summary>
        private static List<(string Value, string Label)> Options(JsonElement component)
        {
            JsonElement list = default;
            if (component.TryGetProperty("values", out JsonElement values) && values.ValueKind == JsonValueKind.Array)
            {
                list = values;
            }
            else if (component.TryGetProperty("data", out JsonElement data)
                && data.ValueKind == JsonValueKind.Object
                && data.TryGetProperty("values", out JsonElement dataValues)
                && dataValues.ValueKind == JsonValueKind.Array)
            {
                list = dataValues;
            }

            if (list.ValueKind != JsonValueKind.Array)
            {
                return [];
            }

            List<(string, string)> options = [];
            foreach (JsonElement option in list.EnumerateArray())
            {
                if (option.ValueKind != JsonValueKind.Object || !option.TryGetProperty("value", out JsonElement optionValue))
                {
                    continue;
                }

                string value = Scalar(optionValue);
                string label = PlainText(ReadString(option, "label"));
                options.Add((value, label.Length > 0 ? label : value));
            }

            return options;
        }

        private static string? MyssValidator(JsonElement component) =>
            component.TryGetProperty("properties", out JsonElement properties) ? ReadString(properties, "myssValidator") : null;

        private static bool IsBlank(JsonElement value) =>
            value.ValueKind switch
            {
                JsonValueKind.Null or JsonValueKind.Undefined => true,
                JsonValueKind.String => string.IsNullOrWhiteSpace(value.GetString()),
                JsonValueKind.Array => value.GetArrayLength() == 0,
                _ => false,
            };

        private static string Scalar(JsonElement value) =>
            value.ValueKind switch
            {
                JsonValueKind.String => value.GetString()!.Trim(),
                JsonValueKind.True => "Yes",
                JsonValueKind.False => "No",
                _ => value.GetRawText(),
            };

        private static bool TryNumber(JsonElement value, out decimal number)
        {
            number = 0;
            return value.ValueKind switch
            {
                JsonValueKind.Number => value.TryGetDecimal(out number),
                JsonValueKind.String => decimal.TryParse(value.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out number),
                _ => false,
            };
        }

        /// <summary>The date part of an ISO date or date-time, read as a calendar date so no time zone shifts it.</summary>
        private static bool TryIsoDate(string text, out DateOnly date)
        {
            date = default;
            return text.Length >= 10
                && DateOnly.TryParseExact(text[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);
        }

        /// <summary>Form.io's day component posts month/day/year.</summary>
        private static bool TryDay(string text, out DateOnly date) =>
            DateOnly.TryParseExact(text, "MM/dd/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);

        private static string? ReadString(JsonElement element, string name) =>
            element.ValueKind == JsonValueKind.Object
            && element.TryGetProperty(name, out JsonElement value)
            && value.ValueKind == JsonValueKind.String
            && value.GetString() is { Length: > 0 } text
                ? text
                : null;

        private static string Slug(string title)
        {
            StringBuilder slug = new();
            foreach (char c in title.Select(char.ToLowerInvariant))
            {
                if (char.IsAsciiLetterOrDigit(c))
                {
                    slug.Append(c);
                }
                else if (slug.Length > 0 && slug[^1] != '-')
                {
                    slug.Append('-');
                }
            }

            string text = slug.ToString().TrimEnd('-');
            return text.Length > 0 ? text : "section";
        }

        private static string UniqueId(string id, HashSet<string> ids)
        {
            string candidate = id;
            for (int n = 2; !ids.Add(candidate); n++)
            {
                candidate = $"{id}-{n.ToString(CultureInfo.InvariantCulture)}";
            }

            return candidate;
        }

        [GeneratedRegex("<[^>]*>", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
        private static partial Regex Tags();

        [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
        private static partial Regex Spaces();
    }
}
