namespace Icm.Api.ConsoleApp
{
    using System.Diagnostics;
    using Icm.Api.ConsoleApp.Configuration;
    using Icm.Api.ConsoleApp.Output;
    using Icm.Api.Models;
    using Icm.Api.Repositories;
    using Icm.Api.Services;
    using Refit;

    /// <summary>Case mode, as its own class so <see cref="Program"/> stays readable.</summary>
    internal static class CaseLookup
    {
        // ICM's largest page.
        private const int ServiceRequestPageSize = 100;

        // A guard against a total that never arrives: 5,000 requests, far beyond any case.
        private const int MaxServiceRequestPages = 50;

        /// <summary>
        /// Case mode: everything hanging off a person or a case, in one run. From a GUID or
        /// DID (a contact search first) or a contact id, the person's cases — each with its
        /// flags and address — then, for each case, everyone on it and its service
        /// requests. From a case id, the same less the first step.
        /// </summary>
        public static async Task<int> RunAsync(
            HttpClient icmClient,
            IOAuthTokenService tokenService,
            OAuthClientCredentials credentials,
            ConsoleSettings settings)
        {
            // Built here rather than in Program, which is at the analyzer's coupling limit.
            string? trustedUser = settings.Icm.TrustedUserName;
            ICaseService cases = new CaseService(new CaseRepository(icmClient, trustedUser), tokenService, credentials);
            CaseSettings wanted = settings.Case;

            Stopwatch stopwatch = Stopwatch.StartNew();
            try
            {
                IReadOnlyList<string> caseIds;
                if (wanted.CaseId is { } caseId)
                {
                    caseIds = [caseId];
                }
                else
                {
                    string? contactId = wanted.ContactId
                        ?? await FindContactAsync(icmClient, tokenService, credentials, settings);
                    if (contactId is null)
                    {
                        return 0;
                    }

                    caseIds = await ReadPersonsCasesAsync(cases, wanted, contactId);
                }

                foreach (string id in caseIds)
                {
                    await ReadCaseAsync(cases, icmClient, tokenService, credentials, settings, id);
                }

                Console.WriteLine($"Done in {stopwatch.ElapsedMilliseconds} ms.");
                return 0;
            }
            catch (ArgumentException exception)
            {
                stopwatch.Stop();
                Console.Error.WriteLine($"The case lookup is not usable: {exception.Message}");
                return 1;
            }
            catch (ApiException exception)
            {
                stopwatch.Stop();
                return Program.Fail(
                    stopwatch,
                    $"ICM returned {(int)exception.StatusCode} {exception.StatusCode}.",
                    Program.Explain(exception),
                    responseBody: exception.Content);
            }
            catch (ApiRequestException exception)
            {
                stopwatch.Stop();
                return Program.FailUnreachable(stopwatch, exception, "ICM");
            }
            catch (IcmResponseException exception)
            {
                stopwatch.Stop();
                return Program.Fail(
                    stopwatch, "ICM reported success but the response was not usable.", exception.Message);
            }
        }

        /// <summary>Finds the person by GUID or DID; null, having said why, unless exactly one matched.</summary>
        private static async Task<string?> FindContactAsync(
            HttpClient icmClient,
            IOAuthTokenService tokenService,
            OAuthClientCredentials credentials,
            ConsoleSettings settings)
        {
            IContactService contacts = new ContactService(
                new ContactRepository(icmClient, settings.Icm.TrustedUserName, settings.Icm.IncludeBceidGuid), tokenService, credentials);
            CaseSettings wanted = settings.Case;

            Console.WriteLine($"Finding the contact by {(wanted.BceidGuid is not null ? "GUID" : "DID")}...");
            ContactPage page = await contacts.SearchAsync(wanted.ToContactQuery());

            // An identifying search: anything but exactly one is "not identified".
            if (page.Items.Count != 1)
            {
                Console.WriteLine(page.Items.Count == 0
                    ? "No contact matched; nothing further to read."
                    : "More than one contact matched, so the person is not identified; nothing further to read.");
                return null;
            }

            Contact contact = page.Items[0];
            Console.WriteLine();
            ContactPrinter.Write(contact, wanted.ShowValues);
            Console.WriteLine();
            return contact.Id;
        }

        /// <summary>Lists the person's cases and returns the distinct case ids, in ICM's order.</summary>
        private static async Task<IReadOnlyList<string>> ReadPersonsCasesAsync(
            ICaseService cases, CaseSettings wanted, string contactId)
        {
            Stopwatch watch = Stopwatch.StartNew();
            IReadOnlyList<CaseContact> memberships = await cases.SearchAsync(wanted.ToPersonQuery(contactId));
            Console.WriteLine($"Contact {contactId} is on {memberships.Count} case(s) ({watch.ElapsedMilliseconds} ms).");
            Console.WriteLine();

            for (int i = 0; i < memberships.Count; i++)
            {
                CasePrinter.WriteMembership(i + 1, memberships[i], wanted.ShowValues);
            }

            return [.. memberships
                .Select(membership => membership.CaseId)
                .OfType<string>()
                .Distinct(StringComparer.Ordinal)];
        }

        /// <summary>Lists the people on one case and its service requests, as the settings ask.</summary>
        private static async Task ReadCaseAsync(
            ICaseService cases,
            HttpClient icmClient,
            IOAuthTokenService tokenService,
            OAuthClientCredentials credentials,
            ConsoleSettings settings,
            string caseId)
        {
            CaseSettings wanted = settings.Case;
            Console.WriteLine($"=== Case {caseId}");
            Console.WriteLine();

            if (wanted.IncludeHousehold || wanted.CaseId is not null)
            {
                Stopwatch watch = Stopwatch.StartNew();
                IReadOnlyList<CaseContact> people = await cases.SearchAsync(wanted.ToHouseholdQuery(caseId));
                Console.WriteLine($"  {people.Count} person(s) on the case ({watch.ElapsedMilliseconds} ms):");
                Console.WriteLine();

                // Started from the case: nothing has printed it yet, so the first row's copy does.
                if (wanted.CaseId is not null && people.Count > 0 && people[0].Case is { } record)
                {
                    CasePrinter.WriteCase(record, wanted.ShowValues);
                }

                CasePrinter.WriteHousehold(people, wanted.ShowValues);
            }

            if (wanted.IncludeServiceRequests)
            {
                IServiceRequestService serviceRequests = new ServiceRequestService(
                    new ServiceRequestRepository(icmClient, settings.Icm.TrustedUserName), tokenService, credentials);
                Stopwatch watch = Stopwatch.StartNew();

                // caseId came from ICM or from the command line; the library's searchspec
                // takes it verbatim, so it is vetted the way every case criterion is.
                string searchSpec = $"[Case Id] = \"{Vet(caseId)}\"";

                // A page holds at most 100, so read on until a short page or the total:
                // every request on the case is printed, however many there are.
                List<ServiceRequest> all = [];
                long? total = null;
                for (int page = 0; page < MaxServiceRequestPages; page++)
                {
                    ServiceRequestPage read = await serviceRequests.SearchAsync(new ServiceRequestQuery
                    {
                        SearchSpec = searchSpec,
                        ViewMode = wanted.ServiceRequestViewMode,
                        PageSize = ServiceRequestPageSize,
                        StartRowNum = all.Count,
                        IncludeTotalCount = true,
                    });
                    all.AddRange(read.Items);
                    total = read.TotalCount ?? total;
                    if (read.Items.Count < ServiceRequestPageSize || (total is { } known && all.Count >= known))
                    {
                        break;
                    }
                }

                CasePrinter.WriteServiceRequests(
                    new ServiceRequestPage { Items = all, TotalCount = total },
                    watch.ElapsedMilliseconds,
                    wanted.ShowValues);
            }
        }

        private static string Vet(string caseId) =>
            caseId.Any(c => c is '"' or '*' or '?' or '[' or ']' || char.IsControl(c))
                ? throw new ArgumentException("The case id carries a character that cannot go into a search.", nameof(caseId))
                : caseId;
    }
}
