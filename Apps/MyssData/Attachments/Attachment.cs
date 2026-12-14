namespace Myss.Data.Attachments
{
    using System;

    /// <summary>
    /// Scan lifecycle of an attachment (quarantine -> scan -> release, same
    /// naming as the forms architecture). The row is created before the scan,
    /// so a crashed upload shows up as a stale quarantined row instead of an
    /// orphaned object in the bucket.
    /// </summary>
    public enum AttachmentStatus
    {
        /// <summary>Row created, no scan verdict yet. Nothing in the object store.</summary>
        Quarantined,

        /// <summary>Scanned clean and stored.</summary>
        Released,

        /// <summary>Flagged by the scan. Row kept for audit, content never stored.</summary>
        Rejected,

        /// <summary>
        /// Replaced by a later upload into the same ID document slot. Kept,
        /// content and all, for the record; no longer listed or served.
        /// </summary>
        Superseded,
    }

    /// <summary>Which of a person's two ID document slots a file fills.</summary>
    public enum IdDocumentSlot
    {
        /// <summary>Primary ID.</summary>
        Primary,

        /// <summary>Secondary ID.</summary>
        Secondary,
    }

    /// <summary>Whose ID a file is, on an application with a partner.</summary>
    public enum IdDocumentPerson
    {
        /// <summary>The applicant.</summary>
        Applicant,

        /// <summary>The applicant's partner (spouse).</summary>
        Partner,
    }

    /// <summary>
    /// Metadata for an attachment. The file itself lives in the object store
    /// under <see cref="StorageKey"/> once the attachment is released.
    /// </summary>
    public class Attachment
    {
        /// <summary>
        /// Gets or sets the attachment identifier.
        /// </summary>
        public Guid Id { get; set; }

        /// <summary>
        /// Gets or sets the owner's Keycloak <c>sub</c> claim. Identity stays
        /// in Keycloak, so there is no local users table to join against.
        /// </summary>
        public required string OwnerSubject { get; set; }

        /// <summary>
        /// Gets or sets the original filename. Display only — it never becomes
        /// part of the storage key.
        /// </summary>
        public required string FileName { get; set; }

        /// <summary>
        /// Gets or sets the content type (declared by the client, then checked
        /// against the file's magic bytes).
        /// </summary>
        public required string ContentType { get; set; }

        /// <summary>
        /// Gets or sets the content size in bytes.
        /// </summary>
        public long SizeBytes { get; set; }

        /// <summary>
        /// Gets or sets the generated object-store key.
        /// </summary>
        public required string StorageKey { get; set; }

        /// <summary>
        /// Gets or sets the scan lifecycle state.
        /// </summary>
        public AttachmentStatus Status { get; set; }

        /// <summary>
        /// Gets or sets the ETag the object store returned. Set when the file
        /// is stored, so null until released.
        /// </summary>
        public string? ETag { get; set; }

        /// <summary>
        /// Gets or sets the signature the scan matched. Only set on rejected
        /// rows.
        /// </summary>
        public string? ScanSignature { get; set; }

        /// <summary>
        /// Gets or sets the form submission this file belongs to (future
        /// attach flow). Points into another module's schema, so it's a plain
        /// column rather than a real foreign key.
        /// </summary>
        public Guid? SubmissionId { get; set; }

        /// <summary>
        /// Gets or sets the key of the document upload question on the
        /// application's form that the file answers, or null for a file added
        /// with the general uploader (or an ID document).
        /// </summary>
        public string? QuestionKey { get; set; }

        /// <summary>
        /// Gets or sets the upload timestamp.
        /// </summary>
        public DateTimeOffset UploadedAt { get; set; }

        /// <summary>
        /// Gets or sets the IDIR user name of the worker who uploaded the file
        /// for the owner (applicant override). Null when the owner uploaded it.
        /// </summary>
        public string? UploadedByIdir { get; set; }

        /// <summary>
        /// Gets or sets the ID document slot the file fills, or null for an
        /// ordinary supporting document.
        /// </summary>
        public IdDocumentSlot? IdSlot { get; set; }

        /// <summary>
        /// Gets or sets whose ID the file is. Set together with <see cref="IdSlot"/>.
        /// </summary>
        public IdDocumentPerson? IdPerson { get; set; }

        /// <summary>
        /// Gets or sets the kind of ID (a code from the ID type list, such as
        /// <c>BC_DRIVERS_LICENCE</c>). Set together with <see cref="IdSlot"/>.
        /// </summary>
        public string? IdType { get; set; }

        /// <summary>
        /// Gets or sets the attachment that replaced this one in its slot.
        /// Set together with <see cref="AttachmentStatus.Superseded"/>.
        /// </summary>
        public Guid? SupersededById { get; set; }
    }
}
