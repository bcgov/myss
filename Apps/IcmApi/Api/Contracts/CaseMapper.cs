namespace Icm.Api.Contracts
{
    using System;
    using System.Collections.Generic;
    using System.Globalization;
    using System.IO;
    using System.Linq;
    using System.Text;
    using System.Text.Encodings.Web;
    using System.Text.Json;
    using Icm.Api.Models;

    /// <summary>
    /// Converts ICM's <c>ICM Case Contact</c> rows — with their nested case and address — to
    /// the published <see cref="CaseContact"/>, <see cref="Case"/> and
    /// <see cref="CaseAddress"/>, and turns a <see cref="CaseContactQuery"/> into the
    /// <c>QueryHierarchy</c> that reads them: the only place one is built, so the only place
    /// a value has to be vetted.
    /// </summary>
    internal static class CaseMapper
    {
        /// <summary>The top component's name inside <c>QueryHierarchy</c>.</summary>
        public const string CaseContactComponent = "HLS Case Contact";

        /// <summary>The case child's name inside <c>QueryHierarchy</c>.</summary>
        public const string CaseComponent = "HLS Case";

        /// <summary>The address grandchild's name inside <c>QueryHierarchy</c>.</summary>
        public const string AddressComponent = "ICM Case Address";

        /// <summary>
        /// The visibility mode a read uses unless told otherwise: the one ICM's own example
        /// request uses. MEASURED on SIT1 on 2026-12-17, ICM's default, <c>Organization</c>,
        /// <c>Manager</c> and <c>Catalog</c> returned the same rows; <c>Catalog</c> is the
        /// widest, and the retired <c>Cases/Case</c> hid cases under the narrow ones.
        /// </summary>
        public const string DefaultViewMode = "Catalog";

        /// <summary>
        /// The rows a read asks for: the most ICM allows. The read cannot be paged (see
        /// <see cref="SiebelHierarchyQuery"/>), so this is the whole answer or an error.
        /// </summary>
        public const int PageSize = 100;

        // Relaxed so a searchspec's quotes travel as \" — the form ICM's example uses —
        // rather than ". The values are vetted below, so nothing else needs escaping.
        private static readonly JsonWriterOptions HierarchyWriterOptions = new()
        {
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };

        /// <summary>Converts a published search to the wire query.</summary>
        /// <param name="query">The search.</param>
        /// <returns>The wire query.</returns>
        /// <exception cref="ArgumentNullException"><paramref name="query"/> is null.</exception>
        /// <exception cref="ArgumentException">
        /// Neither <see cref="CaseContactQuery.ContactId"/> nor
        /// <see cref="CaseContactQuery.CaseId"/> is set, or a criterion is blank or carries a
        /// character that could change the meaning of the expression. The message names the
        /// property, never the value.
        /// </exception>
        public static SiebelHierarchyQuery ToSiebel(CaseContactQuery query)
        {
            ArgumentNullException.ThrowIfNull(query);

            if (query.ContactId is null && query.CaseId is null)
            {
                // Relationship alone is "every key player in ICM".
                throw new ArgumentException(
                    "A case contact search needs a ContactId or a CaseId.", nameof(query));
            }

            // searchspec names, all MEASURED on SIT1 2026-12-17: [Contact Id] finds a
            // spouse's case, [Case Id] the household, [Type] narrows to a relationship.
            string?[] clauses =
            [
                Exact("Contact Id", query.ContactId, nameof(query.ContactId)),
                Exact("Case Id", query.CaseId, nameof(query.CaseId)),
                Exact("Type", query.Relationship, nameof(query.Relationship)),
            ];

            return new SiebelHierarchyQuery
            {
                UniformResponse = SiebelFlag.Yes,
                QueryHierarchy = Hierarchy(string.Join(" AND ", clauses.Where(clause => clause is not null))),
                PageSize = PageSize,
                ViewMode = string.IsNullOrWhiteSpace(query.ViewMode) ? DefaultViewMode : query.ViewMode,
            };
        }

        /// <summary>
        /// Refuses a query <see cref="ToSiebel"/> would refuse, with the same exceptions, and
        /// nothing else — for <see cref="Services.CaseService"/> to run before it acquires a
        /// token. It is <see cref="ToSiebel"/> itself, so the two cannot drift.
        /// </summary>
        /// <param name="query">The search.</param>
        public static void Validate(CaseContactQuery query) => _ = ToSiebel(query);

        /// <summary>Converts the rows of a search to the published models.</summary>
        /// <param name="siebel">The list response, or null when ICM sent no body.</param>
        /// <returns>The rows; empty when there was nothing to convert.</returns>
        public static IReadOnlyList<CaseContact> ToModel(SiebelCaseContactListResponse? siebel) =>
            siebel?.Items is null ? [] : [.. siebel.Items.Select(ToModel)];

        /// <summary>Converts a wire membership row, and what is nested under it, to the published model.</summary>
        /// <param name="siebel">The row ICM returned.</param>
        /// <returns>The published model.</returns>
        public static CaseContact ToModel(SiebelCaseContact siebel)
        {
            ArgumentNullException.ThrowIfNull(siebel);
            Dictionary<string, string> unparsed = [];

            return new CaseContact
            {
                Id = siebel.Id,
                CaseId = siebel.CaseId,
                ContactId = siebel.ContactId,
                Relationship = siebel.Type,
                Status = siebel.Status,
                CaseType = siebel.CaseType,
                StartDate = SiebelDate.ToDateTime(siebel.StartDate, "Case Con Start Dt", unparsed),
                EndDate = SiebelDate.ToDateTime(siebel.EndDate, "Case Con End Dt", unparsed),
                BirthDate = SiebelDate.ToDate(siebel.BirthDate, "Birth Date", unparsed),
                IsAccessRevoked = SiebelFlag.ToBoolean(siebel.AccessRevokedFlag, "ICM Access Revoked Flag", unparsed),
                EaFlag = SiebelFlag.ToBoolean(siebel.EaFlag, "ICM EA Flag", unparsed),
                EpbcFlag = SiebelFlag.ToBoolean(siebel.EpbcFlag, "ICM EPBC Flag", unparsed),

                // One case per membership row by construction; ICM nests it as a list.
                Case = siebel.Case?.FirstOrDefault() is { } nested ? ToModel(nested) : null,
                AdditionalFields = Copy(siebel.AdditionalFields),
                UnparsedValues = unparsed,
            };
        }

        /// <summary>Converts a wire case, with its addresses, to the published model.</summary>
        /// <param name="siebel">The case ICM returned.</param>
        /// <returns>The published model.</returns>
        public static Case ToModel(SiebelCase siebel)
        {
            ArgumentNullException.ThrowIfNull(siebel);
            Dictionary<string, string> unparsed = [];

            return new Case
            {
                Id = siebel.Id,
                CaseNumber = siebel.CaseNum,
                Name = siebel.Name,
                LastName = siebel.LastName,
                Type = siebel.Type,
                Status = siebel.Status,
                Classification = siebel.Classification,
                LegacyFileNumber = siebel.LegacyFileNumber,
                IsStreamlinedApplication = SiebelFlag.ToBoolean(siebel.StreamlineAppnFlag, "Streamline Appn Flag", unparsed),
                Sd81Received = Blank(siebel.IaSd81Received),
                OfficeName = siebel.OfficeName,
                OfficeCode = siebel.OfficeCode,
                OfficePhone = Blank(siebel.OfficePhone),
                OfficeFax = Blank(siebel.OfficeFax),
                RegionName = siebel.RegionName,
                PrimaryOrganizationId = siebel.PrimaryOrganizationId,
                PrimaryOrganizationName = siebel.PrimaryOrganizationName,
                WorkerLogin = siebel.SalesRep,
                WorkerFirstName = siebel.SalesRepFirstName,
                WorkerLastName = siebel.SalesRepLastName,
                LocalCounter = ToInteger(siebel.LocalCounter, "Local Counter", unparsed),
                SuspectRelationshipType = Blank(siebel.SuspectRelType),
                Addresses = siebel.Addresses is null ? [] : [.. siebel.Addresses.Select(ToModel)],
                AdditionalFields = Copy(siebel.AdditionalFields),
                UnparsedValues = unparsed,
            };
        }

        /// <summary>Converts a wire address to the published model.</summary>
        /// <param name="siebel">The address ICM returned.</param>
        /// <returns>The published model.</returns>
        public static CaseAddress ToModel(SiebelCaseAddress siebel)
        {
            ArgumentNullException.ThrowIfNull(siebel);
            Dictionary<string, string> unparsed = [];

            return new CaseAddress
            {
                Id = siebel.Id,
                CaseId = siebel.CaseId,
                IsPrimary = SiebelFlag.ToBoolean(siebel.SsaPrimaryField, "SSA Primary Field", unparsed),
                Unit = Blank(siebel.Unit),
                StreetAddress = Blank(siebel.StreetAddress),
                StreetAddress2 = Blank(siebel.StreetAddress2),
                City = Blank(siebel.City),
                Province = Blank(siebel.Province),
                PostalCode = Blank(siebel.PostalCode),
                Country = Blank(siebel.Country),
                AdditionalFields = Copy(siebel.AdditionalFields),
                UnparsedValues = unparsed,
            };
        }

        // {"HLS Case Contact":{"searchspec":"…","HLS Case":{"ICM Case Address":{}}}} — the
        // shape of ICM's example, with the case and its address nested under each row.
        private static string Hierarchy(string searchSpec)
        {
            using MemoryStream buffer = new();
            using (Utf8JsonWriter writer = new(buffer, HierarchyWriterOptions))
            {
                writer.WriteStartObject();
                writer.WriteStartObject(CaseContactComponent);
                writer.WriteString("searchspec", searchSpec);
                writer.WriteStartObject(CaseComponent);
                writer.WriteStartObject(AddressComponent);
                writer.WriteEndObject();
                writer.WriteEndObject();
                writer.WriteEndObject();
                writer.WriteEndObject();
            }

            return Encoding.UTF8.GetString(buffer.ToArray());
        }

        private static int? ToInteger(string? value, string field, IDictionary<string, string> unparsed)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                return null;
            }

            if (int.TryParse(value.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int number))
            {
                return number;
            }

            unparsed[field] = value;
            return null;
        }

        // ICM sends an unset text field as "", which is not information.
        private static string? Blank(string? value) => string.IsNullOrEmpty(value) ? null : value;

        private static Dictionary<string, JsonElement> Copy(IDictionary<string, JsonElement>? fields) =>
            fields is null ? [] : new Dictionary<string, JsonElement>(fields);

        // Case-sensitive, which is right for identifiers and for ICM's own vocabulary.
        private static string? Exact(string field, string? value, string property) =>
            value is null ? null : $"[{field}] = \"{SiebelSearchValue.Vet(value, property)}\"";
    }
}
