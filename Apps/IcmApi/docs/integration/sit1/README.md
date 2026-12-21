# ICM SIT1 describe documents

ICM's own OpenAPI 3.0.1 documents, as SIT1's `describe` endpoint returned them through the
API gateway `https://icmsit1.api.gov.bc.ca/gov/v1.0`. The `servers` URL inside each one
is the direct Siebel host (`sit1-ai2.icm.gov.bc.ca:8443`), which is what Siebel reports
about itself, not where the call went.

| File | Describe path (after `/gov/v1.0/`) | Refreshed | Change at this refresh |
| --- | --- | --- | --- |
| [`BusPassWorkflow_OpenApi.json`](BusPassWorkflow_OpenApi.json) | `workflow/ICM Receive Bus Pass Online Request Wrapper WF/describe` | 2026-12-16 12:40:33 PST (2026-12-16T20:40:33Z) | No change. Same JSON; ICM now sends it unindented, so the saved copy was kept as it was. |
| [`CaseContact_OpenApi.json`](CaseContact_OpenApi.json) | `data/ICM Case Contact/HLS Case Contact/describe` | 2026-12-17 (SIT1) | **New.** Replaces the `Cases/Case` contact child document of the same name. ICM added `x-siebel-readOnly` to 6 fields on 2026-12-17 between the morning's copy and this one; no field added. |
| [`CaseContactCase_OpenApi.json`](CaseContactCase_OpenApi.json) | `data/ICM Case Contact/HLS Case Contact/1-5B9Z5EH/HLS Case/describe` | 2026-12-17 (SIT1) | **New.** Has `Streamline Appn Flag` and `IA SD81 Received`. |
| [`CaseContactCaseAddress_OpenApi.json`](CaseContactCaseAddress_OpenApi.json) | `data/ICM Case Contact/HLS Case Contact/1-5B9Z5EH/HLS Case/1-5B9Z5EC/ICM Case Address/describe` | 2026-12-17 (SIT1) | **New.** |
| [`Contact_OpenApi.json`](Contact_OpenApi.json) | `data/ICMContact/ICMContact/describe` | 2026-12-16 12:40:37 PST (2026-12-16T20:40:37Z); re-checked 2026-12-17 | No change. |
| [`SR_OpenApi.json`](SR_OpenApi.json) | `data/ServiceRequest/ServiceRequest/describe` | 2026-12-16 12:40:38 PST (2026-12-16T20:40:38Z); re-checked 2026-12-17, no change | **Changed:** adds `Case Id` (read-only, `DTYPE_ID`, max 15). Nothing removed. |

`Case_OpenApi.json` (`data/Cases/Case`) and `CaseICMContact_OpenApi.json` were removed on
2026-12-17 with the client for them: cases are now read through `ICM Case Contact`.

Child collections are described under one real parent row; the key in the path does not
change the document, whose paths use a `{…_key}` placeholder.

## Refreshing

From `Apps/IcmApi.Console`, for each file:

```sh
dotnet run -- --Mode=describe --Icm:BaseUrl=https://icmsit1.api.gov.bc.ca/gov/v1.0 \
  --Describe:Resource='<path above, without data/ and /describe>' \
  --Describe:OutputFile=../IcmApi/docs/integration/sit1/<file>
```

Describe mode adds `data/` itself, so the workflow document takes
`--Describe:Resource='../workflow/ICM Receive Bus Pass Online Request Wrapper WF'`.
Then update the table: the time, and what changed against the previous copy (`git diff`).
