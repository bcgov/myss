namespace Icm.Api.Contracts
{
    using System.Collections.Generic;
    using System.Text.Json;
    using System.Text.Json.Serialization;

    /// <summary>
    /// A row of <c>data/ICM Case Contact/HLS Case Contact</c> as it appears on the wire: one
    /// person's membership of one case, with the case nested under it.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Described by <c>docs/integration/sit1/CaseContact_OpenApi.json</c> (11 fields), whose
    /// names match the wire exactly, plus <c>Id</c>, which the document leaves out and ICM
    /// always sends (MEASURED on SIT1 on 2026-12-17). The nested <see cref="Case"/> arrives
    /// only because the request's <c>QueryHierarchy</c> names it.
    /// </para>
    /// <para>
    /// Everything is a nullable string because that is what Siebel sends; typing it is
    /// <see cref="CaseMapper"/>'s job. <see cref="AdditionalFields"/> catches anything not
    /// listed, so a field ICM adds — the EA access flag is due — surfaces as data rather
    /// than being dropped.
    /// </para>
    /// </remarks>
    internal class SiebelCaseContact
    {
        /// <summary>Gets or sets <c>Id</c>. The membership row's id. Not in the document; always sent.</summary>
        [JsonPropertyName("Id")]
        public string? Id { get; set; }

        /// <summary>Gets or sets <c>Case Id</c> (<c>DTYPE_ID</c>). The case's row id.</summary>
        [JsonPropertyName("Case Id")]
        public string? CaseId { get; set; }

        /// <summary>Gets or sets <c>Contact Id</c> (<c>DTYPE_ID</c>). The person's <c>ICMContact</c> row id.</summary>
        [JsonPropertyName("Contact Id")]
        public string? ContactId { get; set; }

        /// <summary>Gets or sets <c>Type</c>. The person's relationship to the case, e.g. <c>Key player</c>, <c>Spouse</c>, <c>Son</c>.</summary>
        [JsonPropertyName("Type")]
        public string? Type { get; set; }

        /// <summary>Gets or sets <c>Status</c>; read-only. <c>Open</c> when seen.</summary>
        [JsonPropertyName("Status")]
        public string? Status { get; set; }

        /// <summary>Gets or sets <c>Case Type</c>; read-only. The case's program, e.g. <c>Employment and Assistance</c>.</summary>
        [JsonPropertyName("Case Type")]
        public string? CaseType { get; set; }

        /// <summary>Gets or sets <c>Case Con Start Dt</c> (<c>DTYPE_DATETIME</c>). When the person joined the case.</summary>
        [JsonPropertyName("Case Con Start Dt")]
        public string? StartDate { get; set; }

        /// <summary>Gets or sets <c>Case Con End Dt</c> (<c>DTYPE_DATETIME</c>). When the person left the case; empty while they are on it.</summary>
        [JsonPropertyName("Case Con End Dt")]
        public string? EndDate { get; set; }

        /// <summary>Gets or sets <c>Birth Date</c> (<c>DTYPE_DATE</c>); read-only.</summary>
        [JsonPropertyName("Birth Date")]
        public string? BirthDate { get; set; }

        /// <summary>Gets or sets <c>ICM Access Revoked Flag</c> (<c>DTYPE_BOOL</c>); read-only.</summary>
        [JsonPropertyName("ICM Access Revoked Flag")]
        public string? AccessRevokedFlag { get; set; }

        /// <summary>Gets or sets <c>ICM EA Flag</c> (<c>DTYPE_BOOL</c>); read-only. Meaning not yet confirmed by ICM.</summary>
        [JsonPropertyName("ICM EA Flag")]
        public string? EaFlag { get; set; }

        /// <summary>Gets or sets <c>ICM EPBC Flag</c> (<c>DTYPE_BOOL</c>); read-only. Meaning not yet confirmed by ICM.</summary>
        [JsonPropertyName("ICM EPBC Flag")]
        public string? EpbcFlag { get; set; }

        /// <summary>
        /// Gets or sets the <c>HLS Case</c> child: the case itself. An array under
        /// <c>uniformresponse=Y</c>, one entry when seen.
        /// </summary>
        [JsonPropertyName("HLS Case")]
        public IList<SiebelCase>? Case { get; set; }

        /// <summary>Gets or sets the record's links. Declared so they do not land in <see cref="AdditionalFields"/>. Not mapped.</summary>
        [JsonPropertyName("Link")]
        [JsonConverter(typeof(SiebelLinkListConverter))]
        public IList<SiebelLink>? Link { get; set; }

        /// <summary>Gets or sets every field ICM sent that is not declared above.</summary>
        [JsonExtensionData]
        public IDictionary<string, JsonElement>? AdditionalFields { get; set; }
    }
}
