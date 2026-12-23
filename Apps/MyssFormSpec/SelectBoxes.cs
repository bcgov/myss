namespace Myss.FormSpec
{
    using System;
    using System.Collections.Generic;
    using System.Text.Json;

    /// <summary>
    /// A question answered by ticking any of its options (Form.io's
    /// <c>selectboxes</c>, MYSS-400). Its answer is an object with one
    /// boolean per option, keyed by the option's value, as Form.io posts it:
    /// <c>{ "food": true, "shelter": false }</c>. One option may be exclusive
    /// ("None of the above"), named by <c>properties.myssExclusive</c>: ticking
    /// it clears the others, and ticking another clears it.
    /// </summary>
    public static class SelectBoxes
    {
        /// <summary>The Form.io component type.</summary>
        public const string ComponentType = "selectboxes";

        /// <summary>The <c>properties</c> entry naming the exclusive option's value.</summary>
        public const string ExclusiveProperty = "myssExclusive";

        /// <summary>
        /// Whether the answer ticks nothing. Form.io keeps a key for every
        /// option, so an answer with nothing ticked is all <c>false</c>, and a
        /// required question means "tick at least one", as in the browser.
        /// </summary>
        /// <param name="value">The answer.</param>
        /// <returns>True for an object whose values are all <c>false</c>.</returns>
        public static bool IsEmpty(JsonElement value)
        {
            if (value.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            foreach (JsonProperty option in value.EnumerateObject())
            {
                if (option.Value.ValueKind != JsonValueKind.False)
                {
                    return false;
                }
            }

            return true;
        }

        /// <summary>
        /// Whether the answer is one the form could have sent: an object of
        /// booleans whose ticked keys are all options of the question, with
        /// the exclusive option, when ticked, ticked alone. An unticked key the
        /// question does not offer is let through: it says nothing, and
        /// Form.io can carry one over from a default value.
        /// </summary>
        /// <param name="component">The question as authored.</param>
        /// <param name="value">The answer.</param>
        /// <returns>True when the answer is well formed.</returns>
        public static bool IsWellFormed(JsonElement component, JsonElement value)
        {
            if (value.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            HashSet<string> options = OptionValues(component);
            string? exclusive = ExclusiveOption(component, options);
            int ticked = 0;
            bool exclusiveTicked = false;
            foreach (JsonProperty option in value.EnumerateObject())
            {
                switch (option.Value.ValueKind)
                {
                    case JsonValueKind.False:
                        continue;
                    case JsonValueKind.True when options.Contains(option.Name):
                        ticked++;
                        exclusiveTicked |= string.Equals(option.Name, exclusive, StringComparison.Ordinal);
                        continue;
                    default:
                        return false;
                }
            }

            return !exclusiveTicked || ticked == 1;
        }

        /// <summary>
        /// The exclusive option's value, when the question names one of its
        /// own options; a name that matches none has no effect, as in the browser.
        /// </summary>
        private static string? ExclusiveOption(JsonElement component, HashSet<string> options) =>
            component.TryGetProperty("properties", out JsonElement properties)
                && properties.ValueKind == JsonValueKind.Object
                && properties.TryGetProperty(ExclusiveProperty, out JsonElement exclusive)
                && exclusive.ValueKind == JsonValueKind.String
                && exclusive.GetString() is { Length: > 0 } name
                && options.Contains(name)
                ? name
                : null;

        /// <summary>
        /// The options' values as text, which is how they appear as keys of
        /// the answer: an option authored as <c>10</c> is the key <c>"10"</c>.
        /// </summary>
        private static HashSet<string> OptionValues(JsonElement component)
        {
            HashSet<string> values = new(StringComparer.Ordinal);
            if (!component.TryGetProperty("values", out JsonElement list) || list.ValueKind != JsonValueKind.Array)
            {
                return values;
            }

            foreach (JsonElement option in list.EnumerateArray())
            {
                if (option.ValueKind != JsonValueKind.Object || !option.TryGetProperty("value", out JsonElement value))
                {
                    continue;
                }

                string text = value.ValueKind switch
                {
                    JsonValueKind.String => value.GetString() ?? string.Empty,
                    JsonValueKind.Number => value.GetRawText(),
                    JsonValueKind.True => "true",
                    JsonValueKind.False => "false",
                    _ => string.Empty,
                };

                // Form.io drops an option without a value from the answer.
                if (text.Length > 0)
                {
                    values.Add(text);
                }
            }

            return values;
        }
    }
}
