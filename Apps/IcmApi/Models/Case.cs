namespace Icm.Api.Models
{
    using System.Collections.Generic;
    using System.Diagnostics.CodeAnalysis;
    using System.Text.Json;

    /// <summary>An ICM case — a person's file with a ministry program — as MySS needs to know it.</summary>
    /// <remarks>
    /// <para>
    /// Read as the <c>HLS Case</c> nested under an <c>ICM Case Contact</c> row
    /// (<see cref="CaseContact.Case"/>), never on its own: the membership row is the search,
    /// and the case comes with it. The program (<see cref="Type"/>), the office serving it,
    /// its status, its worker, its address, and the two flags the legacy portal showed:
    /// <see cref="IsStreamlinedApplication"/> and <see cref="Sd81Received"/>.
    /// </para>
    /// <para>
    /// Field names and types come from <c>docs/integration/sit1/CaseContactCase_OpenApi.json</c>
    /// and real responses (MEASURED on SIT1 on 2026-12-17). Read-only: every property is
    /// <c>init</c>, and there is no case write in this library.
    /// </para>
    /// </remarks>
    [SuppressMessage(
        "Naming",
        "CA1716:Identifiers should not match keywords",
        Justification = "It is what ICM calls the record, alongside Contact and ServiceRequest; no VB consumer exists.")]
    public class Case
    {
        /// <summary>Gets <c>Id</c>. The case's row id — what <see cref="CaseContactQuery.CaseId"/> and a service request's <c>Case Id</c> take.</summary>
        public string? Id { get; init; }

        /// <summary>Gets <c>Case Num</c>. The case number ICM's screens show, e.g. <c>1-10172170838</c>.</summary>
        public string? CaseNumber { get; init; }

        /// <summary>Gets <c>Name</c>. <c>LAST, FIRST</c> of the key player when seen.</summary>
        public string? Name { get; init; }

        /// <summary>Gets <c>Last Name</c> (sent as <c>" Last Name"</c>). The key player's last name when seen.</summary>
        public string? LastName { get; init; }

        /// <summary>Gets <c>Type</c>. The program, e.g. <c>Employment and Assistance</c>.</summary>
        public string? Type { get; init; }

        /// <summary>Gets <c>Status</c>. <c>Open</c> or <c>Closed</c>.</summary>
        public string? Status { get; init; }

        /// <summary>Gets <c>Classification</c>, e.g. <c>Unclassified</c>.</summary>
        public string? Classification { get; init; }

        /// <summary>Gets <c>Legacy File Number</c>, e.g. <c>GA04011075</c>.</summary>
        public string? LegacyFileNumber { get; init; }

        /// <summary>
        /// Gets <c>Streamline Appn Flag</c>: whether the case is on a Streamlined Application
        /// (the legacy portal's "rapid reinstatement").
        /// </summary>
        public bool? IsStreamlinedApplication { get; init; }

        /// <summary>
        /// Gets <c>IA SD81 Received</c>: the monthly report (SD81) received indicator,
        /// as ICM sends it. ICM types it as text, and only empty values have been seen, so
        /// it is not yet read as a flag or a date.
        /// </summary>
        public string? Sd81Received { get; init; }

        /// <summary>Gets <c>Office Name</c>.</summary>
        public string? OfficeName { get; init; }

        /// <summary>Gets <c>Office Code</c>.</summary>
        public string? OfficeCode { get; init; }

        /// <summary>Gets <c>Office Phone</c>, as ICM formats it.</summary>
        public string? OfficePhone { get; init; }

        /// <summary>Gets <c>Office Fax</c>, as ICM formats it.</summary>
        public string? OfficeFax { get; init; }

        /// <summary>Gets <c>Region Name</c>.</summary>
        public string? RegionName { get; init; }

        /// <summary>Gets <c>Primary Organization Id</c>.</summary>
        public string? PrimaryOrganizationId { get; init; }

        /// <summary>Gets <c>Primary Organization Name</c>, e.g. <c>MHSD</c>.</summary>
        public string? PrimaryOrganizationName { get; init; }

        /// <summary>Gets <c>Sales Rep</c>: the case worker's login — what the retired <c>Cases/Case</c> called <c>Assigned To</c>.</summary>
        public string? WorkerLogin { get; init; }

        /// <summary>Gets <c>Sales Rep First Name</c>.</summary>
        public string? WorkerFirstName { get; init; }

        /// <summary>Gets <c>Sales Rep Last Name</c>.</summary>
        public string? WorkerLastName { get; init; }

        /// <summary>Gets <c>Local Counter</c>.</summary>
        public int? LocalCounter { get; init; }

        /// <summary>Gets <c>Suspect Rel Type</c>.</summary>
        public string? SuspectRelationshipType { get; init; }

        /// <summary>Gets the case's addresses (<c>ICM Case Address</c>); one, the primary, when seen.</summary>
        public IReadOnlyList<CaseAddress> Addresses { get; init; } = [];

        /// <summary>
        /// Gets anything ICM sent that is not modelled above, as raw JSON — a field ICM has
        /// added since, most likely. Never silently dropped.
        /// </summary>
        public IReadOnlyDictionary<string, JsonElement> AdditionalFields { get; init; } =
            new Dictionary<string, JsonElement>();

        /// <summary>
        /// Gets the values that arrived in a shape the client could not read — a flag that
        /// is neither <c>Y</c> nor <c>N</c>, a counter that is not a number — keyed by ICM
        /// field name, with the raw text.
        /// </summary>
        public IReadOnlyDictionary<string, string> UnparsedValues { get; init; } =
            new Dictionary<string, string>();
    }
}
