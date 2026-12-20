# Response listing, export, and erasure slices (task 023)

The launch-scope **data-out** surface for authors, on the **admin** surface:
browse submitted responses, export them (CSV/JSON), erase a response, and manage
anti-abuse flags. Honest transaction scripts (R5) over the reporting view (015)
and `@roonga/qcms-db` helpers (014/016/023). This is **not** the deferred `/api/v1`
(R7) - these are internal admin endpoints with no stability contract.

## Routes

| Method & path                                             | Scope (SEC-5)      | Notes                                                                                                                                                                   |
| --------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/forms/:id/responses`                          | `responses:read`   | Paginated submitted responses from `reporting.responses`. Filters: `version`, `from`, `to`, `flagged`.                                                                  |
| `GET /admin/forms/:id/responses/:sessionId`               | `responses:read`   | Full detail: locked answers, the append-only **answer ledger** (audit history), `contentHash`.                                                                          |
| `GET /admin/forms/:id/export`                             | `responses:export` | `?format=csv\|json&shape=long\|wide&version=&from=&to=`. Streamed (see **Export**).                                                                                     |
| `POST /admin/forms/:id/responses/:sessionId/erase`        | `responses:erase`  | Body `{ reason }`; calls `eraseSession` (016). Returns the tombstone. Idempotent. Form-scoped (#305): a session of another form takes the same 404 as an unknown one.   |
| `POST /admin/forms/:id/responses/erase-batch`             | `responses:erase`  | Body `{ sessionIds, reason }`, 1 to 100 ids, `reason` one of the closed set. One transaction: every session is erased or none is; one audit row each.                   |
| `GET /admin/forms/:id/responses/:sessionId/tombstone`     | `responses:read`   | The tombstone of an erased session, for anyone who may read the form's responses. No answer value. 404 when the session is not erased.                                  |
| `GET /admin/forms/:id/responses/:sessionId/erasure-scope` | `responses:erase`  | Where else the subject has something, narrowed to the environments the caller may erase in. Once erased in the selected environment, also that environment's tombstone. |
| `GET /admin/erasures`                                     | `responses:read`   | Tombstone list (compliance evidence), Site administrator only. Filter: `formId`.                                                                                        |
| `POST /admin/forms/:id/responses/:sessionId/unflag`       | `responses:erase`  | Release a withheld (flagged, 020) response: clear the flag and enqueue `response.submitted`. Form-scoped (#305), as erase is.                                           |

Scopes are **inert at launch** - the `/api/v1` surface is reserved (R7). They
ride in the generated OpenAPI document so Phase-4 activation is wiring, not
archaeology. The three response scopes are deliberately narrow and **never
bundled into a preset**: `responses:erase` (destructive) is granted on its own.

### The unflag scope (a documented judgement call)

Unflag is a per-response **disposition mutation** - it releases a response that
anti-abuse withheld from webhook delivery. A `responses:write` scope does exist
(SEC-5; added by issue #7 for `POST /sessions` and `POST /sessions/{id}/answers`,
extended by #15 to `POST /sessions/{id}/submit`), but it is the **respondent**
write scope: it authorizes a respondent filling in a form, not an administrator
changing a submitted response's disposition, so it is the wrong scope here even
though it exists. There is no `responses:moderate` scope, so unflag is annotated
with `responses:erase`: the two per-response disposition mutations (release vs.
destroy) share one deliberately-narrow scope, keeping admin mutating authority
out of the read/export scopes. A dedicated `responses:moderate` scope is the
right Phase-4 refinement (issue #9), at which point unflag moves to it - a
one-line annotation change, since scopes enforce nothing today.

## Erasure safety (SEC / ADR-17)

Every read path - list, detail, export - goes through `reporting.responses`,
whose **tombstone anti-join** excludes erased (and non-submitted) sessions by
construction. `getResponse` returns `undefined` for an erased session, so detail
404s; the export pages the same view, so an erased response can never leak. No
handler reads raw `submissions`/`answers` content bypassing the view. This holds
independently of erasure's delete path: even before 016 deletes the rows, the
tombstone alone removes the response from every read here.

Erasure is idempotent (016): a repeat erase returns the existing tombstone with
`alreadyErased: true`.

## Export (streamed, fetch-pure)

The export **streams** (never buffers the whole table) using a web
`ReadableStream` and `TextEncoder` - no Node streams (R4) - pulling bounded
keyset pages (`fetchResponsePage`, ordered by `session_id`). Memory is O(page),
not O(table); the 10k-response test asserts the document arrives in many chunks,
none near the whole size.

- **JSON** (`format=json`): a streamed array of `reporting.responses` rows,
  canonical encodings as-is. May span versions (no `version` required).
- **CSV** (`format=csv`): one column per `questionId` of the **requested
  version's** form, in **document order** (walk `steps` then `items`), preceded
  by the metadata columns `session_id, form_version, submitted_at, access_mode`.
  A `version` is **required** - the column set depends on it.
  - **multiChoice** serializes as option ids joined by `;` (e.g.
    `opt_a;opt_b;opt_c`) - a single field, so the `,` delimiter is unambiguous.
  - **RFC 4180 quoting**: a field is quoted when it contains `,`, `"`, CR, or LF;
    embedded quotes are doubled. Records end with **CRLF**.
  - **UTF-8 BOM** is prefixed once. Excel assumes the legacy codepage for a
    BOM-less file and mojibakes non-ASCII answers; the BOM makes it detect UTF-8.
    Other tools ignore it.
  - An unanswered question is an empty cell.

### The two CSV shapes (task 075, ruling Q17)

A **repeating group** is answered once per instance (ADR-42), so "one column per
questionId" has no answer for a member question: an open-ended group has no column
count until the data is read. `shape` picks between the two the Code Owner ruled, and
it defaults to **`long`**. It applies to CSV only.

- **`shape=long`** (the default). `responses.csv` carries the metadata columns and
  every question **outside** a group, exactly as before, plus **one file per group**
  named for it (`grp_passengers.csv`) at the group's own grain:
  `session_id, instance_ordinal, instance_id, <member questions in document order>`,
  one row per `(session, instance live and shown)`, joinable on `session_id`.
  **Live, not answered**: an instance a respondent added and left blank still owes a
  row of empty cells, so `instance_ordinal` does not shift past it. "Shown" is the
  qualifier: an instance all of whose member questions a rule hid has no row, exactly
  as its answers would have none (I6). `docs/reporting-view.md` carries the detail. A version with at
  least one group answers **`application/zip`** of those files; a version with none
  answers exactly the single `text/csv` file it always did, same bytes and same name.
- **`shape=wide`**. One flat `responses.csv` with each group's member questions folded
  back in as indexed columns, `q_passport__1` through `q_passport__<max>`. Columns past
  a session's live instance count are empty.

The guard (issue #470) and the `;` multiChoice join apply in **every** file of **both**
shapes.

**What a wide export costs, and why it is an option rather than the default.** A wide
header is **the version's declared `max`, not the data**: a group with `max: 500`
produces 500 columns per member question whether any session filled two of them or
none, and **raising `max` in a later version gives that version's wide export more
columns** - silently, from a consumer's point of view. Under SEC-16 there is no
installation-wide ceiling above `max` (Q14), so nothing stops an author declaring the
500 that makes a four-question group 2000 columns.

The `version` requirement above is the whole mitigation, and it already exists:
**a consumer that automates a wide export pins the version it bound to.** A consumer
that wants a header which does not move takes the long shape, whose header is the
member question list rather than the member list times a bound. The export screen says
the same thing, in the shape control's own description.

Answer **values are never logged** (SEC-8); the export is the only place answer
content leaves the system on this surface, and only to an authenticated admin.

## Flagged submissions (020) and unflag

A submission flagged at submit is accepted with the usual success response but its
`response.submitted` outbox event is **withheld**. It is still a submitted
response, so it appears in the list/detail/export with its `flaggedReason`.
`POST .../unflag` clears the flag and enqueues the withheld event **in one
transaction** (transactional outbox, §11). The clear is conditional and
race-safe: only the caller that actually flips the flag enqueues the event, so
concurrent or repeated unflags release it **exactly once** (`released: false` on a
no-op).

## Auth seam (real from day one, stubbed until 031)

Identical to the other admin slices: the admin group carries the internal
service-token gate (SEC-4, channel) and the admin-auth gate
(`registerAdminAuth`, user). An unauthenticated request 401s before any handler;
in a public-only process the admin group is not mounted, so these paths 404,
never 403 (ADR-09).

## Notes / follow-ups

- `@roonga/qcms-db`'s `sessions` row (enum `access_mode`, branded ids) reads as a TS
  _error_ type through the emitted `.d.ts` (issue #5); the unflag handler launders
  its one session read through a narrow view with a single cast on an unannotated
  const. The 023 reporting helpers return explicit clean row types, so their rows
  need no launder.
- Scheduled/automated exports are **out of scope** (Phase 4, R7) - filed as a
  discovery, not built here.
