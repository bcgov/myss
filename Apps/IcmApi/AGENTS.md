# AGENTS.md — IcmApi

Guidance for AI agents working in this library. The workspace-wide rules in the
repo root [AGENTS.md](../../AGENTS.md) apply in full. `Apps/IcmApi/README.md` is
the fuller guide — structure, wiring, and known pitfalls — and
`Apps/IcmApi/docs/integration/` holds the upstream specs it implements.
The REST service that hosts this library for MyssApi is `Apps/IcmApi.Host`
(see its AGENTS.md).

A client library for ICM (Siebel), layered so that Siebel's shape never leaves the
assembly. Namespaces are `Icm.Api` (Refit interfaces), `Icm.Api.Contracts`,
`Icm.Api.Models`, `Icm.Api.Repositories`, `Icm.Api.Services`, `Icm.Api.Workflows`,
`Icm.Api.Workflows.Contracts` — the `Api/` folder does not add a segment, since
`Icm.Api.Api` reads worse than it informs.

```
Services/            IServiceRequestService, IContactService, ICaseService, IProspectService, IActivityService, IBusPassService, IOAuthTokenService  ← inject these
Repositories/        IServiceRequestRepository, IContactRepository, ICaseRepository, IProspectRepository, IActivityRepository, IBusPassRepository, IOAuthTokenRepository
Api/                 IServiceRequestApi, IContactApi, ICaseApi, IProspectApi, IActivityApi, IOAuthTokenApi (Refit)  ┐
Api/Contracts/       Siebel* and Token* wire models, the mapper       │ internal
Workflows/           IBusPassWorkflowApi (Refit)                      │
Workflows/Contracts/ SiebelBusPass* wire envelope, BusPassMapper      ┘
Models/              the published models
```

`Api/` is direct REST over a business component; `Workflows/` calls Siebel workflow
processes that invoke other services behind them (the bus pass workflow matches the
contact and creates the service request itself). Both publish only through
`Models`/`Repositories`/`Services`.

## Data APIs, not workflows

**Build on the data APIs (`Api/`). Do not add workflow clients, and do not extend
`IBusPassService`** — it stays only for the existing bus pass submission until MySS moves
off it. README "Use the data APIs, not workflows" has the reasons; in short, all MEASURED:

- A workflow hides its outcome: the bus pass workflow answers `Status: "SUCCESS"` with an
  SR number for a rejected application, visible only as an `Error - Web` SR read back
  later. Each data call answers with its own status and Siebel error code.
- Its input vocabulary had to be found by trial (`FreeText` → prospect `Purpose`,
  `Memo: "New Application"` for First Nations, caller-made upsert keys), and it needs its
  own BUS_PROC permission.
- Everything it does is reproducible with data calls (SIT1 2026-12-17): SR create →
  contact link (matched) or prospect create (unmatched) → `IActivityService.CreatePlanAsync`
  → read back. README "Filing a bus pass with the data APIs" is the recipe.
- What the workflow decided becomes MySS's explicit job: the contact match, the
  existing-bus-pass-case check, the SR classification and the plan template.

When touching the workflow client anyway: the caller sends the SR classification triple
(`SRType`/`SRSubType`/`SRSubSubType`, all three or the upsert fails), `Purpose` comes
from `FreeText`, the leave-message consent travels as `AlternatePhone#`, the upsert needs
non-empty caller-supplied keys (`SRKey`/`ProspectKey`/`AttKey`), and a business
rejection still answers `SUCCESS` — submit-and-read-back is the only verification
(README "The bus pass integration (INT-316)"; `IcmApi.Console --Mode=buspass` creates a
record in the target ICM).

## Contact search

`IContactService.SearchAsync(ContactQuery)` searches `data/ICMContact/ICMContact`
(`docs/integration/sit1/Contact_OpenApi.json`, fetched from SIT1's `describe` endpoint with
`IcmApi.Console --Mode=describe`). The criteria — ids, BCSC DID, BCeID GUID, SIN, PHN, names, birth
date, email, phones — are ANDed. Things that must survive a change, all MEASURED on SIT1
2026-09-17 and detailed in the README's "Contact search":

- **There is no raw `SearchSpec` on `ContactQuery`, and `ContactMapper.Vet` is a security
  control, not tidiness.** Values go into a `searchspec`; a double quote in one rewrites
  the search and returned other people's records. Never add a raw-expression property,
  never build a contact searchspec anywhere but `ContactMapper.ToSiebel`, and never
  loosen what `Vet` refuses without measuring an escape syntax. Blank values and
  criterion-less queries are refused for the same family of reasons.
- **Names and email use `~=` / `~LIKE`** because `=` and `LIKE` are case-sensitive.
  Wildcards come only from `ContactNameMatch`; a caller's `*` is refused.
- **BCeID means the GUID** (ICM field `GUID`), BCSC the DID; there is no BCeID user name
  in MySS. `GUID` is an ordinary requested field and criterion, matched with `~=`
  because ICM stores it in either case. It exists in SIT1 (`Contact_OpenApi.json`,
  MEASURED 2026-12-14); anywhere it is missing the whole search fails (`500`, "Input has
  invalid fields" — SIT2, MEASURED 2026-12-17). `ContactRepository(…, includeBceidGuid:
  false)` / console `Icm:IncludeBceidGuid=false` leaves it out for such an ICM and refuses
  a GUID search before sending.
- **The returned field list is fixed and minimal on purpose** — 21 of 82, none of the
  health or child-welfare fields. It does include SIN and PHN, so never log a `Contact`
  whole. `fields` takes
  live names (`Primary Email`), `searchspec` the document's (`Email Address`); a test ties
  `RequestedFields` to `SiebelContact`.
- **It returns a page.** For an identifying search, anything but exactly one item means
  "not identified" — never take the first.
- **Search only**: no contact write is declared, deliberately.
- A contact is all personal information. The console's `contact` mode prints criteria
  *names* and field *presence* unless `--Contact:ShowValues=true`; keep real DIDs, SINs
  and names out of committed settings, test data (use the synthetic values already in
  the tests) and transcripts.

## Case lookup

`ICaseService` reads `data/ICM Case Contact/HLS Case Contact` hierarchically — one row per
person per case, with the case (`HLS Case`) and its address (`ICM Case Address`) nested
(`docs/integration/sit1/CaseContact_OpenApi.json` and its two child documents; README
"Case lookup"). It replaced `data/Cases/Case` on 2026-12-17. Things that must survive a
change, all MEASURED on SIT1 on 2026-12-17:

- **`CaseContactQuery` has no raw `SearchSpec`**, for the contact search's reasons; values
  go through the shared `SiebelSearchValue.Vet`, and `CaseMapper.ToSiebel` is the only
  place the `QueryHierarchy` is built (`Utf8JsonWriter`, relaxed escaping so quotes travel
  as `\"` the way ICM's example does). `ContactId` or `CaseId` is required.
- **Any member finds the case**: `[Contact Id]` works for a spouse or dependant, and
  `[Case Id]` lists the household. Former members come back too, with `EndDate` set.
- **Never page it.** A hierarchical read ignores `StartRowNum` and drops grandchildren on
  later pages, so the repository sends one request of 100 rows and throws
  `IcmResponseException` on a `lastpage` other than `"true"`. Do not add a paging loop.
- **`uniformresponse=Y` always**, or single rows and children arrive as objects.
- **`ViewMode` defaults to `Catalog`** (`CaseMapper.DefaultViewMode`), ICM's example.
- **Wire names match the documents bar two**: `Id` (sent, undeclared) and the case's
  `" Last Name"`, sent with a leading space. A test ties each contract to the documents'
  names. No `fields` list: every field on all three levels is wanted.
- **`ICM EA Flag` / `ICM EPBC Flag` are not yet defined by ICM.** They are modelled as
  `EaFlag`/`EpbcFlag`, not as "portal access", until ICM says what they mean. A new
  field lands in `AdditionalFields`, which the console prints loudly.
- **Validation runs before the token** (`CaseService` calls `CaseMapper.Validate`).
- **Reads only**: no case write is declared.

## Prospects

`IProspectService` reads the applicant rows on a service request and creates one
directly (`docs/integration/sit2/SRProspects_OpenApi.json`; README "Prospects"). Things
that must survive a change:

- **Two paths, one component.** `GetForServiceRequestAsync` reads the child path
  (`ServiceRequest/{key}/SRProspects`, MEASURED); `SearchAsync`/`GetAsync` the
  standalone `Prospects/SRProspects` (MEASURED 2026-09-29).
- **A create is a PUT on the standalone path with `"Id": "NULL"`** (ICM's documented
  shape; MEASURED 2026-09-29 on icmdev and SIT2). The same body by POST is refused, a
  POST to the child path creates a *new service request*, and a nested
  `ListOfSRProspects` dies on an association list the applet lacks — so `UpsertAsync`
  is the only prospect write on `IProspectApi` and there is no child-path write. Do not
  add one.
- **Required on create:** first name, last name, birth date, `M/F`, and the service
  request id — from ICM's field list (ADO 8249). The mapper refuses without them. ICM
  enforces `M/F` (`SBL-DAT-00498`, SIT1 2026-12-17) although the workflow's rows have
  none; the bus pass form does not ask, so callers send `Unknown`.
- **No `fields` list, deliberately.** The child view sends 36 of the document's 42
  fields, the standalone path all 42; naming one a view lacks is `SBL-EAI-50258`.
  Every field is modelled; `ProspectMapperTests` ties the wire contract to the
  document's names plus `Id`.
- **`ProspectQuery` has no raw `SearchSpec`**; values go through `SiebelSearchValue.Vet`.
- **`ViewMode` defaults to `Organization`** (`ProspectMapper.DefaultViewMode`).
- **A create insists on the names and, standalone, on `ServiceRequestId`**; the
  document's other required fields are ICM's to enforce. No update, no delete.
- A prospect is all personal information (SIN, DOB): never log one whole.

## Activities

`IActivityService` reads the activities and activity plans on a service request — the
events the bus pass workflow's plan produces — applies a plan, and creates an activity (README
"Activities"). Things that must survive a change:

- **Creating an activity is a PUT with `"Id": "NULL"`** (ICM's guidance, ADO 8646;
  MEASURED 2026-09-29), profiled by `Activity SR Id`. The mapper defaults `Category` and
  `Display` and refuses an activity profiled to nothing.
- **A plan is created only on the SR's `ActivityPlan` child** (PUT, `"Id": "NULL"`,
  `Template`, `Status` defaulting to `In Progress`; MEASURED SIT1 2026-12-17). The
  standalone `ActivityPlan/ActivityPlan` refuses the template (`SBL-EAI-04401`); do not
  move the write there. ICM answers with the plan id only, so `CreatePlanAsync` returns
  the plan as sent plus that id; read it back with `GetPlansForServiceRequestAsync`, and
  ICM's first step (linked by `Activity.ActivityPlanId`) with `GetForServiceRequestAsync`
  (README "Applying an activity plan and reading it back").
- **ICM runs the template's system steps inside the PUT** (bus pass 1–5 s, EA Portal
  Access 25–41 s, over the host's 20 s default timeout), and a create is not idempotent —
  check for an existing plan before retrying.
- Templates by SR sub type: Application → `Bus Pass - New Intake`; Change of
  Circumstance → `Bus Pass – Address Change` (en dash); Replacement, AANDC and
  Error - Web → none.
- A directly created activity (`CreateAsync`) is a stand-alone task with no `Plan Name` —
  not a plan step ICM will chain. To get the workflow's step 01, apply the plan instead.
- **No `fields` list on activity reads**: the child view rejects one (`500`).
- `ActivityQuery` / `ActivityPlanQuery` have no raw `SearchSpec`; values go through
  `SiebelSearchValue.Vet`. `ViewMode` defaults to `Organization`.

## Service request writes

`IServiceRequestService.CreateAsync` is MEASURED (SIT2 2026-09-29, README "Creating a
service request directly"). Things that must survive a change:

- **Writes use the gateway's read names** (`Type`, not the document's `SR Type`, which is
  silently ignored). `SiebelServiceRequestWrite` is the write body; a test holds its names
  to `SiebelServiceRequest`'s.
- **A create carries a placeholder `Id`** (`ServiceRequestMapper.CreatePlaceholderId`,
  the component's only user key — Siebel replaces it) **and an empty
  `ListOfSRProspects` container**; without either the POST is refused. `Type` precedes
  the sub types in the body. Do not "clean up" any of the three.
- A write's answer carries `Link` as one object; `SiebelLinkListConverter` reads both shapes.
- **Linking a contact is a PUT on the SR's `ICMContact` child** with `Id`,
  `SR Relationship` and `SSA Primary Field` — the child view's names; ICM's guidance
  names `Relationship`/`Subject` are silently ignored (MEASURED 2026-09-29). A primary
  link sets `Primary Contact Id` and the header names, which is the workflow's matched
  shape. Contacts cannot be nested on the SR create; do not add them to the write body.
- **`IServiceRequestService.GetContactsAsync` follows ICM's pages** of the SR's
  `ICMContact` child, 100 rows at a time until `lastpage` is `"true"`, the rows run out,
  or `ServiceRequestRepository.MaxContactPages` (50). The service also has `UpsertAsync`
  (matched on user keys; null when nothing changed) and `DeleteAsync` (false when there
  was nothing to delete). `ServiceRequest.CaseId` is searchable as `[Case Id]` (SIT1).
- **A directly created SR gets no activity plan** until `IActivityService.CreatePlanAsync`
  applies one. Compared with the legacy form's SR (SIT1 2026-12-17) it still differs in
  three ways that need ICM, not code: Default Organization instead of MHSD (a later
  update of `Primary Organization Id` is ignored), assigned to SIEBEL_EAI, and no form
  PDF attachment. Say so wherever a direct create is offered as the workflow's
  replacement.
- The legacy form on `test2.myselfserve.gov.bc.ca` files into SIT1, `test1` into SIT2.

## The published surface is enforced

**Everything from `Api/` and `Workflows/` down is `internal`**, reachable only by
`IcmApi.Tests` through `InternalsVisibleTo` — ADR-0002 names exactly this as one of the
.NET readings of the module-boundary rule. A consumer physically cannot get at
`SiebelServiceRequest` or the Refit interfaces, so the mapping and the status-code
handling cannot be bypassed. `Contracts/PublishedSurfaceTests` pins the exported type
list, so widening the surface means saying so in that file rather than doing it with one
stray keyword.

## Each layer earns its place

- **Api + Contracts** speak Siebel: spaced field names, `"Y"`/`"N"` flags,
  everything a nullable string, `items` an array on a read and an object on a write.
  Refit methods return `IApiResponse<T>` because the status code is the only thing
  separating "found nothing" from a real failure.
- **Repositories** are the published data-access boundary. They map, and they turn ICM's
  status codes into terms a caller can use: missing is `null` or an empty page (ICM says
  204 on some operations and 404 on others), `304` is "nothing changed", and anything
  else throws `ApiException`. They take a bearer token as a parameter, because ICM applies
  the calling identity's Siebel visibility to every read and write. The second half of that
  identity is `X-ICM-TrustedUserName`, naming the ICM user a call acts as — configured once
  on `ServiceRequestRepository` from `Icm:TrustedUserName` (a secret), and omitted entirely
  rather than sent empty when there is none.
- **Services** add behaviour. `OAuthTokenService` is pure caching over
  `IOAuthTokenRepository`; `ServiceRequestService` ties that token to the repository so
  callers deal in service requests and never in tokens. Reach for a repository directly
  only when the caller already holds a token of its own.
- **Models** are worth the mapping only because they are better than the wire. Every
  property is typed from the spec's `x-siebel-datatype`: `Y`/`N` is `bool?`, and the
  three Siebel date types stay distinct — `DTYPE_UTCDATETIME` is a `DateTimeOffset`,
  `DTYPE_DATETIME` a zone-less `DateTime`, `DTYPE_DATE` a `DateOnly`. (The record has no
  numeric fields at all; the only integers in the spec are `PageSize`/`StartRowNum`.)
  `ServiceRequest` (read, `init`-only) is also split from `ServiceRequestInput` (the 34
  fields ICM will actually accept), so setting a Siebel-calculated field is a compile
  error rather than a silently ignored one.

  **Field names come from real responses, not from the OpenAPI documents** — MEASURED on
  2026-08-28, they disagree on 27 of 51 fields (`SR Number` vs `Service Request Number`,
  `SR Type` vs `Type`). Not an environment difference: `docs/integration/sit1/` and `sit2/` each
  hold an `SR_OpenApi.json` and they are identical bar `Case Id` (SIT1 only), with neither using a
  single live name. Not the host either: the Kong gateway passes the describe through
  unchanged (MEASURED 2026-12-02), and the `servers` URL is what Siebel reports about
  itself. The specs still supply read-only flags. Anything
  unmodelled lands in `ServiceRequest.AdditionalFields` as raw JSON rather than being
  dropped, which is how the mismatch was found; `--Output=raw` on the console app shows
  the untouched wire traffic (outgoing request bodies and every response). The four
  date fields are zone-less `DateTime`, not
  `DateTimeOffset`: the wire carries no offset and the value matches the Siebel UI
  verbatim.

  Dates come back as `MM/DD/YYYY HH:MM:SS` — Siebel's display format, MEASURED against SIT
  on 2026-08-28. The vendor's date-format page specifies ISO 8601 but describes a different
  connector; both shapes are accepted on reads, writes use the observed one (a prospect's
  `Birth Date` is stored as sent; the SR's own dates are not yet written). Month-first is established by evidence (`03/28/2016`, `06/17/2026`,
  `08/28/2026` — second component above 12), not assumed. An unrecognised shape still lands
  in `ServiceRequest.UnparsedValues` with the raw text, which is how the format was caught.

  `DTYPE_DATE` → `DateOnly` is load-bearing, not cosmetic: the same Oracle page warns that
  a date defaulting to midnight UTC shifts to the previous day in Western Hemisphere zones,
  which is every zone this runs in. The date is read exactly as written and never zone-
  converted.

## Token caching

Token caching is keyed on token URL + client id + **scope**, and deliberately not on the
secret — a narrower cached token served to a caller that asked for more scopes would fail
later at the resource server, and secrets do not belong in cache keys. Register the token
service as a singleton; per-request means no cache. A single-flight gate stops a
cold-cache burst from becoming one token request per caller, and failures are never
cached.

## IcmApi.Console — the functional test

`IcmApi.Console` reads `appsettings.json` (committed, placeholders) then the user-secret
store (`dotnet user-secrets set "Icm:Auth:ClientSecret" "…"` — keyed by the csproj's
`UserSecretsId`) then `Icm_` environment variables then the command line, gets a token,
runs one search against a real ICM and dumps the result (`--Mode=query`, the default;
`buspass` submits and reads back, `contact` searches contacts, `case` reads a person's cases (from a GUID, DID or contact id) or one case, with
everyone on each case and its service requests, `describe` saves a resource's OpenAPI document, `prospect` reads an
SR's prospects, `direct` creates an SR without the workflow, `raw` sends one request as
given, `activity` reads an SR's activities and plan or, with `Activity:PlanCreate:Enabled`, applies a plan, `srcontact` lists an SR's contacts).
`buspass` and `direct` **write to ICM**; so do `prospect`, `activity` and `srcontact`
when given their create/link settings, and `raw` with a write verb. The token endpoint is composed
from `Icm:Auth:BaseUrl` + `Icm:Auth:Realm` (both non-secret, both committed) so the realm
is a visible setting rather than a path segment inside a pasted URL; an optional
`Icm:Auth:TokenUrl` overrides both. Nothing in the unit suite touches the network, so
this is the only thing that can confirm the date format and the `ViewMode` default
against SIT. Exit codes: 0 success, 1 bad settings, 2 failed call.

**It needs the ministry VPN, and the gateway hosts.** Use `icmdev`, `icmsit1` or
`icmsit2.api.gov.bc.ca/gov/v1.0` (Kong in front of Siebel). The direct Siebel hosts
(`*-ai2.icm.gov.bc.ca:8443`, `development.icm.gov.bc.ca`) are internal: they resolve on
the VPN but do not accept connections (MEASURED 2026-12-02). The gateway resolves publicly
but rejects a non-allowlisted source IP with `403` and a body naming it
(`IP address not allowed: …`) — MEASURED 2026-09-10. The token endpoint
`*.loginproxy.gov.bc.ca` *is* public, so a run that gets a token and then fails on the
ICM call is the signature of a VPN that is down — not a credentials problem. Building and `dotnet test Apps/IcmApi.Tests` need neither VPN nor credentials.

## Tests

Tests mirror the layers: `Contracts/` covers the wire contract and the mapper, `Api/`
asserts on real `HttpRequestMessage`s through a recording handler (Refit generates its
implementation at compile time, so a dropped query parameter is otherwise invisible),
`Repositories/` runs the real Refit stack over canned responses, `Services/` uses
fakes to count round trips, `Workflows/` covers the bus pass workflow's mapper, request
and response, and `TestDoubles/` holds the shared fakes (recording repositories and
HTTP handler, fake token repository and time provider).
