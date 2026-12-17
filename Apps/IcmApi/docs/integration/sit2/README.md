# ICM SIT2 describe documents

ICM's own OpenAPI 3.0.1 documents, as SIT2's `describe` endpoint returned them through the
API gateway `https://icmsit2.api.gov.bc.ca/gov/v1.0`. The `servers` URL inside each one
is the direct Siebel host (`sit2-ai2.icm.gov.bc.ca:8443`), which is what Siebel reports
about itself, not where the call went.

| File | Describe path (after `/gov/v1.0/`) | Refreshed | Change at this refresh |
| --- | --- | --- | --- |
| [`Activities_OpenApi.json`](Activities_OpenApi.json) | `data/Activities/Activities/describe` | 2026-12-16 12:40:40 PST (2026-12-16T20:40:40Z) | **Changed:** 17 fields lost `x-siebel-readOnly` (e.g. `Case Number`, `SR Type`, `Owned By Id`); `Owned By Id` is now `DTYPE_TEXT`, was `DTYPE_ID`. Same 84 fields. Now matches icmdev exactly. |
| [`ActivityPlan_OpenApi.json`](ActivityPlan_OpenApi.json) | `data/ActivityPlan/ActivityPlan/describe` | 2026-12-16 12:40:41 PST (2026-12-16T20:40:41Z) | **Changed:** `Id` removed; `Created`, `Created By`, `Updated`, `Updated By`, `Updated By Name` added; required list is now `Created`, `Created By`, `Status`, `Template`, `Updated`, `Updated By` (was `Id`, `Status`, `Template`); 13 fields lost `x-siebel-readOnly`. Now matches icmdev exactly. |
| [`SR_OpenApi.json`](SR_OpenApi.json) | `data/ServiceRequest/ServiceRequest/describe` | 2026-12-16 12:40:42 PST (2026-12-16T20:40:42Z) | **Changed:** adds `CP Outcome` (text, max 3500), which until now only SIT1 had. Nothing removed. |
| [`SRContactLink_OpenApi.json`](SRContactLink_OpenApi.json) | `data/ServiceRequest/ServiceRequest/1-53CJXK6/ICMContact/describe` | 2026-12-16 12:40:43 PST (2026-12-16T20:40:43Z) | **Changed:** `ICM Created By` and `ICM Updated By` lost `x-siebel-readOnly`. Same 20 fields. |
| [`SRProspects_OpenApi.json`](SRProspects_OpenApi.json) | `data/Prospects/SRProspects/describe` | 2026-12-16 12:40:44 PST (2026-12-16T20:40:44Z) | **Changed:** `Created By Name` and `Last Updated By Name` lost `x-siebel-readOnly`. Same 42 fields. Now matches icmdev exactly. |

Child collections are described under one real parent row; the key in the path does not
change the document, whose paths use a `{…_key}` placeholder.

## Refreshing

From `Apps/IcmApi.Console`, for each file:

```sh
dotnet run -- --Mode=describe --Icm:BaseUrl=https://icmsit2.api.gov.bc.ca/gov/v1.0 \
  --Describe:Resource='<path above, without data/ and /describe>' \
  --Describe:OutputFile=../IcmApi/docs/integration/sit2/<file>
```

Describe mode adds `data/` itself, so the workflow document takes
`--Describe:Resource='../workflow/ICM Receive Bus Pass Online Request Wrapper WF'`.
Then update the table: the time, and what changed against the previous copy (`git diff`).
