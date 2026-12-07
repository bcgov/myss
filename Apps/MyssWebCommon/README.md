# @myss/web-common

The code both webclients need and would otherwise each keep a copy of:

- **MyssWebclient** (the citizen site) and
- **MyssAdminWebclient** (the staff site)

sign in the same way, read the same runtime settings, and show some of the
same API data. This package holds that code once.

## What is in it

| Entry point                   | What it holds                                                                                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@myss/web-common/config`     | `resolveRuntimeConfig`: the API address, OIDC realm and client, Canada Post key and legacy MySelfServe URL (`legacyMyssUrl`), read from `window.APP_CONFIG`, then `VITE_*`, then a default. Each app passes its own default API address and its `import.meta.env`.      |
| `@myss/web-common/auth`       | The access token store and `authHeaders()`, the OIDC settings builder, the SiteMinder sign-out, the 15-minute idle timeout (RULE-IDA-07), the `/auth/me` read and query, and the open-redirect guard for the sign-in callback. |
| `@myss/web-common/api`        | The shapes both APIs answer with: form specs and the 422 error list, the form messages (shape, built-in texts and validation rules), the application status and problem-details refusal, and the eligibility rate table.                                                                       |
| `@myss/web-common/components` | `AuthCallbackPage`, `StatusPill`, `AnnouncementBanner`, `DocumentPreview` (a PDF, PNG or JPEG shown in the page, with zoom and page controls), `DraftApplicationForm`, `MessageText`, `messageShowsPlaceholder`, `SubmissionErrors` and `useClientValidation`; the shared stylesheet is exported as `@myss/web-common/components/ApplicationForm.module.css`.                                                                                                                                                                     |
| `@myss/web-common/testing/pdfFiles` | PDFs built in code for browser tests: with text, without text, damaged, password-protected, too long, very tall, with a script, and with a JPEG 2000 image. |

What differs between the apps is passed in rather than written here: where
sign-out returns to, where the callback lands when there is no return path,
which API `/auth/me` is read from, and each app's `/auth/me` payload type.
Each app keeps a small module that binds these (for example
`src/auth/siteMinderLogout.ts`), so the rest of the app imports from it as
before.

The Form.io components are a separate package, `@myss/formio`
(`Apps/MyssFormio`).

## How it is consumed

As TypeScript source: `package.json` `exports` point at `src/`, and there is no
build step. Each app's Vite build compiles it, and each app's `tsc -b`
type-checks the files it imports. React, react-router, the OIDC libraries,
TanStack Query, the design system, `@formio/react` and `pdfjs-dist` are peer dependencies, so each app's copy
is the one used.

`DocumentPreview` loads pdf.js only when a PDF is opened. pdf.js fetches its
image decoders, fonts, character maps and colour profiles at run time, so an
app that shows PDFs adds `pdfjsAssets()` from `pdfjsAssets.ts` to its Vite
config, which serves them under `/pdfjs/` and copies them into the build.

Inside the package, imports are relative (no `@/` alias), and nothing reads an
app's runtime config or routes.

## Scripts

Run from `Apps/` with `-w @myss/web-common`, or from this directory.

| Script                          | Purpose                               |
| ------------------------------- | ------------------------------------- |
| `npm run build`                 | Type-check (`tsc -b`), tests included |
| `npm run lint`                  | Run ESLint                            |
| `npm run test:unit`             | Unit tests (Vitest, node)             |
| `npm run test:browser`          | Browser tests (Vitest + Playwright)   |
| `npm run test:browser-headless` | Browser tests, headless               |
| `npm run test:coverage`         | All tests, headless, with coverage    |
