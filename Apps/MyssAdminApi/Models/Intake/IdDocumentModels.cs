namespace Myss.AdminApi.Intake
{
    using System;
    using System.Collections.Generic;
    using System.IO;
    using System.Linq;
    using System.Text.Json.Serialization;
    using Myss.Common.Attachments;
    using Myss.Data.Attachments;

    /// <summary>
    /// The kinds of ID a worker can pick for each slot. Codes are stored on the
    /// attachment row, so they never change meaning; a label may be reworded.
    /// The lists are a starting set for the AO story and are to be confirmed
    /// with the business area; adding a code is safe, removing one only hides
    /// it from the picker (stored rows keep it).
    /// </summary>
    public static class IdDocumentTypes
    {
        /// <summary>The ID types a primary ID slot takes, code to label.</summary>
        public static readonly IReadOnlyList<IdDocumentTypeModel> Primary =
        [
            new("BC_DRIVERS_LICENCE", "BC driver's licence"),
            new("BC_SERVICES_CARD_PHOTO", "BC Services Card (photo)"),
            new("BC_ID_CARD", "BC Identification (BCID) card"),
            new("CANADIAN_PASSPORT", "Canadian passport"),
            new("CANADIAN_BIRTH_CERTIFICATE", "Canadian birth certificate"),
            new("CANADIAN_CITIZENSHIP_CERTIFICATE", "Canadian citizenship certificate"),
            new("PERMANENT_RESIDENT_CARD", "Permanent resident card"),
            new("CERTIFICATE_OF_INDIAN_STATUS", "Certificate of Indian Status"),
        ];

        /// <summary>The ID types a secondary ID slot takes, code to label.</summary>
        public static readonly IReadOnlyList<IdDocumentTypeModel> Secondary =
        [
            new("BC_SERVICES_CARD", "BC Services Card (no photo)"),
            new("SOCIAL_INSURANCE_CARD", "Social Insurance Number card or letter"),
            new("FOREIGN_PASSPORT", "Foreign passport"),
            new("IMMIGRATION_DOCUMENT", "Immigration document"),
            new("BANK_CARD", "Bank or credit card with name"),
            new("EMPLOYEE_OR_STUDENT_CARD", "Employee or student card"),
            new("UTILITY_BILL", "Utility bill or lease with name and address"),
            new("OTHER", "Other government-issued document"),
        ];

        /// <summary>The ID types a slot takes.</summary>
        /// <param name="slot">The slot.</param>
        /// <returns>The types.</returns>
        public static IReadOnlyList<IdDocumentTypeModel> For(IdDocumentSlot slot) =>
            slot == IdDocumentSlot.Primary ? Primary : Secondary;

        /// <summary>Whether a code is one a slot takes.</summary>
        /// <param name="slot">The slot.</param>
        /// <param name="code">The ID type code.</param>
        /// <returns>True when the slot takes it.</returns>
        public static bool IsValid(IdDocumentSlot slot, string? code) =>
            code is not null && For(slot).Any(t => string.Equals(t.Code, code, StringComparison.Ordinal));

        /// <summary>The label for a stored code, or the code itself when it is no longer listed.</summary>
        /// <param name="code">The ID type code.</param>
        /// <returns>The label.</returns>
        public static string LabelOf(string? code) =>
            Primary.Concat(Secondary).FirstOrDefault(t => string.Equals(t.Code, code, StringComparison.Ordinal))?.Label
                ?? code
                ?? string.Empty;
    }

    /// <summary>One kind of ID, as the picker shows it.</summary>
    /// <param name="Code">The stored code.</param>
    /// <param name="Label">The label.</param>
    public sealed record IdDocumentTypeModel(string Code, string Label);

    /// <summary>An ID document as the panel and the review screen show it.</summary>
    public class IdDocumentModel
    {
        /// <summary>Gets or sets the attachment identifier.</summary>
        public required Guid Id { get; set; }

        /// <summary>Gets or sets whose ID it is.</summary>
        [JsonConverter(typeof(JsonStringEnumConverter<IdDocumentPerson>))]
        public required IdDocumentPerson Person { get; set; }

        /// <summary>Gets or sets the slot it fills.</summary>
        [JsonConverter(typeof(JsonStringEnumConverter<IdDocumentSlot>))]
        public required IdDocumentSlot Slot { get; set; }

        /// <summary>Gets or sets the ID type code.</summary>
        public required string IdType { get; set; }

        /// <summary>Gets or sets the ID type's label.</summary>
        public required string IdTypeLabel { get; set; }

        /// <summary>Gets or sets the original filename, for display.</summary>
        public required string FileName { get; set; }

        /// <summary>Gets or sets the content type.</summary>
        public required string ContentType { get; set; }

        /// <summary>Gets or sets the content size in bytes.</summary>
        public required long SizeBytes { get; set; }

        /// <summary>Gets or sets when it was uploaded.</summary>
        public required DateTimeOffset UploadedAt { get; set; }

        /// <summary>Gets or sets the IDIR user name of the worker who uploaded it.</summary>
        public string? UploadedBy { get; set; }

        /// <summary>Builds the model from a stored ID document row.</summary>
        /// <param name="a">The row; its ID document fields must be set.</param>
        /// <returns>The model.</returns>
        public static IdDocumentModel From(Attachment a)
        {
            ArgumentNullException.ThrowIfNull(a);
            return new IdDocumentModel
            {
                Id = a.Id,
                Person = a.IdPerson!.Value,
                Slot = a.IdSlot!.Value,
                IdType = a.IdType ?? string.Empty,
                IdTypeLabel = IdDocumentTypes.LabelOf(a.IdType),
                FileName = a.FileName,
                ContentType = a.ContentType,
                SizeBytes = a.SizeBytes,
                UploadedAt = a.UploadedAt,
                UploadedBy = a.UploadedByIdir,
            };
        }
    }

    /// <summary>
    /// The ID documents panel of a worker override application: the current
    /// file in each slot, and the ID types each slot takes.
    /// </summary>
    public class IdDocumentsPanelModel
    {
        /// <summary>Gets or sets the current (released, not superseded) files, one per filled slot.</summary>
        public required IReadOnlyList<IdDocumentModel> Documents { get; set; }

        /// <summary>Gets or sets the ID types a primary slot takes.</summary>
        public required IReadOnlyList<IdDocumentTypeModel> PrimaryTypes { get; set; }

        /// <summary>Gets or sets the ID types a secondary slot takes.</summary>
        public required IReadOnlyList<IdDocumentTypeModel> SecondaryTypes { get; set; }

        /// <summary>Gets or sets whether the caller may upload (holds the AO or ADMIN role).</summary>
        public required bool CanUpload { get; set; }
    }

    /// <summary>What an ID document request came to.</summary>
    public enum IdDocumentOutcome
    {
        /// <summary>Done.</summary>
        Ok,

        /// <summary>No worker override application with that id, or no such document on it.</summary>
        NotFound,

        /// <summary>The ID type is not one the slot takes.</summary>
        InvalidIdType,

        /// <summary>The application no longer takes documents (withdrawn or decided).</summary>
        NotEditable,

        /// <summary>Another upload into the same slot was released at the same moment.</summary>
        SlotConflict,

        /// <summary>The upload pipeline refused the file; see <see cref="IdDocumentUploadResult.Rejection"/>.</summary>
        Rejected,
    }

    /// <summary>The outcome of an ID document upload.</summary>
    public sealed class IdDocumentUploadResult
    {
        /// <summary>Gets the outcome.</summary>
        public required IdDocumentOutcome Outcome { get; init; }

        /// <summary>Gets the stored document, when <see cref="IdDocumentOutcome.Ok"/>.</summary>
        public IdDocumentModel? Document { get; init; }

        /// <summary>Gets the ID of the file it replaced, if any.</summary>
        public Guid? Replaced { get; init; }

        /// <summary>Gets the pipeline's rejection, when <see cref="IdDocumentOutcome.Rejected"/>.</summary>
        public AttachmentRejectionReason? Rejection { get; init; }

        /// <summary>Gets a human-readable detail for a refusal.</summary>
        public string? Detail { get; init; }

        /// <summary>Creates a result with only an outcome.</summary>
        /// <param name="outcome">The outcome.</param>
        /// <returns>The result.</returns>
        public static IdDocumentUploadResult Of(IdDocumentOutcome outcome) => new() { Outcome = outcome };
    }

    /// <summary>One ID document opened for download.</summary>
    /// <param name="FileName">The original filename.</param>
    /// <param name="ContentType">The content type.</param>
    /// <param name="Content">The content; the caller disposes it.</param>
    public sealed record IdDocumentContent(string FileName, string ContentType, Stream Content);
}
