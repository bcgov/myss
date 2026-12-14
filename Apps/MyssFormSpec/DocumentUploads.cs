namespace Myss.FormSpec
{
    using System;
    using System.Collections.Generic;
    using System.Linq;
    using System.Text.Json;
    using System.Text.Json.Nodes;
    using Myss.FormSpec.Domain;

    /// <summary>One document upload question of a form.</summary>
    /// <param name="Key">The component key, which each uploaded file records.</param>
    /// <param name="Label">The label as authored, which may carry markup; the key when it has none.</param>
    /// <param name="Visible">Whether the answers given show the question (simple conditionals only).</param>
    public sealed record DocumentUploadQuestion(string Key, string Label, bool Visible);

    /// <summary>
    /// The document upload questions of a form. They are found by component
    /// type, so a question added in the form editor needs no code change. The
    /// files themselves say which question they answer; a question's answer is
    /// the list of its files' ids, always written by the API and never taken
    /// from the client.
    /// </summary>
    public static class DocumentUploads
    {
        /// <summary>The Form.io component type of a document upload question.</summary>
        public const string ComponentType = "bcgovDocumentUpload";

        /// <summary>Finds the form's document upload questions, in form order.</summary>
        /// <param name="spec">The form, already resolved for the application's channel.</param>
        /// <param name="answers">The answers that decide which questions show.</param>
        /// <returns>The questions, hidden ones included.</returns>
        public static IReadOnlyList<DocumentUploadQuestion> Find(JsonElement spec, JsonElement answers) =>
            FormSpecValidator.FindDocumentUploads(spec, answers);

        /// <summary>
        /// Replaces whatever the client sent for the document upload questions
        /// with the files linked to each; a question with no file has no answer.
        /// </summary>
        /// <param name="answers">The answers as sent.</param>
        /// <param name="questions">The form's document upload questions.</param>
        /// <param name="files">The ids of the linked files, by question key.</param>
        /// <returns>The answers to validate and store.</returns>
        public static JsonElement WithFiles(
            JsonElement answers,
            IReadOnlyList<DocumentUploadQuestion> questions,
            ILookup<string, Guid> files)
        {
            ArgumentNullException.ThrowIfNull(questions);
            ArgumentNullException.ThrowIfNull(files);
            if (questions.Count == 0 || answers.ValueKind != JsonValueKind.Object)
            {
                return answers;
            }

            JsonObject filled = JsonNode.Parse(answers.GetRawText())!.AsObject();
            foreach (string key in questions.Select(q => q.Key))
            {
                filled.Remove(key);
                if (files.Contains(key))
                {
                    filled[key] = new JsonArray([.. files[key].Select(id => (JsonNode)JsonValue.Create(id.ToString())!)]);
                }
            }

            return JsonSerializer.SerializeToElement(filled);
        }

        /// <summary>
        /// Drops the "required" failures of document upload questions, for an
        /// application whose form is filled in where files cannot be uploaded.
        /// </summary>
        /// <param name="errors">The validation failures.</param>
        /// <param name="questions">The form's document upload questions.</param>
        /// <returns>The remaining failures.</returns>
        public static IEnumerable<ValidationErrorModel> WithoutMissingFiles(
            IEnumerable<ValidationErrorModel> errors,
            IReadOnlyList<DocumentUploadQuestion> questions) =>
            errors.Where(e => !string.Equals(e.Keyword, ValidationKeywords.FieldRequired, StringComparison.Ordinal)
                || !questions.Any(q => string.Equals(q.Key, e.Field, StringComparison.Ordinal)));
    }
}
