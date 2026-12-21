namespace Icm.Api.Contracts
{
    using System.Collections.Generic;
    using System.Text.Json.Serialization;

    /// <summary>
    /// The body of a successful <c>ICM Case Contact</c> search: the membership rows, each
    /// with its case nested under it.
    /// </summary>
    /// <remarks>
    /// As with <see cref="SiebelListResponse"/>, an empty result is a status code (a
    /// <c>404</c>, MEASURED) rather than an empty <see cref="Items"/> array, so the
    /// repository decides what "nothing found" looks like to a caller.
    /// </remarks>
    internal class SiebelCaseContactListResponse
    {
        /// <summary>
        /// Gets or sets <c>lastpage</c>: Siebel's word on whether this page is the last one.
        /// Arrives as the string <c>"true"</c> or <c>"false"</c>, so it is kept as text;
        /// <see cref="IsLastPage"/> reads it.
        /// </summary>
        [JsonPropertyName("lastpage")]
        public string? LastPage { get; set; }

        /// <summary>Gets or sets the membership rows.</summary>
        [JsonPropertyName("items")]
        public IList<SiebelCaseContact>? Items { get; set; }

        /// <summary>Gets or sets the result set's links: one object without <c>uniformresponse</c>, an array with it.</summary>
        [JsonPropertyName("Link")]
        [JsonConverter(typeof(SiebelLinkListConverter))]
        public IList<SiebelLink>? Link { get; set; }

        /// <summary>
        /// Gets a value indicating whether Siebel said this page is the last one. Only an
        /// explicit <c>"true"</c> counts.
        /// </summary>
        [JsonIgnore]
        public bool IsLastPage => bool.TryParse(LastPage, out bool last) && last;
    }
}
