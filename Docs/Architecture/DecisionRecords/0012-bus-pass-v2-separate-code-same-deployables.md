# ADR-0012 — Bus Pass V2: a separate copy in the existing apps, released by flags

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Development team, product owner
- **Related:** ADR-0002 (modular monolith), ADR-0010 (staff API shares the data model)

## Context

Bus Pass V1 goes to production in 2026; V2 is to be built in parallel and switched on
in spring 2027. The ticket requires that V2 changes do not alter V1's behaviour,
interfaces, data processing or integrations, that V2 can bring new rules, data
structures, APIs and user experience without changes to V1, and that both can coexist
with users directed to one or the other.

The product owner confirmed that V1 and V2 may deploy together, provided each can be
enabled on its own, front end and back end together, and that V2 is hidden (or 404)
until its flag is on.

## Options considered

1. **A separate deployable for V2.** Deploying V2 never restarts V1, but it costs a
   new app, pipeline, OpenShift resources and secrets, and goes against ADR-0002.
   Not needed: deploying together is acceptable.
2. **One copy of the code, branching on the form id.** No duplicated code, but every
   V2 difference is an edit to a V1 file, which the ticket rules out.
3. **A separate copy of the bus pass code for V2, in the existing apps.** V2's rules,
   mapper, answers, submission service, controller, PDF and webclient screen are
   copied once from V1 (at spec v9) into `BusPassV2` folders and namespaces. V2
   changes edit only those.

## Decision

Option 3.

- V2 is the form id `bc-bus-pass-v2`, with its own line of spec versions. Strapi seeds
  its version 1 as a copy of V1's latest, v9 (`bus-pass-specs/bus-pass-v2-form.json`),
  so every environment starts V2 from the same form; admins publish V2's later
  versions in the form editor. Seeding also keeps the types V1 v9 uses (the address
  lookup, `bcgovAddressAutocomplete`), which the editor allows only in a form whose
  current version already has them. (Amended: the address lookup is now offered in
  the editor's palette for every form, as "Address lookup", which adds the
  residential and mailing address section.)
- V2 code: `Myss.Api.BusPassV2` (`POST v1/bus-pass/v2/submissions`),
  `Myss.AdminApi.BusPassV2` (its PDF, `GET v1/bus-pass/v2/submissions/{id}/pdf`,
  template `bus-pass-v2.odt`), `Myss.Common.BusPassV2`, and the webclient's
  `BusPassV2*` files.
- Shared, because V2 replaces rather than edits them if it ever needs to: the forms
  module and spec validator, the `forms` tables (V2 rows are told apart by form id),
  the ICM middleware client and its request model, the rate limit, the error keyword
  catalogue, and the response models. The ICM request has an optional `attachments`
  list (MYSS-390) that only V2 fills; it is left out of the body when empty, so V1's
  request is unchanged and both keep the one middleware route.
- Flags: `BusPass` switches the whole feature: off or unset, neither version is
  there. With it on, `BusPassV2` gates V2's endpoint and its anonymous spec read (off
  or unset, both are absent) and picks the form at `/buspass`: V2 while it is on, V1
  while it is off. Flags the browser cannot read
  mean V1. (Amended: V2 first had its own `/buspass/v2` page and a separate
  `BusPassV2Default` flag to make `/buspass` serve it; both were removed so one flag
  switches the form. Amended again in MYSS-390: `BusPass` used to gate V1 only.)
- `BusPassV1IsolationTests` fails if any V1 bus pass source file mentions V2.
- The V2 copies are excluded from Sonar's duplication detection.

## Consequences

- Easier: V2 can change anything in its own files without risk to V1; the rollout
  (testers, then the spring switch, then retiring V1) is configuration only, and each
  step can be undone.
- Harder: a V1 fix made before the switch has to be repeated in V2, or deliberately
  not. The copies are excluded from duplication checks, so reviewers must ask.
- Watch: the shared pieces. A change to them affects both versions and must pass
  both versions' tests. If V2 needs a different ICM request, it gets its own model,
  provider and middleware route (`v2/bus-pass/applications`).
- Before deploying to an environment, check that nobody created `bc-bus-pass-v2` in
  its Strapi by hand: a published v1 that differs from the seed stops Strapi booting.
- After V1 is retired: delete V1's code and the `BusPassV2` flag; `BusPass` stays as the feature's switch.
- Not decided here: routing a share of users or named testers to V2 before the
  switch. That would be a filter on `BusPassV2`, which needs a stable identity
  for an anonymous form.
