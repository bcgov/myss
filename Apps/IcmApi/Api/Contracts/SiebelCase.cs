namespace Icm.Api.Contracts
{
    using System.Collections.Generic;
    using System.Text.Json;
    using System.Text.Json.Serialization;

    /// <summary>
    /// The <c>HLS Case</c> child of an <c>ICM Case Contact</c> row as it appears on the wire:
    /// the case a person belongs to.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Described by <c>docs/integration/sit1/CaseContactCase_OpenApi.json</c> (21 fields).
    /// Two names differ on the wire (MEASURED on SIT1 on 2026-12-17): ICM sends <c>Id</c>,
    /// which the document leaves out, and sends the document's <c>Last Name</c> as
    /// <c>" Last Name"</c>, <b>with a leading space</b> — so that is the name declared here.
    /// </para>
    /// <para>
    /// This is where <c>Streamline Appn Flag</c> (Streamlined Application, the legacy
    /// "rapid reinstatement") and <c>IA SD81 Received</c> (the monthly report) live; the
    /// retired <c>Cases/Case</c> component had neither. <c>Sales Rep</c> is the case
    /// worker's login — the value <c>Cases/Case</c> called <c>Assigned To</c> (MEASURED
    /// on case <c>1-4O88X92</c>: both <c>HGWRK06</c>).
    /// </para>
    /// </remarks>
    internal class SiebelCase
    {
        /// <summary>Gets or sets <c>Id</c>. The case's row id. Not in the document; always sent.</summary>
        [JsonPropertyName("Id")]
        public string? Id { get; set; }

        /// <summary>Gets or sets <c>Case Num</c>. The case number ICM's screens show.</summary>
        [JsonPropertyName("Case Num")]
        public string? CaseNum { get; set; }

        /// <summary>Gets or sets <c>Name</c>. <c>LAST, FIRST</c> of the key player when seen.</summary>
        [JsonPropertyName("Name")]
        public string? Name { get; set; }

        /// <summary>Gets or sets <c>" Last Name"</c> — the document's <c>Last Name</c>, sent with a leading space; read-only. The key player's last name when seen.</summary>
        [JsonPropertyName(" Last Name")]
        public string? LastName { get; set; }

        /// <summary>Gets or sets <c>Type</c>. The program, e.g. <c>Employment and Assistance</c>.</summary>
        [JsonPropertyName("Type")]
        public string? Type { get; set; }

        /// <summary>Gets or sets <c>Status</c>. <c>Open</c> or <c>Closed</c>.</summary>
        [JsonPropertyName("Status")]
        public string? Status { get; set; }

        /// <summary>Gets or sets <c>Classification</c>, e.g. <c>Unclassified</c>.</summary>
        [JsonPropertyName("Classification")]
        public string? Classification { get; set; }

        /// <summary>Gets or sets <c>Legacy File Number</c>, e.g. <c>GA04011075</c>.</summary>
        [JsonPropertyName("Legacy File Number")]
        public string? LegacyFileNumber { get; set; }

        /// <summary>Gets or sets <c>Streamline Appn Flag</c> (<c>DTYPE_BOOL</c>). Streamlined Application.</summary>
        [JsonPropertyName("Streamline Appn Flag")]
        public string? StreamlineAppnFlag { get; set; }

        /// <summary>Gets or sets <c>IA SD81 Received</c> (<c>DTYPE_TEXT</c>). The monthly report (SD81); only empty values seen so far.</summary>
        [JsonPropertyName("IA SD81 Received")]
        public string? IaSd81Received { get; set; }

        /// <summary>Gets or sets <c>Office Name</c>.</summary>
        [JsonPropertyName("Office Name")]
        public string? OfficeName { get; set; }

        /// <summary>Gets or sets <c>Office Code</c>.</summary>
        [JsonPropertyName("Office Code")]
        public string? OfficeCode { get; set; }

        /// <summary>Gets or sets <c>Office Phone</c> (<c>DTYPE_PHONE</c>); read-only.</summary>
        [JsonPropertyName("Office Phone")]
        public string? OfficePhone { get; set; }

        /// <summary>Gets or sets <c>Office Fax</c> (<c>DTYPE_PHONE</c>); read-only.</summary>
        [JsonPropertyName("Office Fax")]
        public string? OfficeFax { get; set; }

        /// <summary>Gets or sets <c>Region Name</c>; read-only.</summary>
        [JsonPropertyName("Region Name")]
        public string? RegionName { get; set; }

        /// <summary>Gets or sets <c>Primary Organization Id</c> (<c>DTYPE_ID</c>).</summary>
        [JsonPropertyName("Primary Organization Id")]
        public string? PrimaryOrganizationId { get; set; }

        /// <summary>Gets or sets <c>Primary Organization Name</c>; read-only, e.g. <c>MHSD</c>.</summary>
        [JsonPropertyName("Primary Organization Name")]
        public string? PrimaryOrganizationName { get; set; }

        /// <summary>Gets or sets <c>Sales Rep</c>; read-only. The case worker's login.</summary>
        [JsonPropertyName("Sales Rep")]
        public string? SalesRep { get; set; }

        /// <summary>Gets or sets <c>Sales Rep First Name</c>; read-only.</summary>
        [JsonPropertyName("Sales Rep First Name")]
        public string? SalesRepFirstName { get; set; }

        /// <summary>Gets or sets <c>Sales Rep Last Name</c>; read-only.</summary>
        [JsonPropertyName("Sales Rep Last Name")]
        public string? SalesRepLastName { get; set; }

        /// <summary>Gets or sets <c>Local Counter</c> (<c>DTYPE_INTEGER</c>, sent as text).</summary>
        [JsonPropertyName("Local Counter")]
        public string? LocalCounter { get; set; }

        /// <summary>Gets or sets <c>Suspect Rel Type</c>.</summary>
        [JsonPropertyName("Suspect Rel Type")]
        public string? SuspectRelType { get; set; }

        /// <summary>Gets or sets the <c>ICM Case Address</c> child: the case's addresses.</summary>
        [JsonPropertyName("ICM Case Address")]
        public IList<SiebelCaseAddress>? Addresses { get; set; }

        /// <summary>Gets or sets the record's links. Declared so they do not land in <see cref="AdditionalFields"/>. Not mapped.</summary>
        [JsonPropertyName("Link")]
        [JsonConverter(typeof(SiebelLinkListConverter))]
        public IList<SiebelLink>? Link { get; set; }

        /// <summary>Gets or sets every field ICM sent that is not declared above.</summary>
        [JsonExtensionData]
        public IDictionary<string, JsonElement>? AdditionalFields { get; set; }
    }
}
