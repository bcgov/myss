namespace Myss.FormSpec
{
    using System;
    using System.Collections.Generic;
    using System.Globalization;
    using System.Linq;
    using System.Text.Json;
    using System.Text.RegularExpressions;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// A component's list of conditions, in Form.io's own shape:
    /// <c>conditional.conditions</c>, each <c>{ component, operator, value }</c>, joined by
    /// <c>conditional.conjunction</c>, <c>all</c> (AND) or <c>any</c> (OR). Holds the
    /// evaluation <see cref="FormSpecValidator"/> runs on answers and the structure rule
    /// its <see cref="FormSpecValidator.ValidateSpecStructure"/> runs on a form. The
    /// browser's copy is <c>MyssFormio/src/conditions.ts</c>;
    /// <c>Shared/validation/condition-specs.json</c> holds the copies together.
    /// </summary>
    internal static partial class ConditionRules
    {
        /// <summary>The comparisons a condition can make, by the value each needs.</summary>
        private static readonly Dictionary<string, Needs> Operators = new(StringComparer.Ordinal)
        {
            ["isEqual"] = Needs.Value,
            ["isNotEqual"] = Needs.Value,
            ["lessThan"] = Needs.Number,
            ["lessThanOrEqual"] = Needs.Number,
            ["greaterThan"] = Needs.Number,
            ["greaterThanOrEqual"] = Needs.Number,
            ["isEmpty"] = Needs.Nothing,
            ["isNotEmpty"] = Needs.Nothing,
        };

        private enum Needs
        {
            Nothing,
            Value,
            Number,
        }

        /// <summary>
        /// Reads a conditional's list of conditions. A list the publish rule would refuse
        /// is not read, and its component counts as visible, as one behind a JSON logic
        /// conditional does.
        /// </summary>
        /// <param name="conditional">The component's <c>conditional</c>.</param>
        /// <param name="list">The list, when there is one to evaluate.</param>
        /// <returns>Whether there is one.</returns>
        internal static bool TryRead(JsonElement conditional, out ConditionList list)
        {
            list = null!;
            List<JsonElement> authored = [.. Listed(conditional)];
            if (authored.Count == 0 || authored.Any(condition => Problem(condition) is not null))
            {
                return false;
            }

            // Form.io's reading of a list: `show` left out means show.
            bool show = !conditional.TryGetProperty("show", out JsonElement showValue)
                || string.Equals(Text(showValue), "true", StringComparison.Ordinal);
            bool any = string.Equals(ReadString(conditional, "conjunction"), "any", StringComparison.Ordinal);
            list = new ConditionList(
                show,
                any,
                [.. authored.Select(condition => new Condition(
                    ReadString(condition, "component")!,
                    ReadString(condition, "operator")!,
                    condition.TryGetProperty("value", out JsonElement value) ? value : default))]);
            return true;
        }

        /// <summary>The keys a component's conditional reads, each once: the single condition's, then the list's.</summary>
        /// <param name="component">The component.</param>
        /// <returns>The keys.</returns>
        internal static IEnumerable<string> Targets(JsonElement component)
        {
            if (!component.TryGetProperty("conditional", out JsonElement conditional))
            {
                return [];
            }

            return Listed(conditional)
                .Select(condition => ReadString(condition, "component"))
                .Prepend(ReadString(conditional, "when"))
                .OfType<string>()
                .Distinct(StringComparer.Ordinal);
        }

        /// <summary>
        /// Every problem with the components' condition lists, in document order. That a
        /// condition's question exists is the unknown-field rule's check, and a keyless
        /// component is left to the key rule.
        /// </summary>
        /// <param name="components">Every component in the form.</param>
        /// <returns>The problems, each named by its component's key.</returns>
        internal static List<ValidationErrorModel> Errors(IEnumerable<JsonElement> components)
        {
            List<ValidationErrorModel> errors = [];
            foreach (JsonElement component in components)
            {
                if (ReadString(component, "key") is not string key
                    || string.IsNullOrWhiteSpace(key)
                    || !component.TryGetProperty("conditional", out JsonElement conditional))
                {
                    continue;
                }

                foreach (string message in Problems(key, conditional))
                {
                    errors.Add(new ValidationErrorModel
                    {
                        Field = key,
                        Keyword = FormSpecStructureKeywords.ConditionsInvalid,
                        Message = message,
                    });
                }
            }

            return errors;
        }

        private static IEnumerable<string> Problems(string key, JsonElement conditional)
        {
            if (conditional.ValueKind != JsonValueKind.Object
                || !conditional.TryGetProperty("conditions", out JsonElement conditions)
                || conditions.ValueKind == JsonValueKind.Null)
            {
                yield break;
            }

            if (conditions.ValueKind != JsonValueKind.Array)
            {
                yield return $"The conditions of \"{key}\" must be a list.";
                yield break;
            }

            if (conditions.GetArrayLength() == 0)
            {
                yield break;
            }

            if (ReadString(conditional, "when") is not null)
            {
                yield return $"\"{key}\" has both a single condition (\"when\") and a list of conditions; use one of them.";
            }

            if (conditional.TryGetProperty("conjunction", out JsonElement conjunction)
                && conjunction.ValueKind != JsonValueKind.Null
                && !(conjunction.ValueKind == JsonValueKind.String && conjunction.GetString() is "" or "all" or "any"))
            {
                yield return $"The conditions of \"{key}\" must be joined with \"all\" or \"any\".";
            }

            if (conditional.TryGetProperty("show", out JsonElement show) && Text(show) is not ("true" or "false"))
            {
                yield return $"The conditions of \"{key}\" must set \"show\" to true or false.";
            }

            int number = 0;
            foreach (JsonElement condition in conditions.EnumerateArray())
            {
                number++;
                if (Problem(condition) is string problem)
                {
                    yield return $"Condition {number} of \"{key}\" {problem}";
                }
            }
        }

        private static string? Problem(JsonElement condition)
        {
            if (condition.ValueKind != JsonValueKind.Object)
            {
                return "must be an object.";
            }

            if (ReadString(condition, "component") is null)
            {
                return "needs a question.";
            }

            if (ReadString(condition, "operator") is not string name)
            {
                return "needs a comparison.";
            }

            if (!Operators.TryGetValue(name, out Needs needs))
            {
                return $"uses the comparison \"{name}\", which is not supported.";
            }

            if (needs == Needs.Nothing)
            {
                return null;
            }

            JsonElement value = condition.TryGetProperty("value", out JsonElement authored) ? authored : default;
            if (string.IsNullOrWhiteSpace(Text(value)))
            {
                return "needs a value to compare with.";
            }

            return needs == Needs.Number && !TryReadNumber(value, out _) ? "needs a number to compare with." : null;
        }

        private static IEnumerable<JsonElement> Listed(JsonElement conditional) =>
            conditional.ValueKind == JsonValueKind.Object
            && conditional.TryGetProperty("conditions", out JsonElement conditions)
            && conditions.ValueKind == JsonValueKind.Array
                ? conditions.EnumerateArray()
                : [];

        private static string? ReadString(JsonElement element, string name) =>
            element.ValueKind == JsonValueKind.Object
            && element.TryGetProperty(name, out JsonElement value)
            && value.ValueKind == JsonValueKind.String
            && value.GetString() is { Length: > 0 } text
                ? text
                : null;

        private static string Text(JsonElement value) =>
            value.ValueKind switch
            {
                JsonValueKind.String => value.GetString() ?? string.Empty,
                JsonValueKind.Number => value.GetRawText(),
                JsonValueKind.True => "true",
                JsonValueKind.False => "false",
                _ => string.Empty,
            };

        /// <summary>A plain decimal number, as a number or as text, read as the browser's copy reads it.</summary>
        private static bool TryReadNumber(JsonElement value, out decimal number)
        {
            number = 0;
            string text = Text(value).Trim();
            return PlainNumber().IsMatch(text)
                && decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out number);
        }

        [GeneratedRegex(@"\A-?[0-9]+(\.[0-9]+)?\z")]
        private static partial Regex PlainNumber();

        private static bool IsEqualTo(JsonElement answer, JsonElement value)
        {
            switch (answer.ValueKind)
            {
                case JsonValueKind.Array:
                    return answer.EnumerateArray().Any(item => IsEqualTo(item, value));

                // A set of boxes answers { option: ticked }.
                case JsonValueKind.Object:
                    return answer.TryGetProperty(Text(value), out JsonElement ticked) && ticked.ValueKind == JsonValueKind.True;

                case JsonValueKind.Number when TryReadNumber(answer, out decimal left) && TryReadNumber(value, out decimal right):
                    return left == right;

                default:
                    return string.Equals(Text(answer), Text(value), StringComparison.Ordinal);
            }
        }

        private static bool IsEmpty(JsonElement answer) =>
            answer.ValueKind switch
            {
                JsonValueKind.Array => answer.GetArrayLength() == 0,
                JsonValueKind.Object => !answer.EnumerateObject().Any(box => box.Value.ValueKind == JsonValueKind.True),
                _ => string.IsNullOrWhiteSpace(Text(answer)),
            };

        /// <summary>One condition: a question's answer compared with a value.</summary>
        /// <param name="Component">The question's key.</param>
        /// <param name="Operator">The comparison, one of those the publish rule allows.</param>
        /// <param name="Value">The value compared with; undefined when the comparison takes none.</param>
        internal sealed record Condition(string Component, string Operator, JsonElement Value)
        {
            /// <summary>Whether an answer meets the condition.</summary>
            /// <param name="answer">The answer; undefined when there is none.</param>
            /// <returns>True when it does.</returns>
            internal bool IsMet(JsonElement answer)
            {
                switch (Operator)
                {
                    case "isEqual":
                        return IsEqualTo(answer, Value);
                    case "isNotEqual":
                        return !IsEqualTo(answer, Value);
                    case "isEmpty":
                        return IsEmpty(answer);
                    case "isNotEmpty":
                        return !IsEmpty(answer);
                }

                return TryReadNumber(answer, out decimal left)
                    && TryReadNumber(Value, out decimal right)
                    && Operator switch
                    {
                        "lessThan" => left < right,
                        "lessThanOrEqual" => left <= right,
                        "greaterThan" => left > right,
                        "greaterThanOrEqual" => left >= right,
                        _ => false,
                    };
            }
        }

        /// <summary>Conditions joined with AND, or with OR when <paramref name="Any"/>.</summary>
        /// <param name="Show">Whether meeting them shows the component, rather than hides it.</param>
        /// <param name="Any">Whether one met condition is enough.</param>
        /// <param name="Conditions">The conditions, at least one.</param>
        internal sealed record ConditionList(bool Show, bool Any, IReadOnlyList<Condition> Conditions)
        {
            /// <summary>Whether the conditions, taken together, are met.</summary>
            /// <param name="answerTo">Gives the answer to a question by key; undefined when there is none.</param>
            /// <returns>True when they are.</returns>
            internal bool IsMet(Func<string, JsonElement> answerTo) =>
                Any
                    ? Conditions.Any(condition => condition.IsMet(answerTo(condition.Component)))
                    : Conditions.All(condition => condition.IsMet(answerTo(condition.Component)));
        }
    }
}
