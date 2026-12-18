# AGENTS.md — @myss/web-common

Sign-in plumbing, runtime settings, API shapes and small components shared by
MyssWebclient and MyssAdminWebclient. The workspace-wide rules in the repo root
[AGENTS.md](../../AGENTS.md) and the webclient's
[AGENTS.md](../MyssWebclient/AGENTS.md) apply; this file adds what is specific
to the package.

- **Both apps run this code.** A change here changes the citizen site and the
  admin site at once. Run both apps' suites as well as this one.
- **No app imports.** Relative imports only, no `@/` alias, no route paths, and
  no reading of `import.meta.env`. What differs between the apps (return paths,
  the API address, the `/auth/me` payload) is a parameter; each app binds it in
  its own thin module.
- **Only what both apps use.** Code used by one app stays in that app.
- **Keep node-safe entry points light.** `@myss/web-common/config`, `/auth` and
  `/api` are imported by node-environment unit tests in the apps; they must not
  import CSS or components. Components go in `/components` (its stylesheet
  `ApplicationForm.module.css` has its own export).
- **What is here:** `/config` (`resolveRuntimeConfig`, including
  `legacyMyssUrl`), `/auth`, `/api` (form specs and errors, form messages,
  applications, rates), `/components` (`AuthCallbackPage`, `StatusPill`,
  `AnnouncementBanner`, `DocumentPreview`, `DocumentThumbnail`,
  `DraftApplicationForm`,
  `MessageText`, `messageShowsPlaceholder`, `SubmissionErrors`,
  `useClientValidation`) and `/testing/pdfFiles` (PDFs built in code, for
  browser tests). `@formio/react` and `pdfjs-dist` are peer dependencies, like
  React and the OIDC libraries. `pdfjs-dist` is pinned to one exact version in
  every `package.json` that names it, and its updates are taken promptly: it
  parses files that come from the public.
- **`DocumentPreview`** shows a PDF, PNG or JPEG in the page, with zoom and,
  for a PDF, page controls. The type is judged from the file's first bytes
  (`previewKind.ts`), not from its stored content type; any other file, a PNG
  or JPEG whose header gives no size or more than `MAX_IMAGE_PIXELS` pixels,
  and a PDF that is password-protected, damaged or longer than `MAX_PAGES`,
  gets the caller's `alternative` instead. The staff app's review page uses it
  now; the citizen app is planned. An app that shows PDFs adds `pdfjsAssets()`
  (`pdfjsAssets.ts`, imported by path from its `vite.config.ts`), which serves
  pdf.js's decoders, fonts, character maps and colour profiles under
  `/pdfjs/`. With `pageThumbnails`, a PDF of more than one page also gets a
  strip of page thumbnails (`PageThumbnails.tsx`): one tab stop moved by the
  arrow keys, Home and End, the current page marked by `aria-current` and a
  thick border, drawn only near the strip's view, and moved above the pages
  when the preview is under 480px wide. A thumbnail that fails stays blank and
  does not fail the preview. The preview fills its container's height.
- **`DocumentThumbnail`** is a small, `aria-hidden` picture of a document (a
  PDF's first page, or the image) for a caller's labelled button. It loads
  once, when near the view, with the same type and size checks as the
  preview, and shows "No preview" for anything else. A PDF's workers are
  closed as soon as its first page is drawn. Thumbnails are drawn by
  `PageCanvas.tsx` (no text layer), within the canvas limits in
  `canvasSize.ts` that `PdfPage` also uses.
- **Its pdf.js settings are security controls; do not relax them.** A
  document is opened from its bytes, never from an address
  (`pdfOptions.ts`); XFA forms are off; images are bounded by
  `MAX_IMAGE_PIXELS`; each document gets its own reading and drawing workers,
  ended when the preview closes (`pdfWorker.ts`); and a page is drawn only in
  pdf.js's renderer worker, never in the page, even when that worker is
  unavailable (`PdfPage.tsx`). There is no annotation layer, so a PDF's links
  and form fields do nothing, and `pdfjsAssets()` leaves out the QuickJS
  engine that runs PDF scripts.
- **So is the image size check.** The page decodes a PNG or JPEG itself, so
  it is shown only when its header gives at most `MAX_IMAGE_PIXELS` pixels
  (`imageSize.ts`). The JPEG walk moves past only the segments a decoder also
  moves past by exactly their stated length, and stops at any other marker,
  so that the two never read different frame headers.
- Tests: `test:unit`, `test:browser(-headless)`, and `test:coverage`.
- **Public surface is the `exports` in `package.json`** (each points at an
  `index.ts` barrel, or `config.ts`). Add an export there before an app imports
  it.
- `npm run build` (`tsc -b`) is the full type-check; vitest does not check
  types.
