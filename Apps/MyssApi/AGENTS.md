# AGENTS.md — MyssApi

Guidance for AI agents working in this app. The workspace-wide rules in the
repo root [AGENTS.md](../../AGENTS.md) apply in full (secrets policy, ADRs,
C# conventions, commands); this file adds what is specific to MyssApi.

## Layering

`Controllers → Services (I*Service) → Providers (I*Provider) → Data (EF DbContexts)`.
Providers are the boundary to anything external (Strapi, ClamAV, S3, ICM, BC Gov Notify for email); services
hold the rules; everything is registered by interface in `Startup.ConfigureServices` so
tests substitute fakes (`MyssApi.Tests/TestDoubles/`) rather than mocking HTTP.

`Program.cs` is a thin shim over `ProgramConfiguration` +
`Startup`/`StartupConfiguration` (the old-style two-class host, not minimal APIs).
Those two, with the auth, Swagger and observability code, live in `Apps/MyssCommon`
(namespace `Myss.Common`), shared with MyssAdminApi. Configuration precedence: `appsettings.json` →
`appsettings.{Environment}.json` → `appsettings.local.json` (gitignored) →
environment variables **prefixed `Myss_`** (`Myss_Strapi__ApiToken`,
`Myss_ObjectStorage__Bucket`, …).

Endpoints are versioned: `[Route("v{version:apiVersion}/...")]`, responses wrapped in
`BaseResponseModel<T>`.

**Fail-closed startup is deliberate.** `ObjectStorage` missing → the app refuses to
start. `Strapi:ApiToken` is not defaulted. `AllowOrigins` must list the webclient's
origins; `*` stops the app. Preserve that shape rather than adding
permissive fallbacks.

## Feature areas

- **Account / registration** — `AccountController`, `AccountService`,
  `UserProfileService` (`RegistrationEmailPurge` clears stale registration emails).
- **PIN reset** — `PinResetController`, `PinResetService`, `PinHasher`.
- **Email verification** — `EmailVerificationController`, `EmailVerificationService`;
  emailed links (`EmailedLinkToken`) go out through BC Gov Notify (`NotifyEmailProvider`).
- **Bus pass (citizen)** — `BusPassController`, `BusPassSubmissionService`: stores the
  submission, dispatches it to ICM through IcmApi.Host and records each attempt in the
  dispatch table (`BusPassDispatchEvent`, MyssData). The worker side is in MyssAdminApi.
- **Eligibility estimator** — `EligibilityEstimatorController`; rates read from Strapi
  (`StrapiEligibilityRateProvider`, cached five minutes).
- **Form messages** — `FormMessagesController` serves per-form messages from Strapi
  (`StrapiFormMessageProvider`); edited in MyssAdminApi.
- **Intake (citizen)** — `IntakeService`: a citizen's application is created with the
  `client` channel. Read, save and submit take the form version pinned on the row and
  resolve it for the row's channel (`PinnedSpecAsync`, `ChannelSpec.Resolve`) before they
  return it or check answers with `FormSpecValidator.Validate`. A new caller of `Validate`
  on a stored application must resolve first: the base form still has the fields a channel
  hides and the requirements it lifts. Applications are found by owner, not by channel;
  a worker override row's owner is a `worker-override:` subject, which no sign-in has.
- **Demo** — `DemoController`/`DemoService`, behind `TechDemos`.

Forms, intake and attachments are covered below and in the root AGENTS.md.

## Auth

Option 1 (current): the API is a stateless resource server validating Keycloak bearer
tokens; the SPA does Auth Code + PKCE. `StartupConfiguration.ConfigureAuthentication`
is the documented swap point to Option 2 (BFF cookie + OIDC) — the lines marked SHARED
move across verbatim and nothing outside that method changes. Keep it that way.

`KeycloakClaims` (MyssCommon) flattens Keycloak's nested `realm_access`/`resource_access`
roles so `Configuration/AuthorizationPolicies` (`Client`, `Worker`, `Admin`) works
identically under either option. The worker endpoints (application review, stored
submissions, the bus pass PDF) and their `WorkerWithIdir` policy moved to MyssAdminApi;
both APIs run the same `KeycloakClaims` and `RoleCalculator` from MyssCommon, so a role
means the same in both.

`MockAuthGate` (MyssCommon) is a three-lock, fail-closed dev sign-in
(`AllowMockAuth` + `MockAuth` + a non-production `EnvironmentName`, all explicit).
A production-named environment with either flag set throws at startup. Enable it via
`appsettings.local.json` (see `appsettings.local.sample.json`); pick a persona with
`MockAuthPersona` or the `X-Mock-Persona` header.

## Attachments

`validate → insert quarantined row → ClamAV INSTREAM scan → object store → release`.
The pipeline itself (`IAttachmentPipeline`, `ClamAvScanProvider`, `AttachmentsConfig`,
`ClamAvConfig`, the result and keyword types) is in `Apps/MyssCommon/Attachments`, shared
with MyssAdminApi's ID document uploads (ADR-0011); `AttachmentsService` here runs it with
the caller as owner and keeps the citizen's list and remove. The row is written before the scan on purpose, so a crash leaves a findable quarantined
row instead of an orphaned object; a flagged file keeps its row as an audit record and
its content never reaches the store. `Attachments:MaxSizeBytes` must stay at or below
clamd's `StreamMaxLength`.

Supporting documents on an application go through the same pipeline at
`v1/intake/applications/{id}/attachments` (`ApplicationAttachmentsController`: `GET` lists,
`POST` adds, `DELETE {attachmentId}` removes). The row's `submission_id` is the
application id. `POST` takes an optional `questionKey`, the document upload question the
file answers (400 `DOC.UPLOAD.UNKNOWN_QUESTION` when the form has no such question; see the
root AGENTS.md). Only the application's owner reaches these routes (anyone else gets a
404); adding or removing needs the application to be a draft or returned for more
information (`IIntakeService.CheckAttachmentAccessAsync`, otherwise 409
`INTAKE.APPLICATION.NOT_EDITABLE`). Both the `Attachments` flag and `Intake` or
`ServiceRequests` must be on. A removed file's object is deleted and its row dropped.
A file is linked to the application only when it is released, after a last check that the
application still takes files (if it was submitted meanwhile, the stored copy is removed
and the upload refused with 409). Submit records the ids of the files present in the
Submitted or Resubmitted event (`attachmentIds`), and workers see only those, through
MyssAdminApi.

Bus Pass V2's supporting documents (`BusPassV2DocumentStore`, MYSS-390) also use the
pipeline, with two differences: the route is anonymous, so each request's files get a
generated owner, and DOC and DOCX are allowed through `AttachmentUploadRequest.AllowedContentTypes`
rather than the configured list. The files are stored before the submission and linked to
it after, all or none; a refused request removes them.

`Attachment` and `AttachmentsDbContext` are in `Apps/MyssData/Attachments`, and the
object store client (`IFileStorageProvider`, `S3FileStorageProvider`,
`ObjectStorageConfig`) is in `Apps/MyssCommon/Storage`, because MyssAdminApi reads both.

## Registration

Registration is the generic `POST /v1/forms/registration/submissions`, with checks of
its own in `FormsService`. The PIN and the account-creation data (who the account is
for, the helper's authorization, the representative and the attachment IDs of the
documents) travel beside the answers, not in them, so neither is stored in
`form_submissions`. `AccountCreationRules` checks the account-creation data, and
`AccountCreationService` checks that each document is the caller's, released and not
linked yet, then records it all when the registration creates the profile, in the same
save. A registration that creates a profile without that data is refused. With
`EmailVerification` on, the address must be proven by its emailed link first.

## Feature flags

Citizen features are switched on per environment under `FeatureManagement`
(`Configuration/FeatureFlags.cs`, twelve flags: `HomePage`, `PinReset`,
`EmailVerification`, `EligibilityEstimator`, `BusPass`, `Notifications`, `Messages`,
`ServiceRequests`, `AccountInfo`, `Intake`, `Attachments`, `TechDemos`). **A flag that is not set is off**, so a new feature
stays hidden until an environment turns it on with `Myss_FeatureManagement__<Flag>=true`
(locally, in `appsettings.local.json`). Endpoints are gated with `[FeatureGate]`: when
off the action never runs, usually a 404 (sign-in and rate limiting still run first, so
it can be a 401 or 429). `GET /v1/features` tells the webclient which are on. The test
suite switches every flag on (`TestSupport/AllFeaturesOn.cs`).

**Adding or removing a flag touches both lists, in the same change:**
`FeatureFlags.All` (plus its constant) here, and
`FEATURE_NAMES` in `MyssWebclient/src/api/features.ts`. Nothing checks that they match:
a flag missing from the webclient list is ignored by the browser, and one missing here
is never served. The admin apps have no feature flags.

## EF migrations

Four DbContexts, one per schema, all required, applied manually (see the root
AGENTS.md for the stack-bootstrap commands). Each has its own history table in its
schema and its own migrations folder.

All four contexts, their entities, the event store and the intake fold are defined in
`Apps/MyssData`, which MyssAdminApi shares. Their migrations stay in this project: this API
is the only service that changes the schema. EF looks for migrations in the context's
own assembly by default, so every place this API builds one of those contexts points it
here through `Configuration/MyssMigrations` (Startup, `MigrationRunner`, the Postgres
tests); `Configuration/MyssMigrationsTests` fails if one does not. A model change in
MyssData needs its migration added here, in the same PR. Adding a migration:

```bash
cd Apps/MyssApi
dotnet tool restore    # dotnet-ef, pinned in .config/dotnet-tools.json
dotnet ef migrations add <Name> --context FormsDbContext
dotnet ef migrations add <Name> --context AttachmentsDbContext --output-dir Migrations/Attachments
dotnet ef migrations add <Name> --context PlatformDbContext --output-dir Migrations/Platform
dotnet ef migrations add <Name> --context IntakeDbContext --output-dir Migrations/Intake
```

The EF model is the source of truth for schema (ADR-0003); migrations are reviewed in
the same PR as the model change.

**Migrate mode.** `MyssApi --migrate`, or the env var `Myss_MigrateAndExit=true`
(`Configuration/MigrationRunner`), applies every
pending migration of every context in schema order and exits 0, or 1 at the first
failure. It builds a host without `Startup`, so it needs only the connection strings,
not the object-storage and ICM settings the API fails closed without. The deployment
pipeline runs it as a Kubernetes Job from the promoted image, between the retag and
the rollout restart (gitops `t-migrate-db`, ADR-0009). Migrations stay additive; a
destructive change is two releases (expand, then contract).
