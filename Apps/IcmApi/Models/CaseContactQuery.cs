namespace Icm.Api.Models
{
    /// <summary>A search of case memberships (<c>ICM Case Contact</c>): whose, or which case's.</summary>
    /// <remarks>
    /// <para>
    /// <b>Every criterion that is set must match</b> — they are joined with <c>AND</c> —
    /// and at least one of <see cref="ContactId"/> and <see cref="CaseId"/> must be set:
    /// <see cref="Relationship"/> alone would be every key player in ICM. Null means "not a
    /// criterion"; a blank string is refused.
    /// </para>
    /// <para>
    /// <b>There is no raw search expression here, deliberately</b>, and the values are
    /// vetted as a contact search's are (see <see cref="ContactQuery"/>): a double quote, a
    /// wildcard or a control character is refused with an
    /// <see cref="System.ArgumentException"/> naming the property, never the value. Every
    /// criterion is matched exactly and case-sensitively, as ICM stores it.
    /// </para>
    /// <para>
    /// <b>No paging.</b> ICM cannot page this read (see the repository), so it is one page
    /// of up to 100 rows, and more than that is an error rather than a truncated answer.
    /// </para>
    /// </remarks>
    public class CaseContactQuery
    {
        /// <summary>
        /// Gets or sets the person's contact row id to match (<c>Contact Id</c>) — the
        /// <see cref="Contact.Id"/> a contact search returns. Finds every case the person
        /// is on, in any relationship, including ones they have left.
        /// </summary>
        public string? ContactId { get; set; }

        /// <summary>Gets or sets the case's row id to match (<c>Case Id</c>) — lists everyone on the case.</summary>
        public string? CaseId { get; set; }

        /// <summary>Gets or sets the relationship to match (<c>Type</c>), e.g. <c>Key player</c>.</summary>
        public string? Relationship { get; set; }

        /// <summary>
        /// Gets or sets the Siebel visibility mode. Null or blank means <c>Catalog</c>, the
        /// mode ICM's own example uses. MEASURED on SIT1 on 2026-12-17, ICM's default,
        /// <c>Organization</c>, <c>Manager</c> and <c>Catalog</c> all returned the same rows.
        /// </summary>
        public string? ViewMode { get; set; }
    }
}
