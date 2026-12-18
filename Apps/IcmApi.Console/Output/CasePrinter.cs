namespace Icm.Api.ConsoleApp.Output
{
    using System.Globalization;
    using System.Reflection;
    using System.Text.Json;
    using Icm.Api.Models;

    /// <summary>Writes case memberships, cases, households and a case's service requests to the console.</summary>
    /// <remarks>
    /// Reflects over <see cref="CaseContact"/>, <see cref="Case"/> and
    /// <see cref="CaseAddress"/> rather than listing their properties, so a field added to
    /// a model shows up here without anyone remembering to add it. Only non-null values are
    /// printed. The values themselves are printed by default — SIT holds test data — and
    /// <c>--Case:ShowValues=false</c> reduces each to presence for a run against anything else.
    /// </remarks>
    internal static class CasePrinter
    {
        private static readonly PropertyInfo[] MembershipFields = Fields<CaseContact>(nameof(CaseContact.Case));
        private static readonly PropertyInfo[] CaseFields = Fields<Case>(nameof(Case.Addresses));
        private static readonly PropertyInfo[] AddressFields = Fields<CaseAddress>();

        /// <summary>Writes one of a person's case memberships, with the case under it.</summary>
        /// <param name="number">Its position in the result, for the heading.</param>
        /// <param name="membership">The row.</param>
        /// <param name="showValues">True to print values; false to print only whether each is set.</param>
        public static void WriteMembership(int number, CaseContact membership, bool showValues)
        {
            ArgumentNullException.ThrowIfNull(membership);

            Console.WriteLine(
                $"  [{number}] {membership.Relationship ?? "(no relationship)"} on case {membership.CaseId ?? "(none)"}"
                + $"{(membership.EndDate is not null ? "  (left the case)" : string.Empty)}  row id {membership.Id ?? "(none)"}");
            WriteFields(membership, MembershipFields, membership.AdditionalFields, membership.UnparsedValues, showValues, "CaseContact");
            Console.WriteLine();

            if (membership.Case is { } record)
            {
                WriteCase(record, showValues);
            }
        }

        /// <summary>Writes a case and its addresses.</summary>
        /// <param name="record">The case.</param>
        /// <param name="showValues">True to print values; false to print only whether each is set.</param>
        public static void WriteCase(Case record, bool showValues)
        {
            ArgumentNullException.ThrowIfNull(record);

            Console.WriteLine($"       Case {record.CaseNumber ?? "(no case number)"}  row id {record.Id ?? "(none)"}");
            WriteFields(record, CaseFields, record.AdditionalFields, record.UnparsedValues, showValues, "Case", indent: 2);
            foreach (CaseAddress address in record.Addresses)
            {
                Console.WriteLine();
                Console.WriteLine($"         Address{(address.IsPrimary == true ? " (primary)" : string.Empty)}");
                WriteFields(address, AddressFields, address.AdditionalFields, address.UnparsedValues, showValues, "CaseAddress", indent: 4);
            }

            Console.WriteLine();
        }

        /// <summary>Writes the people on a case, one line each.</summary>
        /// <param name="people">The case's membership rows.</param>
        /// <param name="showValues">
        /// True to print birth dates, departure dates and the access flags; false to leave
        /// them out, saying only that a member has left.
        /// </param>
        public static void WriteHousehold(IReadOnlyList<CaseContact> people, bool showValues)
        {
            ArgumentNullException.ThrowIfNull(people);

            foreach (CaseContact person in people)
            {
                string born = showValues && person.BirthDate is { } birth
                    ? $"  born {birth.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}"
                    : string.Empty;
                string left = person.EndDate is { } end
                    ? showValues ? $"  left {ServiceRequestPrinter.Format(end)}" : "  left (set)"
                    : string.Empty;
                string flags = showValues
                    ? $"  EA {Flag(person.EaFlag)}  EPBC {Flag(person.EpbcFlag)}  revoked {Flag(person.IsAccessRevoked)}"
                    : string.Empty;
                Console.WriteLine(
                    $"       {person.Relationship ?? "(no relationship)",-12} contact {person.ContactId ?? "(none)"}{born}{left}{flags}");
                if (person.AdditionalFields.Count > 0)
                {
                    ServiceRequestPrinter.WriteWarning(
                        $"         not modelled: {string.Join(", ", person.AdditionalFields.Keys)} — add them to SiebelCaseContact and CaseContact.");
                }
            }

            Console.WriteLine();
        }

        /// <summary>Writes a case's service requests, one line each.</summary>
        /// <param name="page">The page ICM returned for <c>[Case Id]</c>.</param>
        /// <param name="milliseconds">How long the read took.</param>
        /// <param name="showValues">
        /// True to print each request's status, type and creation date; false to print only
        /// its SR number and row id, which are keys.
        /// </param>
        public static void WriteServiceRequests(ServiceRequestPage page, long milliseconds, bool showValues)
        {
            ArgumentNullException.ThrowIfNull(page);

            Console.WriteLine(
                $"  {page.Items.Count} service request(s) on the case"
                + $"{(page.TotalCount is { } total && total > page.Items.Count ? $" of {total}" : string.Empty)} ({milliseconds} ms):");
            foreach (ServiceRequest record in page.Items)
            {
                string details = showValues
                    ? $"  {record.Status ?? "-"}  {record.Type ?? "-"} / {record.SRSubType ?? "-"}"
                      + $"  created {ServiceRequestPrinter.Format(record.CreatedDate)}"
                    : string.Empty;
                Console.WriteLine(
                    $"       {record.ServiceRequestNumber ?? "(no SR number)"}  row id {record.Id ?? "(none)"}{details}");
            }

            Console.WriteLine();
        }

        /// <summary>Writes a record's set fields, then its unmodelled and unparsed ones. Shared with <see cref="ProspectPrinter"/>.</summary>
        /// <param name="record">The record.</param>
        /// <param name="fields">Its properties, less the two dictionaries.</param>
        /// <param name="additional">What ICM sent that the model does not declare.</param>
        /// <param name="unparsed">What arrived in a shape the client could not read.</param>
        /// <param name="showValues">True to print values; false to print only whether each is set.</param>
        /// <param name="model">The model's name, for the "add them to" hint.</param>
        /// <param name="indent">Extra indentation.</param>
        internal static void WriteFields(
            object record,
            PropertyInfo[] fields,
            IReadOnlyDictionary<string, JsonElement> additional,
            IReadOnlyDictionary<string, string> unparsed,
            bool showValues,
            string model,
            int indent = 0)
        {
            string pad = new(' ', 7 + indent);
            foreach (PropertyInfo field in fields)
            {
                object? value = field.GetValue(record);
                if (value is null || (value is string text && text.Length == 0))
                {
                    continue;
                }

                // Row ids are keys, not personal information, and are what the next ICM
                // call needs — printed either way.
                bool show = showValues || field.Name == "Id" || field.Name.EndsWith("Id", StringComparison.Ordinal);
                Console.WriteLine($"{pad}{field.Name,-28} {(show ? ServiceRequestPrinter.Format(value) : "(set)")}");
            }

            // Loud on purpose: a field here is one ICM sends and the client does not model
            // — a newly deployed field, or ICM's naming moved.
            if (additional.Count > 0)
            {
                Console.WriteLine();
                ServiceRequestPrinter.WriteWarning($"{pad}{additional.Count} field(s) not modelled by this client:");
                foreach ((string key, JsonElement value) in additional)
                {
                    ServiceRequestPrinter.WriteWarning($"{pad}  {key,-26} {(showValues ? value.GetRawText() : "(set)")}");
                }

                ServiceRequestPrinter.WriteWarning($"{pad}Add them to Siebel{model} and {model} if they are wanted.");
            }

            if (unparsed.Count > 0)
            {
                Console.WriteLine();
                ServiceRequestPrinter.WriteWarning($"{pad}{unparsed.Count} value(s) could not be parsed:");
                foreach ((string key, string raw) in unparsed)
                {
                    ServiceRequestPrinter.WriteWarning($"{pad}  {key,-26} {(showValues ? raw : "(set)")}");
                }
            }
        }

        private static string Flag(bool? value) => value switch
        {
            true => "Y",
            false => "N",
            null => "-",
        };

        private static PropertyInfo[] Fields<T>(params string[] skipped) => [.. typeof(T)
            .GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.Name is not ("UnparsedValues" or "AdditionalFields") && !skipped.Contains(p.Name))];
    }
}
