# Tasks: Worker assessment tool

**Spec:** [spec.md](spec.md)
**Plan:** [plan.md](plan.md)

## Server

- [x] **T1: List the questions an applicant saw, grouped into sections, with display text**
  - Covers: R4, R5, R7
  - Depends on: none
  - Check: `dotnet test Apps/MyssFormSpec.Tests`
  - Result: Passed. 340 tests.
- [x] **T2: Record marks, keep every submission, and carry marks over on resubmission**
  - Covers: R6, R8, R9, R14
  - Depends on: T1
  - Check: projection tests in `dotnet test Apps/MyssApi.Tests`
  - Result: Passed. 779 tests, 4 skipped because they need a real Postgres.
- [x] **T3: Workspace and marks endpoints**
  - Covers: R1 to R9, R14
  - Depends on: T1, T2
  - Check: `dotnet test Apps/MyssAdminApi.Tests`
  - Result: Passed. 556 tests, 2 skipped because they need a real Postgres.

## Shared document viewer

- [x] **T4: Page thumbnails in the preview, and a thumbnail of a whole document**
  - Covers: R11, R12
  - Depends on: none
  - Check: unit and browser tests in `Apps/MyssWebCommon`
  - Result: Passed. 273 unit and browser tests.

## Staff app

- [x] **T5: API client, route and queue link**
  - Covers: R1
  - Depends on: the contract in plan.md
  - Check: browser tests in `Apps/MyssAdminWebclient`
  - Result: Passed. 492 unit and browser tests in the staff app, shared by T5 to T8.
- [x] **T6: Navigator, Overview and Latest Updates**
  - Covers: R1 to R4, R7, R14
  - Depends on: T5
  - Check: browser tests in `Apps/MyssAdminWebclient`
  - Result: Passed, as T5.
- [x] **T7: Section content and marking**
  - Covers: R5 to R8
  - Depends on: T5
  - Check: browser tests in `Apps/MyssAdminWebclient`
  - Result: Passed, as T5.
- [x] **T8: Notes, Attached files, preview and resizable panes**
  - Covers: R10 to R13
  - Depends on: T4, T5
  - Check: browser tests in `Apps/MyssAdminWebclient`
  - Result: Passed, as T5.

## Finish

- [x] **T9: Review the whole change against the spec, then fix what it finds**
  - Covers: all
  - Depends on: T1 to T8
  - Check: every requirement has a passing test; all suites, lint and builds pass
  - Result: Two independent reviews found no blocking defects. Every finding was fixed except tolerance of a malformed mark event, which matches how notes already behave. All suites, lint and builds pass.
- [x] **T10: Look at the running page at desktop and narrow widths**
  - Covers: Limits, R13
  - Depends on: T9
  - Check: screenshots
  - Result: Looked at 1440px and 390px with made-up data and a stubbed API. No sideways scrolling or console errors. The PDF page flickers briefly when the divider is dragged.

## Still to check

- [ ] **T11: Try it on the real `income-assistance-poc` form, with the real services running**
  - Covers: R4, R5, and all of it end to end
  - Depends on: the form's JSON export, and the name of its eligibility category property
  - Check: set `Review:EligibilityCategoryProperty`, submit an application, mark it, return it, resubmit it
  - Result:

## Before calling it done

- [x] Every requirement in spec.md is covered by a task above
- [ ] Every check in plan.md has been run and passed
- [x] spec.md describes what was actually built
- [x] Nothing outside the spec's scope was added
- [ ] spec.md status is set to Built
