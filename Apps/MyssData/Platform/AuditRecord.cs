namespace Myss.Data.Platform
{
    using System;

    /// <summary>
    /// One row of the platform audit table (handbook Part 4.7): who did what
    /// to which file, and when. Rows are inserted and never updated or
    /// deleted. This is the Postgres half of the handbook's two-target audit;
    /// forwarding to ICM <c>POST /audit</c> and the <c>AuditMiddleware</c> are
    /// still to come, so today each privileged action writes its own record
    /// through <see cref="IAuditLog"/>.
    /// </summary>
    public class AuditRecord
    {
        /// <summary>Gets or sets the record identifier.</summary>
        public Guid Id { get; set; }

        /// <summary>Gets or sets when the action happened.</summary>
        public DateTimeOffset OccurredAt { get; set; }

        /// <summary>Gets or sets the IDIR user name of the worker who acted.</summary>
        public required string ActorIdir { get; set; }

        /// <summary>Gets or sets the action, one of <see cref="AuditActions"/>.</summary>
        public required string Action { get; set; }

        /// <summary>Gets or sets the application the action was on, when there is one.</summary>
        public Guid? ApplicationId { get; set; }

        /// <summary>Gets or sets the attachment the action was on, when there is one.</summary>
        public Guid? AttachmentId { get; set; }

        /// <summary>
        /// Gets or sets the correlation id of the request, so the record can be
        /// followed into the request logs.
        /// </summary>
        public string? RequestId { get; set; }
    }

    /// <summary>The audited actions. Stable strings: they are stored.</summary>
    public static class AuditActions
    {
        /// <summary>A worker uploaded an ID document into an empty slot.</summary>
        public const string IdDocumentUploaded = "ID_DOCUMENT_UPLOADED";

        /// <summary>A worker uploaded an ID document over an earlier one, which is now superseded.</summary>
        public const string IdDocumentReplaced = "ID_DOCUMENT_REPLACED";

        /// <summary>A worker downloaded an ID document.</summary>
        public const string IdDocumentDownloaded = "ID_DOCUMENT_DOWNLOADED";
    }
}
