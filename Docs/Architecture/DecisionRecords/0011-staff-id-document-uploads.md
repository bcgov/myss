# ADR-0011 — Staff ID document uploads: a shared upload pipeline, the first audit table, and attachment status

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** MySS development team
- **Related:** AO story (Applicant Override ID documents); handbook Part 4.6 (attachments), Part 4.7 (audit), Part 9 (US-WKR roles); ADR-0001, ADR-0002, ADR-0010

## Context

An Applicant Override (AO) worker uploads scanned primary and secondary ID for an
applicant with no BCeID who cannot upload their own, on a worker override
application in the staff API (MyssAdminApi). The story requires three things the code
did not have:

1. **"Same rules as citizen uploads … no separate logic."** The upload pipeline
   (size and type rules, magic-byte check, quarantined row, ClamAV scan, object
   store, release) lived in MyssApi, which MyssAdminApi does not reference.
2. **Audit records** for each upload, replacement and download. Handbook Part 4.7 calls for
   a two-target audit (Postgres and ICM `POST /audit`), audit-write-or-abort and an
   `AuditMiddleware`. None of it existed; the only trace was a log line.
3. **A replaced file is superseded, not deleted.** ADR-0001 makes user-driven processes
   event-sourced with no mutable status column, but `attachments.attachments` already
   has one (`Quarantined`, `Released`, `Rejected`).

## Options considered

Pipeline:

1. **Move the pipeline into `Apps/MyssCommon`** and run it from both APIs. One
   implementation; the staff API needs the same `Attachments` and `ClamAv` settings.
2. **The staff API calls MyssApi over HTTP.** No code moves, but it adds a
   service-to-service hop and a trust boundary (a staff token or a service account
   acting for an applicant) that MyssApi does not have.
3. **Copy the pipeline.** Rejected: two copies of a security control drift.

Audit:

1. **The Postgres half now**: a `platform.audit` table written before the action
   (audit-or-abort); the ICM forward and the middleware later.
2. **All of Part 4.7 now.** Much larger than the story.
3. **Structured logs only.** Does not meet the acceptance criterion.

Superseded files:

1. **A `Superseded` attachment status** with `superseded_by_id`, treating attachments
   as a platform capability, not a user process.
2. **Events on the application's stream** (ID attached, ID replaced), with the current
   slot folded from them.

## Decision

- **Pipeline:** option 1. `Myss.Common.Attachments` holds `IAttachmentPipeline`,
  `ClamAvScanProvider`, the configs and the result types; `AddAttachmentPipeline` registers them
  in both APIs. The owner is now an input (the caller for a citizen, the applicant for a
  worker's upload). A `BeforeRelease` hook runs the caller's last step. On Postgres it runs in
  the transaction that releases the file. If the hook or the release fails, everything rolls
  back, the stored copy is deleted and the row stays quarantined. MyssApi's `AttachmentsService`
  delegates to it.
- **Audit:** option 1. `platform.audit` (`AuditRecord`, `IAuditLog` in `Myss.Data.Platform`).
  An ID document upload or replacement writes its record in `BeforeRelease`, inside the release
  transaction: the attachments context's connection is joined, since both schemas share one
  database. The record therefore commits only with the release, and a failed write means no
  release. A download writes its record once the file is found and before it is served.
  A partial unique index (`ux_attachments_current_id_document`) allows only one released file
  per application, person and slot. The old file is superseded in its own statement before the
  new one is released, and a racing second upload is refused with 409.
- **Status:** option 1, **a deliberate exception to ADR-0001**. An attachment's lifecycle
  (scan verdict, release, replacement) is platform state about a file, not a user-driven
  process with business rules over it. It already had a status column, and a
  replacement needs no history beyond the superseded row it keeps. Who did what is in the
  audit table.
- **Roles:** `APPLICANT_OVERRIDE` (upload and download) and `REVIEWER` (download), each
  held with `WORKER`. `RoleCalculator` strips both from citizen sign-ins, like `WORKER`.
  ID documents are listed to every worker on the review screen, but downloading one there
  takes one of the two roles. *Amended 2026-12-11:* `ADMIN` may also upload and download
  (see Amendments below).

## Consequences

- MyssAdminApi now writes to the attachments schema and the object store, and talks to
  clamd. Deployed, it needs `ClamAv__Host` and object-store credentials that can write,
  not only read.
- The two APIs must keep `Attachments:MaxSizeBytes` and `AllowedContentTypes` equal.
- `APPLICANT_OVERRIDE` and `REVIEWER` must be created and assigned in CSS (Keycloak) before
  anyone can use the feature. The names are still to be confirmed with IDIM (see `MyssRoles`).
  Since the amendment below, a user with `ADMIN` can use it without either role.
- `platform.audit` is the table Part 4.7's ICM forward and `AuditMiddleware` will build on.
  Its retention is not yet set.
- The ID type lists (`IdDocumentTypes`) are a starting set to confirm with the business area.
- Still open: what happens to rejected or long-quarantined files (the "files that fail
  scanning" follow-up story).

## Amendments

- **2026-12-11 — `ADMIN` may upload and download ID documents.** The team decided that the
  `ADMIN` role has access to every function of the admin site for now, ID documents
  included. `IdDocumentRoles.Upload` is `APPLICANT_OVERRIDE` or `ADMIN`, and
  `IdDocumentRoles.Read` is `APPLICANT_OVERRIDE`, `REVIEWER` or `ADMIN`. The upload policy is
  renamed `IdDocumentUploaderWithIdir` to match. Every upload and download is still audited
  under the caller's IDIR.
