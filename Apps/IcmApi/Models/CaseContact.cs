namespace Icm.Api.Models
{
    using System;
    using System.Collections.Generic;
    using System.Text.Json;

    /// <summary>
    /// One person's membership of one ICM case — a row of <c>ICM Case Contact</c> — with the
    /// case itself attached.
    /// </summary>
    /// <remarks>
    /// <para>
    /// This is how MySS gets from a person to their case. It works for <b>every</b> member,
    /// not only the key player: search by <see cref="CaseContactQuery.ContactId"/> to find
    /// a person's cases (a spouse finds the household's case — MEASURED on SIT1 on
    /// 2026-12-17), or by <see cref="CaseContactQuery.CaseId"/> to list a household.
    /// </para>
    /// <para>
    /// Personal information (birth date): keep it out of logs. Read-only: every property
    /// is <c>init</c>.
    /// </para>
    /// </remarks>
    public class CaseContact
    {
        /// <summary>Gets <c>Id</c>. The membership row's id — not the contact's, not the case's.</summary>
        public string? Id { get; init; }

        /// <summary>Gets <c>Case Id</c>. The case's row id.</summary>
        public string? CaseId { get; init; }

        /// <summary>Gets <c>Contact Id</c>. The person's row id — the <see cref="Contact.Id"/> a contact search returns.</summary>
        public string? ContactId { get; init; }

        /// <summary>Gets <c>Type</c>. The person's relationship to the case, e.g. <c>Key player</c>, <c>Spouse</c>, <c>Son</c>.</summary>
        public string? Relationship { get; init; }

        /// <summary>Gets <c>Status</c>. <c>Open</c> when seen.</summary>
        public string? Status { get; init; }

        /// <summary>Gets <c>Case Type</c>. The case's program, e.g. <c>Employment and Assistance</c>.</summary>
        public string? CaseType { get; init; }

        /// <summary>Gets <c>Case Con Start Dt</c>, a zone-less date and time exactly as written. When the person joined the case.</summary>
        public DateTime? StartDate { get; init; }

        /// <summary>
        /// Gets <c>Case Con End Dt</c>, a zone-less date and time exactly as written. When the
        /// person left the case; null while they are on it. A row with an end date is a
        /// former member, still returned by ICM.
        /// </summary>
        public DateTime? EndDate { get; init; }

        /// <summary>Gets <c>Birth Date</c>, read exactly as written.</summary>
        public DateOnly? BirthDate { get; init; }

        /// <summary>Gets <c>ICM Access Revoked Flag</c>: whether the person's self-serve access to this case is revoked.</summary>
        public bool? IsAccessRevoked { get; init; }

        /// <summary>
        /// Gets <c>ICM EA Flag</c>. Meaning not yet confirmed by ICM — the expected home of
        /// the EA portal access flag. Not "is on an EA case": it is <c>N</c> for the key
        /// player of an open Employment and Assistance case (MEASURED on SIT1 on 2026-12-17).
        /// </summary>
        public bool? EaFlag { get; init; }

        /// <summary>
        /// Gets <c>ICM EPBC Flag</c>. Meaning not yet confirmed by ICM; <c>Y</c> on a WorkBC
        /// Self-Serve Online case when seen.
        /// </summary>
        public bool? EpbcFlag { get; init; }

        /// <summary>Gets the case this row belongs to (<c>HLS Case</c>), or null when ICM sent none.</summary>
        public Case? Case { get; init; }

        /// <summary>
        /// Gets anything ICM sent that is not modelled above, as raw JSON. A field ICM adds
        /// to the component lands here first.
        /// </summary>
        public IReadOnlyDictionary<string, JsonElement> AdditionalFields { get; init; } =
            new Dictionary<string, JsonElement>();

        /// <summary>Gets the values that arrived in a shape the client could not read, with the raw text.</summary>
        public IReadOnlyDictionary<string, string> UnparsedValues { get; init; } =
            new Dictionary<string, string>();
    }
}
