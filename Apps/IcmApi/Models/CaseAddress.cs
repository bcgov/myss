namespace Icm.Api.Models
{
    using System.Collections.Generic;
    using System.Text.Json;

    /// <summary>A case's address (<c>ICM Case Address</c>), read with the case.</summary>
    /// <remarks>Personal information: keep it out of logs. Read-only.</remarks>
    public class CaseAddress
    {
        /// <summary>Gets <c>Id</c>. The address row's id.</summary>
        public string? Id { get; init; }

        /// <summary>Gets <c>Case Id</c>. The case it belongs to.</summary>
        public string? CaseId { get; init; }

        /// <summary>Gets <c>SSA Primary Field</c>: whether this is the case's primary address.</summary>
        public bool? IsPrimary { get; init; }

        /// <summary>Gets <c>Unit #</c>.</summary>
        public string? Unit { get; init; }

        /// <summary>Gets <c>Street Address</c>.</summary>
        public string? StreetAddress { get; init; }

        /// <summary>Gets <c>Street Address 2</c>.</summary>
        public string? StreetAddress2 { get; init; }

        /// <summary>Gets <c>City</c>.</summary>
        public string? City { get; init; }

        /// <summary>Gets <c>Province</c>, e.g. <c>BC</c>.</summary>
        public string? Province { get; init; }

        /// <summary>Gets <c>Postal Code</c>, e.g. <c>V2Z 1K3</c>.</summary>
        public string? PostalCode { get; init; }

        /// <summary>Gets <c>Country</c>.</summary>
        public string? Country { get; init; }

        /// <summary>Gets anything ICM sent that is not modelled above, as raw JSON.</summary>
        public IReadOnlyDictionary<string, JsonElement> AdditionalFields { get; init; } =
            new Dictionary<string, JsonElement>();

        /// <summary>Gets the values that arrived in a shape the client could not read, with the raw text.</summary>
        public IReadOnlyDictionary<string, string> UnparsedValues { get; init; } =
            new Dictionary<string, string>();
    }
}
