# Worker assessment tool

**Status:** Approved
**Owner:** Manuel Rodriguez
**Approved by:** Manuel Rodriguez, 2026-12-17

## Problem

A worker reviewing an application sees the answers, notes, history and documents in one long page. A document's preview opens over the answers, so the two cannot be read side by side, and there is no way to record which answers have been checked or what is missing.

## Outcome

A worker can review a whole submission in one workspace: read each section beside its documents, and mark every answer. Another worker opening the same case can see what has been checked and what has not.

## Scope

**Included**

- Opening a case from the queue into the workspace
- Overview, and navigation between sections, which group the questions by eligibility category
- Marking each answer, including the documents the form asked for
- Reading and adding notes
- Looking back at earlier submissions of the same application and how they were marked
- Browsing and previewing the documents already on the case

**Not included**

- Decisions on the case. The existing decision actions stay on the current review page, which the workspace links to.
- Adding, categorising or managing documents
- An issue or note attached to a single answer (expected later)
- Filtering the document list by section, or changing the open document when the section changes
- The "Document submission status" table, which stays on the current review page. R5 shows the same information in the sections.
- Priority tags, note categories and the "Manage" and "Record log" buttons shown in the mockups

The mockups are a reference only. Where they differ from this spec, the spec applies.

**Eligibility category:** a label on each question of the form that says which part of the review it belongs to. It is set when the form is authored, not by the worker. The grouping differs from the pages the applicant saw.

## Behaviour

### R1: Open a case

Selecting a case in the queue must open the workspace on its Overview.

- **Given** a case in the queue, **when** a worker selects it, **then** the workspace opens with Overview selected.
- **Given** a case nobody has picked up, **when** a worker opens it, **then** they can read everything R8 allows and can pick the case up.
- **Given** a case that does not exist or was never submitted, **when** a worker opens its address, **then** they are told it cannot be found.

### R2: Overview

The Overview must show the fields below. It uses the full width beside the navigator unless a document is selected, when the preview sits beside it as it does for a section.

| Group   | Field                 | Shows                                                                         |
| ------- | --------------------- | ----------------------------------------------------------------------------- |
| Contact | Name                  | Applicant's name                                                              |
| Contact | Contact type          | Preferred method; if none was given, whichever of phone or email is available |
| Contact | Phone number or email | The value for that contact type                                               |
| Status  | Status                | Overall status of the application                                             |
| Status  | Submitted             | Date, and whether the applicant or a named worker submitted it                |
| Status  | Updated               | Date and time of the newest entry in Latest Updates                           |
| Status  | Assigned to           | The worker's name, with "(me)" for the current user                           |

- **Given** a field has no value, **when** the Overview is shown, **then** it reads "Not provided", or "Not assigned" for Assigned to.

### R3: Latest Updates

The Overview must list what has happened to the case, newest first, with who did it and when. The list is read-only.

It includes submissions, assignment and release, status changes, documents added, notes, and answers changed by the applicant. Marks are not listed.

- **Given** an applicant resubmits with different answers, **when** a worker views the list, **then** each changed answer shows its old and new value.
- **Given** an applicant edits a draft several times before resubmitting, **when** a worker views the list, **then** only the difference between the two submissions is shown.

### R4: Navigate by section

The navigator must list Overview, then one section for each eligibility category in the application.

- **Given** questions from different pages of the form share a category, **when** the case opens, **then** they appear together in that category's section.
- **Given** several categories, **when** the navigator is shown, **then** sections are numbered and follow the order in which each category first appears in the form.
- **Given** a category where no question applied to this applicant, **when** the case opens, **then** that section is not listed.
- **Given** a question with no category, **when** the case opens, **then** it appears in a last section named "Other", so no answer is left out of the review.
- **Given** a form where no question has a category, **when** the case opens, **then** there is one section named "Application".
- **Given** the worker collapses the navigator, **when** they change section or pane, **then** it stays collapsed until they expand it.

### R5: Read a section

A section must show each of its questions in bold, in form order, with the submitted answer beneath it, as text that cannot be edited.

- **Given** a question the applicant left blank, **when** the section is shown, **then** it appears with "No answer".
- **Given** a question that was hidden from the applicant, **when** the section is shown, **then** it does not appear.
- **Given** a question answered more than once, such as once per child, **when** the section is shown, **then** each answer appears, says which one it belongs to (such as "Child 2"), and is marked separately.
- **Given** a question that asked for a document, **when** the section is shown, **then** it lists the names of the files submitted for it, or "Not submitted" if there are none.

### R6: Mark an answer

Every question shown, including one that asked for a document, must have exactly one state: **Not reviewed** (the starting state), **Verified**, **Incorrect** or **Missing information**.

- **Given** any state, **when** the worker selects a different mark, **then** it replaces the current one.
- **Given** a marked answer, **when** the worker selects the same mark again, **then** the answer returns to Not reviewed.
- **Given** a mark is selected, **when** it has been saved, **then** the worker sees that it was saved, and it is still there after a reload.
- **Given** a mark cannot be saved, **when** the attempt fails, **then** the worker is told and the answer shows its last saved state.
- **Given** any mark, **when** it is saved, **then** who set it and when is recorded.
- **Given** a document question with several files, **when** the worker marks it, **then** the one mark covers the question, not each file.

### R7: Section status

Each section in the navigator must show a status worked out from its answers. It updates as soon as a mark is saved.

| Status          | When                                                                         |
| --------------- | ---------------------------------------------------------------------------- |
| To do           | Every answer is Not reviewed                                                 |
| In progress     | Some answers are marked and some are Not reviewed                            |
| Verified        | Every answer is Verified                                                     |
| Needs attention | Every answer is marked, and at least one is Incorrect or Missing information |

### R8: Who can mark

Only the worker assigned to the case may change marks, and only while it is under review.

- **Given** a case assigned to someone else, **when** a worker opens it, **then** they see the marks but cannot change them, and are told who has it.
- **Given** a case that is not under review, **when** a worker opens it, **then** the marks are read-only.
- **Given** a case is released and picked up by another worker, **when** that worker opens it, **then** the existing marks are still there and they can change them.
- **Given** the case is reassigned or changes status while it is open, **when** the worker selects a mark, **then** it is refused and they are told why.

### R9: Resubmitted applications

When an applicant resubmits, marks must be kept for unchanged answers and cleared for changed ones.

- **Given** an answer marked Verified, **when** the applicant resubmits it unchanged, **then** it is still Verified.
- **Given** an answer marked Incorrect, **when** the applicant resubmits with a new value, **then** it is Not reviewed, and the earlier mark is kept on record.
- **Given** a marked document question, **when** the applicant resubmits with a file added, removed or replaced, **then** it is Not reviewed.
- **Given** a question answered more than once, such as once per child, **when** the applicant resubmits with anything changed for one child, **then** every answer for that child is Not reviewed, and answers for children who are unchanged and in the same place keep their marks.

### R14: Earlier submissions

An application can be returned and resubmitted any number of times. Workers must be able to look back at each earlier submission and its review.

- **Given** an application submitted more than once, **when** a worker opens it, **then** the latest submission is shown and they can choose an earlier one by its submission date.
- **Given** a worker chooses an earlier submission, **when** it is shown, **then** they see its answers with the marks as they stood when it was replaced, and who set them. Nothing can be changed.
- **Given** an earlier submission is open, **when** the worker looks at any section, **then** it is clear they are not viewing the latest, and they can return to it in one step.
- **Given** an earlier submission included a file that has since been removed, **when** its document question is shown, **then** it says the file is no longer available.
- **Given** an application submitted once, **when** a worker opens it, **then** no choice of submission is offered.

### R10: Notes

Notes must open in the top pane, newest first, showing the author, date and full text.

- **Given** the worker may mark answers (R8), **when** they add a note, **then** it appears at the top of the list and the note count goes up.
- **Given** the worker may not mark answers, **when** they open Notes, **then** they can read but not add.
- **Given** an unsaved note, **when** the worker changes section or switches panes, **then** the text is kept.

### R11: Browse documents

Attached files must open in the top pane and list every document on the case, whichever section is selected.

- **Given** documents on the case, **when** the pane opens, **then** they can be shown as a grid of thumbnails or as a list with title, category and upload date.
- **Given** a file submitted for a document question, **when** it is listed, **then** its category is that question's label.
- **Given** an ID document, **when** it is listed, **then** its category says whose ID it is and whether it is primary or secondary.
- **Given** any other file, **when** it is listed, **then** its category reads "Uncategorized".
- **Given** no documents, **when** the pane opens, **then** it says so.

### R12: Preview a document

Selecting a document must show it beside the section, without downloading it.

- **Given** a PDF, PNG or JPEG, **when** the worker selects it, **then** it appears in the preview, where they can zoom and, in a PDF, move between pages.
- **Given** a PDF with more than one page, **when** it is shown, **then** its pages appear as thumbnails, the current page is indicated, and selecting a thumbnail goes to that page.
- **Given** an open preview, **when** the worker closes it, **then** no document is selected and the section uses the full width.
- **Given** a document that cannot be displayed, **when** it is selected, **then** the worker is told and can download it.
- **Given** an ID document and a worker without permission to open it, **when** it is listed, **then** it has no thumbnail or preview, and the reason is shown.
- **Given** an ID document, **when** its thumbnail or preview is shown to a permitted worker, **then** that access is recorded as a download would be.

### R13: Panes keep their place

Changing section must change only the section content.

- **Given** an open top pane and a selected document, **when** the worker changes section, **then** both stay as they were.
- **Given** no document is selected, **when** a section is shown, **then** it uses the full width.
- **Given** a selected document, **when** the worker drags the divider, **then** the section and preview resize, and neither can be hidden by dragging.
- **Given** Notes is open, **when** the worker selects Attached files, **then** it replaces Notes. Selecting the open one again closes the pane.
- **Given** a selected document, **when** the worker goes to Overview and back to a section, **then** the document stays selected and in view throughout.
- **Given** the worker opens another case, **when** it loads, **then** no document is selected and the pane sizes are reset.

## Limits

- Every control, including the divider, works by keyboard, and the page meets WCAG 2.1 AA.
- A state or status is never shown by colour alone.
- Designed for desktop. On a narrow screen the panes stack and nothing is lost.
- Answers, notes and document contents never appear in logs.

## Assumptions

- **Every question has, or will have, an eligibility category.** The category is added to the form itself and is outside this spec. Until a form has them, R4's "Other" and "Application" sections apply.
- **Document categories come from how a file was submitted.** They are separate from eligibility categories. Workers cannot set or correct them until the document spec is built.
- **Workers cannot upload files for document questions** when applying on someone's behalf, so on those applications they always read "Not submitted".
- **Marks do not affect decisions.** If they later must, R7 is the likely starting point.

## Open questions

| Question                                                                                                                                  | Blocking? | Who answers      | Answer                  |
| ----------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------------- | ----------------------- |
| Which form is this built and tested against first?                                                                                        | Yes       | Manuel Rodriguez | `income-assistance-poc` |
| Is the order in which categories first appear in the form the right order for sections? The draft says yes.                               | No        |                  |                         |
| Must optional questions left blank, including documents not submitted, be marked before a section counts as Verified? The draft says yes. | No        |                  |                         |
| Should selecting a file name in a section open its preview? The draft says no; documents open from Attached files.                        | No        |                  |                         |
| Should the applicant ever see marks? The draft assumes not.                                                                               | No        |                  |                         |

## Changes after approval

| Date       | Requirement | What changed and why                                                                                                                                                                                               |
| ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-17 | R2, R13     | The preview stays beside the Overview when a document is selected. The first version gave the Overview the full width, so choosing a file there would have appeared to do nothing.                                 |
| 2026-12-17 | R9          | Marks on repeated answers now clear for the whole child when anything about that child changes. Comparing answer by answer could leave Verified on a different child's answer after a child was replaced or moved. |
