namespace Icm.Api.Contracts
{
    using System.Collections.Generic;
    using System.Text.Json;
    using System.Text.Json.Serialization;

    /// <summary>
    /// The <c>ICM Case Address</c> child of a case, as it appears on the wire. Described by
    /// <c>docs/integration/sit1/CaseContactCaseAddress_OpenApi.json</c> (10 fields), whose
    /// names match the wire exactly (MEASURED on SIT1 on 2026-12-17).
    /// </summary>
    internal class SiebelCaseAddress
    {
        /// <summary>Gets or sets <c>Id</c> (<c>DTYPE_ID</c>); read-only.</summary>
        [JsonPropertyName("Id")]
        public string? Id { get; set; }

        /// <summary>Gets or sets <c>Case Id</c> (<c>DTYPE_ID</c>).</summary>
        [JsonPropertyName("Case Id")]
        public string? CaseId { get; set; }

        /// <summary>Gets or sets <c>SSA Primary Field</c> (<c>DTYPE_BOOL</c>). Whether this is the case's primary address.</summary>
        [JsonPropertyName("SSA Primary Field")]
        public string? SsaPrimaryField { get; set; }

        /// <summary>Gets or sets <c>Unit #</c>; read-only.</summary>
        [JsonPropertyName("Unit #")]
        public string? Unit { get; set; }

        /// <summary>Gets or sets <c>Street Address</c>.</summary>
        [JsonPropertyName("Street Address")]
        public string? StreetAddress { get; set; }

        /// <summary>Gets or sets <c>Street Address 2</c>; read-only.</summary>
        [JsonPropertyName("Street Address 2")]
        public string? StreetAddress2 { get; set; }

        /// <summary>Gets or sets <c>City</c>; read-only.</summary>
        [JsonPropertyName("City")]
        public string? City { get; set; }

        /// <summary>Gets or sets <c>Province</c>.</summary>
        [JsonPropertyName("Province")]
        public string? Province { get; set; }

        /// <summary>Gets or sets <c>Postal Code</c>; read-only.</summary>
        [JsonPropertyName("Postal Code")]
        public string? PostalCode { get; set; }

        /// <summary>Gets or sets <c>Country</c>; read-only.</summary>
        [JsonPropertyName("Country")]
        public string? Country { get; set; }

        /// <summary>Gets or sets the record's links. Declared so they do not land in <see cref="AdditionalFields"/>. Not mapped.</summary>
        [JsonPropertyName("Link")]
        [JsonConverter(typeof(SiebelLinkListConverter))]
        public IList<SiebelLink>? Link { get; set; }

        /// <summary>Gets or sets every field ICM sent that is not declared above.</summary>
        [JsonExtensionData]
        public IDictionary<string, JsonElement>? AdditionalFields { get; set; }
    }
}
