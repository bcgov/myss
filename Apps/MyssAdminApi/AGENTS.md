# AGENTS.md — MyssAdminApi

Guidance for AI agents working in this app. The workspace-wide rules in the
repo root [AGENTS.md](../../AGENTS.md) apply in full; this file adds what is
specific to the admin API.

## What it is

The API behind the admin webclient, in two parts:

- **Content** (`AdminWithIdir`: the ADMIN role and an IDIR identity): the form
  editor (list forms, open and save a draft, publish), the eligibility rates
  editor (read the published table, save a new one) and the form message
  editor (`v1/form-messages` lists the messages `FormMessageDefinitions` in MyssCommon
  defines; `v1/forms/{id}/messages/{key}` reads one message's live texts and history and
  saves a new version, each save adding an entry that records who made it). Strapi only.
- **Worker side** (`WorkerWithIdir`: the WORKER or ADMIN role and an IDIR identity):
  application review (`v1/intake/review/applications...`, including the applicant's
  supporting documents: `GET .../{id}/attachments` lists them and
  `GET .../{id}/attachments/{attachmentId}/content` downloads one, only for a submitted
  application in the review queue, and only the files the latest submit recorded in its
  event; `GET .../{id}/document-requirements` lists each document upload question of the
  application's own form version and whether a file was submitted for it, with the
  general uploader last, MYSS-367; the queue takes the income assistance application, the citizen's Application for
  Assistance and the worker override AFA; list and file carry the applicant's name from
  their profile; a decision may carry a `comment`, saved as a note in the same append), worker override
  (`v1/intake/worker-override/applications...`, MYSS-321: a worker submits the
  Application for Assistance for a client who cannot submit their own; new drafts
  start on the citizen's `application-for-assistance` resolved for the worker override
  channel (MYSS-345), earlier ones stay on `worker-override-afa`;
  the start takes the client's details and `PUT .../{id}/client` corrects them (MYSS-392);
  the submit makes the client a worker override account through
  `IWorkerOverrideAccountService` and puts the application in the review queue;
  `GET .../drafts` lists every worker's unsubmitted drafts with who started them,
  MYSS-322; `.../{id}/id-documents`: an Applicant Override worker or an administrator uploads the applicant's
  and partner's scanned primary and secondary ID, draft or submitted, see "ID documents" below),
  Support View client search (`GET v1/support/clients`, MYSS-275: first name, last
  name and BCeID user name match on any part, the SIN only in full; results show the
  SIN's last three digits only, at most 50),
  stored submissions (`GET v1/forms/{id}/submissions`, `GET v1/forms/submissions/{id}`)
  and the bus pass PDF (`GET v1/bus-pass/submissions/{id}/pdf`, rendered by CDOGS).

**Assessment workspace** (`AssessmentController` / `AssessmentService`, same policy and
route prefix as review). `GET .../{id}/workspace?submission=n` returns one submission (the
latest by default) worked out in full: the questions its answers showed
(`ReviewQuestions` in MyssFormSpec, on the pinned form resolved for the row's channel),
grouped into sections by the eligibility category in each component's
`properties.<Review:EligibilityCategoryProperty>` (default `eligibilityCategory`; "Other"
for untagged questions, one "Application" section when none is tagged), answers as display
text, marks and section statuses, contact, notes and Latest Updates. `POST .../{id}/marks`
(`{ key, mark, submission }`) appends an `AnswerMarked` event: assignee only, while Under
Review, on the latest submission (409 `INTAKE.REVIEW.SUBMISSION_SUPERSEDED` otherwise);
no stream version is sent, so a lost race is reloaded, re-checked and retried. The fold
keeps every submission with its marks and carries a mark onto a resubmission only when its
answer is unchanged (`ApplicationProjection.MarkCarriesOver`). Keys, marks and answers are
never logged.

`GET v1/auth/me` returns the caller with their effective roles, for the webclient to
choose which screens to show. Every route is the one MyssApi served before the split.

**Request channel.** `WorkerOverrideService` creates its rows with the `worker-override`
channel and finds and lists them by that channel, not by form ID, so a worker never reaches
a citizen's application on the same form. It resolves the pinned form for the row's channel
(`PinnedSpecAsync`, `ChannelSpec.Resolve`) before it returns it or checks answers with
`FormSpecValidator.Validate`, and resolves the start response too, which the staff app
keeps as the draft's form. `ReviewService` resolves the form it returns with an
application in the same way. A new caller of `Validate` on a stored application must
resolve first.

**Client details (MYSS-392).** The worker enters the client's first and last name, email,
phone, date of birth and SIN (optional) before the form, as a citizen gives theirs at
registration, so the Application for Assistance needs no worker-only questions. The start
(`POST`, body optional only for a staff app older than MYSS-392) and `PUT .../{id}/client`
check them in full (`CheckClient`) and keep a complete, valid set on the row
(`ApplicationAnswers.ClientDetails`, jsonb, normalized); a client save moves the row
version on like an answers save. The submit makes the account from them (`ClientFor`).
A row without them, started before MYSS-392, falls back to the answers: `ReadClient` reads
`firstName`, `lastName`, `email`, `phone` and `dateOfBirth`, all required, and `sin`,
which may be left out. Either way a missing SIN leaves the account's SIN
(`MyssUserProfile.Sin`) null. The draft list names the client from the details when the
row has them.

## ID documents

`IdDocumentsController` / `IdDocumentsService` (ADR-0011). `GET .../{id}/id-documents` returns the
panel (the current file per person and slot, the ID type lists in `IdDocumentTypes`, `canUpload`);
`POST` (multipart: `person`, `slot`, `idType`, `file`) uploads; `GET .../{attachmentId}/content`
downloads. Upload takes `IdDocumentUploaderWithIdir` (APPLICANT_OVERRIDE or ADMIN); read and download take
`IdDocumentReaderWithIdir` (APPLICANT_OVERRIDE, REVIEWER or ADMIN). Uploads run the shared pipeline in
`Apps/MyssCommon/Attachments` (the same rules and ClamAV scan as a citizen's) with the
application's owner (the client's worker override subject) as owner and the worker's IDIR in
`uploaded_by_idir`. The release runs in one Postgres transaction (the pipeline's `BeforeRelease` hook) that
writes the `platform.audit` record (`IAuditLog`, joined to the transaction), marks the slot's
old file `Superseded` (`superseded_by_id`), then releases the new one; nothing is deleted. If
any step fails, all of it rolls back, the stored copy is removed and the row stays quarantined.
The partial unique index `ux_attachments_current_id_document` allows one released file per
application, person and slot, so of two uploads racing into one slot the second gets 409
`DOC.ID.SLOT_CONFLICT`. A download is audited once the file is found and before it is served.
Uploads are open while the application is a draft, submitted, under review, returned,
resubmitted or escalated; withdrawn and decided ones refuse them (409). `IdDocumentsPostgresTests`
(run with `MYSS_TEST_POSTGRES`) cover the race, the replacement and the rolled-back audit
record against a real database. The review screen lists
the current ID documents with the applicant's own files, whatever the submit recorded. Each
one carries `idPerson`, `idSlot`, `idTypeLabel` and `canDownload`. Downloading one there
takes the same roles (403 otherwise) and is audited the same way.

## Database

The worker side reads and appends through the shared data model in `Apps/MyssData`
(forms, platform, intake and attachments contexts, the event store, the intake fold), on the same
database and with the same connection-string keys as MyssApi (`ConnectionStrings:FormsDb`,
optional `PlatformDb` and `IntakeDb` falling back to it). **This API never migrates**:
no `Database.Migrate`, no `EnsureCreated`, no EF Design package. MyssApi owns the
migrations and its `--migrate` Job runs before either API restarts; a model change in
MyssData lands with its migration in MyssApi.

## Shared code

- `MyssFormSpec` (project reference) holds `FormSpecValidator` and the models it
  uses. The admin save and the citizen submit must run the same rules, so this
  code is shared, never copied.
- `MyssData` (project reference) holds the EF model both APIs use. Shared, never
  copied: two copies of a model over one schema would drift.
- `MyssCommon` (project reference) holds what both APIs must do the same way: the host
  setup (`StartupConfiguration`, `ProgramConfiguration`, logging, tracing, Swagger,
  CORS), `KeycloakClaims`, `RoleCalculator` (what stops a citizen-IDP token from
  keeping WORKER or ADMIN), mock auth (the same personas; this API defaults to
  `admin`), `CurrentUser`, the Strapi readers (`StrapiFormSpecProvider`,
  `EligibilityRateTableReader`, `FormMessageReader`), the rate table
  (`EligibilityRateColumns`, `FddRateData`) and `BusPassAnswers`. A change there changes both APIs. If you change
  the rate table shape, change MyssContent's schema with it.
- What differs stays here: the authorization policies, `/auth/me` (no registration
  fields), and `StrapiEligibilityRateProvider`, which reads through the shared reader
  but is not cached and returns a 502 instead of falling back.
- `MyssAdminApi.Tests` references MyssApi too (alias `citizen`), only for
  `TestSupport/CitizenAndStaffTestHost`: the review tests follow one file from a
  citizen's submit in MyssApi to a worker's decision here, over one in-memory copy of
  the shared schemas.

## Configuration

Same layering and `Myss_` env var prefix as MyssApi (the same `ProgramConfiguration`).
The only Strapi token this API holds is `Strapi:AdminApiToken` (write-scoped); MyssApi
keeps the read-only `Strapi:ApiToken`. The shared readers read with it too (it has find
and findOne): `Startup` registers `StrapiReadOptions` with this setting. On Form Message
the token has `find`, `findOne` and `create` only, never `update` or `delete`, so the
form message history cannot be rewritten through this API.
The supporting-document download reads the object store MyssApi uploads to, with the
same `ObjectStorage:ServiceUrl`, `Bucket`, `AccessKey` and `SecretKey` keys; ID document
uploads write to it, so the credentials must allow writes. Those uploads also need
`ClamAv:Host`/`Port` (deployed: `ClamAv__Host=clamav`) and the same `Attachments` rules as MyssApi.
Without them the API still starts and only a download fails, naming the missing settings,
the same way the CDOGS settings are checked at the first render.
`AllowOrigins` lists the admin webclient's origins (`*` is refused). The bus pass PDF needs `Cdogs:BaseUrl`, `Cdogs:TokenEndpoint`,
`Cdogs:ClientId` and `Cdogs:ClientSecret` (checked at the first render, not at startup,
as in MyssApi before the move). Copy `appsettings.local.sample.json` to
`appsettings.local.json` for local dev; it listens on http://localhost:5010.

MyssApi caches the rate table it serves citizens for five minutes and cannot be
told about a save here, so a saved table reaches citizens within that window.
