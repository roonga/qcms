# Webhooks - configuration (task 024) and delivery (task 025)

Per-form webhook endpoints qcms POSTs a signed `response.submitted` event to on
submission. Design authority: `SECURITY_DESIGN.md` §2.5 (SEC-6) and §4 (SEC-7);
`ARCHITECTURE.md` §5.3 (the in-process outbox deliverer) and §11 (egress
reliability). **Configuration** - the admin CRUD and at-rest secret encryption -
is task 024; **delivery** - the background pass that signs, sends, retries, and
dead-letters - is task 025, documented from ["Delivery"](#delivery-task-025) down.

## Admin surface

All routes carry the `webhooks:manage` SEC-5 scope (inert at launch) and sit
behind the internal service-token gate (SEC-4) and admin-auth. A public-only
process has no admin group, so these paths 404 (ADR-09).

| Route                                                          | Effect                                                                                                                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /admin/forms/:id/webhooks`                               | `{ url, secret?, active? }` → configure a webhook. The secret is **generated** if omitted, and shown **exactly once** in the response `secret` field.                                                                          |
| `GET /admin/forms/:id/webhooks`                                | List the form's webhooks. Secrets are **masked** - never returned; each row reports `hasSecret: true`. A caller holding only `forms.viewer` also sees the URL's query string replaced by `(hidden)` (Q58).                     |
| `PUT /admin/forms/:id/webhooks/:webhookId`                     | Update `url` / `active`, or rotate the secret. Rotation is explicit (`rotateSecret: true` or an explicit `secret`) and the new secret is shown once; a plain update never re-reveals it.                                       |
| `DELETE /admin/forms/:id/webhooks/:webhookId`                  | **Soft-deactivate**: sets `active = false`, stamps `deactivated_at`; the row is retained so delivery history survives.                                                                                                         |
| `GET /admin/forms/:id/webhooks/proposals`                      | List the endpoint changes waiting for a second approver, in the switcher's environment. A caller holding only `forms.viewer` sees a proposed URL's query string replaced by `(hidden)`, exactly as on the endpoint list (Q58). |
| `POST /admin/forms/:id/webhooks/proposals/:proposalId/confirm` | Apply a waiting change. **Refused for the account that proposed it**, and refused for anybody not holding `forms.publisher` with this environment in scope.                                                                    |
| `DELETE /admin/forms/:id/webhooks/proposals/:proposalId`       | Withdraw a waiting change, applying it to nothing. Either account may withdraw it.                                                                                                                                             |

Multiple webhooks per form are allowed; 025 delivers to every `active` one. Every route
above acts in **one environment**, chosen by the administrator's environment switcher, and
a `prod` change is a `forms.publisher`'s - see
[The endpoint URL](#the-endpoint-url-not-a-secret-and-not-a-place-for-a-credential).

The role names on this page are the identifiers the policy code uses. The model they
belong to, in which endpoint acts need Publish forms for the environment, is
[`docs/WORKSPACE_ACCESS.md`](WORKSPACE_ACCESS.md) and is built; its
[status table](WORKSPACE_ACCESS.md#1-status-and-authority) says what remains.

### A production endpoint change may need two accounts (task 070)

A workspace carries one switch, `requireSecondApprover`, **off by default**. With it on, the
three configure routes above answer **`202`** in `prod` instead of applying the change: the
body carries `pending: true` and the proposal, the live endpoint row is untouched, and the
deliverer goes on posting to the URL that was already agreed. The proposed URL receives
nothing at all until a **different** `forms.publisher` holding `prod` in scope confirms it.

Three things an API consumer should build for:

- **`202` is not an error and not a success.** A client that treats every 2xx as "done"
  will tell an operator a production endpoint moved when it did not. Branch on the body's
  `pending` marker.
- **A `create` answers `202` with the secret.** The plaintext exists only in that response
  (SEC-6), so it is revealed at propose time and nothing signs with it until the change is
  confirmed. Store it then, not later.
- **One pending change per endpoint.** A second proposal for the same endpoint is refused
  `409 ENDPOINT_CHANGE_PENDING`: two waiting changes would make "confirm this one"
  ambiguous. Confirm or withdraw the first.

**If a confirmation never reaches the endpoint, withdraw it.** The proposal and the endpoint
live on two different pools, so a confirmed change whose endpoint write failed is recorded
as confirmed with nothing applied, and the endpoint stays **claimed** while that row is
open: no new change for it is accepted. Confirming again finishes the apply, and if it
keeps failing, `DELETE /admin/forms/:id/webhooks/proposals/:proposalId` ends the row and
frees the endpoint. Nothing live is unpicked, because nothing was ever applied. An
**applied** change is different and cannot be withdrawn: it is live, and reversing it is a
new proposal with its own second approver.

Outside `prod`, and in a workspace that leaves the switch off, every route behaves exactly
as the table above describes. The rule gates `prod` alone, deliberately: a `dev` endpoint
routes test data to a test consumer, and gating it would cost a test cycle and protect
nothing. SEC-14's per-environment egress allowlist stays the network backstop underneath,
because an endpoint that should not have been set is still one a firewall can refuse.

## Secret storage - encrypted at rest, not hashed (SEC-6/SEC-8)

The per-webhook secret is the HMAC key 025 uses to sign each delivery
(`X-QCMS-Signature: v1=HMAC-SHA256(secret, timestamp + "." + body)`). Signing
needs the **plaintext**, so the secret must be _recoverable_ - it is
**encrypted at rest, never hashed** (a one-way hash would make signing
impossible).

- **Algorithm:** AES-256-GCM via WebCrypto (`crypto.subtle`) only - R4
  fetch-pure, no `node:crypto`. Implementation:
  `apps/api/src/features/webhooks/crypto.ts`.
- **Key:** derived from `QCMS_APP_KEY` (validated ≥32 chars at boot) by SHA-256
  → a stable 32-byte AES key. `QCMS_APP_KEY` is high-entropy random material
  (SEC-7), so a single-key derivation without per-secret salt is sufficient;
  AES-GCM's per-encryption random 12-byte IV already guarantees distinct
  ciphertexts for identical plaintexts.
- **Stored form:** `secret_encrypted = "v1." + base64(iv ‖ ciphertext ‖ tag)`.
  The `v1.` prefix leaves room for a future scheme without a data migration. The
  database only ever sees opaque ciphertext; the plaintext is never persisted
  and never logged (SEC-8). The 024 round-trip test proves
  `decrypt(secret_encrypted) === the-shown-secret`, which is exactly what 025
  relies on.
- **Rotation:** `PUT` with `rotateSecret` re-encrypts a fresh secret and
  re-reveals it once. There is **no overlap window**: a delivery carries one
  signature under one secret, so re-issuing is a hard cutover and every delivery
  to that endpoint fails at the consumer until the consumer is updated. Deliveries
  that dead-letter in between are redeliverable afterwards, because the due-claim
  query reads the webhook's current secret rather than one snapshotted at enqueue.
  This entry previously described a dual-signing overlap as a 025 delivery-time
  concern; that capability was specified and never built (issue #453).

## The endpoint URL: not a secret, and not a place for a credential

**Do not put a credential in a webhook endpoint URL.** Not a bearer token in a query
parameter, not an API key, not `https://user:pass@host/`. Authenticate the delivery with
the **signing secret**, which is what it is for: every delivery carries
`X-QCMS-Signature: v1=HMAC-SHA256(secret, timestamp + "." + body)`, and the consumer recipe
below is how a consumer verifies it. A credential in the URL is a credential in the
database, in your egress firewall's logs, in your consumer's access logs, and on every
screen that lists the endpoint.

**The URL is not treated as a secret and the signing secret is** (Q58, Code Owner,
2026-09-30). The secret is encrypted at rest under `QCMS_APP_KEY`, is returned exactly once
at the create or the rotate that produced it, and never appears in a read. The URL is
configuration: it is shown to the staff who may see endpoint configuration, it is in the
delivery dashboard, and it is in an egress rule somebody has written.

**What a `forms.viewer` sees is the URL with its query string masked.** A caller holding
only that role reads the scheme, the host and the path, with the query replaced by
`(hidden)`; a `forms.editor` sees the whole URL, and so does a `forms.publisher` in an
environment its group names. A publisher reads no endpoint, proposal or delivery in any
other environment unless another role grants it. The **API** does the masking, in
the response it returns, so a second client of the same route - a script, another front
end, a curl - sees the same thing as the shipped admin. The same rule covers the delivery
dashboard's copy of the URL, because that is the same stored value reaching the same role by
a second route.

That masking is a **mitigation and not a control**, which is why the instruction at the top
of this section exists. It narrows who can read a credential somebody put where it does not
belong; it does not make the URL a safe place to put one, and nothing else in the product
treats it as one.

**Endpoints are per environment** (ADR-40, Q3). `webhooks`, `outbox` and
`webhook_deliveries` live in each environment's own schema, so a deliverer running under
`data_test`'s search path cannot read a `prod` endpoint row at all: "a test submission can
never fire a production endpoint" is a property of the layout rather than a filter anybody
has to remember. Two consequences follow. Endpoint configuration is authored **once per
environment** and a promotion does not carry it. And configuring a **`prod`** endpoint is a
`forms.publisher`'s act with `prod` in scope (Q30, ADR-41), because an editor who can point
a production webhook at any URL can route production personal data out of the deployment;
the same change in `dev` or `test` is a publisher's with that environment in the group.
SEC-14's per-environment egress allowlist is the network backstop underneath both.

## SSRF guardrail (SEC-6)

Webhook target URLs are validated **at config time** on the literal URL
(`apps/api/src/features/webhooks/ssrf.ts`) - no DNS resolution (a Node concern;
full DNS-rebinding protection is delivery-time, 025). By **default** the policy
is deny:

- scheme must be **https** (plain http rejected);
- host must not be `localhost` / `*.localhost`, nor an IP literal in a
  private/reserved/loopback/link-local range - `127.0.0.0/8`, `10.0.0.0/8`,
  `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (link-local, incl. the
  cloud metadata endpoint `169.254.169.254`), `100.64.0.0/10` (CGNAT),
  `0.0.0.0/8`, multicast/reserved `≥224.0.0.0`, and the IPv6 equivalents `::1`,
  `::`, `fc00::/7` (ULA), `fe80::/10` (link-local), and IPv4-mapped forms.

A rejected URL returns `422 WEBHOOK_URL_REJECTED` with a `reason` in `details`.

### On-prem override

Set **`QCMS_WEBHOOK_ALLOW_PRIVATE=true`** to permit private/reserved hosts and
plain http - for enterprise topologies that legitimately post to internal
systems. It is `false` by default; non-http(s) schemes are rejected even under
the override. This is the single documented escape hatch for SSRF.

## Delivery (task 025)

The submission transaction writes a `response.submitted` event to the
transactional outbox (020); an **in-process background pass** (no fifth container,
`ARCHITECTURE.md` §5.3) drains it and delivers to every active webhook. Runs in
the internal API process only, on the 017 scheduler. **At-least-once, never
best-effort.** Implementation: `apps/api/src/schedulers/outbox-delivery.ts`.

### Two phases, each `FOR UPDATE SKIP LOCKED` (multi-instance safe)

1. **Materialize.** Claim a due outbox event and fan it out to one
   `webhook_deliveries` row per _active_ webhook (idempotent via the `(outbox_id,
webhook_id)` unique key), then mark the event consumed. The outbox is the
   fan-out source; each delivery row is an independent delivery with its **own**
   retry/backoff/dead-letter state - so one webhook failing never stalls another.
2. **Deliver.** Claim a due delivery row in its own transaction (which holds the
   row lock across the POST), sign and send, then record the outcome and commit.

`SKIP LOCKED` means several API instances polling the same table never claim the
same delivery. Holding the lock across the POST is also what makes it crash-safe:
a crash between send and commit rolls back to a redeliverable state.

### The request

`POST` to the configured URL with a JSON body: the 020 event payload wrapped in a
small envelope.

```jsonc
{
  "eventId": "a1b2c3d4-…", // the outbox event id (idempotency key)
  "eventType": "response.submitted",
  "deliveredAt": "2026-07-20T02:05:00.000Z",
  "payload": {
    // 020's response.submitted payload
    "sessionId": "ses_…",
    "formId": "frm_…",
    "formVersion": 3,
    "submittedAt": "2026-07-20T02:04:59.000Z",
    "contentHash": "…", // idempotency key (stable per submission)
    // The locked answer set, in document order. An ARRAY of entries, not an object
    // keyed by questionId: one questionId can be answered more than once (below).
    "answers": [{ "questionId": "q_name", "value": "Ada" }],
  },
}
```

#### Repeating groups: the instance rides inside `answers`

A **repeating group** is answered once per instance (ADR-42), so one `questionId` can
appear several times in one submission. Each entry then carries an `instanceId`
(`ins_…`), and the key is **absent** for every question outside a group:

```jsonc
{
  "eventType": "response.submitted",
  "payload": {
    "sessionId": "ses_…",
    "formId": "frm_booking",
    "formVersion": 3,
    "submittedAt": "2026-07-20T02:04:59.000Z",
    "contentHash": "…",
    "answers": [
      { "questionId": "q_booking_ref", "value": "ABC123" },
      { "questionId": "q_name", "instanceId": "ins_7k2", "value": "Ada Lovelace" },
      { "questionId": "q_meal", "instanceId": "ins_7k2", "value": ["opt_vegan"] },
      { "questionId": "q_name", "instanceId": "ins_9q4", "value": "Grace Hopper" },
      { "questionId": "q_meal", "instanceId": "ins_9q4", "value": ["opt_halal"] },
    ],
  },
}
```

Four things a consumer can rely on, and one it must not expect:

- **Order is meaning.** Document order for questions, roster order for instances. The
  array is canonical, which is why it is an array.
- **An instance id is stable and session-scoped.** It is the join key for the rows of
  one instance, and it is never reused with another meaning (R6).
- **A form with no repeating group is byte-identical to before**, because the
  `instanceId` key is absent rather than null. The `contentHash` is therefore unchanged
  too.
- **Nothing about repetition sits outside `answers`.** There is no `groups` member, no
  `rows`, no `instances` and no instance count anywhere in the envelope, and that is a
  deliberate guarantee rather than an omission - see the retention note below.

Headers:

| Header             | Value                                                        |
| ------------------ | ------------------------------------------------------------ |
| `X-QCMS-Event`     | the event type (`response.submitted`)                        |
| `X-QCMS-Delivery`  | a fresh UUID, **unique per attempt** (a retry has a new one) |
| `X-QCMS-Timestamp` | Unix seconds when the request was signed                     |
| `X-QCMS-Signature` | `v1=<hex HMAC-SHA256(secret, timestamp + "." + body)>`       |

The signature covers `` `${timestamp}.${body}` `` - the exact `X-QCMS-Timestamp`
and the raw body bytes. Because the timestamp is signed, a consumer that also
checks its freshness gets **replay protection**: a captured request replayed
outside the acceptance window fails the timestamp check, and it cannot be
re-timestamped without invalidating the signature. Signing is **WebCrypto only**
(`crypto.subtle` HMAC-SHA256, R4 - never `node:crypto`); the plaintext secret is
recovered from its at-rest ciphertext (024) only in memory, only to sign, and is
never logged (SEC-8).

### Success, retries, dead-letter

A delivery **succeeds** on any `2xx` within the timeout
(`QCMS_WEBHOOK_TIMEOUT_MS`, default 10 s). Anything else - non-2xx, timeout,
network error, or a delivery-time SSRF rejection - is a failed attempt: the
delivery is rescheduled with capped exponential backoff (shared with the outbox:
1 m → 5 m → 25 m → … capped at 6 h) and, after 10 failed attempts, **dead-lettered**
(`dead_lettered_at` set, `last_error` recorded) and surfaced for manual
redelivery. `last_error` is a value-free code (`http_500`, `timeout`,
`network_error`, `ssrf_rejected:<reason>`, `secret_decrypt_failed`) - never a
secret or answer value.

Per-pass counts (`materialized`, `claimed`, `delivered`, `failed`,
`deadLettered`) are logged as structured fields for observability; ids and counts
only, never payloads (SEC-8).

### The last-attempt record (task 035)

Every attempt - success or failure - also writes what it actually did onto the
delivery row, because the operator dashboard has to answer "what went over the wire,
and what came back" and none of that is derivable from the lifecycle timestamps:

| Column                              | Holds                                                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `last_attempt_at`                   | When the attempt was made.                                                                                                   |
| `last_status`                       | The HTTP status that came back, or `NULL` when no response ever arrived (timeout, network error).                            |
| `last_latency_ms`                   | How long the attempt took, measured on the monotonic clock.                                                                  |
| `last_request_headers`              | The header map **as sent**, with `X-QCMS-Signature` already replaced by `v1=<masked>`.                                       |
| `last_response_snippet`             | A bounded prefix (500 characters) of the consumer's response body. Removed on erasure and aged out by retention - see below. |
| `last_response_snippet_redacted_at` | When that prefix was removed, and `NULL` while it is intact.                                                                 |

Two properties are load-bearing. The **signature is masked before storage**, not
before rendering, so the HMAC is absent from the database entirely and no later
reader - a screen, a support dump of the row - can leak it by forgetting to redact
(SEC-6, SEC-13). And **redelivery clears the whole record** alongside `last_error`: a
reset row has made no attempt since, and leaving a stale `last_status: 500` beside a
cleared error would put two contradictory statements about one attempt on one screen.

An attempt record is absent only when the attempt never reached the transport at all -
an SSRF rejection or a secret that would not decrypt - since there is then no request
to describe. `last_error` still names which.

Last attempt, not every attempt: a per-attempt history table is unbounded growth for a
screen whose question is "why is this one stuck", and `attempts` + `last_error`
already carry the shape of the history. A full attempt log is a Phase-4 refinement.

#### The response snippet is the one column that can hold respondent content

Everything else in the table above is structurally value-free. `last_response_snippet`
is not: it is a **consumer's** bytes kept verbatim, and a consumer that rejects a
malformed request commonly quotes the request back in its error - so a respondent's
answers can land in the column without QCMS ever choosing to write them. It therefore
has a retention story the other four do not need:

- **Erasure removes it** for the session's deliveries, delivered rows included, in the
  same transaction as the rest of the erasure.
- **The retention sweep ages it out** for everyone else, once the attempt is older than
  `QCMS_DELIVERY_SNIPPET_TTL_MS` (default 7 days, `0` to remove at the next sweep). By
  then the delivery has long exhausted its retries, so the diagnostic the snippet
  exists for has no reader left.

A `CHECK` constraint (migration `0015`) requires any stored snippet to carry the
`last_attempt_at` it belongs to, because that is what the sweep ages from and a NULL
there would hide the row from every sweep forever.

#### The event payload has a retention story too

The delivery row is only half of it. The `outbox` row it hangs off carries the whole
event, and for `response.submitted` that is the respondent's **entire locked answer
set** - a second copy of the ledger, kept so the delivery can be re-sent. It is
governed the same way (issue #329):

- **Erasure removes the answers** from the payload on request, keeping the envelope.
- **The retention sweep drops them** for everyone else once the event _and every
  delivery of it_ have settled - delivered, dead-lettered or cancelled - for longer
  than `QCMS_OUTBOX_PAYLOAD_TTL_MS` (default 30 days, `0` to drop them as soon as the
  fan-out settles). That is the redelivery window: the payload exists to support a
  re-send, so it is kept exactly as long as re-sending is possible.

An event whose payload has been redacted is never claimed, never fanned out and never
redelivered, so the delivery it belongs to has stopped for good. `CHECK` constraint
`outbox_redacted_payload_has_no_answers` (migration `0016`) makes the marker's meaning
a database rule rather than a convention: a row cannot claim to be redacted while its
answers are still in it. Full reasoning: `docs/erasure.md`.

**This is why every repeated value sits inside `answers` and nowhere else.** Both
redactions above drop exactly one jsonb key, `payload - 'answers'`, and the `CHECK`
above is written in terms of that one key. A design that put instances in a sibling
member - `groups`, `rows`, `instances` - would escape both, silently, and the first
anyone would know is a subject-access request answered with data that was supposed to
be erased. **After redaction the payload therefore holds no instance id, no roster and
no count** (ruled 2026-09-29, Q19): a count is not an answer, but "how many
dependants" and "how many passengers" are disclosive on their own, so the guarantee is
kept as "after redaction there is no respondent-derived value of any kind". A consumer
adding a field to this payload reads that rule rather than inferring it from an
absence.

Both stamp `last_response_snippet_redacted_at` and neither touches the rest of the
record, so "this delivery failed with a 400, ten times, at these instants" is still
answerable forever. The dashboard reads the marker and says the body was removed,
rather than reporting an empty body for one that was deleted. Full rationale and the
operator knobs: `docs/erasure.md`.

### At-least-once - consumers must be idempotent

Delivery is at-least-once, so a consumer **can** receive a duplicate - from a
crash after send but before commit, or from a manual redelivery. Consumers must
de-duplicate: **`eventId`** (stable per outbox event) and **`contentHash`**
(stable per submission) are the idempotency keys. Processing the same `eventId`
twice must be a no-op. (Consumer-side idempotency is the consumer's
responsibility; qcms documents it but does not implement it.)

### SSRF at delivery time (defense-in-depth)

The target URL is re-checked against the SSRF policy (same rules and
`QCMS_WEBHOOK_ALLOW_PRIVATE` override as config time) immediately before every
POST. This is **defense-in-depth on the literal URL** and does **not** fully close
DNS rebinding - a hostname that passed can resolve to a private address at fetch
time. Fully closing it requires resolving the host and pinning the delivery
socket to the vetted IP, which is out of scope for launch; the config-time check,
the delivery-time re-check, and the `QCMS_WEBHOOK_ALLOW_PRIVATE=false` default are
the shipped controls.

## Verifying a delivery - consumer recipe

Recompute the HMAC over `` `${X-QCMS-Timestamp}.${rawBody}` `` with your webhook
secret and compare (constant-time) to the hex after `v1=`. Verify against the
**raw request bytes**, before any JSON re-serialization. Reject if the timestamp
is too old (e.g. > 5 minutes) to bound replay.

**Node**

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function verify(secret, headers, rawBody) {
  const ts = headers["x-qcms-timestamp"];
  const sig = headers["x-qcms-signature"]; // "v1=<hex>"
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // replay window
  const expected = "v1=" + createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
```

**.NET**

```csharp
using System.Security.Cryptography;
using System.Text;

static bool Verify(string secret, string timestamp, string signature, string rawBody)
{
    if (Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - long.Parse(timestamp)) > 300)
        return false; // replay window
    using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
    var mac = hmac.ComputeHash(Encoding.UTF8.GetBytes($"{timestamp}.{rawBody}"));
    var expected = "v1=" + Convert.ToHexString(mac).ToLowerInvariant();
    return CryptographicOperations.FixedTimeEquals(
        Encoding.UTF8.GetBytes(signature), Encoding.UTF8.GetBytes(expected));
}
```

## Operations - dead-letters and redelivery (task 025)

Delivery failures are visible and recoverable through the admin surface (035
renders this). Both routes carry the `webhooks:manage` SEC-5 scope - the launch
taxonomy has no dedicated operations scope, so delivery-ops reuse the same
authority that configures the webhooks (a `webhooks:operate` split is Phase 4).
They sit behind the internal service-token gate (SEC-4) and admin-auth; a
public-only process has no admin group, so they 404 (ADR-09).

| Route                                                    | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/outbox/dead-letters`                         | List dead-lettered deliveries newest-first, each with its `eventId`, `eventType`, `webhookId`, `formId`, `url`, `attempts`, and `lastError` (attempt history). The queue spans forms, so each row names its own form (#305) - redelivery is form-scoped, and without it a caller reading this list would hold an id it had no way to build a legal call for. **Cancelled deliveries are excluded** (059): the queue is a worklist of rows being offered back for redelivery, and a cancelled row may never be sent.                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /admin/forms/:id/deliveries/:deliveryId/redeliver` | `409 DELIVERY_NOT_REDELIVERABLE` when the delivery is cancelled or its event's payload has been redacted - erasure reached this event (ADR-17 as amended 2026-08-02), or its payload aged out of the redelivery window (#329). Either way the response it carries is no longer held, so it is never re-sent; the code names the state rather than the cause, because the two are indistinguishable from the row and an operator can act on neither differently. Otherwise: reset one dead-lettered **delivery** (`:id` is the **form**, `:deliveryId` the delivery) to due-now - clears the dead-letter flag, resets attempts and the whole last-attempt record, and the next pass re-attempts it. `404` if unknown, **and the same `404` when the delivery belongs to another form** (#305): the scope is part of the query, so a cross-form id is indistinguishable from one that was never issued. |
| `GET /admin/forms/:id/deliveries?limit=`                 | (035) One form's recent deliveries, newest first, each with its derived `status` (`delivered` / `cancelled` / `deadLettered` / `pending`), `attempts`, `lastError`, `cancelledAt`, `cancelledReason`, and the last-attempt record above - `lastStatus`, `latencyMs`, `requestHeaders` (signature masked), `responseSnippet`. Default 50, capped at 200.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

A dead-letter is a single `(event, webhook)` delivery, not the whole event:
redelivering one webhook does not touch its siblings for the same event.

### Payload lifetime, and what erasure does to it (ADR-17 as amended, task 059)

`outbox.payload` for a `response.submitted` event carries the respondent's **whole
locked answer set**, written in the submit transaction and read back by the delivery
pass. It is QCMS's own copy of the answers, and erasure reaches it:

- **Erasing a session redacts its outbox payloads in place** - envelope kept
  (`sessionId`, `formId`, `formVersion`, `submittedAt`, `contentHash`), `answers`
  removed, `payload_redacted_at` stamped. The row survives as the audit record of an
  event that existed; nothing deletes an outbox row.
- **Every undelivered delivery for that session is terminally cancelled**
  (`cancelled_at`, `cancelled_reason = 'session_erased'`), whether it was pending or
  dead-lettered. A **delivered** row is left alone: that event has already left, and
  the consumer's copy is theirs to erase as an independent controller.
- **Both claim queries enforce it.** The fan-out claim skips redacted events, so a
  session erased before its event was materialized never gets a delivery row; the
  delivery claim skips cancelled rows and redacted payloads. A redacted payload has no
  path to the transport whatever a future caller does.

Outside erasure, an outbox row's payload lives **indefinitely** once delivered - there
is no retention sweep for it yet (issue #329, which reuses the redaction mechanism
above). Plan your database retention accordingly.

**There is no bulk-redelivery route.** The admin's "Send all again" loops over the ids
the operator can see and reports queued and refused separately, which is what lets a
partly-broken queue say so instead of failing whole or claiming whole.

**`attempts` counts FAILED attempts.** That is what the backoff schedule reads it as,
so a delivery that succeeded first time reads `0`. The admin labels the column "failed
attempts" rather than redefining the counter, which would have changed the retry
schedule's input.

### What an operator does with it (task 035)

The admin renders both of these on two screens. Per-form webhook configuration and the
delivery dashboard live on the form's **Webhooks** tab; the dead-letter queue is
deployment-wide and lives at **/webhooks**, because the operator question it answers
("is anything stuck") is not about one form. The loop the two support is: see the
dead-letter and its `lastError`, open the delivery detail to see the request that was
sent and the response that came back, fix the target (Change address, or fix the consumer),
then redeliver - per item or in bulk. A redelivered item is **queued** for the next
delivery pass, not delivered by the button, and the confirmation says so.

## Config (task 017, extended by 024/025)

| Env var                                             | Meaning                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| `QCMS_APP_KEY`                                      | AES-256-GCM key material for at-rest secret encryption (≥32 chars).       |
| `QCMS_PORTAL_BASE_URL`                              | Absolute http(s) portal base URL (used for secure-link URLs).             |
| `QCMS_WEBHOOK_ALLOW_PRIVATE`                        | SSRF override (default `false`); applied at config **and** delivery time. |
| `QCMS_WEBHOOK_TIMEOUT_MS`                           | Per-delivery request timeout in ms (default `10000`).                     |
| `QCMS_WEBHOOK_BATCH_SIZE`                           | Max deliveries processed per pass (default `20`).                         |
| `QCMS_OUTBOX_INTERVAL_MS` / `QCMS_OUTBOX_JITTER_MS` | Deliverer poll interval and per-tick jitter (017).                        |
