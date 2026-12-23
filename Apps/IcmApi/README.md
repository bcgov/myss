# IcmApi

A .NET client library for **ICM** (the ministry's Siebel CRM), used by the rest of MySS
to read and write Siebel records without knowing anything about Siebel.

Built on [Refit](https://github.com/reactiveui/refit) 16.1.0. Targets `net11.0`, no other
dependencies.

## Prerequisites

- **.NET 11 SDK** — to build, and to run the unit tests.
- **The ministry VPN, connected** — for anything that actually talks to ICM.

ICM is reachable only when BC Gov VPN is running.

Building the library and running `IcmApi.Tests` need no VPN and no credentials — the whole
suite runs against canned responses, on purpose.

## What it covers today

| Upstream API | Spec | Published as |
| --- | --- | --- |
| Service Request (`data/ServiceRequest/ServiceRequest`, and its `ICMContact` child for linking contacts) | [`docs/integration/sit1/SR_OpenApi.json`](docs/integration/sit1/SR_OpenApi.json), [`SRContactLink_OpenApi.json`](docs/integration/sit2/SRContactLink_OpenApi.json) | `IServiceRequestService` / `IServiceRequestRepository` |
| Contact (`data/ICMContact/ICMContact`) — search only | [`docs/integration/sit1/Contact_OpenApi.json`](docs/integration/sit1/Contact_OpenApi.json) | `IContactService` / `IContactRepository` |
| Case (`data/ICM Case Contact/HLS Case Contact`, with its `HLS Case` and `ICM Case Address` children) — reads only | [`docs/integration/sit1/CaseContact_OpenApi.json`](docs/integration/sit1/CaseContact_OpenApi.json), [`CaseContactCase_OpenApi.json`](docs/integration/sit1/CaseContactCase_OpenApi.json), [`CaseContactCaseAddress_OpenApi.json`](docs/integration/sit1/CaseContactCaseAddress_OpenApi.json) | `ICaseService` / `ICaseRepository` |
| Prospect (`data/Prospects/SRProspects`, and a service request's `SRProspects` child) — reads and create | [`docs/integration/sit2/SRProspects_OpenApi.json`](docs/integration/sit2/SRProspects_OpenApi.json) | `IProspectService` / `IProspectRepository` |
| Activity (`data/Activities/Activities`, and a service request's `Activities` child) — reads and create; activity plan (`data/ActivityPlan/ActivityPlan`, and the `ActivityPlan` child) — reads, and create on the child | [`docs/integration/sit2/Activities_OpenApi.json`](docs/integration/sit2/Activities_OpenApi.json), [`ActivityPlan_OpenApi.json`](docs/integration/sit2/ActivityPlan_OpenApi.json) | `IActivityService` / `IActivityRepository` |
| Bus pass workflow (`workflow/ICM Receive Bus Pass Online Request Wrapper WF`) | [`docs/integration/sit1/BusPassWorkflow_OpenApi.json`](docs/integration/sit1/BusPassWorkflow_OpenApi.json) | `IBusPassService` / `IBusPassRepository` |
| OAuth 2.0 token endpoint (client credentials) | RFC 6749 §4.4 | `IOAuthTokenService` |

The token request uses **`client_secret_post`** (RFC 6749 §2.3.1) — `client_id` and
`client_secret` as form fields, no `Authorization` header. That is what the ministry's
existing integrations use.

`docs/integration/` holds ICM's own OpenAPI 3.0.1 documents, kept in the repository so a
change upstream shows up in the same diff as the change here. Each sits in a folder named
for the environment it was fetched from — `sit1/` or `sit2/`, matching the `servers` URL
inside it — under the same file name in either. The Service Request business component
has one in each: `sit1/SR_OpenApi.json` and `sit2/SR_OpenApi.json`. Each folder's
`README.md` lists its files with the path each was described from, when it was last
refreshed, and what that refresh changed.

`Contact_OpenApi.json` is the contact business component's, refetched from SIT1 on
2026-12-14; the refetch only added fields (`GUID` and `ICM Access Revoked Flag`, 82 in
all), and SIT2 did not yet have either on 2026-12-14. `CaseContact_OpenApi.json`,
`CaseContactCase_OpenApi.json` and `CaseContactCaseAddress_OpenApi.json` (SIT1,
2026-12-17) are ICM's `ICM Case Contact` integration object, a component and its child
and grandchild, described under SIT1 row `1-5B9Z5EH`. Their names match the wire bar two:
`Id`, sent but not declared on the top two, and the case's `Last Name`, sent as
`" Last Name"` with a leading space. They replace the `Cases/Case` documents and its
`Contact`/`ICMContact` children, retired with the client for them on 2026-12-17.
`SRProspects_OpenApi.json`, `Activities_OpenApi.json` and `ActivityPlan_OpenApi.json`
(SIT2, refreshed 2026-12-16) are the prospect, activity and activity plan components'. As
of that refresh they match the `icmdev` gateway's copies exactly bar the server URL: SIT2
has dropped the `x-siebel-readOnly` flags dev never declared (17 on the activity, 13 on
the plan, 2 on the prospect), and the plan has swapped `Id` for `Created`, `Created By`,
`Updated`, `Updated By` and `Updated By Name`. The read-only flags the models carry came
from the 2026-09-29 copies, which git history keeps. The direct development host
(`development.icm.gov.bc.ca`) does not answer from outside its network. These come from ICM itself — every `data/` resource answers
`GET …/data/{Resource}/{Resource}/describe` — and `IcmApi.Console --Mode=describe`
fetches one with the tool's own token and writes it as ICM sent it (see
[Functional test](#functional-test)).

icmdev's documents are not kept: its metadata is thinner than SIT's — it drops
`x-siebel-readOnly` from fields SIT marks read-only and reports some id and date fields as
`DTYPE_TEXT`. The SIT documents are the source of the read-only flags and types the
models take.

**The two service request documents are the same document.** 50 shared fields with identical read-only flags, Siebel
datatypes, lengths and required lists; the only differences are the server URL and
`Case Id` (read-only, `DTYPE_ID`), which SIT1 declares and SIT2 does not (2026-12-16;
before that the odd one out was `CP Outcome`, which SIT2 has since gained). Both now arrive
under those same names on SIT1 reads and are modelled as `ServiceRequest.CaseId` and
`CpOutcome` (2026-12-17); `[Case Id]` is searchable, which is how a case's service
requests are found. So the environment is not what makes
the field names disagree with the live endpoint — both documents disagree with it equally,
and not one of the live names appears in either.

**It is not the host.** This client calls the Kong API gateway
(`icmsit1.api.gov.bc.ca`, `icmsit2.api.gov.bc.ca`, `icmdev.api.gov.bc.ca`), which passes
requests to Siebel unchanged; the direct Siebel hosts (`*-ai2.icm.gov.bc.ca:8443`) are
internal and unreachable even on the VPN. A document's `servers` URL is what Siebel reports
about itself, and a describe fetched through the gateway is byte-identical to the saved
copy (MEASURED 2026-12-02). So the gateway does not rename the service request's fields:
its describe and its records disagree at the source. Why ICM's describe of this one
component uses different names from its own output is a question for ICM. The specs
still supply the read-only flags.

**It is not the source of the field names.** MEASURED against SIT on 2026-08-28 over 100
records: the document and the live endpoint disagree on 27 of the 51 fields. The document
says `SR Number`, ICM sends `Service Request Number`; the document says `SR Type`, ICM
sends `Type`. The models follow **what ICM actually sends**; the document is still the
source of which fields are read-only, and of the types for the handful of fields no record
has yet carried a value for.

The id/name pairs are the subtle ones: the document's `Created By` is a row id, which ICM
calls `Created By Id`, while ICM's `Created By` is the login name the document calls
`Created By Name`. Same for the Updated pair.

## Layout

```console
Api/                 Refit interfaces + settings — direct REST      internal
Api/Contracts/       Siebel and OAuth wire models, the mapper       internal
Workflows/           Refit interfaces — Siebel workflow endpoints   internal
Workflows/Contracts/ workflow wire envelopes, their mappers         internal
Models/              the published models                           public
Repositories/        data access — call, map, translate status      public
Services/            behaviour — token caching, authentication      public
docs/                the upstream specs this client implements
```

`Api/` and `Workflows/` are peers with one distinction. `Api/` is direct REST over a
business component: the caller names the record and the fields, and Siebel does exactly
that. `Workflows/` calls Siebel workflow processes, which call other services behind
them — the bus pass workflow matches or creates the contact, creates the service request
and files the transaction itself. The caller sends a message and gets an outcome, not a
record. Everything published still comes out through `Models/`, `Repositories/` and
`Services/`, so a consumer cannot tell which kind of endpoint served it — which is the
point. New work uses `Api/` only: see [Use the data APIs, not
workflows](#use-the-data-apis-not-workflows).

Namespaces follow the folders, except that `Api/` adds no segment — `Icm.Api.Api` reads
worse than it informs. So: `Icm.Api`, `Icm.Api.Contracts`, `Icm.Api.Models`,
`Icm.Api.Repositories`, `Icm.Api.Services`, `Icm.Api.Workflows`,
`Icm.Api.Workflows.Contracts`.

**Everything from `Api/` and `Workflows/` down is `internal`.** `IcmApi.Tests` reaches it through
`InternalsVisibleTo`; nothing else can. That is what makes the boundary real rather than a
convention: a consumer cannot get at a Siebel wire model or a Refit interface, so it
cannot bypass the mapping or the status-code handling that make ICM's answers usable.
`Contracts/PublishedSurfaceTests` pins the exported type list, so widening the surface
means saying so there.

Each layer has one job:

- **Api + Contracts** speak Siebel. Fields named `Contact Cell #`, `"Y"`/`"N"` in place of
  booleans, dates as text, everything a nullable string, `items` an array on a read and an
  object on a write. Refit methods return `IApiResponse<T>` because the status code is the
  only thing separating "found nothing" from a real failure.
- **Repositories** are the data-access boundary: call, map, and turn ICM's status codes
  into terms a caller can use. They take a bearer token as a parameter.
- **Services** add behaviour. `OAuthTokenService` is pure caching over the token
  repository; `ServiceRequestService` supplies the token so callers never handle one.
- **Models** are typed from the spec, and are the reason the mapping is worth doing.

## Use the data APIs, not workflows

**New ICM work calls the data APIs (`Api/`) one record at a time, and does not add
workflow clients (`Workflows/`).** A Siebel workflow bundles several steps behind one
call and reports on them badly; the same steps as separate data calls are each visible,
checkable and repeatable. Everything the bus pass workflow does has been reproduced with
the data APIs on SIT1 (2026-12-17; see [Filing a bus pass with the data
APIs](#filing-a-bus-pass-with-the-data-apis)). `IBusPassService` stays for the existing
submission path until MySS moves off it; do not build on it.

What the bus pass workflow taught us, all MEASURED (see [The bus pass
integration](#the-bus-pass-integration-int-316)):

- **It hides its outcome.** A rejected application answers `200`, `Status: "SUCCESS"`,
  with an SR number. The rejection is visible only by reading the SR back: sub type
  `Error - Web`, the reason in `Memo`. A data call answers with its own status and
  Siebel error code (`SBL-…`), and returns the row id it created.
- **Its input vocabulary is undocumented.** Which field fills what was found by trial:
  `FreeText` becomes the prospect's `Purpose`, `Role` goes nowhere, `Memo: "New
  Application"` is what lets a First Nations application file unmatched, and the upsert
  needs caller-made keys. The data APIs take the stored field names directly.
- **It cannot be inspected part-way.** Contact matching, the SR, the prospect and the
  activity plan happen inside one call, and a failure part-way still files an SR.
- **It needs its own permission.** Calling it was blocked for a week (`SBL-DAT-00825`,
  BUS_PROC) after the data APIs already worked.

What a workflow did for you, you now do yourself, explicitly: match the contact
(`IContactService`), check the person's cases (`ICaseService`), choose the SR's
classification, and apply the activity plan (`IActivityService.CreatePlanAsync`).

## Usage

Register the services once, then work in service-request terms:

```csharp
// Credentials for the ICM client this application authenticates as.
var credentials = new OAuthClientCredentials
{
    TokenUrl     = new Uri("https://dev.loginproxy.gov.bc.ca/auth/realms/…/token"),
    ClientId     = configuration["Icm:ClientId"],
    ClientSecret = configuration["Icm:ClientSecret"],
    Scopes       = ["read", "write"],
};

// One HttpClient per upstream host, from IHttpClientFactory.
services.AddHttpClient<IServiceRequestRepository, ServiceRequestRepository>(client =>
    client.BaseAddress = new Uri("https://icmsit1.api.gov.bc.ca/gov/v1.0"));

// The token cache must be a singleton — per-request means every request pays for a token.
services.AddSingleton<IOAuthTokenRepository>(_ => new OAuthTokenRepository());
services.AddSingleton<IOAuthTokenService, OAuthTokenService>();

services.AddScoped<IServiceRequestService>(provider => new ServiceRequestService(
    provider.GetRequiredService<IServiceRequestRepository>(),
    provider.GetRequiredService<IOAuthTokenService>(),
    credentials));
```

```csharp
public class Example(IServiceRequestService serviceRequests)
{
    public async Task<ServiceRequest?> OpenAsync(CancellationToken ct)
    {
        // Search. Nothing matched is an empty page, not an exception.
        // SearchSpec uses the OpenAPI document's field names; Fields uses the names the
        // live gateway answers with. The two disagree — see below.
        ServiceRequestPage page = await serviceRequests.SearchAsync(
            new ServiceRequestQuery
            {
                SearchSpec = "[Status] = \"Open\"",
                Fields     = ["Service Request Number", "Status", "Created Date"],
                PageSize   = 25,
            },
            ct);

        // Read one. Missing — or not visible to this caller — is null.
        ServiceRequest? existing = await serviceRequests.GetAsync("1-ABCDE", cancellationToken: ct);

        // Write. Only the properties you set are sent, so this changes one field.
        return await serviceRequests.UpdateAsync(
            "1-ABCDE",
            new ServiceRequestInput { Status = "Closed", RestrictedFlag = true },
            ct);
    }
}
```

Besides `SearchAsync`, `GetAsync`, `CreateAsync` and `UpdateAsync`, the service has
`UpsertAsync(input)` — insert or update matched on ICM's user keys, null when nothing
changed — and `DeleteAsync(serviceRequestKey)`, true when a record was deleted and false
when there was nothing to delete. `GetContactsAsync` follows ICM's pages of the
`ICMContact` child until the last page, giving up after
`ServiceRequestRepository.MaxContactPages` (50) pages.

Reach for `IServiceRequestRepository` directly only when the caller already holds a token
of its own — a request carrying a citizen's token, say, where a client-credentials token
would be the wrong identity entirely.

## Contact search

`IContactService.SearchAsync` finds ICM contacts by any combination of a fixed set of
criteria. Everything set on the `ContactQuery` must match — the criteria are joined with
`AND`:

```csharp
// The person who just signed in with a BC Services Card.
ContactPage byCard = await contacts.SearchAsync(
    new ContactQuery { BcServicesCardDid = did }, ct);

// No card on file: match on what they can tell us.
ContactPage byDetails = await contacts.SearchAsync(
    new ContactQuery
    {
        LastName  = "smith",                    // names ignore case
        FirstName = "jo",
        NameMatch = ContactNameMatch.StartsWith, // Exact (default) | StartsWith | Contains
        BirthDate = new DateOnly(1950, 1, 31),
        Sin       = "046454286",                 // nine digits, as ICM stores it
    },
    ct);

Contact? contact = byDetails.Items.Count == 1 ? byDetails.Items[0] : null;
```

| Criterion | ICM field (`searchspec` name) | Compared |
| --- | --- | --- |
| `Id`, `PersonId`, `IntegrationId` | `Id`, `Person ID ICM`, `Integration Id` | exactly |
| `BcServicesCardDid` | `ICM BCSC DID` | exactly |
| `BceidGuid` | `GUID` | whole value, ignoring case |
| `Sin`, `Phn` | `SIN`, `PHN` | exactly |
| `FirstName`, `MiddleName`, `LastName` | `First Name`, `Middle Name`, `Last Name` | per `NameMatch`, ignoring case |
| `BirthDate` | `Birth Date` | exactly (`MM/DD/YYYY` on the wire) |
| `Email` | `Email Address` | whole value, ignoring case |
| `CellPhone`, `HomePhone`, `WorkPhone`, `MessagePhone` | `Cellular Phone #`, … | exactly, as stored |

Plus `PageSize`, `StartRowNum`, `ViewMode` and `IncludeTotalCount`, which are not criteria.
Adding a criterion is a property on `ContactQuery` and one line in
`ContactMapper.ToSiebel` — every field of the component is searchable (MEASURED, below).

**BCeID is the GUID.** In MySS "BCeID" always means the BCeID GUID and "BCSC" the DID;
there is no BCeID user name. A contact usually carries one or the other, depending on how
the person signs in; both is possible but less common. `GUID` is a normal field: every
search requests it, `Contact.BceidGuid` returns it and `ContactQuery.BceidGuid` searches
it, with `~=` because ICM stores it upper-case and `=` misses a lower-cased one
(MEASURED 2026-12-02 — 32 upper-case hex digits in every record seen).

```csharp
ContactPage byBceid = await contacts.SearchAsync(new ContactQuery { BceidGuid = guid }, ct);
```

**The field must exist in the target environment.** It is in SIT1 (`Contact_OpenApi.json`,
82 fields, MEASURED 2026-12-14); SIT2 still did not have it on 2026-12-17. Where it is
missing, every contact search fails — `500`, "Input has invalid fields" — because the field
list names it. For such an ICM construct the repository with `includeBceidGuid: false`
(`new ContactRepository(httpClient, trustedUserName, includeBceidGuid: false)`; in the
console, `--Icm:IncludeBceidGuid=false`): `GUID` is left out of the field list,
`Contact.BceidGuid` is always null, and a `ContactQuery.BceidGuid` search is refused before
anything is sent. On SIT1 a search by GUID, by DID, and by name with birth date, SIN or email each
returned exactly one contact (2026-12-14), and the GUID match ignores case as it must:
SIT1 stores some GUIDs in lower case (`1-505HXNQ`).

**There is no raw `SearchSpec`, deliberately** — unlike `ServiceRequestQuery`. The values
are interpolated into a Siebel expression that ICM evaluates as written. MEASURED against
SIT1 on 2026-09-17: a value containing a double quote closes its literal and the
remainder is read as expression — `x" OR [First Name] LIKE "*` returned other people's
records. No escape syntax has been measured, so `ContactMapper` builds the expression
itself and refuses, with an `ArgumentException` before anything is sent:

- a value containing `"`, the Siebel wildcards `*` or `?`, or a control character
  (partial matching is asked for with `NameMatch`; the library adds the wildcards);
- a blank value — `[SIN] = ""` is a real search, for everyone with no SIN on file, and
  the usual cause is a value that went missing upstream. Null is how a criterion is left
  out;
- a query with no criterion at all, which would page through every contact in ICM;
- a `StartsWith`/`Contains` name shorter than two characters.

The exception names the property and never the value. A test walks every string
property of `ContactQuery` by reflection, so a criterion added later cannot skip the
check.

**A page, and the caller decides what one means.** Nothing in ICM enforces one contact
per DID or per SIN, and the component carries a `Potential Duplicate Flag` for a reason.
When a search is meant to identify a person, anything other than exactly one item means
it has not — more than one is "cannot tell who this is", never "take the first".

**Twenty fields come back, not eighty.** The contact component serves every program in
ICM, so it carries ethnicity, religious affiliation, medications, a child's doctor. Every
search sends `fields=` with exactly what `Contact` models — identifiers (including SIN
and PHN), name, birth date, gender, email, phones, the deceased and potential-duplicate
flags, created/updated — so the rest never leaves ICM. SIN and PHN are returned because
the legacy INT-331 tombstone returned the SIN and identity confirmation needs both; that
makes a `Contact` something to keep out of logs, and out of any cache not designed to
hold them. To return another field, add it to
`SiebelContact`, `Contact`, the mapper and `ContactMapper.RequestedFields`; a test fails
if the contract and the list drift apart.

**What was measured** (SIT1, 2026-09-17, over the gateway):

- **Every one of the 80 declared fields, and `Id`, is accepted in a `searchspec`**
  (`[Field] IS NOT NULL` → 200 for all 81), and `=` matches dates and flags in the
  formats the wire uses (`MM/DD/YYYY`, `Y`/`N`). An ISO date is a `500 SBL-DAT-00359`.
- **`=` and `LIKE` are case-sensitive; `~=` and `~LIKE` are not.** `[Last Name] = "smith"`
  misses `Smith`; `~=` finds it. `LIKE "Smi*"` and `LIKE "*mit*"` work as prefix and
  substring; `*` inside an `=` literal is not a pattern.
- `AND` works as expected — name + birth date + first name found exactly the one
  contact, and the same name with a wrong birth date found none.
- Unlike the service request, the live field names match the document almost
  everywhere. Two exceptions: ICM sends an `Id` (the row id) the document does not
  declare, and sends `Primary Email` where the document says `Email Address`.
- The two vocabularies split the same way as on the service request: `fields` takes the
  **live** names (`fields=Email Address` → `SBL-EAI-50258`), `searchspec` takes the
  **business component's** (`[Primary Email]` → `SBL-DAT-00416`).
- A search matching nothing answers
  `404 {"ERROR":"There is no data for the requested resource"}`, which the repository
  turns into an empty page. A `200` with no records throws `IcmResponseException` rather
  than reading as "not found".
- A BCSC DID is 44 characters of base64. Its `+` has to reach ICM as `%2B` (a bare `+`
  in a query string is a space, and the search would 404 for someone who is on file);
  Refit does that, and `ContactApiTests` pins it.
- ICM's default `ViewMode` (`Sales Rep`) already sees these contacts — it returned the
  same records `Organization` did, unlike on service requests. One trusted user, one
  environment: `ContactQuery.ViewMode` is there for when that does not hold.
- `childlinks=None` drops the five child-collection links each contact otherwise carries
  (`ContactEducation`, `ContactLanguages`, `CaregiverTypes`, `ContactMedicalBehavioral`,
  `LegalAuthority`); `self` and `canonical` still come.
- `Birth Date` arrives as `MM/DD/YYYY`, `Created`/`Updated` as `MM/DD/YYYY HH:MM:SS` with
  no offset. The document types the latter `DTYPE_UTCDATETIME`, so they are read as UTC —
  on the document's word; not yet compared with the Siebel UI.
- Through the library: DID, person id, SIN + upper-cased last name, lower-cased first +
  last + birth date, last-name prefix + birth date, and last-name substring + SIN each
  returned exactly the expected contact; a three-letter last-name prefix alone matched
  253, paged correctly with `Total-Record-Count`.

**With the case lookup it replaces INT331.** The legacy MCP's login call (INT-331, "client
authentication info") was case-centric: BCeID GUID + program type in; the open case, every
contact on it with their relationship, the case's primary address, office, service region
and organization out. The contact search finds the person; [Case lookup](#case-lookup)
returns the rest, and a contact search by `Id` reads each household member's own details.
A field-by-field check of what the legacy MySelfServe reads from INT-331 (2026-12-17)
found everything available except:

- the EA portal access flag (`cn_RSDLinkFlag`) — `ICM EA Flag` on the case contact is its
  expected home, not yet defined by ICM;
- the employment plan attachment's id and status (`EPAttachID`, `EPAttachStatus`) — on
  the retired `Cases/Case/{id}/Attachment` child, which still answers in ICM but has no
  client here; the new case object refuses an attachment child (`SBL-EAI-50257`);
- the case metadata the nightly TAAIMD feed supplies (case class and category, PWD/PPMB
  eligibility, the future bus pass indicator), which no REST resource carries.

The contact's own child collections (`ContactEducation`, `ContactLanguages`,
`ContactMedicalBehavioral`, `LegalAuthority`, `CaregiverTypes`) are child-welfare and
health records; MySS should not read them.

**Search only.** The document describes the usual six operations, including PUT and
DELETE on a person's record. `IContactApi` declares the search and nothing else: MySS has
no business writing contacts, and an operation that is not declared cannot be called by
mistake.

Wiring is the same shape as the service request's:

```csharp
services.AddHttpClient<IContactRepository, ContactRepository>(client =>
    client.BaseAddress = new Uri("https://icmsit1.api.gov.bc.ca/gov/v1.0"));

services.AddScoped<IContactService>(provider => new ContactService(
    provider.GetRequiredService<IContactRepository>(),
    provider.GetRequiredService<IOAuthTokenService>(),
    credentials));
```

(As written that repository sends no `X-ICM-TrustedUserName`; pass the configured name to
the `ContactRepository` constructor the way the console app does.)

## Case lookup

`ICaseService` is the other half of what the legacy INT-331 login call returned: the
person's cases — program, status, office, worker, file number, address, the Streamlined
Application and SD81 flags — and every person on each case with their relationship to it.
It reads ICM's `ICM Case Contact` integration object, one row per person per case, with
the case (`HLS Case`) and its address (`ICM Case Address`) nested under each row.

```csharp
// The cases a person is on, in any relationship — from the Id a contact search returned.
IReadOnlyList<CaseContact> mine = await caseService.SearchAsync(
    new CaseContactQuery { ContactId = contact.Id }, ct);

foreach (CaseContact membership in mine.Where(m => m.EndDate is null))
{
    Case theCase = membership.Case!;
    bool streamlined = theCase.IsStreamlinedApplication == true;
    string? sd81 = theCase.Sd81Received;
    bool revoked = membership.IsAccessRevoked == true;

    // Everyone on the case.
    IReadOnlyList<CaseContact> household = await caseService.SearchAsync(
        new CaseContactQuery { CaseId = membership.CaseId }, ct);
}
```

| Criterion | ICM field (`searchspec` name) | What it is |
| --- | --- | --- |
| `ContactId` | `Contact Id` | a `Contact.Id` — finds every case the person is on |
| `CaseId` | `Case Id` | a case's row id — lists everyone on it |
| `Relationship` | `Type` | e.g. `Key player`, `Spouse`, `Son` |

All matched exactly and ANDed, values vetted exactly as the contact search's are (shared
`SiebelSearchValue`); `ContactId` or `CaseId` is required. Plus `ViewMode`. All three
MEASURED on SIT1 on 2026-12-17.

**Any member finds the case.** The retired `Cases/Case` component could be searched only
by its key player; a spouse or dependant had no way to their case. Here `[Contact Id]`
finds the case whatever the relationship (MEASURED: the spouse `1-4O7WG8K` finds case
`1-4O88X92`). A person who has left a case is still returned, with `EndDate` set —
filter on it.

**What each level carries.**

| Model | ICM component | Fields |
| --- | --- | --- |
| `CaseContact` | `HLS Case Contact` | ids (row, case, contact), relationship, status, case type, start/end, birth date, `ICM Access Revoked Flag`, `ICM EA Flag`, `ICM EPBC Flag` |
| `Case` | `HLS Case` | id, number, name, key player last name, type, status, classification, legacy file number, `Streamline Appn Flag`, `IA SD81 Received`, office name/code/phone/fax, region, organization, worker (`Sales Rep` login and names), local counter |
| `CaseAddress` | `ICM Case Address` | primary flag, unit, street ×2, city, province, postal code, country |

`Sales Rep` is the worker's login — the value `Cases/Case` called `Assigned To` (both
`HGWRK06` on case `1-4O88X92`). The worker's row id (`Assigned To Id`), `Work Queue` and
the key player's demographic fields are not on this object; the contact search has the
person's own.

**The flags.** `Streamline Appn Flag` is the Streamlined Application (the legacy portal's
"rapid reinstatement") and `IA SD81 Received` the monthly report; ICM types the latter as
text and only empty values have been seen, so `Case.Sd81Received` is the raw string.
`ICM EA Flag` and `ICM EPBC Flag` are not yet defined by ICM: the EA one is the expected
home of the EA portal access flag, but on 2026-12-17 it is `N` for the key player of an
open Employment and Assistance case, so it does not mean "is on an EA case". A field ICM
adds to any level lands in that model's `AdditionalFields`, and the console prints it.

**One page, never more.** The read asks for 100 rows and is not paged. MEASURED on SIT1
on 2026-12-17: a hierarchical read ignores `StartRowNum` — every "next page" repeats the
first rows, and without their nested case — so following `lastpage` would return
duplicates. A `lastpage` other than `"true"` is an `IcmResponseException` rather than a
silently partial answer. No person or household comes near 100 rows.

**`ViewMode` defaults to `Catalog`**, the mode in ICM's own example. ICM's default,
`Organization`, `Manager` and `Catalog` all returned the same rows on SIT1; `Catalog` is
the widest, and the retired component hid cases under the narrow modes.

**`uniformresponse=Y` always.** Without it a single row, and each nested child, is an
object rather than an array.

**Reads only.** The document declares a PUT, a POST and a DELETE; `ICaseApi` declares the
search alone.

**Reference records** (SIT1 test data): contact `1-5B9Z78Y` (Tan Pollard, GUID
`3CB91DAFBC204EC288BF5C99B8ABC33C`) is key player on WorkBC Self-Serve Online case
`1-5B9Z5EC`, which has SR `1-5B9Z6MT`; Employment and Assistance case `1-4O88X92` has a
key player, a spouse who left (`1-4O7WG8K`), a son and a grandchild.

Wiring is the same shape as the contact's:

```csharp
services.AddHttpClient<ICaseRepository, CaseRepository>(client =>
    client.BaseAddress = new Uri("https://icmsit1.api.gov.bc.ca/gov/v1.0"));

services.AddScoped<ICaseService>(provider => new CaseService(
    provider.GetRequiredService<ICaseRepository>(),
    provider.GetRequiredService<IOAuthTokenService>(),
    credentials));
```

## Prospects

A prospect is the applicant row a service request carries before, or instead of, a
matched contact — what the bus pass workflow writes from a submission, and what the
"Validate Address and Promote Prospect" step of the SR's activity plan turns into a
contact. `IProspectService` reads them and creates one directly — the unmatched
applicant's half of [filing a bus pass with the data
APIs](#filing-a-bus-pass-with-the-data-apis).

```csharp
// The rows the workflow filed on a bus pass SR (the child path — MEASURED).
IReadOnlyList<Prospect> rows = await prospectService.GetForServiceRequestAsync("1-53CJXK6", null, ct);

// One row by its id, on the standalone path (MEASURED), or a search there.
Prospect? row = await prospectService.GetAsync("1-53CJXKH", null, ct);
ProspectPage page = await prospectService.SearchAsync(new ProspectQuery { ProspectiveContactUId = "1-53CJXKH" }, ct);

// Create one on a service request (MEASURED): the four required fields plus the SR.
Prospect created = await prospectService.CreateAsync(
    new ProspectInput
    {
        ServiceRequestId = sr.Id, FirstName = "…", LastName = "…", BirthDate = dob, Gender = "Woman/Girl",
        Purpose = "Residence/Mailing", StreetAddress = "…", City = "…", Province = "BC", PostalCode = "…",
    },
    ct);
```

**One component, two paths.** The document describes `data/Prospects/SRProspects`, the
standalone path. Every row this library had read before 2026-09-29 came from
`data/ServiceRequest/ServiceRequest/{key}/SRProspects/`, the child path, which no
document describes. MEASURED on SIT2 on 2026-09-29: both read the same row (`1-53CJXKH`
on SR `1-53CJXK6`), and the standalone path sends six fields the child view leaves out —
`Alias`, `Comment`, `Prospective Contact UId` (equal to the row id), `Source`,
`Source Name` (`SIEBEL_EAI`) and `Source Type` (`Manual Entry`). A standalone search
works too (same day: `[Prospective Contact UId] = "1-53CJXKH"` returns the row, with
`Total-Record-Count`). So the library asks for **no `fields` list** on either path: a name one view lacks is `SBL-EAI-50258`, and every
field comes back anyway — the 42 the document declares plus `Id`, all modelled.

**The document's names are the live names**, unlike the service request's and the
case's: `First Name`, `Birth Date`, `Home Phone #`, `Social Security Number` (the SIN),
`State` (the province), `M/F` (the gender, empty on every workflow-created row) — and
`Id`, which no document declares. `ProspectMapperTests` pins the wire contract to the
document's 42 names plus `Id`.

**`ViewMode` defaults to `Organization`**, the mode every prospect read so far was made
under; ICM's default, `Sales Rep`, hides service requests outright.

**Dates.** `Birth Date` is a `DTYPE_DATE`, written `MM/DD/YYYY` (MEASURED 2026-09-14:
`01/25/2000` stored as `01/25/2000`). `Created` and `Last Updated` are typed
`DTYPE_UTCDATETIME` by the document but carry the same wall clock as the parent SR's
zone-less `Created Date` (prospect `12:11:08` on an SR created `12:11:06`, local time),
so `Prospect` keeps them zone-less rather than calling them UTC.

**Creating a prospect is a `PUT`, not a `POST`.** ICM's REST Data API guidance for
"Adding Prospects to a Service Request" (ADO user story 8249, with its field list
`Prospects_8249_Fields.xlsx`) shows the body — `"Id": "NULL"`, `Service Request Id`, the
person's fields — but not the verb, and the story's title says POST. MEASURED on
2026-09-29: that body by `POST data/Prospects/SRProspects/` is "Invalid input"
(`SBL-EAI-50243`) on icmdev and SIT2 alike, and by **`PUT`** on the same path it creates
the row — icmdev `1-5M16MO8` on the guidance's own example SR `1-5D7C2PD`, then SIT2
`1-53MU3XZ` and `1-53MU3Y0` on the directly created bus pass SRs, each listed under its
SR's `SRProspects` child at once. Siebel replaces the placeholder id with the row id it
allocates. `CreateAsync` is that PUT; `ProspectMapper.CreatePlaceholderId` supplies the
`NULL`. A PUT to the collection is an upsert, so `ProspectInput` has no `Id`: a caller's
row id would rewrite an existing applicant row through a create-only API. Experiments
with other keys belong in the console's `raw` mode.

**Required fields** (ICM's field list): `First Name`, `Last Name`, `Birth Date`
(`MM/DD/YYYY`) and `M/F` (`Man/Boy`, `Woman/Girl`, `Non-Binary`, `Unknown`). ICM enforces
`M/F` on this path (`SBL-DAT-00498`, MEASURED SIT1 2026-12-17) though the workflow files
its rows without one; the bus pass form does not ask, so send `Unknown`. The library
insists on those four and on `ServiceRequestId`; the list also gives the picklists for
`Purpose` (`Residence/Mailing`, `Residence`, `Mailing`, `Work`, `Temporary`, `School`,
`EFT`), `M/M` (`Dr`, `Miss`, `Mr.`, `Mrs.`, `Ms.`, `Sir`), `Portal Role` (the family
relationships, `Key player`, `Other`…) and `Preferred Communication Method`. `Source`,
`Source Name` and `Source Type` are not on the list; the workflow's rows read
`SIEBEL_EAI` / `Manual Entry` there, set by ICM.

**What does not work, so nobody tries it again** (eleven refusals on 2026-09-29): the
same body by POST; a POST to the child path `…/ServiceRequest/{key}/SRProspects/`, which
Siebel reads as a **new service request** (the parent key in the path is ignored); and
nesting the row inside a service request write as `ListOfSRProspects`, where the row
passes the user-key check only with `Service Request Id` and Siebel then tries to
*associate* an existing prospect through an association list the applet does not have
(`SBL-DAT-00276`). `ServiceRequestInput.Prospects` keeps that nested shape for the day
ICM's integration object allows it; no child-path write is declared at all. No update
by key and no delete are declared.

**Reference rows** (test data): SIT2 `1-53CJXKH` on SR `1-53CJXK6` (our REST client's
clean Application of 2026-09-14), `1-53CJUNM` on `1-53CJUNB` (the old form's).

Wiring is the same shape as the case's: `AddHttpClient<IProspectRepository, ProspectRepository>`
and a scoped `ProspectService` over `IOAuthTokenService` and the credentials.

## Linking a contact to a service request

For a matched applicant the direct path does what the bus pass workflow does when the
SIN matches: it puts the contact on the service request instead of relying on a prospect
row. `IServiceRequestService.LinkContactAsync` links an existing contact — found with
`IContactService` first — and `GetContactsAsync` reads the contacts on an SR with their
relationship.

```csharp
// The matched contact, as the primary key player (the workflow's shape).
await serviceRequestService.LinkContactAsync(sr.Id!, new ServiceRequestContactLink { ContactId = contact.Id }, ct);

// Someone else on the request, in another relationship.
await serviceRequestService.LinkContactAsync(
    sr.Id!, new ServiceRequestContactLink { ContactId = spouse.Id, Relationship = "Spouse", IsPrimary = false }, ct);

IReadOnlyList<ServiceRequestContact> people = await serviceRequestService.GetContactsAsync(sr.Id!, null, ct);
```

**What the link does** (MEASURED SIT2 2026-09-29 on the directly created SRs
`1-53MU3X7` and `1-53MU3XD`): a PUT on the SR's `ICMContact` child — the
`S_SR_CONTACT` intersection, ICM's "PUT Contact to Service Request" guidance (ADO 8628)
— with the contact's `Id`, `SR Relationship` and `SSA Primary Field`. A primary link
also sets the SR's `Primary Contact Id` and fills the header's `Given Names` and
`Last Name` from the contact, which is exactly what the workflow's matched SR
`1-53CJXK6` reads back: after the link, the direct SR is field-for-field identical to it
on every contact field. ICM answers with the SR and the link nested under it.

**The names that work are the child view's, not the guidance's.** The guidance's payload
carries `Relationship` and `Subject`; on SIT2 both are accepted and silently ignored,
leaving a link with no relationship. `SR Relationship`, `SSA Primary Field` and
`SR Subject Flag` are honoured, on a create and on a PUT by contact key
(`…/ICMContact/{contactId}/`), which is how a mis-named row was repaired. The guidance
also PUTs the whole SR with `Primary Contact Id` and a nested `ICMContact` array; that
links too, but nesting contacts on the SR *create* is "Invalid input" in both the bare
and the `ListOf` shape, so the link is always a second call after the create.

`docs/integration/sit2/SRContactLink_OpenApi.json` is the child's describe document: 20
fields plus `Id`, where `Id` is the contact's own row id and the audit fields are the
contact's, not the link's. `SR Start` reads as the SR's creation time whenever the link
was made.

## Activities

The events on a service request are activities: the steps of the activity plan the bus
pass workflow applies ("Bus Pass - New Intake" on an Application, "Bus Pass – Address
Change" on a Change of Circumstance), each a row with an `Action Code` (the step's
name), an `Action By` of `Staff` or `System`, a `Sequence` (`01`, `01-01`, …) and, once
done, a `Result Code`. `IActivityService` reads them, reads the plan instances they hang
off, applies a plan to a service request, and creates a stand-alone activity.

```csharp
IReadOnlyList<ActivityPlan> plans = await activityService.GetPlansForServiceRequestAsync(sr.Id!, null, ct);
IReadOnlyList<Activity> events = await activityService.GetForServiceRequestAsync(sr.Id!, null, ct);
ActivityPage open = await activityService.SearchAsync(new ActivityQuery { PlanName = "Bus Pass - New Intake", Status = "Open" }, ct);

// A stand-alone activity (MEASURED): ICM's "GET-PUT-POST Activities" guidance. To get a
// workflow's steps, apply its plan instead — see "Applying an activity plan".
Activity step = await activityService.CreateAsync(
    new ActivityInput
    {
        ServiceRequestId = sr.Id, Type = "Task", ActionBy = "Staff",
        ActionCode = "Validate Address and Promote Prospect", Status = "Open", Priority = "3-Standard",
        Planned = DateTime.Now, Due = DateTime.Today.AddDays(30),
    },
    ct);
```

**Two resources, two child links.** `Activities/Activities` (84 document fields) and
`ActivityPlan/ActivityPlan` (33) both answer on the standalone path and as a service
request's `Activities` / `ActivityPlan` children (all four MEASURED SIT2 2026-09-29). The
document names are the live names on both, plus `Id`. A plan step's
`Activity Template Id` is the plan *instance*'s row id — the `ActivityPlan` row on the same
SR — and the plan's `Template Id` (`1-30LDVGD` for "Bus Pass - New Intake") is the
template. The child `Activities` view rejects a `fields` list (`500`) where the standalone
path accepts one, so neither read sends one; the ~30 document fields `SiebelActivity`
does not declare arrive in `Activity.AdditionalFields`.

**Creating an activity is a PUT with `"Id": "NULL"`**, per ICM's REST API guidance
("GET-PUT-POST Activities (Stand Alone or Profiled to Memo, SR, Incident and Case)",
ADO 8646): the same body by POST needs the user key `Activity UID` and, the guidance
warns, gives undesirable results. The PUT is an upsert, so `ActivityInput` has no `Id` —
the placeholder is always sent, and a worker's activity cannot be overwritten by a create. Profiling is by `Activity SR Id` (or `Case Id`,
`Incident Id`, `ICM Memo Id`). The document requires `Type`, `Action By`, `Category` and
`Display`; the library insists on the first two, defaults the others to `General` and
`Calendar and Activities` (what every bus pass step carries), and refuses an activity
profiled to nothing. MEASURED 2026-09-29: `1-53MU3Y4` on the directly created SR
`1-53MU3X7` and `1-53MU3Y6` on `1-53MU3XD`, each listed under its SR at once, each
matching the workflow's step 01 field for field — except that it has no `Plan Name` and
no `Activity Template Id`, and ICM assigns it to the trusted user (`Owned By`,
`Primary Owned By` SIEBEL_EAI) where the workflow's step is unassigned.

No activity update or delete is declared: an activity is a worker's record once it exists.

## Applying an activity plan and reading it back

An activity plan is the set of steps ICM tracks the work on a service request with. The
bus pass workflow applies one by SR sub type; a service request filed with the data APIs
gets none until MySS applies it with `IActivityService.CreatePlanAsync`. ICM then creates
the plan's first step itself, linked to the plan, and chains the rest as workers complete
each step — exactly as on a workflow-filed SR.

| SR sub type | Template | First step |
| --- | --- | --- |
| Application | `Bus Pass - New Intake` (template `1-30LDVGD`) | Staff task "Validate Address and Promote Prospect" |
| Change of Circumstance | `Bus Pass – Address Change` (an en dash; template `1-3WRF9QG`) | Staff task "Perform Address Validation" |
| Replacement, AANDC Online Request, Error - Web | none | — |
| Portal Registration | `EA Portal Access` (applied by INT-330 today) | System steps that match or create the contact |

```csharp
// Apply the plan. Status defaults to "In Progress", what the workflow's plans read.
ActivityPlan plan = await activityService.CreatePlanAsync(
    new ActivityPlanInput { ServiceRequestId = sr.Id, Template = "Bus Pass - New Intake" }, ct);

// ICM answers with the plan's id only; read it back for what ICM filled in.
IReadOnlyList<ActivityPlan> plans = await activityService.GetPlansForServiceRequestAsync(sr.Id!, null, ct);
ActivityPlan applied = plans.Single(p => p.Id == plan.Id);   // Template Id, SR number, creator

// The steps: one row per step, linked to the plan by Activity.ActivityPlanId.
IReadOnlyList<Activity> steps = await activityService.GetForServiceRequestAsync(sr.Id!, null, ct);
Activity first = steps.Single(a => a.ActivityPlanId == plan.Id && a.Sequence == "01");
```

**What comes back** (MEASURED SIT1 2026-12-17: `1-5BASZTX` / plan `1-5BAY13H`, and
`1-5BASZU7` / plan `1-5BASZUC` through the library, against the legacy form's
`1-5BAY04Y`):

| Read | Field | Value |
| --- | --- | --- |
| Plan | `Template` / `Template Id` | `Bus Pass - New Intake` / `1-30LDVGD` |
| Plan | `Status` | `In Progress` (whatever was sent) |
| Plan | `SR Type` / `SR Sub Type` / `SR Number` | the parent SR's |
| Step | `Sequence`, `Type`, `Action By`, `Status` | `01`, `Task`, `Staff`, `Open` |
| Step | `Plan Name`, `Activity Template Id` | the template's name, the plan's row id |
| Step | `Action Code`, `Description` | "Validate Address and Promote Prospect", the template's text |
| Step | `Planned`, `Due` | the creation time; creation + 30 days |
| Step | `Primary Owner Id`, `Primary Contact Id` | `No Match Row Id` (unassigned), as on the workflow's |
| Step | `ICM Service Region`, `Service Office` | follow the SR's organization: see below |

Every field matches the workflow-applied plan except the last row. The SR's organization
comes out as Default Organization on a data-API create (see [Creating a service request
directly](#creating-a-service-request-directly)), so the step reads "Default Organization"
and "Siebel Administration" where the workflow's reads "MHSD - Provincial Offices" and
"055 - PROVINCIAL SERVICES CONTACT CENTRE".

Things to know:

- **Only the service request's child path takes the write.** `PUT
  …/ServiceRequest/{sr}/ActivityPlan/` with `{"Id": "NULL", "Template": "…", "Status": "…"}`.
  The standalone `ActivityPlan/ActivityPlan` refuses the same body (`SBL-EAI-04401`,
  "Cannot find entry … in the bounded picklist for the field 'Template'"): the picklist
  is bounded by the parent SR, which only the child path supplies.
- **ICM runs the template's system steps before it answers.** The bus pass plan answers
  in 1–5 s; `EA Portal Access`, whose system steps search for and create a contact, took
  25–41 s — longer than the host's default 20 s `Icm:TimeoutSeconds`.
- **A create is not idempotent.** Nothing stops a second plan on the same SR; check
  `GetPlansForServiceRequestAsync` first when retrying after a lost answer.
- **Read the steps back after the plan**, not before: the first step exists once the
  create has answered. Later steps appear only as workers complete earlier ones
  (`01` → `01-01` → …); a closed SR cancels its open plan.
- No plan update or delete is declared: a plan is a worker's record once it exists.

`IcmApi.Console --Mode=activity --Activity:PlanCreate:Enabled=true
--Activity:PlanCreate:ServiceRequestId=<an SR you own>` applies a plan and prints the
plans and activities read back; `--Mode=activity --Activity:ServiceRequestId=<sr>` reads
them alone.

## Creating a service request directly

`IServiceRequestService.CreateAsync` files a service request through `POST
data/ServiceRequest/ServiceRequest/` — MEASURED on SIT2 on 2026-09-29, when it created
the bus pass SRs `1-53MU3X7` (row `1-11103666523`) and `1-53MU3XD` without the workflow.
What it took, each point measured against a refusal:

- **The write vocabulary is the read vocabulary.** `Type` is understood; the document's
  `SR Type` is silently ignored, after which `SR Sub Type`'s bounded picklist has no parent
  (`SBL-EAI-04401`) and a type-only body says `SR Type` is required. Siebel's own field
  names (`SR Type`, `ICMCPU Aborginal`) appear only in its error messages.
  `SiebelServiceRequestWrite` therefore uses the gateway's names, and a test holds it to the
  read contract's.
- **A create needs an `Id`** — the integration component's only user key; `Integration Id`
  and `SR Number`/`Service Request Number` are not. Without one: `SBL-EAI-04397`. Siebel
  replaces whatever is sent with the row id it allocates (`1-53MU3WL` → `1-53MU3X7`,
  `1-MYSS` → `1-53MU3XD`); an *existing* id is refused as a duplicate (`SBL-EAI-04383`),
  so a POST is a strict insert. `ServiceRequestMapper.CreatePlaceholderId` supplies it.
- **A create needs the `ListOfSRProspects` container**, even empty (`{}`). Without it the
  body is "Invalid input" (`SBL-EAI-50243`); with an empty *array* inside it, an empty
  prospect instance with no user key. The mapper supplies the empty container.
- `Type` goes before the sub types in the body; `TBD`, which every workflow SR reads for
  `Are Any Of The Family Members Indigenous`, is not a value the write picklist accepts
  (`SBL-DAT-00225`); `Primary Organization Id` is accepted and echoed, and the stored SR
  reads back with the trusted user's default organization (`0-R9NH`) regardless.
- **The write's answer carries `Link` as one object**, not a read's array;
  `SiebelLinkListConverter` reads both.

**A directly created SR gets no activity plan, with or without its prospect, until MySS
applies one** (see [Applying an activity plan](#applying-an-activity-plan-and-reading-it-back)). The
workflow's Application SRs receive "Bus Pass - New Intake" one to two seconds after
creation (see the bus pass section); `1-53MU3X7` and `1-53MU3XD`, identical in type, sub
types, status, priority, comm method and office, had no `Activities` and no
`ActivityPlan` minutes later, and adding their prospects (`1-53MU3XZ`, `1-53MU3Y0`)
changed nothing. The plan is applied by `ICM Receive Bus Pass Online Request Wrapper WF`,
not by anything that fires on the SR or the prospect — so replacing the workflow call
means MySS applies the plan itself.

**Compared field for field with the legacy form's SR** (SIT1 2026-12-17: direct
`1-5BASZTX` against test2's `1-5BAY04Y`, same applicant data), the SR header, prospect,
plan and step 01 match, except:

- **Organization.** The direct SR reads Default Organization (`0-R9NH`), not MHSD
  (`1-5ZF8`); a later PUT of `Primary Organization Id` answers 200 and changes nothing.
  The step follows it: `ICM Service Region` "Default Organization" and `Service Office`
  "Siebel Administration" where the workflow's read "MHSD - Provincial Offices" and
  "055 - PROVINCIAL SERVICES CONTACT CENTRE". `Assigned To` is SIEBEL_EAI, where the
  workflow's SR is unassigned. Needs ICM.
- **`M/F` is required on a prospect create** (`SBL-DAT-00498`), though the workflow's
  prospect has none; the form does not ask, so send `Unknown`.
- **No attachment.** The legacy path attaches the rendered form as a PDF (`Attachment`
  child: Template "Bus Pass Online Form", Category "Application & Request", Sub-Category
  "Bus Pass Online", ~17 KB). Nothing in this library writes or reads one.

### Filing a bus pass with the data APIs

The whole recipe, MEASURED end to end through the library on SIT1 on 2026-12-17 (SR
`1-5BASZU7`, prospect `1-5BASZUB`, plan `1-5BASZUC`, step `1-5BASZUE`):

```csharp
// 1. The service request. The mapper adds the placeholder Id and the empty prospect list.
ServiceRequest sr = await serviceRequests.CreateAsync(
    new ServiceRequestInput
    {
        Type = "Bus Pass", SRSubType = "Application", SRSubSubType = "One Address",
        Status = "Ready", Priority = "3-Standard", CommMethod = "Web",
        ServiceOffice = "055 - PROVINCIAL SERVICES CONTACT CENTRE",
    },
    ct);

// 2a. A matched applicant: link the contact as primary key player (the workflow's matched shape) ...
await serviceRequests.LinkContactAsync(sr.Id!, new ServiceRequestContactLink { ContactId = contact.Id }, ct);

// 2b. ... or an unmatched one: the applicant as a prospect row.
await prospects.CreateAsync(
    new ProspectInput
    {
        ServiceRequestId = sr.Id, FirstName = "…", LastName = "…", BirthDate = dob,
        Gender = "Unknown",                       // required by ICM; the form does not ask
        Sin = "…", Purpose = "Residence/Mailing", // one address; a separate mailing row is unmeasured here
        StreetAddress = "…", City = "…", Province = "BC", PostalCode = "…",
        HomePhone = "…", AlternatePhone = "…",     // the alternate phone is the leave-message consent
        PreferredCommunicationMethod = "Home Phone",
    },
    ct);

// 3. The plan for the sub type; read it and its first step back as in "Applying an activity plan".
await activities.CreatePlanAsync(new ActivityPlanInput { ServiceRequestId = sr.Id, Template = "Bus Pass - New Intake" }, ct);
```

Each call fails loudly on its own, so a failure part-way leaves a known state: an SR with
no prospect or no plan, which MySS can complete or report. Before step 1, the checks the
workflow made are MySS's: match the contact (by SIN, or GUID/DID) and, for a new
application, look for an existing bus pass case — the workflow's "Bus Pass Case already
exists" rejection. Which case type marks a bus pass case has not been measured.

**Reference records** (SIT1 test data, 2026-12-17). The legacy form on
`test2.myselfserve.gov.bc.ca/BusPass` files into **SIT1**; `test1` files into **SIT2**.
The test2 SR `1-5BAY04Y` (SR 1-11567422258; prospect `1-5BAY059`, plan `1-5BAY051`, step
`1-5BAY053`, attachment `1-5BAY05A`) and the direct SR `1-5BASZTX` (SR 1-11567188581;
prospect `1-5BASZU2`, plan `1-5BAY13H`, step `1-5BAY13J`) were filed with the same
synthetic applicant for the comparison above.

`IcmApi.Console --Mode=direct` creates the SR; `--Mode=srcontact --SrContact:ContactId=…`
links the matched contact (see [Linking a contact](#linking-a-contact-to-a-service-request));
`--Mode=prospect --Prospect:Create:Enabled=true` adds the prospect;
`--Mode=activity --Activity:PlanCreate:Enabled=true` applies the plan, and ICM adds
its step 01.

## The bus pass integration (INT-316)

**Kept for the existing submission path only.** New work files bus passes with the data
APIs ([Filing a bus pass with the data APIs](#filing-a-bus-pass-with-the-data-apis));
this section records what the workflow was measured to do, which is also the
specification the data-API path reproduces.

Two names, two things: **INT-316 is MySS's integration** — the only MySS integration
that calls this workflow, named in the message header's `TransactionName` — and
**`ICM Receive Bus Pass Online Request Wrapper WF` is the workflow** it calls, which is
ICM's and serves other callers too. Calling the workflow "INT-316" conflates the caller
with the callee.

`IBusPassService.SubmitAsync` takes a `BusPassApplication` — the same facts the old MCP
`/BusPass` form captured, per the INT-316 field-mapping analysis — and posts it to
`workflow/ICM Receive Bus Pass Online Request Wrapper WF`, the REST receiver the retired
SOAP integration fed. The envelope's header carries the old `SetGenericHeader`
identities (`TransactionName: INT-316`, `SourceSystem: MCP`, `UserId: MCP_proxy`); the
bookkeeping fields the old integration sent as empty strings are omitted — MEASURED
SIT2 2026-09-10, submissions succeed identically without them (SR `1-11085048718`).
The applicant travels as one `SRProspects` row.

**A business rejection is a 200.** The workflow reports failure in its out-args
(`Error Code` / `Error Message`), not in the status code, and its status vocabulary is
undocumented — so `BusPassResult` carries the outcome whole and callers must check
`ErrorCode`. An HTTP-level failure still throws `ApiException`. A rejected match is not
even silent on the ICM side: the workflow files an SR of sub type `Error - Web` with the
reason in `Memo` (`Contact or Case Match not Found`, observed on stored records).

**What the workflow's own output establishes.** MEASURED against SIT2 on 2026-09-03, by
querying the SRs this workflow has been creating since 2022 (`Created By SIEBEL_EAI`,
`Comm Method Web` — including SR `1-11082491438` / row `1-53A894E`, created 2026-08-10)
and reading their `SRProspects` child rows over the gateway:

- The workflow classifies its SRs as `SR Type "Bus Pass"`, sub type **`Application` /
  `Change of Circumstance` / `Replacement`** (other sub types exist: `Application PWD`,
  `Card Replacement`, the error sub types — and `AANDC Online Request`, which MEASURED
  2026-09-10 is what the old form's **First Nations toggle** files as, row `1-53CBZL6`,
  accepted cleanly *without* a contact match), sub sub type
  **`One Address` / `Multiple Addresses`**, status `Ready`, priority `3-Standard`.
- One prospect row per address set. A single-address submission stores
  `Purpose: "Residence/Mailing"`; rows with `Purpose: "Residence"` appear on
  `Multiple Addresses` SRs. `Preferred Communication Method` holds **`Home Phone` /
  `Cell Phone` / `Email`** — the phone preference is qualified by which phone, not the
  old form's bare `Phone`. SIN and phones are stored as bare digits; the address's
  province lands in a field the gateway calls `State`.
- The prospect business component reads back with **spelled-out names** (`First Name`,
  `Social Security Number`, `Street Address`, `Birth Date`), not the integration
  object's abbreviations — the same two-namings situation the Service Request API has.
- Searchspec field names are the *spec's*, not the response's: `[SR Type]` works where
  `[Type]` matches nothing, `[Contact Last Name]` where `[Last Name]` errors, and
  `[Created] >= "MM/DD/YYYY"` comparisons work. `LIKE "*…*"` silently matches nothing.
- A clean old-path **Replacement** (SR `1-11086394388` / row `1-53CJWNO`, 2026-09-14,
  applicant matched to contact `1-30CFI36`) stores as sub type `Replacement`, sub sub
  type `One Address`, no `Memo`, prospect row `Purpose: "Residence/Mailing"` — and
  nothing on the SR or the prospect row records the form's replacement acknowledgement.
  The SR-level `Given Names`/`Last Name`/`Address` are the *matched contact's*, not the
  submitted ones. The `SRProspects` child view exposes 37 fields (empties included;
  read them with `--Query:ChildCollection=SRProspects` below) — the document's 42 plus
  `Id`, less the six the child view leaves out (see [Prospects](#prospects)); none is named for an
  acknowledgement, a leave-message consent or an applicant type — `Applicant Flag` is
  `N` on every row seen, the First Nations one included.
- A live submission through the **retired SOAP path** (SR `1-11085201468` / row
  `1-53BUC70`, 2026-09-03) stores in exactly the same shape, so both channels land on the
  same workflow. It also showed: a duplicate-case rejection still files the SR (sub type
  `Error - Web`, the reason in `Memo`) **and still returns that SR's number to the
  caller** — so an `ApplicationNumber` coming back is not by itself a success; Home was
  selected as the phone type, and the number landed in `Home Phone #` and also in
  `Alternate Phone #` (the leave-message consent, item 5 below; this client's own phone
  rule is described after the list); and the SR-level `Address` is the *matched
  contact's* address on file, not the submitted one.

**The upsert needs caller-supplied keys.** MEASURED against SIT2 on 2026-09-10, the
first live submissions through this client: with `SRKey` absent — or present but
empty — the workflow fails its `Create SR_Prospect_Att` upsert with `SBL-EAI-04397`
(`No user key can be used for the Integration Component instance 'Service Request'`),
returned as `WF_ERR_CUSTOM_1` in the out-args. With a non-empty `SRKey` (and
`ProspectKey`/`AttKey` on the child rows) the same submission succeeds — SR
`1-11085048654`, row `1-53BR2A6`. The mapper generates the keys from the submission
moment plus a random suffix, unique per call — or, when the caller sets
`BusPassApplication.SubmissionKey`, from that, so a retry after a lost answer carries the
same key and the upsert can recognise the earlier record instead of filing a second SR
(the recognition itself is what upsert semantics promise; it has not been exercised
live).

**A failed match reports SUCCESS in the out-args.** MEASURED on that same submission:
the applicant was the made-up "Myss IntegrationTest", no ICM contact matched — and the
out-args still came back `Status: "SUCCESS"` with an `ApplicationNumber` and empty
`Error Code`/`Error Message`. The rejection is visible only in the stored SR itself:
sub type `Error - Web`, the reason in `Memo` (`Contact or Case Match not Found`). So
the out-args establish only that the workflow accepted and filed the message; whether
the request actually attached to a client requires reading the SR back and checking
its sub type. `Error Code` catches workflow malfunctions (like the missing-key
failure above), not business rejections.

`BusPassMapper` sends that measured vocabulary. **MEASURED SIT2 2026-09-14, ten
submissions** (four through the old Test1 form, six through this client — see the
"Reference records" table in the console app's memory notes for row ids):

1. **The SR classification is the caller's.** A request-type word alone stores an SR
   with *no* sub type, *no* sub sub type and no prospect `Purpose`, even for a matched
   contact (SR `1-11086395524`), and a no-case contact then files as `Error - Web`.
   Sending `SRType: "Bus Pass"`, `SRSubType` (the request-type words) and
   `SRSubSubType` (`One Address` / `Multiple Addresses`) together files every scenario
   exactly as the old path does — Replacement `1-11086395541`, a new Application for a
   contact with no case `1-11086395558` (the old form's own filed the same way,
   `1-11086391783`), Change of Circumstance / Multiple Addresses `1-11086395579`. All
   three must travel together: `SR Sub Sub Type` is a bounded hierarchical picklist, and
   `One Address` sent without its parents fails the upsert (`SBL-EAI-04401`) and files
   nothing.
2. **`FreeText` feeds the prospect's `Purpose`.** `Role` — as `Residence/Mailing` or
   `Residential` — lands in no visible field and yields no `Purpose`; the submission that
   carried `FreeText: "Residence/Mailing"` stored exactly that (`1-11086395601`). So the
   mapper sends the purpose words in `FreeText` and does not send `Role`.
3. **The workflow keeps one prospect row.** The old form's differing-mailing-address
   submission (`1-53CJUMM`, `Multiple Addresses`) stores one row, `Purpose: "Residence"`;
   so did this client's two-row submission. The second row is still sent, since nothing
   else carries the mailing address; where it goes is not visible from the SR.
4. **Over 65 and Neither both file as plain `Application`** on the old path
   (`1-53CJUNB`, `1-53CJXFC`). Nothing on the stored SR or prospect distinguishes them,
   so they are not transmitted. **`FirstNations` is reproduced by the `Memo`.**
   `AANDC Online Request` as request type and sub type alone still filed an unmatched
   applicant as `Error - Web` (`1-53CJXME`); with `Memo: "New Application"` added, the
   same submission filed exactly like the old form's First Nations one — sub type
   `AANDC Online Request`, `Primary Contact Id: No Match Row Id`, that Memo
   (`1-53CJXMS` vs `1-53CBZL6`). The old path stores that Memo only on its First
   Nations SR, so the mapper sends it only then; it also lets a plain `Application`
   through unmatched (`1-53CJXN6`) — though so does no Memo at all (`1-53CJXO6`): a new
   application never needs a contact match, only the AANDC one did. A First Nations
   client who already holds a pass still gets the duplicate-case rejection
   (`1-53CJXNP`).
5. **The acknowledgements** leave no trace anywhere on the old path's records
   (`1-53CJWNO` replacement with acknowledgement) and are **not sent**. **The
   leave-message consent is `Alternate Phone #`:** across four old-form submissions
   made for this, the one with "leave messages" ticked stores the number there too
   (`1-53CJUMM`) and the three without do not (`1-53CJUNB`, `1-53CJXFC`, `1-53CJV62`),
   whatever the phone type; `AlternatePhone#` on the wire fills it (`1-11086395601`).
   The mapper does the same.
6. **The DOB write format is `MM/DD/YYYY`** — MEASURED 2026-09-14: `01/25/2000` sent,
   `Birth Date: 01/25/2000` stored (row `1-53CJXMK`).
7. **The account number matches the old path in failure only.** A replacement
   identified by a made-up account number and no SIN files identically on both paths —
   `Error - Web` / `Contact or Case Match not Found`, `No Match Row Id`, the number
   stored nowhere visible (`1-53CJV62` old, `1-53CJXOP` this client, which sends it as
   the prospect `ClientId`). Whether ICM matches a *real* account number sent that way
   needs a client with a known account number; the old SOAP payload carried it on a
   `Case` element, and the payload-level `ClientId` is the other candidate slot.
8. **Attachments** (`minItems: 1` in the spec) — still awaiting a live call that sends
   one. MySS sends them since MYSS-390 (Bus Pass V2), so check on the first: the size ICM
   takes and how long it needs (MyssApi allows 20 MiB of files, the host 20 seconds),
   that DOC and DOCX are accepted, and how the files show on the service request.

**ICM shows the home phone as *Primary Phone #*.** The SR's Prospects tab in ICM has one
phone column, *Primary Phone #*; the REST view of the prospect has no field of that name.
MEASURED 2026-11-19 on SRs filed through MySS's dev deployment: it shows the number sent
as `HomePhone#` (`1-11557528508`, `1-11561087727`) and stays empty when the number travels
only as `CellularPhone#` (`1-11560160508`) or only as the untyped `Phone`
(`1-11561087708`). So the mapper sends the number as `HomePhone#` whatever the phone type,
and also as `WorkPhone#` or `CellularPhone#` for those types, or as `Phone` when none is
given. Not yet measured: what ICM shows for a number sent as `WorkPhone#`, and whether ICM
keeps `WorkPhone#` or `CellularPhone#` when `HomePhone#` travels with it.

**The authorization block is history.** The first attempt (2026-09-03) failed with
`403` `SBL-DAT-00825` — `Access to Resource 'ICM Receive Bus Pass Online Request
Wrapper WF' of type BUS_PROC is denied`; ICM granted the gateway client (`myss-api`
acting as `SIEBEL_EAI`) execute access, and live submissions have succeeded since
2026-09-10.

## Things worth knowing before you change it

**Two things identify a call, not one.** The bearer token says which *application* is
calling and is a per-call parameter, never ambient — a shared service-account token
injected by a `DelegatingHandler` would answer as the wrong application.
`X-ICM-TrustedUserName` says which *ICM user* the call acts as, and ICM applies that
user's Siebel visibility. It is set once on `ServiceRequestRepository`, because it
identifies this application's ICM service account:

```csharp
new ServiceRequestRepository(icmClient, trustedUserName: configuration["Icm:TrustedUserName"]);
```

Null sends no header at all rather than an empty one. If MySS ever needs to act as
different ICM users per request, this becomes a per-call value alongside the token — a
contained change, since the transport already takes it per call.

**Missing is `null` or empty; anything else throws.** ICM answers "found nothing" with a
`204` on some operations and a `404` on others, and `304` for a write that changed
nothing. The repository translates all of that. A real failure — bad credentials, a
rejected write, ICM down — surfaces as a Refit `ApiException`.

**Nulls are never serialized.** Every field on a record is nullable, so writing nulls
would blank fifty fields on a one-field update. That is also why `ServiceRequestInput`
cannot be built by copying a `ServiceRequest` wholesale — decide what is changing and set
only that.

**Booleans render lower-case in query strings.** Siebel reads `"True"` as false and
returns a perfectly valid response that ignored the flag.

**Read-only fields are absent from `ServiceRequestInput`.** The sixteen fields Siebel
calculates cannot be set, so passing one back is a compile error rather than a silently
ignored field.

**Nothing ICM sends is discarded.** A field with no property lands in
`ServiceRequest.AdditionalFields` as raw `JsonElement`, keyed by its ICM name — because a
missing `[JsonPropertyName]` match compiles, returns 200 and yields null for ever, which is
exactly how those 27 fields went unnoticed. Run the console app with `--Output=raw` to see
the untouched response. Different records returning different payloads is
`excludeEmptyFieldsInResponse=true` omitting empties, not a varying schema — with it off,
all 100 records carried the same 51 keys.

**The four date fields are zone-less `DateTime`.** `Call Date`, `Created Date`,
`Updated Date` and `Closed Date` arrive with no offset, and the value matches what the
Siebel UI displays character for character, so no zone is invented for them. The OpenAPI
document calls three of them `DTYPE_UTCDATETIME`; that is not something the wire supports,
and claiming UTC would be a silent seven-hour error.

**Dates come back as `MM/DD/YYYY HH:MM:SS`** — Siebel's display format, MEASURED against
SIT on 2026-08-28. The
[Oracle date-format page](https://docs.oracle.com/en/applications/siebel/siebel-crm/26.3/szapc/c-Date-and-Time-Formats-ja1008698.html)
specifies ISO 8601, but it describes the Financial Services Connector and this endpoint
does not follow it; both shapes are accepted on reads. Writes go out in the observed
format: a prospect's `Birth Date` written `MM/DD/YYYY` is stored as sent (MEASURED
2026-09-14). The SR's own date fields have not been written yet.

**Month-first is evidence, not an assumption.** `10/06/2015` alone cannot say whether it
is 6 October or 10 June. Three of the eleven distinct values observed settle it, because
their second component cannot be a month: `03/28/2016`, `06/17/2026`, `08/28/2026`. None
had a first component above 12. To revisit this for another ICM instance, repeat that
check — find a record whose day exceeds 12 — rather than reasoning about it. A value in a
third shape still lands in `ServiceRequest.UnparsedValues` with the raw text, which is how
this was caught in the first place. The three Siebel date types stay distinct — `DTYPE_UTCDATETIME` is a `DateTimeOffset`,
`DTYPE_DATETIME` a zone-less `DateTime`, `DTYPE_DATE` a `DateOnly`. That last one is
load-bearing: the same Oracle page warns that a date defaulting to midnight UTC shifts to
the previous day in Western Hemisphere zones, which is every zone this runs in.

**Token cache keys are token URL + client id + scope**, and deliberately not the secret.
A narrower cached token served to a caller that asked for more scopes would fail later at
the resource server; secrets do not belong in cache keys. A single-flight gate stops a
cold-cache burst from becoming one token request per caller, and failures are never
cached.

## Tests

```bash
dotnet test Apps/IcmApi.Tests
dotnet test Apps/IcmApi.Tests --filter "FullyQualifiedName~ServiceRequestMapperTests"
```

They mirror the layers, and each one exists for a reason the layer above cannot check:

| Suite | What it catches |
| --- | --- |
| `Contracts/SiebelServiceRequestSerializationTests` | A wrong `[JsonPropertyName]` — it compiles, then returns null forever |
| `Contracts/ServiceRequestMapperTests` | Wire ↔ model conversion, and every date shape the ISO grammar allows |
| `Contracts/PublishedSurfaceTests` | An accidental `public` on a wire type |
| `Api/*` | The actual `HttpRequestMessage` — Refit builds its implementation at compile time, so a dropped query parameter is otherwise invisible |
| `Repositories/*` | Status-code translation, against the real Refit stack over canned responses |
| `Services/*` | Caching, by counting round trips through fakes |
| `Workflows/*` | The bus pass workflow: mapper, request shape, response serialization |
| `TestDoubles/` | Not a suite — the shared fakes (recording repositories and HTTP handler, fake token repository and time provider) |

## Functional test

`Apps/IcmApi.Console` is a console app that runs one Service Request search against a real
ICM and prints what came back. With `Query:ServiceRequestKey` set it then reads that row,
and with `Query:ChildCollection` set (say `SRProspects`) it reads that child collection
of the row raw. The library itself does read child collections — `SRProspects`
(`IProspectService`), a case's `HLS Case` and `ICM Case Address` (`ICaseService`), the SR's `ICMContact`
(`IServiceRequestService.GetContactsAsync`) and `Activities`/the activity plan
(`IActivityService`); the raw read is for collections it does not model. It has a second mode, `--Mode=buspass`, which **creates a
record in the target ICM**: it submits the synthetic application in the committed
`BusPass` settings section as transaction INT-316 through the bus pass workflow, prints the out-args (unmodelled
fields included), then searches recent Bus Pass SRs for the returned `ApplicationNumber`
and reads the created record back — the hand-run integration test for the workflow
client. Two more modes are read-only. `--Mode=contact` searches contacts through
`IContactService` with whatever criteria are given — `--Contact:LastName=…
--Contact:BirthDate=1950-01-31 --Contact:NameMatch=StartsWith`, `--Contact:Sin=…`,
`--Contact:BcServicesCardDid='…'` and so on; by default it prints each row id and *which*
fields came back filled rather than their values (every contact field is personal
information — `--Contact:ShowValues=true` prints them), and it echoes which criteria were
set but never their values. `--Mode=case` fetches everything hanging off a person
or a case in one run: from `--Case:BceidGuid=…` or `--Case:BcscDid=…` (a contact search
first, which must identify exactly one person) or `--Case:ContactId=…`, it lists the
person's cases with each case's flags and address, then for each case everyone on it and
its service requests (searched by `[Case Id]` under `--Case:ServiceRequestViewMode`,
`Organization` by default); `--Case:CaseId=…` starts from the case instead.
`--Case:Relationship=Key player` narrows the person's cases,
`--Case:IncludeHousehold=false` and `--Case:IncludeServiceRequests=false` skip those
reads, and `--Case:ShowValues=false` reduces values to presence — SIT is test data, so
they print by default. `--Mode=prospect` reads prospects through `IProspectService`:
`--Prospect:ServiceRequestId=1-53CJXK6` lists the rows on that SR (the child path),
`--Prospect:Id=1-53CJXKH` reads one on the standalone path, and
`--Prospect:ProspectiveContactUId=…` / `--Prospect:Source=…` search there. With
`--Prospect:Create:Enabled=true --Prospect:Create:ServiceRequestId=<an SR you own>` it
instead **creates a row** from the committed synthetic `Prospect:Create` values (the PUT
of [Prospects](#prospects)) and reads the SR's prospects back to say whether the new row
is listed. `--Mode=srcontact --SrContact:ServiceRequestId=1-53MU3XD` prints the contacts on an SR
with their relationship and the SR header's contact fields; add
`--SrContact:ContactId=<a contact's Id>` (with `--SrContact:Relationship=` and
`--SrContact:IsPrimary=` to override Key player, primary) to **link that contact
first**. `--Mode=activity --Activity:ServiceRequestId=1-53CJXO6` prints the plans and
activities on an SR (the events on it), one line per activity, or every field with
`--Activity:ShowValues=true`; `--Activity:Id=…` reads one, and `--Activity:PlanName=…`
/ `--Activity:Status=…` / `--Activity:CaseId=…` search. With
`--Activity:Create:Enabled=true --Activity:Create:ServiceRequestId=<an SR you own>` it
**creates an activity** from the committed `Activity:Create` values — the workflow's
step 01, field for field — and reads the SR's plans and activities back. With
`--Activity:PlanCreate:Enabled=true --Activity:PlanCreate:ServiceRequestId=<an SR you own>`
it **applies an activity plan** (`Activity:PlanCreate:Template`, default
"Bus Pass - New Intake") and reads the plans and activities back.
`--Mode=raw --Raw:Method=PUT --Raw:Path=data/Prospects/SRProspects/
--Raw:BodyFile=…` sends any body to any path, which is how the verbs were found. `--Mode=direct` **creates a bus pass service
request without the workflow** from the committed `Direct` settings, waits
`Direct:SettleSeconds`, and reads the new SR, its `SRProspects`, `Activities` and
`ActivityPlan` back beside those of `Direct:ReferenceServiceRequestId`, a workflow-created
SR — the comparison in [Creating a service request directly](#creating-a-service-request-directly).
`--Direct:RawBody=true` posts a hand-built body instead, with `--Direct:ChildName`,
`--Direct:Vocabulary`, `--Direct:ChildId`, `--Direct:ChildServiceRequestId`,
`--Direct:EmptyChildList` and `--Direct:AttachTo` (a PUT on an existing SR) for varying
its shape — how the measurements above were made.
`--Mode=describe --Describe:Resource=ICMContact/ICMContact
--Describe:OutputFile=…` fetches a business component's OpenAPI document from ICM's
`describe` endpoint, which is how the files under `docs/integration/<environment>/` are refreshed. Add
`--Icm:BaseUrl=https://icmsit1.api.gov.bc.ca/gov/v1.0` to point any mode at another
environment for one run. The default mode remains the read-only query. Everything in `IcmApi.Tests` runs against canned responses —
deliberately, so the suite is fast and needs no credentials — which leaves exactly one
class of question open: whether the assumptions this client is built on hold upstream.
This is how you find out.

**This one needs the VPN connected** (see [Prerequisites](#prerequisites)) and real client
credentials.

```bash
cd Apps/IcmApi.Console
dotnet user-secrets set "Icm:Auth:ClientId"     "…"
dotnet user-secrets set "Icm:Auth:ClientSecret" '…'   # single quotes: see below
dotnet user-secrets set "Icm:TrustedUserName"   '…'   # the ICM user calls act as
dotnet run
```

The token endpoint is **not** a secret and is composed in `appsettings.json` from two
settings rather than pasted in whole:

```jsonc
"Auth": {
  "BaseUrl": "https://dev.loginproxy.gov.bc.ca/auth",   // Keycloak root; /auth on older deployments
  "Realm":   "standard",                                 // where the client is registered
  "TokenUrl": null                                       // optional; overrides both when set
}
```

giving `{BaseUrl}/realms/{Realm}/protocol/openid-connect/token`. The realm is its own
setting on purpose: a client that exists in one realm and not another fails with
`invalid_client`, which is indistinguishable from a wrong secret, so it needs to be a word
you can see and change rather than a path segment inside a URL. `TokenUrl` is there for an
authorization server that is not Keycloak — and if it is set anywhere, including in the
secret store, it wins and the realm is ignored. The run prints which happened.

`appsettings.json` is committed and carries `<replace-me>` placeholders for anything that
must be supplied. The credentials go in the **user-secret store** — a file under your user
profile, keyed by the `UserSecretsId` in the csproj, outside the repository entirely, so
there is nothing to gitignore and nothing to leak. Non-secret settings (`Icm:BaseUrl`, the
whole `Query` section) can go straight into `appsettings.json`.

Sources are read lowest priority first: `appsettings.json` → user secrets → `Icm_`
environment variables → command line. The environment is there for a shared machine or CI,
where a per-user secret store is the wrong place:

```bash
Icm_Icm__Auth__ClientSecret='…' dotnet run
```

Any setting can be overridden on the command line, though `dotnet run` will eat the first
argument, so run the built binary directly for that:

```bash
dotnet build && ./bin/Debug/net11.0/IcmApi.Console --Query:PageSize=1 --Output=summary
```

The run happens in two stages — get a token, then search — and says which one it got to.
That is deliberate: the two calls fail with the same exception type, and without the split
a rejected client secret reports as "ICM returned 401" for a request that never reached
ICM. The token is cached, so asking for it first costs nothing.

Exit codes are `0` success, `1` the settings are not usable, `2` the call failed. The
things worth watching in the output:

- **An `UnparsedValues` warning** means ICM sent a date in a shape `SiebelDate` does not
  know. Note the exact shape and add it there — and if it is ambiguous, find a record whose
  day exceeds 12 before deciding the month/day order rather than guessing it.
- **An empty result** is usually `Query:ViewMode` rather than an empty database. ICM
  defaults to `Sales Rep`, which returns only records the authenticated client owns.
- **`403` with `IP address not allowed`**, or **`Could not reach ICM`**, is the VPN rather
  than anything wrong with the settings — see [Prerequisites](#prerequisites).
- **`invalid_client`** from the authorization server is client authentication failing, and
  nothing was sent to ICM. In the order worth trying:
  1. **`Icm:Auth:Realm`** — a client registered in a different realm fails exactly this way.
  2. **The secret's quoting.** `dotnet user-secrets set "…:ClientSecret" "abc$def"` in bash
     or zsh expands `$def` to nothing, so the stored value differs from the one you pasted
     into Postman while looking identical everywhere you read it back. Re-set it with
     **single** quotes.
  3. **Service accounts** enabled on the client, though Keycloak usually reports that as
     `unauthorized_client` instead.

## Not done yet

- No DI extension method (`AddIcmServiceRequestApi`) — that needs
  `Refit.HttpClientFactory`, and the registration shape will be clearer once `MyssApi`
  actually consumes this. The wiring above works in the meantime.
- A prospect's `Purpose`, `M/M`, `Portal Role` and communication-method picklists are
  from ICM's field list, not measured value by value; only `Residence/Mailing`,
  `Man/Boy`, `Dr`, `Cousin` and `Home Phone` have been written.
- **A directly created SR is not yet the workflow's equal** (see [Creating a service
  request directly](#creating-a-service-request-directly)): its organization and
  assignee differ, and it has no form attachment. The SR update path (`UpdateAsync`) is
  still untested live, as are the SR date fields on a write.
- **Attachments have no client.** The SR's `Attachment` child (where the legacy form's
  PDF lands) and the retired `Cases/Case/{id}/Attachment` (the employment plan) both
  answer in ICM; neither is read or written here. Whether a data-API bus pass needs the
  form PDF is a question for ICM.
- **The organization of a data-API SR** is the trusted user's default, not the one sent;
  a fix needs ICM (or a different trusted user).
- The case lookup is measured on SIT1 only, one trusted user.
- The contact search is measured against **SIT1**, one trusted user. On SIT2 only a
  first + last name search has been run (2026-09-17 — it returned the same three records
  as SIT1, so the two share a data refresh), and SIT2's describe has not been fetched or
  compared. PHN and phone criteria are built the same way as the measured ones, but no
  sample record carried a value to match against, so their stored formats are unseen.
