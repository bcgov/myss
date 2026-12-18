# <Feature name>

<!--
Copy this folder to Docs/Specs/<feature-name>/ to start a feature.
Order: spec.md, then plan.md, then tasks.md. Approve each before starting the next.

This file says what the feature does and why. How it is built goes in plan.md.
Aim for two pages. Delete any section that does not apply, and these comments.
-->

**Status:** Draft <!-- Draft | Approved | Built -->
**Owner:** <name>
**Approved by:** <name, date>

## Problem

<!-- Who has the problem, what happens today, and why it matters. Two or three sentences. -->

## Outcome

<!-- What will be different once this works, and how we will tell. -->

## Scope

**Included**

-

**Not included**

-

## Behaviour

<!--
One block per requirement. Each describes something a person or another system can observe.
Use "must". If you need "and" in the sentence, it is probably two requirements.
Number them once and never reuse a number; plan.md, tasks.md and the tests refer to them.
Cover failures and edge cases as well as the normal path.

Example:

### R1: Reopening a saved draft

A person must be able to leave a form and continue it later.

- **Given** a form with two answers saved, **when** the person reopens it, **then** both answers are shown.
- **Given** a draft that has expired, **when** the person reopens it, **then** they are told it expired and can start again.
-->

### R1: <short name>

<One sentence: who or what must do what.>

- **Given** <starting state>, **when** <action>, **then** <observable result>.
- **Given** <failure or edge case>, **when** <action>, **then** <observable result>.

## Limits

<!-- Measurable limits only: response time, volume, accessibility, privacy, security. -->

-

## Assumptions

<!-- Things we believe but have not confirmed, and what changes if they are wrong. -->

-

## Open questions

<!-- Do not approve the spec while a blocking question is unanswered. -->

| Question | Blocking? | Who answers | Answer |
|---|---|---|---|
| | | | |

## Changes after approval

<!-- If building the feature shows the spec is wrong, change it above and record why here. -->

| Date | Requirement | What changed and why |
|---|---|---|
| | | |
