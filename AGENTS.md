# AGENTS.md

This file provides guidance to AI coding agents working with code in this repository.

## What this is

My Self Serve (MySS) — a rebuild of the BC income/disability assistance self-serve
portal (bcgov). Six deployable apps under `Apps/`, plus ADRs under
`Docs/Architecture/DecisionRecords/` and a local Docker stack at `compose.yaml`.

| App | Stack | Role |
| --- | --- | --- |
| `Apps/MyssApi` | C# / ASP.NET Core .NET 11 | The citizen API. Modular monolith; owns the database migrations; namespace `Myss.Api` |
| `Apps/MyssWebclient` | React 19 + Vite + TS | Citizen SPA; BC Gov Design System; Form.io renderer |
| `Apps/MyssAdminApi` | C# / ASP.NET Core .NET 11 | The staff API: form and rates editors, worker application review, bus pass PDF; shares the database, never migrates it; namespace `Myss.AdminApi` |
| `Apps/MyssAdminWebclient` | React 19 + Vite + TS | The staff SPA (form and rates editors, application review); IDIR sign-in only |
| `Apps/MyssData` | C# class library | The EF model both APIs use (Forms, Intake, Platform contexts, event store, intake projection); namespace `Myss.Data` (ADR-0010) |
| `Apps/MyssFormSpec` | C# class library | `FormSpecValidator` and the domain rules it runs, shared by both APIs; namespace `Myss.FormSpec` |
| `Apps/MyssCommon` | C# class library | What both APIs run the same way: the web host setup (logging, tracing, Swagger, CORS), sign-in and roles (`KeycloakClaims`, `RoleCalculator`, mock sign-in), the attachments upload pipeline and ClamAV scanner (ADR-0011), the Strapi readers, the rate table, bus pass answers; namespace `Myss.Common` |
| `Apps/MyssFormio` | TS package `@myss/formio` | The BC Gov Form.io components, shared by both webclients (npm workspace rooted at `Apps/`) |
| `Apps/MyssWebCommon` | TS package `@myss/web-common` | What both webclients run the same way: sign-in (access token, OIDC settings, SiteMinder sign-out, idle timeout, `/auth/me`), runtime settings, the API shapes both APIs share, and a few components |
| `Apps/MyssContent` | Strapi 5 | Content engine; owns versioned Form.io specs |
| `Apps/IcmApi` | C# class library + Refit | Typed client for ICM (Siebel); namespace `Icm.Api` |
| `Apps/IcmApi.Host` | C# / ASP.NET Core .NET 11 | The ICM middleware: hosts IcmApi behind `POST v1/bus-pass/applications` for MyssApi; namespace `Icm.Api.Host` |
| `Apps/IcmApi.Console` | C# console app | Hand-run functional test against a real ICM |

## Secrets: do not read them

**Never read, print, or otherwise consume the developer's secrets.** They exist so that
credentials stay out of the repository; an agent that reads one puts it straight back into
a transcript, a log, or a summary. This is a hard rule, not a default to weigh against
convenience.

Off limits:

- The .NET user-secret store — `~/.microsoft/usersecrets/<UserSecretsId>/secrets.json`,
  used by `Apps/IcmApi.Console`.
- `dotnet user-secrets list` / `dotnet user-secrets get`, which print values.
- `appsettings.local.json` anywhere (gitignored; `Apps/MyssApi` uses one too), and any
  `.env` file.
- Environment variables holding credentials — the `Icm_*` and `Myss_*` prefixes, anything
  named `*Secret*`, `*Password*`, `*Token*`, `*ApiKey*`.

That the store *exists* is fine to check (`ls` a directory, read a `UserSecretsId` from a
csproj — the id is only a folder name and is committed on purpose). Reading the contents
is not.

**Verify by behaviour instead.** Nearly every question about a secret can be answered
without seeing it:

- *Did configuration load?* Run the tool and look at whether validation passed, or at the
  exit code — `IcmApi.Console` returns 1 for unusable settings, 2 for a failed call.
- *Are the credentials right?* The failure says so. A rejected client secret comes back as
  `{"error":"invalid_client"}` from the authorization server.
- *Is a value set?* Ask whether the run got past the placeholder check, not what the value
  is.

If a task genuinely cannot proceed without a credential, ask the user to set it
themselves — with `dotnet user-secrets set`, or by exporting an environment variable in
their own shell — rather than handling it. The same goes for writing one: never paste a
credential into a file, a command, or a commit.

## Commands

Whole local stack, one command (Aspire app host — containers, EF migrations, and the
six apps — IcmApi.Host only when an ICM base URL is configured; dashboard URL printed at startup):

```bash
dotnet run --project Apps/MySS.AspireHost
```

Container data is in the same named volumes compose creates (`myss_postgres-data` etc.),
so the two paths share data; containers stop when the app host stops. Only one of
Aspire/compose can be up at a time (same host ports). All app host configuration comes
from `Apps/MySS.AspireHost/appsettings.json` plus `Aspire:Parameters:*` user secrets —
the `.env` files are for the compose path only. A clean checkout fails fast naming the
first missing secret; the values come from another developer or the team's central
secrets store (see README.md's "One command: Aspire"). Still manual either way: the
Strapi first-visit admin user, the read-only `Strapi:ApiToken` for MyssApi and the
write-scoped `Strapi:AdminApiToken` for MyssAdminApi (each app's `appsettings.local.json`).

Local stack manually (from repo root):

```bash
cp Apps/MyssContent/.env.example Apps/MyssContent/.env   # once; committed values work locally
docker compose up -d --wait      # postgres, strapi, clamav, minio, minio-init
```

ClamAV's first start downloads signature databases (several minutes). `docker compose
down -v` wipes volumes; the Postgres init script and Strapi seed re-run on the next
`up`, and the EF migrations must be re-applied.

EF migrations are **not** applied automatically — four DbContexts, all required
(one per schema: forms, attachments, platform, intake):

```bash
cd Apps/MyssApi
dotnet tool restore                                       # dotnet-ef, pinned in .config/dotnet-tools.json
dotnet ef database update --context FormsDbContext
dotnet ef database update --context AttachmentsDbContext
dotnet ef database update --context PlatformDbContext
dotnet ef database update --context IntakeDbContext
```

Or all four in one go, the way the deployment pipeline does it (the API's migrate
mode: apply every pending migration of every context, then exit):

```bash
cd Apps/MyssApi && dotnet run -- --migrate
```

(The Forms, Intake and Platform contexts live in `Apps/MyssData`, shared with
MyssAdminApi, but their migrations stay in MyssApi — `Configuration/MyssMigrations`
points them there — and only MyssApi applies them (ADR-0010). Adding a migration: see
`Apps/MyssApi/AGENTS.md`. Deployed environments never
run migrations by hand: the pipeline runs `MyssApi --migrate` as a Job from the
freshly built image before the rollout restart — ADR-0009.)

Run:

```bash
cd Apps/MyssApi && dotnet run                 # http://localhost:5000, Swagger at /swagger
cd Apps/MyssAdminApi && dotnet run            # http://localhost:5010, Swagger at /swagger
dotnet run --project Apps/IcmApi.Host        # http://localhost:5100, Swagger at /swagger (needs Icm:* user secrets)
cd Apps && npm install                        # once: the npm workspace (MyssFormio, MyssWebCommon + both webclients)
cd Apps/MyssWebclient && npm run dev          # http://localhost:5173
cd Apps/MyssAdminWebclient && npm run dev     # http://localhost:5174
                                              # Strapi admin: http://localhost:1337/admin
```

Test:

```bash
dotnet test Apps/MyssApi.Tests
dotnet test Apps/MyssFormSpec.Tests --filter "FullyQualifiedName~FormSpecValidatorTests"
dotnet test Apps/MyssCommon.Tests
dotnet test Apps/MyssAdminApi.Tests
MYSS_TEST_POSTGRES="Host=localhost;Port=5432;Database=myss;Username=myss;Password=myss-local-dev" \
  dotnet test Apps/MyssApi.Tests          # also runs the [PostgresFact] tests against the compose Postgres
dotnet test Apps/MyssApi.Tests --filter "DisplayName~rejects"
dotnet test Apps/IcmApi.Tests
dotnet test Apps/IcmApi.Host.Tests

cd Apps/MyssWebclient
npm run test:unit                             # *.unit.test.ts, node env
npm run test:browser-headless                 # *.browser.test.tsx, needs `npx playwright install chromium`
npm run test:e2e                              # e2e/features/*.feature via playwright-bdd; starts Vite on 5174, API stubbed from the seed
npx vitest --config=vitest.config.ts --project=unit src/auth/decodeJwt.unit.test.ts
npm run lint && npm run format:check
# The same scripts exist in Apps/MyssAdminWebclient, Apps/MyssFormio and Apps/MyssWebCommon
# (no dev/format in the two packages),
# or from Apps/: npm run test:unit --workspace MyssFormio

cd Apps/MyssContent && npm test               # vitest run
```

CI (`.github/workflows/tests-dev.yml`, on PRs into `dev` and daily) runs a Trivy repo
scan; the API, form spec, shared API library (MyssCommon), admin API, ICM client and ICM
middleware tests; MyssContent's build and `test:coverage`; `npm run test:coverage` (both
suites) for each npm workspace (MyssFormio, MyssWebCommon, MyssWebclient,
MyssAdminWebclient); the webclient's Gherkin scenarios, stubbed (`npm run test:e2e`);
and the SonarQube Cloud analyses. `dev` is the main branch.

After changing an API contract, regenerate the typed client: with the API running,
`cd Apps/MyssWebclient && npm run generate:schema` (writes `src/api/generated/`, never
hand-edit it). The admin webclient has no generated client; its calls are hand-written
against MyssAdminApi.

## Architecture

### Decisions that constrain new code (see `Docs/Architecture/DecisionRecords/`)

- **ADR-0001** — event sourcing is the default state model for user-driven processes
  (immutable typed events, state folded from the log, no mutable status column as the
  source of truth). Temporal is reserved for automated/queue-like orchestration
  (promotion saga, bulk dispatch). When ambiguous, default to event sourcing.
- **ADR-0002** — modular monolith. Modules talk only through published module-APIs
  (read models, not table rows); no cross-schema joins. Enforcement mechanism is still
  open, so keep cross-module call sites injectable, and record any cross-module
  dependency as a new ADR.
- **ADR-0003** — C#/.NET 11 with EF Core code-first. The EF model is the source of
  truth for schema; migrations are reviewed in the same PR as the model change.
- **ADR-0005** — no durable broker today. Publish notifications through one platform
  seam, never direct module-to-module calls.

An ADR is required for any cross-module dependency, any deviation from the target
architecture, and any three-options technology selection. Copy `TEMPLATE.md`, add a row
to the ADRs `README.md`, and review it in the same PR as the change it justifies.

### MyssApi

`Controllers → Services (I*Service) → Providers (I*Provider) → Data (EF DbContexts)`;
providers are the boundary to anything external, and **fail-closed startup on missing
config is deliberate** — preserve it. Layering, configuration precedence (`Myss_` env
prefix), auth (the Option 1 ↔ 2 swap point, MockAuthGate) and the attachments
pipeline: see `Apps/MyssApi/AGENTS.md`.

### MyssAdminApi

The staff side, split from MyssApi into its own deployable. The form editor
(`GET v1/forms`, `GET`/`PUT v1/forms/{id}/draft`, `POST v1/forms/{id}/publish`) and the
published versions (`GET v1/forms/{id}/versions/{n}`), the form messages editor
(`GET v1/form-messages`, `GET`/`POST v1/forms/{id}/messages/{key}`) and the estimator
rates editor (`GET`/`POST v1/EligibilityRates`) are behind the `AdminWithIdir`
policy; the worker endpoints (`v1/intake/review/applications/...`, worker override at
`v1/intake/worker-override/applications/...`, the stored form submissions at
`GET v1/forms/{id}/submissions`, client search at `GET v1/support/clients`, the bus pass
PDF through CDOGS) behind `WorkerWithIdir`; `GET v1/auth/me`
gives the staff site the caller's roles. It uses MyssApi's database through
`Apps/MyssData` but never migrates it (ADR-0010), and it holds the only write-scoped
Strapi token (`Strapi:AdminApiToken`, also used to read specs); MyssApi keeps the
read-only one. MyssApi caches the rate table
for five minutes and the admin API cannot clear that cache, so a saved table reaches
citizens within that window. Its host setup, auth and Strapi readers are MyssApi's,
shared through `Apps/MyssCommon`: see `Apps/MyssAdminApi/AGENTS.md`.

### Forms

Strapi owns Form.io specs as a `form-spec` collection keyed `(formSpecId, version)`;
published entries are immutable — a change is a new entry with `version + 1`, enforced
by `MyssContent/src/api/form-spec/content-types/form-spec/lifecycles.ts` delegating to
the pure rules in `src/lib/form-spec-rules.ts`. Strapi's bootstrap (`src/index.ts`)
revokes public read on form specs and seeds the POC forms on every boot (idempotent).

`MyssApi` reads specs through `StrapiFormSpecProvider` with a scoped read-only API token.
On submit, `FormsService` resolves **the version the client claims to have rendered**,
not the latest, and `FormSpecValidator` (in `Apps/MyssFormSpec`, shared with
MyssAdminApi, which checks a spec's structure with it before saving) re-validates every value server-side —
client-side validation is UX only. It enforces the spec's own rules (`validate.required`,
`pattern` read as JavaScript reads it, `minLength`/`maxLength`, `min`/`max`), evaluates
simple conditionals (`conditional.when`/`eq`/`show`, on the field or a container above it,
with `show` meaning the literal `true` exactly as Form.io reads it) so a field is required
only when the citizen could see it, accepts a choice in whatever JSON shape Form.io posts it
(a numeric option arrives as a number), reports one failure per field, and runs the named
domain rules a field opts
into through the Form.io `properties` map: `{"myssValidator": "sin" | "email" | "phone" |
"postalCode" | "date" | "dateParts"}` (`dateParts` names its siblings in
`myssDateParts: { month, year }`), `{"myssMatches": "contactEmail"}` for a confirmation
field, or the component type. Advanced (JSON logic) conditionals are not evaluated; a
field behind one counts as visible. `BusPassRules` keeps only the cross-field rules the
spec cannot express.

**Bus Pass V1 and V2** (ADR-0012) deploy together and are kept apart in code. V2 is its own
form id, `bc-bus-pass-v2` (its own spec versions; v1 is seeded as a copy of V1 v9, later
versions are published in the form editor),
and its own copy of the bus pass code in `BusPassV2` folders: `Myss.Api.BusPassV2`
(`POST v1/bus-pass/v2/submissions`), `Myss.AdminApi.BusPassV2` (its PDF and
`bus-pass-v2.odt`), `Myss.Common.BusPassV2`, and the webclient's `BusPassV2*` files. A V2 change edits only those; `BusPassV1IsolationTests` fails if a V1 bus
pass file mentions V2. Shared: the forms module, the tables, the ICM middleware client and
models, the rate limit and the error keywords. Flags: `BusPass` switches the
whole feature, both versions; `BusPassV2` picks the version (on, `/buspass` shows V2 instead
of V1, `routes/BusPassRoute.tsx`; off, V2's endpoint and anonymous spec read are absent).

Only V2 takes supporting documents (MYSS-390), from a new applicant over 65 and only with
the `Attachments` flag on. The upload area is the webclient's, not the spec's: `BusPassV2Form`
adds a `bcgovHostSlot` after `eligibilityCategory` in its copy of the spec and draws
`BusPassV2Documents` in it. Its heading and introduction can be worded in the form editor: a
content component keyed `supportingDocumentsIntro`, shown when `eligibilityCategory` is
`over65`, replaces the built-in ones, and the slot follows it. Files stay in the browser until Submit, then go with the answers
as multipart to `POST v1/bus-pass/v2/submissions/with-documents`; the API scans and stores
them, links them to the submission and sends them to ICM. The limits are in
`BusPassV2DocumentRules` and, for the browser, `api/busPassV2Documents.ts`; change both.

**The browser runs the same rules.** `Apps/MyssFormio/src/` (`@myss/formio`, used by
both webclients so the admin editor's preview renders exactly what citizens see) re-registers
Form.io's stock input types (`textfield`, `email`, `textarea`, `number`, `select`,
`checkbox`, `selectboxes`, `radio`, `datetime`, `button`) with wrappers that keep the stock class's value
handling and validation and draw the BC Gov Design System component instead
(`bcgovField.tsx` is the shared base), so every published spec renders with the design
system without a spec change. `validationRules.ts` is the TypeScript mirror of the domain
rules, held to the C# ones by `Shared/validation/validation-vectors.json`. Inside the form
builder's settings dialog the wrappers render Form.io's stock markup. A blocked submit and
a refused submit feed the same `SubmissionErrors` summary (`useClientValidation`).

**Lists of conditions.** A component can depend on more than one answer, in Form.io's own
shape: `conditional: { show, conjunction: "all" | "any", conditions: [{ component, operator,
value }] }`, `all` being AND and `any` OR. AND and OR are mixed by giving a panel one list and
the question inside it another. The single `{ when, eq, show }` stays valid; the two are never
used together. The operators are `isEqual`, `isNotEqual`, `lessThan`, `lessThanOrEqual`,
`greaterThan`, `greaterThanOrEqual`, `isEmpty` and `isNotEmpty`; Form.io's others, such as the
date ones, are refused because the API does not evaluate them. `registerBcgovComponents` puts
our versions of the eight in place of Form.io's (`Apps/MyssFormio/src/conditions.ts`), which
misread numbers stored as text; the API's are in `ConditionRules.cs`. The builder's Conditional
tab edits only a list, so the form editor turns a single condition into a list of one when it
opens the builder (`expandConditions`) and back when it reads the result (`tidyConditions`).
The publish rule (keyword `FORMSPEC.CONDITIONS.INVALID`) has three copies, Strapi's
`form-spec-rules.ts`, the editor's `specRules.ts` and `ConditionRules.cs`;
`Shared/validation/condition-specs.json` holds them and the two evaluators together.

**Repeat sections.** A `bcgovRepeatSection` (`Apps/MyssFormio/src/repeatSection.ts`, on
Form.io's data grid) asks its questions once per unit of a number question's answer, named
by `properties.myssRepeatCount`, up to `properties.myssRepeatMax` rows (default 10, at most
50), each headed by `properties.myssRowLabel`. Its answer is a list of row objects under the
section's key; a row's failure is named by its path (`children[1].childFirstName`), and the
row's input by Form.io's name (`data[children][1][childFirstName]`), which
`MyssWebCommon/src/components/fieldNames.ts` converts between. The section shows only while
its count question does, and the count question takes the section's limits in the browser
and in `FormSpecValidator`: required, a whole number, from 1 to the maximum. A row's
conditional reads the row first, then the whole form. The publish rule (a number count
question that is not hidden, outside every repeat section; a maximum from 1 to 50; no
section and no document upload question inside one) has three copies, Strapi's `form-spec-rules.ts`, the editor's
`specRules.ts` and `FormSpecValidator.ValidateSpecStructure`, held together by
`Shared/validation/repeat-section-specs.json`.

**Checkbox groups** (MYSS-400). A `selectboxes` question (`Apps/MyssFormio/src/selectBoxes.tsx`,
"Checkbox group" in the editor's Choices) is answered by ticking any of its options; its
answer is one boolean per option, keyed by the option's value (`{"food": true, "none": false}`).
Required means at least one ticked. A follow-up question hangs off one option with a simple
conditional whose `eq` is that option's value; `FormSpecValidator` reads it as Form.io does
(`String(answer[eq]) === String(show)`), so "show" shows while the option is ticked.
`properties.myssExclusive` may name one option, such as "None of the above", that is ticked
alone: the browser clears the others when it is ticked and clears it when another is, and the
API refuses an answer with both (`SelectBoxes.IsWellFormed`, `FORM.FIELD.WRONG_TYPE`), as it does
a ticked key that is not an option. Form.io's least and most ticked counts are browser-only,
so the editor does not offer them. The staff review lists the ticked labels.

**Document upload questions** (MYSS-367). A `bcgovDocumentUpload`
(`Apps/MyssFormio/src/documentUpload.tsx`) is answered with files: each one is a supporting
document of the application whose `attachments.question_key` names the question, null for
the general uploader. The answer is the list of those files' ids, and the API writes it:
`IntakeService` replaces whatever the client sent on every save and submit
(`DocumentUploads.WithFiles` in `Apps/MyssFormSpec`), so `required` holds only when a file is
there. The citizen app hands the component its files through the Form.io option
`documentUploads`; without it (the editor's preview, the worker override form, the
`Attachments` flag off) nothing can be uploaded. Where that flag is off, a required question
of this type still blocks a citizen's submit, so do not publish one there. A worker override has no
upload for these questions: their answers are dropped and `required` is not applied to them.
On the citizen's
page `withDocumentSection` (`Apps/MyssFormio/src/documentSection.ts`) gathers the questions
under one "Supporting documents" heading above the submit button, the general uploader last;
only the form as shown changes, not the published one or the editor's preview, and a question inside a group with
a condition stays there. The staff review lists the questions from the application's pinned form
(`DocumentUploads.Find`), so a new one needs no code. The repeat section publish rule
refuses one inside a section, whose rows would share its files.

**Channel rules.** An intake application stores how it was started, its request channel
(`RequestChannels` in `Apps/MyssFormSpec`: `client`, or `worker-override` for a worker
override), in `intake.application_answers.channel`, set when the row is created and never
changed. A component's `properties.myssChannels` holds a rule per channel, such as
`{"worker-override": {"show": false}}` or `{"client": {"required": true}}`; only `show` and
`required` exist, each `true` or `false`, and a setting left out keeps the component as
authored. `ChannelSpec.Resolve` (`Apps/MyssFormSpec`) turns the published form into the
form one channel gets: a component with `show: false` is removed with everything inside it,
`required` replaces `validate.required`, and every `myssChannels` is dropped. The intake
services resolve the pinned form for the row's channel before they serve it or check
answers with `FormSpecValidator.Validate`, so `Validate` never reads a channel rule; a new
caller of `Validate` on a stored application must resolve first. `FormsService`, the
estimator and the stored form submissions read the base form, so the rules affect the
intake forms (`IntakeFormSpecIds`) only. The publish rule (rules keyed by known channels,
setting only `show` and `required` as booleans; no component shown in a channel depends on
one hidden in it through its conditions, `myssMatches`, a day's `myssDateParts` or a
repeat section's count question) has three copies, Strapi's `form-spec-rules.ts` (with
`request-channels.ts`), the editor's `specRules.ts` and
`FormSpecValidator.ValidateSpecStructure` (`ChannelRules.cs`, keyword
`FORMSPEC.CHANNEL_RULES.INVALID`). `Shared/validation/channel-specs.json` holds the three
channel lists, the three publish rules and the two resolvers (`ChannelSpec.cs`,
`channelSpec.ts`) together.

**Error wording is content, in three layers.** Wording authored on the form itself comes
first, in the order the browser shows it: for Form.io's own rules (`required`, `pattern`,
lengths, `min`/`max`) `validate.customMessage`, then `validate.patternMessage`, then the
`errors.<rule>` entry; for the named domain rules the `errors.<rule>` entry, then
`validate.customMessage`. The API flags authored wording and never replaces it. Otherwise a validator emits a stable
keyword (`DOMAIN.CONTEXT.NAME`, see `MyssFormSpec/Domain/ValidationKeywords.cs`) with compiled default
text, and before a 422 leaves `ErrorMessageResolver` replaces the text keyword by keyword
from the `error-message` collection in Strapi (`StrapiErrorMessageProvider`: same read-only
token, 5-minute cache, compiled fallback in `Data/ErrorMessageDefaults.cs`). The browser
reads the same catalogue anonymously from `GET /v1/forms/error-messages`, once per session
in `App`, and its field wrappers resolve rule failures in the same order.
`Shared/validation/error-messages.json` is the contract between the fallback, the Strapi
seed and the browser's compiled text; its header says which keywords deliberately stay in
code (`FORM.FIELD.REQUIRED` is per-field wording on the form, not a catalogue row). The seed
is create-if-missing, so a designer's edit survives restarts. Adding a keyword means a row
in the shared file and every mirror, or a reason in the header — the test suites check.

### Platform and Intake

The model below lives in `Apps/MyssData` (`Myss.Data.Platform`, `Myss.Data.Intake`),
used by MyssApi (the citizen side: `IntakeService`) and MyssAdminApi (the worker side:
`ReviewService`) — ADR-0010. `Myss.Data.Platform` is the shared event log of ADR-0001: one `platform.event` table
keyed `(stream_id, version)`, reached only through `IEventStore` (append with an
expected version, load, load-many, and a fold helper). `Myss.Data.Intake` is
Application Intake: `intake.application_answers` holds a draft's working copy under a
row version, submit appends one `Submitted` event (`Resubmitted` after a return), and
workers act through `ReviewService` — `PickedUp` assigns the file to the caller, and
only that worker can then append `NoteAdded`, `MoreInfoRequested`, `Escalated`,
`Accepted`, `Denied` or `Released`. An Accept is followed by the promotion step
(`IApplicationPromotionProvider`, a placeholder that succeeds today), recorded as
`Promoted` or `PromotionFailed`. State is always the fold in `ApplicationProjection`
— there is no status column. Modules are
marked by **namespace** (`Myss.Data.Platform`, `Myss.Data.Intake` for the shared model;
`Myss.Api.Intake` and `Myss.AdminApi.Intake` for each API's services), with files in
subfolders of the layer folders. Design: `docs/development_design/income-assistance-application.md`
in the workspace; the forms and profile dependencies are ADR-0008.

Applicants may withdraw only from Draft, Submitted or Returned (not Resubmitted).
`POST v1/intake/applications/{id}/withdraw` checks ownership and the folded status,
then claims the answers row's version token (the one save and submit write under, so
a save or submit already past its status check is refused rather than overwriting the
retained answers) and appends a `Withdrawn` marker with the loaded stream's expected version.
Submit writes in the same order: it claims the token, appends its event, and only then
copies its answers into the row under the claimed token, so a submit that loses to a
withdrawal changes nothing, and a withdrawal that follows a submit's event refuses the
submit's late answers write (the event still holds the submitted answers).
Withdrawn is terminal: no save, submit, withdrawal, worker action or note is allowed.
Both portals label it "Withdrawn"; worker history records `WITHDRAW`. Worker visibility
is unchanged: only previously submitted Income Assistance applications appear,
not withdrawn drafts or AFA requests. Withdrawal does not delete answers or require
an available form spec. The applicant confirms through a BCDS dialog before the call;
Cancel keeps the current page and unsaved answers.

### IcmApi

A client library for ICM (Siebel), layered so that Siebel's shape never leaves the
assembly: everything below the published `Models`/`Repositories`/`Services` surface
is `internal`, enforced by `InternalsVisibleTo` + `Contracts/PublishedSurfaceTests`
(ADR-0002's module-boundary rule). The measured wire truths (field names, date
formats), token caching, the `IcmApi.Console` functional test and its VPN
requirement: see `Apps/IcmApi/AGENTS.md`; `Apps/IcmApi/README.md` is the fuller
guide.

### IcmApi.Host

The ICM middleware of handbook Part 4.2, as its own deployable: MyssApi's
`IcmApiBusPassSubmissionProvider` posts to it, it validates the caller's
client-credentials token against an `azp` allow-list, and hands the request to the
library. The request shape is the shared sample in `Shared/contracts/`, linked into
both test suites. Fail-closed startup, no retries, the `Icm_` env prefix and the
shared user-secret store: see `Apps/IcmApi.Host/AGENTS.md`.

### Shared validation vectors

`Shared/validation/validation-vectors.json` is the contract between the C# and
TypeScript implementations of the same rules (SIN Luhn, email, confirmation match, phone,
postal code, ISO date). It is **linked**, not copied, into `MyssFormSpec.Tests.csproj`
(and `MyssApi.Tests.csproj`, for the rules that stayed there) and read from disk by
`MyssFormio/src/validationRules.unit.test.ts`; both sides read it, so a divergence is a
failing test. The TypeScript test reads it with `node:fs` rather than importing it: the
image build runs `tsc -b` over the test files from the `Apps/` context, which does not
hold `Shared/`, and an import of a file outside it fails there. Adding a case means both suites must handle it. Every value is synthetic —
never add a real SIN, PHN or personal email. PHN vectors are deliberately absent pending
verification of the mod-11 spec.

`Shared/validation/error-messages.json` works the same way for error wording: linked
into `MyssApi.Tests.csproj` and read from disk by the MyssContent seed test and the
`MyssFormio` test above, so the compiled fallback, the Strapi seed and the browser's
compiled wording cannot drift apart.

## Conventions

- **Personal information is inventoried.** Adding a column, JSON field or log line
  that holds a citizen's data is a change to `Docs/Privacy/pii-inventory.md` in the
  same PR (handbook Part 7.5). The table there also says how each value stays out of
  the logs.
- **C#**: block-scoped `namespace X { ... }` with `using` directives *inside* the
  namespace; XML doc comments on all public members (`GenerateDocumentationFile` is on
  and feeds Swagger). `Apps/.editorconfig` force-enables analyzer rules with
  `EnforceCodeStyleInBuild` — build warnings are the linter. Services use `_camelCase`
  private fields; the host classes (`MyssCommon/Hosting`, `MyssCommon/Auth`) use
  `this.`-qualified fields.
- **Comments explain *why*, and record what was measured.** Several files carry
  observations verified against a running system on a date. Do not delete those; if you
  change the behaviour they describe, update the note.
- **Admin webclient and the shared packages**: see `Apps/MyssAdminWebclient/AGENTS.md`,
  `Apps/MyssFormio/AGENTS.md` and `Apps/MyssWebCommon/AGENTS.md`. The four are one npm
  workspace rooted at `Apps/` with a single `Apps/package-lock.json`; install from `Apps/`.
- **Webclient**: see `Apps/MyssWebclient/AGENTS.md` — frontend architecture
  (pages/widgets/components hierarchy), token rules, BCDS-first components, test and
  runtime-config conventions — and the full docs under `Apps/MyssWebclient/Docs/`.
