# AGENTS.md — MyssAdminWebclient

Guidance for AI agents working in the admin app. The workspace-wide rules in
the repo root [AGENTS.md](../../AGENTS.md) and the conventions in the citizen
webclient's [AGENTS.md](../MyssWebclient/AGENTS.md) (dependency rule, tokens,
BCDS first, accessibility, test naming, runtime config) apply in full; this file
adds what is specific to the admin app.

- **IDIR only.** Every route but `/auth/callback` and `/signed-out` sits behind
  `RequireIdir`. Logout must land on `/signed-out` (unguarded), and
  `RequireIdir` starts no sign-in while `isLogoutInProgress()`; together they
  keep a logout from silently signing the user back in.
  The session comes from the id token alone (`auth/useSession.ts`). Roles are
  asked for only where they matter: `auth/useRoles.ts` reads MyssAdminApi's
  `/auth/me`, `RequireWorker` (inside `RequireIdir`) gates the review pages on
  WORKER or ADMIN, and `RequireAdmin` gates form management on ADMIN.
  Authorization is the API's job (`AdminWithIdir`, `WorkerWithIdir`); the
  app's checks only decide what to show.
- **One API.** Every call goes to MyssAdminApi (`API_URL`) with
  `authHeaders()`. Do not call the citizen MyssApi from here.
- **Form.io comes from `@myss/formio`** (`Apps/MyssFormio`), the same code the
  citizen app renders with. Change components there, not here.
- **Shared with the citizen app through `@myss/web-common`** (`Apps/MyssWebCommon`):
  the access token, OIDC settings, SiteMinder sign-out, idle timeout, `/auth/me`
  query, sign-in callback page, runtime settings (`constants.ts`), `StatusPill`,
  `AnnouncementBanner`, `DocumentPreview`, and the API shapes both APIs answer
  with (form specs and the 422 error list, the application status and refusal,
  the rate table). `ReadOnlySpecForm` comes from `@myss/formio`. The files in
  `auth/` that remain bind the shared code to this app (IDIR hint,
  `/signed-out`, MyssAdminApi); change the shared behaviour in the package, not
  here.
- **Document preview.** Each supporting document on the review page opens in
  `widgets/review/DocumentPreviewDialog.tsx`, which wraps `DocumentPreview`
  and fetches the file through the API with the worker's token; Download is
  offered when the file cannot be shown. `vite.config.ts` adds `pdfjsAssets()`
  from the package, which serves pdf.js's run-time files under `/pdfjs/`.
  `pdfjs-dist` is pinned here to the same exact version as the package's peer
  dependency; update both together.
- **Content-Security-Policy.** The container sends one with every response:
  `entrypoint.sh` writes it at start, allowing the API and sign-in origins
  from `MYSS_API_URL` and `OIDC_AUTHORITY`, and `nginx.conf` includes it (a
  `location` that adds a header of its own must include it again). Anything
  the browser loads from somewhere new (another host, another Form.io CDN
  folder, a script, stylesheet, font, image or API) must be added to the
  policy in `entrypoint.sh`, or the browser blocks it and says so only in the
  console. Vite's dev server sends no policy, so after a `@formio/js` update
  or a new builder component, run the container and use the form editor, the
  review page and a preview, watching the console for `Refused to` errors.
  `CSP_REPORT_ONLY=true` sends the policy as
  `Content-Security-Policy-Report-Only`, which reports violations and blocks
  nothing; it is for surveying a change, not for a deployment.
- **`npm run build` is the only full type-check** (`tsc -b`); run it before
  considering a change done.
- Install from `Apps/` (npm workspace root, one lockfile).

## Layout of `src/`

`pages/` (the landing page, form management, the editor, the from-JSON page
(`FormFromJsonPage`), the form messages list and editor (`FormMessagesPage`,
`FormMessagePage`), the rates panel, the application review queue and review
page, worker override's start page, unsubmitted drafts list and application
page, the assessment workspace (`ApplicationAssessmentPage`, the queue's way
into a case; it alone lifts `main`'s 1100px limit), Support View client
search) · `hooks/` (`useForms`, `useEstimatorRates`, `useFormMessages`,
`useReview`, `useAssessment`, `useWorkerOverride`, `useIdDocuments`,
`useClientSearch`) · `api/`
(raw fetches to MyssAdminApi; no generated client) · `auth/` · `lib/` (rate
column metadata, `bcTime`, `formSpecId`, `formVersions`, `idDocuments`: the ID document
labels, refusal wording and blob save; `reviewDocuments`: a document's name and
category; `reviewHistory`: history wording) · `components/`
(`ErrorSummary`, `Downloading`) · `routes/` (`paths.ts`, every URL) · `widgets/admin/` (the
form JSON dialog) · `widgets/formio/` (the form preview) ·
`widgets/review/` (queue, application, history, notes, documents and their
preview dialog) ·
`widgets/assessment/` (the assessment workspace: navigator, Overview and
Latest Updates, sections with their mark buttons, earlier submissions, Notes
and Attached files in the top pane, the preview and the resizable divider;
spec in `Docs/Specs/worker-assessment-tool/`. Writes on one case share a
mutation scope, so they run one at a time) ·
`widgets/workerOverride/` (the worker override form, drafts list and the ID documents
panel, shown to the APPLICANT_OVERRIDE, REVIEWER and ADMIN roles; `useRoles().canReadIdDocuments`) ·
`widgets/support/` (the client search) ·
`constants.ts` (runtime config).
