namespace Icm.Api.Tests.Contracts
{
    using System.Reflection;
    using System.Text.Json;
    using System.Text.Json.Serialization;
    using Icm.Api;
    using Icm.Api.Contracts;
    using Icm.Api.Models;

    /// <summary>
    /// The case mapping: the <c>QueryHierarchy</c> the library builds and what it refuses,
    /// the wire names it declares, and the typing of what comes back.
    /// </summary>
    public class CaseMapperTests
    {
        // A real SIT1 answer (2026-12-17, the spouse on case 1-4O88X92), uniformresponse=y,
        // links trimmed to one per level.
        private const string SpouseResponse = """
            {
              "lastpage": "true",
              "items": [
                {
                  "Type": "Spouse",
                  "Case Id": "1-4O88X92",
                  "Case Type": "Employment and Assistance",
                  "Id": "1-4O88XAJ",
                  "ICM EPBC Flag": "N",
                  "ICM EA Flag": "N",
                  "ICM Access Revoked Flag": "N",
                  "Case Con End Dt": "02/17/2023 04:32:17",
                  "Status": "Open",
                  "Contact Id": "1-4O7WG8K",
                  "Birth Date": "11/01/1988",
                  "Case Con Start Dt": "02/17/2023 04:31:12",
                  "HLS Case": [
                    {
                      "Case Num": "1-10172170838",
                      "Sales Rep Last Name": "HGWRK06",
                      "Region Name": "MHSD - Vancouver Island",
                      "Office Name": "105",
                      "Office Code": "105",
                      "Name": "CASEONE, FTTKP",
                      "IA SD81 Received": "",
                      "Sales Rep": "HGWRK06",
                      "Office Fax": "2500009999",
                      "Type": "Employment and Assistance",
                      "Legacy File Number": "GA04011075",
                      "Classification": "Unclassified",
                      "Streamline Appn Flag": "N",
                      "Office Phone": "2500006666",
                      "Status": "Open",
                      "Sales Rep First Name": "EAW + Batch Print & Publish",
                      "Primary Organization Name": "MHSD",
                      "Id": "1-4O88X92",
                      "Local Counter": "1",
                      "Primary Organization Id": "1-5ZF8",
                      "Suspect Rel Type": "",
                      " Last Name": "CaseOne",
                      "ICM Case Address": [
                        {
                          "Case Id": "1-4O88X92",
                          "Street Address": "231 Abinger Pl",
                          "SSA Primary Field": "Y",
                          "Id": "1-4O88XA4",
                          "Street Address 2": "",
                          "City": "Victoria",
                          "Unit #": "",
                          "Country": "Canada",
                          "Postal Code": "V9B 1K2",
                          "Province": "BC",
                          "Link": [ { "rel": "self", "href": "https://icm/a", "name": "ICM Case Address" } ]
                        }
                      ],
                      "Link": [ { "rel": "self", "href": "https://icm/c", "name": "HLS Case" } ]
                    }
                  ],
                  "Link": [ { "rel": "self", "href": "https://icm/cc", "name": "HLS Case Contact" } ]
                }
              ],
              "Link": [ { "rel": "self", "href": "https://icm/list", "name": "HLS Case Contact" } ]
            }
            """;

        [Fact]
        public void ToSiebel_NestsTheCaseAndAddress_UnderAnExactAndedSearch()
        {
            SiebelHierarchyQuery query = CaseMapper.ToSiebel(new CaseContactQuery
            {
                ContactId = "1-5B9Z78Y",
                Relationship = "Key player",
            });

            // The shape of ICM's own example, with the quotes escaped as \" rather than ".
            Assert.Equal(
                """{"HLS Case Contact":{"searchspec":"[Contact Id] = \"1-5B9Z78Y\" AND [Type] = \"Key player\"","HLS Case":{"ICM Case Address":{}}}}""",
                query.QueryHierarchy);
            Assert.Equal(SiebelFlag.Yes, query.UniformResponse);
            Assert.Equal(CaseMapper.PageSize, query.PageSize);
            Assert.Equal(100, query.PageSize);
        }

        [Fact]
        public void ToSiebel_SearchesAHouseholdByCaseId()
        {
            SiebelHierarchyQuery query = CaseMapper.ToSiebel(new CaseContactQuery { CaseId = "1-4O88X92" });

            using JsonDocument hierarchy = JsonDocument.Parse(query.QueryHierarchy!);
            Assert.Equal(
                "[Case Id] = \"1-4O88X92\"",
                hierarchy.RootElement.GetProperty("HLS Case Contact").GetProperty("searchspec").GetString());
        }

        [Theory]
        [InlineData(null, "Catalog")]
        [InlineData("", "Catalog")]
        [InlineData("  ", "Catalog")]
        [InlineData("Manager", "Manager")]
        public void TheVisibilityModeDefaultsToCatalog(string? asked, string sent)
        {
            Assert.Equal(sent, CaseMapper.ToSiebel(new CaseContactQuery { CaseId = "1-X", ViewMode = asked }).ViewMode);
        }

        [Fact]
        public void ASearchWithoutAContactOrCaseIsRefused()
        {
            Assert.Throws<ArgumentException>(() => CaseMapper.ToSiebel(new CaseContactQuery()));
            Assert.Throws<ArgumentException>(
                () => CaseMapper.ToSiebel(new CaseContactQuery { Relationship = "Key player", ViewMode = "Catalog" }));
            Assert.Throws<ArgumentNullException>(() => CaseMapper.ToSiebel(null!));
        }

        [Theory]
        [InlineData("")]
        [InlineData("   ")]
        [InlineData("x\" OR [Type] LIKE \"*")]
        [InlineData("abc*")]
        [InlineData("a?c")]
        [InlineData("abc\ndef")]
        public void AValueThatIsBlankOrCouldRewriteTheSearchIsRefused_OnEveryTextCriterion(string hostile)
        {
            // Every string property, found by reflection, so a criterion added later
            // cannot skip the check by not being listed here.
            PropertyInfo[] criteria = [.. typeof(CaseContactQuery).GetProperties()
                .Where(property => property.PropertyType == typeof(string)
                    && property.Name != nameof(CaseContactQuery.ViewMode))];
            Assert.Equal(3, criteria.Length);

            foreach (PropertyInfo criterion in criteria)
            {
                // A valid anchor, so the only thing wrong is the hostile value.
                CaseContactQuery query = new() { CaseId = "1-X" };
                criterion.SetValue(query, hostile);

                ArgumentException exception = Assert.Throws<ArgumentException>(() => CaseMapper.ToSiebel(query));
                Assert.Equal(criterion.Name, exception.ParamName);
                Assert.DoesNotContain("abc", exception.Message, StringComparison.Ordinal);
            }
        }

        [Fact]
        public void Validate_RefusesExactlyWhatToSiebelRefuses()
        {
            Assert.Throws<ArgumentException>(() => CaseMapper.Validate(new CaseContactQuery()));
            Assert.Throws<ArgumentException>(() => CaseMapper.Validate(new CaseContactQuery { ContactId = "\"" }));
            CaseMapper.Validate(new CaseContactQuery { ContactId = "1-5B9Z78Y" });
        }

        [Fact]
        public void TheWireContractsDeclareTheDescribedNames_PlusWhatTheWireAdds()
        {
            // docs/integration/sit1/CaseContact_OpenApi.json, CaseContactCase_OpenApi.json and
            // CaseContactCaseAddress_OpenApi.json (SIT1, 2026-12-17), plus what a real
            // response showed them to leave out: Id on the first two, and the case's
            // " Last Name", which the document calls "Last Name".
            Assert.Equal(
                Sorted("Id", "Case Con End Dt", "Case Id", "Case Type", "Contact Id", "Status", "Type",
                    "ICM Access Revoked Flag", "ICM EA Flag", "ICM EPBC Flag", "Birth Date", "Case Con Start Dt"),
                Declared<SiebelCaseContact>("HLS Case"));
            Assert.Equal(
                Sorted("Id", "Sales Rep", "Sales Rep First Name", "Sales Rep Last Name", " Last Name", "Case Num",
                    "Classification", "IA SD81 Received", "Streamline Appn Flag", "Legacy File Number", "Local Counter",
                    "Name", "Office Code", "Office Fax", "Office Name", "Office Phone", "Primary Organization Id",
                    "Primary Organization Name", "Region Name", "Status", "Suspect Rel Type", "Type"),
                Declared<SiebelCase>("ICM Case Address"));
            Assert.Equal(
                Sorted("Case Id", "City", "Country", "Postal Code", "Province", "Street Address", "SSA Primary Field",
                    "Street Address 2", "Unit #", "Id"),
                Declared<SiebelCaseAddress>());
        }

        [Fact]
        public void ToModel_ReadsARealResponse_AllTheWayDown()
        {
            SiebelCaseContactListResponse body = JsonSerializer.Deserialize<SiebelCaseContactListResponse>(
                SpouseResponse, IcmRefitSettings.JsonOptions)!;

            Assert.True(body.IsLastPage);
            CaseContact spouse = Assert.Single(CaseMapper.ToModel(body));
            Assert.Equal("1-4O88XAJ", spouse.Id);
            Assert.Equal("1-4O88X92", spouse.CaseId);
            Assert.Equal("1-4O7WG8K", spouse.ContactId);
            Assert.Equal("Spouse", spouse.Relationship);
            Assert.Equal("Employment and Assistance", spouse.CaseType);
            Assert.Equal(new DateTime(2023, 2, 17, 4, 31, 12, DateTimeKind.Unspecified), spouse.StartDate);
            Assert.Equal(new DateTime(2023, 2, 17, 4, 32, 17, DateTimeKind.Unspecified), spouse.EndDate);
            Assert.Equal(new DateOnly(1988, 11, 1), spouse.BirthDate);
            Assert.False(spouse.IsAccessRevoked);
            Assert.False(spouse.EaFlag);
            Assert.False(spouse.EpbcFlag);

            Case record = spouse.Case!;
            Assert.Equal("1-4O88X92", record.Id);
            Assert.Equal("1-10172170838", record.CaseNumber);
            Assert.Equal("CaseOne", record.LastName);
            Assert.False(record.IsStreamlinedApplication);
            Assert.Null(record.Sd81Received);
            Assert.Null(record.SuspectRelationshipType);
            Assert.Equal("HGWRK06", record.WorkerLogin);
            Assert.Equal("EAW + Batch Print & Publish", record.WorkerFirstName);
            Assert.Equal("2500006666", record.OfficePhone);
            Assert.Equal(1, record.LocalCounter);

            CaseAddress address = Assert.Single(record.Addresses);
            Assert.True(address.IsPrimary);
            Assert.Equal("231 Abinger Pl", address.StreetAddress);
            Assert.Null(address.StreetAddress2);
            Assert.Null(address.Unit);
            Assert.Equal("V9B 1K2", address.PostalCode);

            // Every name in the real response is declared, and links stay out.
            Assert.Empty(spouse.AdditionalFields);
            Assert.Empty(record.AdditionalFields);
            Assert.Empty(address.AdditionalFields);
            Assert.Empty(spouse.UnparsedValues);
            Assert.Empty(record.UnparsedValues);
        }

        [Fact]
        public void ANewFieldSurfacesInAdditionalFields()
        {
            // How the EA access flag will show up if ICM gives it a new name.
            CaseContact row = CaseMapper.ToModel(JsonSerializer.Deserialize<SiebelCaseContact>(
                """{ "Id": "1-A", "ICM EA Portal Access Flag": "Y" }""", IcmRefitSettings.JsonOptions)!);

            Assert.Equal("Y", row.AdditionalFields["ICM EA Portal Access Flag"].GetString());
        }

        [Fact]
        public void ToModel_KeepsWhatItCannotReadRatherThanGuessing()
        {
            CaseContact row = CaseMapper.ToModel(new SiebelCaseContact
            {
                EaFlag = "maybe",
                StartDate = "not a date",
                Case = [new SiebelCase { StreamlineAppnFlag = "?", LocalCounter = "one" }],
            });

            Assert.Null(row.EaFlag);
            Assert.Null(row.StartDate);
            Assert.Equal("maybe", row.UnparsedValues["ICM EA Flag"]);
            Assert.Equal("not a date", row.UnparsedValues["Case Con Start Dt"]);
            Assert.Null(row.Case!.IsStreamlinedApplication);
            Assert.Null(row.Case.LocalCounter);
            Assert.Equal("?", row.Case.UnparsedValues["Streamline Appn Flag"]);
            Assert.Equal("one", row.Case.UnparsedValues["Local Counter"]);
        }

        [Fact]
        public void ToModel_ToleratesAMissingCaseAndANullBody()
        {
            Assert.Null(CaseMapper.ToModel(new SiebelCaseContact { Id = "1-A" }).Case);
            Assert.Empty(CaseMapper.ToModel(new SiebelCaseContact { Id = "1-A", Case = [new SiebelCase()] }).Case!.Addresses);
            Assert.Empty(CaseMapper.ToModel((SiebelCaseContactListResponse?)null));
        }

        private static string[] Sorted(params string[] names) => [.. names.Order(StringComparer.Ordinal)];

        private static string[] Declared<T>(params string[] children) => [.. typeof(T)
            .GetProperties()
            .Select(property => property.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name)
            .OfType<string>()
            .Where(name => name != "Link" && !children.Contains(name))
            .Order(StringComparer.Ordinal)];
    }
}
