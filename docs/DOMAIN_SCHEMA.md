# QCMS - Domain Schema Design

**Status:** authoritative · companion to `ARCHITECTURE.md` §3–4
**Owner package:** `@roonga/qcms-core` (all types are Zod schemas; TypeScript types are inferred, never hand-written)

This document defines the domain model - the layer that governs _meaning_. Nothing here knows about A2UI, HTTP, or Postgres. Storage shapes live in `@roonga/qcms-db`; rendered shapes live in `@roonga/qcms-a2ui-compiler`; both derive from this model and never feed back into it.

---

## 1. Entity map

```mermaid
erDiagram
    QUESTION ||--|{ QUESTION_VERSION : "has versions"
    FORM ||--o| FORM_DRAFT : "has at most one open draft"
    FORM ||--|{ FORM_VERSION : "has published versions"
    FORM_DRAFT }o--o{ QUESTION_VERSION : "pins (mutable while drafting)"
    FORM_VERSION }o--o{ QUESTION_VERSION : "pins (frozen at publish)"
    FORM_VERSION ||--|{ SESSION : "is answered under"
    SESSION ||--o{ ANSWER : "appends"
    SESSION ||--o| SUBMISSION : "locks into"
    SESSION ||--o| ERASURE_TOMBSTONE : "may erase into (ADR-17)"
    SUBMISSION ||--|| OUTBOX_EVENT : "emits response.submitted"

    WORKSPACE ||--o{ QUESTION : "owns"
    WORKSPACE ||--o{ FORM : "owns"

    WORKSPACE {
        string workspaceId PK "better-auth's organization row (ADR-41, Q32)"
        boolean isShared "the org-wide question library; at most one per installation"
        datetime archivedAt "archived, never deleted (ADR-41)"
    }
    QUESTION {
        string questionId PK "stable forever, never reused (R6)"
        string slug "human handle, unique installation-wide"
        string workspaceId FK "exactly one owning workspace (ADR-41)"
    }
    QUESTION_VERSION {
        string questionId FK
        int version PK "immutable once referenced by any FORM_VERSION"
        json definition "QuestionDefinition"
    }
    FORM {
        string formId PK
        string slug "unique installation-wide, so /f/{slug} needs no workspace segment"
        string workspaceId FK "exactly one owning workspace (ADR-41)"
        string defaultLocale
    }
    FORM_DRAFT {
        string formId FK
        json definition "FormDefinition (mutable)"
    }
    FORM_VERSION {
        string formId FK
        int version PK
        json definition "FormDefinition (frozen)"
        json compiled "A2UI documents (audit copy, served - ADR-18)"
        string versionStamps "compilerVersion + a2uiSpecVersion + semanticsVersion"
        datetime publishedAt
    }
    SESSION {
        string sessionId PK
        string formId FK
        int formVersion FK "pinned at creation, never changes (I4)"
        string accessMode "anonymous | secure_link | (otp | social: phase 4)"
        datetime expiresAt
    }
    ANSWER {
        string sessionId FK
        string questionId
        json value "canonical AnswerValue (§2.4); null on a retraction"
        boolean retracted "tombstone: the respondent cleared this answer (ADR-33)"
        datetime answeredAt "append-only; latest wins"
    }
```

Two relationships carry the whole audit story: a **session pins a form version at creation** and never migrates, and **answers are append-only** with current-state defined as latest-per-`questionId`. Everything else is derivable. (ADR-17 amends append-only with exactly one exception: whole-session erasure, which deletes and tombstones - there is still no UPDATE path anywhere. ADR-33 adds no exception: clearing an answer _appends_ a retraction row, which the latest-wins rule resolves to unanswered.)

## 2. Core value types

### 2.1 Localized text (ADR-11)

Every human-readable field is a locale map. Launch UX writes and reads only the form's `defaultLocale`; the shape makes languages a feature, not a migration.

```ts
const LocalizedText = z.record(LocaleCode, z.string());
// { "en": "Date of birth" }  - publish validates completeness for defaultLocale only
```

### 2.2 Question definitions

`questionId` is identity; `version` is content. The type union is closed per core release; adding a type is a versioned core change (never `ALTER TABLE`, per ARCHITECTURE §3). Note `ChoiceOption` is declared **before** the union that references it (v1 had the order reversed - a TDZ error if transcribed literally).

```ts
const ChoiceOption = z.object({
  optionId: OptionId, // stable within the question; rules reference these
  label: LocalizedText,
  exclusive: z.literal(true).optional(), // ADR-46: the one option that stands alone
});

const QuestionBase = z.object({
  questionId: QuestionId, // stable forever; never reused for a different meaning (R6)
  label: LocalizedText,
  help: LocalizedText.optional(),
  required: z.boolean().default(false),
});

const QuestionDefinition = z.discriminatedUnion("type", [
  QuestionBase.extend({
    type: z.literal("shortText"),
    constraints: z
      .object({
        minLength: z.number().int().optional(),
        maxLength: z.number().int().optional(),
        pattern: z.string().optional(),
      })
      .prefault({}),
  }),
  QuestionBase.extend({
    type: z.literal("longText"),
    constraints: z
      .object({
        minLength: z.number().int().optional(),
        maxLength: z.number().int().optional(),
      })
      .prefault({}),
  }),
  QuestionBase.extend({
    type: z.literal("number"),
    constraints: z
      .object({
        min: z.number().optional(),
        max: z.number().optional(),
        integer: z.boolean().default(false),
        decimalPlaces: z.number().int().min(1).max(6).optional(),
      })
      .prefault({}),
  }),
  QuestionBase.extend({
    type: z.literal("date"),
    // DateBound = ISODate | { relativeTo: "today", offset?: { unit, amount } }
    constraints: z.object({ min: DateBound.optional(), max: DateBound.optional() }).prefault({}),
  }),
  QuestionBase.extend({ type: z.literal("boolean") }),
  QuestionBase.extend({ type: z.literal("singleChoice"), options: z.array(ChoiceOption).min(1) }),
  QuestionBase.extend({
    type: z.literal("multiChoice"),
    options: z.array(ChoiceOption).min(1),
    constraints: z
      .object({
        minSelected: z.number().int().optional(),
        maxSelected: z.number().int().optional(),
      })
      .prefault({}),
  }),
]);
```

Constraints objects use `.prefault({})` (Zod 4: `.default` returns its value verbatim, `.prefault` parses it so inner defaults like `integer: false` apply).

**Date bounds relative to today (task 127, ADR-45).** A `date` question's `min` or `max` is either a literal `ISODate` or a relative bound, `{ relativeTo: "today", offset?: { unit: "days" | "months" | "years", amount } }`. `amount` is a non-zero integer, negative for an interval before today, capped per unit at 200 years, 2,400 months and 73,050 days. A bare `{ relativeTo: "today" }` is today itself. The kernel reads no clock: `validateAnswer` and `prepareSubmission` take the day as a named argument (`ValidationContext.today`) and refuse with `TODAY_NOT_SUPPLIED` (constraint `today`) when a relative bound is present and no day is given, so a misconfigured caller fails loudly instead of letting the bound lapse. `resolveDateBound(bound, today)` is the one resolution path; day arithmetic is proleptic Gregorian, a month or year offset clamping to the target month's last day (31 Jan minus one month is 28 or 29 Feb). Resolved bounds are clamped to `0001-01-01` and `9999-12-31`.

`MIN_ABOVE_MAX` is still decided at parse where it can be: two literals compare directly, and two relative bounds in the same unit compare by `amount`. A literal against a relative bound, or two relative bounds in different units, depends on the day and so is judged nowhere at parse; `compileDraft` raises the `DATE_BOUNDS_NOT_COMPARABLE` publish **warning** instead. Two per-bound refusals are parse errors: `DATE_OFFSET_AMOUNT_ZERO` and `DATE_OFFSET_ABOVE_CAP`, both at path `["constraints", field, "offset", "amount"]`.

A relative bound compiles **in relative form** (ADR-18's amendment): the compiler reads no clock, so a form's stored bytes are the same on any day, and the resolved day reaches the client as a served value. A submission locked against a relative bound records the day it was judged on as `LockedSubmission.evaluatedOn`, inside the hashed content, so an audit can re-derive the bound that was applied. The day itself comes from one installation-wide setting, `QCMS_TIME_ZONE` (default `UTC`), read at the API edge; it is the one external input validation takes.

**A number's decimal scale (task 124, the decimals Note on ADR-32).** `decimalPlaces` is a scale of 1 to 6 places, optional and **absent rather than defaulted**: `0` is refused because `integer: true` stays the one spelling of a whole number, and the two are refused together. The storage encoding does not move (§2.4): a value stays a finite IEEE double, reporting, export and rule comparison are untouched, and an accepted `12.5` is stored and emitted as `12.5` rather than padded to the scale. `validateAnswer` tests a value with `Number(value.toFixed(n)) === value`, which asks whether it is the double nearest a decimal of at most `n` places; multiplying by a power of ten is wrong on doubles (`0.57 * 100` is `56.99999999999999`) and is not used. A value computed in floating point (`0.1 + 0.2`) is refused, correctly: it is not a two-place decimal. **Above about 2^46 the check cannot refuse**, the gap between doubles there exceeding a hundredth, so no finer value is representable; a `max` the form can defend is what keeps amounts below it. Both bounds are refused when finer than the scale, because the HTML step base is `min` when present, so an off-scale `min` would make every on-scale value a step mismatch in the browser. The scale compiles to the control's `step` (`docs/a2ui-mapping.md`), which is the whole of what a compiled document says about it.

**Consent (ADR-36).** `boolean` is the one type whose `constraints` object is optional rather than prefaulted, and it holds one key. `requiredTrue: true` says the answer must be `true` to be valid; absent is the only other state, so no existing definition gains the object and nothing dispatches on its presence. It needs `required: true` beside it (`REQUIRED_TRUE_WITHOUT_REQUIRED`), because presence stays `required`'s job and an unticked box is absence rather than a false answer, and it refuses a `noLabel` (`CONSENT_NO_LABEL_NOT_ALLOWED`), because the respondent is shown one checkbox labelled by `yesLabel` and there is no No answer to label. A posted `false` is refused by `validateAnswer` as `MUST_BE_TRUE`, so the ledger holds `true` or a retraction and never a recorded refusal. Publish refuses a consent question with no `yesLabel` (`CONSENT_LABEL_MISSING`) or in a table column (`CONSENT_COLUMN_NOT_ALLOWED`, §4.1), and warns on a rule whose condition tests such a question for `false` (`CONSENT_CONDITION_NEVER_MATCHES`). On a consent question `requiredTrue` replaces `required` as the authorable message key.

**Cross-field refinements (task 003).** Parsing reports _all_ violations, each as a typed error with code and path: `minLength ≤ maxLength` (`MIN_LENGTH_ABOVE_MAX_LENGTH`) · `min ≤ max` for number and date (`MIN_ABOVE_MAX`) · `minSelected ≤ maxSelected ≤ options.length`, incl. the transitive `minSelected ≤ options.length` when `maxSelected` is absent (`MIN_SELECTED_ABOVE_MAX_SELECTED`, `MAX_SELECTED_ABOVE_OPTION_COUNT`, `MIN_SELECTED_ABOVE_OPTION_COUNT`) · a number's `decimalPlaces` not beside `integer: true` (`DECIMAL_PLACES_WITH_INTEGER`) and no `min` or `max` finer than it (`BOUND_EXCEEDS_DECIMAL_PLACES`) · unique `optionId`s within a question - across questions they may repeat, `optionId` is question-scoped (`DUPLICATE_OPTION_ID`) · option labels non-empty for at least one locale (`OPTION_LABEL_EMPTY`) · pattern safety below (`PATTERN_INVALID`, `PATTERN_UNSUPPORTED`). Structural failures carry `INVALID_QUESTION_DEFINITION`.

**Safe `pattern` subset (task 003, implemented in `@roonga/qcms-core` `safe-pattern.ts`).** qcms bundles no RE2; patterns run on the JavaScript backtracking engine when answers are validated (task 009), so definitions accept only a subset that cannot backtrack catastrophically. Compilability is validated at parse under the `u` flag (`PATTERN_INVALID` if it does not compile). Within the subset (`PATTERN_UNSUPPORTED` otherwise):

- **Supported:** literals and escaped metacharacters; `.`; anchors `^` `$` and `\b` `\B`; character classes `[...]`/`[^...]` with ranges; class escapes `\d \D \w \W \s \S`; unicode escapes `\uXXXX`/`\u{...}` and properties `\p{...}`/`\P{...}`; alternation `|`; groups `(...)`, `(?:...)`, `(?<name>...)`; quantifiers `* + ? {n} {n,} {n,m}` (greedy or lazy).
- **Rejected:** backreferences (`\1`…`\9`, `\k<name>`) and lookahead/lookbehind assertions (the constructs RE2 excludes); unbounded quantifiers (`*`, `+`, `{n,}`) applied to a group whose body contains a quantifier or an alternation (the `(a+)+` / `(a|ab)*` shapes - bounded repetition of such groups is capped at `{..32}`); finite quantifier bounds above 1000; patterns longer than 256 characters.

The composite-group rules are deliberately conservative: some rejected patterns are harmless, but every accepted pattern is linear-time-safe on a backtracking engine.

**Browser compatibility of `pattern`, and where it is enforced (issue #53, Code Owner 2026-09-02).** A browser compiles the HTML `pattern` attribute with the **`v`** flag, whose character-class grammar is strictly narrower than the `u` semantics above: a bare `-` at the edge of a class (`[A-Za-z .,'-]`, which occurs throughout this repository's own corpus) is a literal under `u` and a `SyntaxError` under `v`, so the browser drops native validation for the field and logs an error. The stance is **reject-new-only**, and the enforcement point is what implements it:

- **The authoring API refuses a v-invalid pattern** on any new or edited definition (`requireDefinition` in the questions slice, `PATTERN_NOT_BROWSER_SAFE`), naming why and offering `toVSafePattern`'s equivalent spelling where one is provably meaning-preserving. The admin surfaces the same suggestion live on the pattern field before a save is attempted.
- **`checkSafePattern` is unchanged**, and deliberately so. It runs inside `QuestionDefinition`'s refinements, which every stored definition, seed fixture and golden-corpus input also parses through; refusing there would retroactively invalidate content that is already published and serving correctly (R1) and would change what the append-only corpus compiles (ADR-18).
- **Stored patterns keep serving**, repaired on their way to the DOM by the renderer's normalize-or-omit path (issue #52). That path stays: published A2UI is immutable and keeps its original `pattern` forever.
- The **silent `u`/`v` divergence** for `&&` and `--` inside a class (`[a&&b]` compiles under both and means different things under each) is a publish **warning**, not a refusal - see §4.1. Refusal and warning are deliberately distinguishable outcomes: invalid is refused, ambiguous-but-legal is advised on.

**Published format patterns (issue #1295, Code Owner 2026-11-16).** A `pattern` stays a plain expression on the question: there is no `format` field, no kernel resolution step, and no change to the definition. What exists instead is a vetted set, `FORMAT_PATTERNS` in `@roonga/qcms-core` (`format-patterns.ts`), which the admin's constraints panel offers. The assistant's email, phone and postcode recipes quote these entries verbatim, and `apps/api/src/features/agent/prompts.test.ts` fails the moment one stops quoting the published expression, cap or message, so the recipes and the table cannot drift apart again. Each entry carries the expression, its companion `maxLength`, one `example` and the plain-words `message`; applying one in the admin writes the pattern, the `maxLength` and `messages.pattern` in a single patch, because a cap left behind from an earlier format would refuse values the new pattern accepts (Code Owner, 2026-11-18). `packages/core/src/format-patterns.test.ts` proves every entry is inside the safe subset above, compiles under `v`, carries no `&&`/`--` ambiguity, is anchored at both ends, parses as a `shortText` constraint, and accepts and rejects a named corpus. The admin restates the same table in `apps/admin/lib/questions/format-patterns.ts` because the admin runs no kernel code (R2); its own test fails the moment the two disagree. Adding an entry is a change to the kernel table, the admin restatement, the admin's `questions.format.*` labels and the recipe that hands it to the assistant, together - the admin test names any one of the first three that is missing, and the prompt test names the recipe.

The set is shape-checking, not existence-checking, and each shape is deliberately a little looser than its standard:

| Name          | Shape                                                                                                  | Source, and where the entry is deliberately looser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`       | one `@`, a dot after it, a two-character-or-longer final label; `maxLength` 254                        | WHATWG's own [valid email address](https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address) expression ends `(?:...)*` over a group holding a quantifier, which the safe subset refuses outright, so the entry checks the structure a typo breaks instead. The final label bars a dot of its own, or the `{2,}` would be met by a label that merely contains one and `a@example.co.c` would pass. It is **stricter** than WHATWG in one way (a dotless domain such as `user@localhost` is refused) and far looser in others. The 254 cap is RFC 3696 [errata 1690](https://www.rfc-editor.org/errata/eid1690) (verified), which derives it from RFC 5321 §4.5.3.1.3's 256-octet path and §4.1.2's `Path = "<" ... Mailbox ">"`.                                                                                                                                                                                                                                                                                                                                    |
| `phone`       | 7 to 15 digits, an optional leading `+`, spaces, brackets and hyphens anywhere                         | ITU-T E.164 (02/2026) §6.1: the maximum "should be 15 (excluding the international prefix)". E.123 §7.1 makes `+` a procedural symbol rather than a digit, and §7.2 and §9.1 rule brackets and hyphens out of _international_ notation while footnote 3 to §7.2 records national hyphen use - so the entry accepts them, because respondents write national numbers. The floor of 7 is a judgement, not a standard: E.164 states no minimum.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `postcode-au` | four digits                                                                                            | Australia Post, [Australia Post Data Guide](https://auspost.com.au/content/dam/auspost_corp/media/documents/australia-post-data-guide.pdf) (effective 31 August 2026): "it will always contain a 4-digit postcode number, e.g., 3001, 0832". Leading zeros are real, which is why this is never a `number` question.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `postcode-ca` | `ANA NAN`, space optional, either case, excluding D/F/I/O/Q/U everywhere and W/Z in the first position | Canada Post, [Addressing guidelines - Postal codes](https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/postal-codes.page), for the `ANA NAN` form and the 18 valid first characters. The excluded letters are stated in the [Postal Code Conversion File Reference Guide](https://www.canadapost-postescanada.ca/cpc/doc/en/marketing/postal-code-conversion-file-reference-guide.pdf) hosted on that domain, authored by Statistics Canada; Canada Post states no such rule in its own guidelines. Canada Post asks for the separating space, so the entry accepts a missing one rather than refusing a respondent who omits it.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `postcode-gb` | the six outward shapes plus the `NAA` inward code, space optional, either case, and `GIR 0AA`          | Royal Mail, _Programmers' Guide_ edition 7 version 6, Table 16, which lists exactly `AN ANN AAN AANN ANA AANA` and records `GIR 0AA` as the single third-position-`R` code. **Ours is the looser choice, deliberately**: the entry omits every per-position letter exclusion, so a valid but unusual postcode is never refused. The published [GOV.UK Bulk Data Transfer](https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/488478/Bulk_Data_Transfer_-_additional_validation_valid_from_12_November_2015.pdf) §3.1 expression is looser than Royal Mail too but not as loose as this: it does bar `I` and `Z` in the second alpha position (`[A-Ha-hJ-Yj-y]`), while leaving Royal Mail's other rules alone (`Q`, `V`, `X` out of the first position, the restricted third-position set, and `C I K M O V` out of the inward code). That expression is not reused verbatim either: its top-level `\|` is unbracketed, so `^` anchors only its `GIR 0AA` branch, and it requires a space the ONS fixed-width format does not store. |
| `postcode-nz` | four digits                                                                                            | NZ Post, _Address Standards_ ADV 358 DF11, the version NZ Post publishes today and dated June 2011, [PDF](https://www.nzpost.co.nz/sites/nz/files/2021-10/adv358-address-standards.pdf): "Postcode is mandatory and is four digits", and "If the Postcode contains a leading zero, this zero must be included." Its live [postcodes page](https://www.nzpost.co.nz/personal/sending-in-nz/postcodes) states both again. The same shape as `postcode-au` and a separate entry all the same, because the message an author gets has to name the right country. Leading zeros are why this is never a `number` question: NZ Post prints `Auckland 620` as an incorrect address for `Auckland 0620`.                                                                                                                                                                                                                                                                                                                                                                                  |
| `postcode-us` | five digits, optionally a hyphen and four more                                                         | USPS _Domestic Mail Manual_ §602.1.8.2, "ZIP+4 - A Complete ZIP Code", published on USPS Postal Explorer: "The correct format for a numeric ZIP+4 code is five digits, a hyphen, and four digits." Cited without a link on purpose: the Postal Explorer page for DMM 602 serves a redirect that some clients cannot follow, so a URL here would read as rotten to whoever next checks it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

Two consequences worth stating. A country's postcode entry is a choice the author makes for the whole question, not something a constraint can read off a country answered elsewhere - that stays out until #1291. And the `maxLength` is a companion, not something the expression enforces: `phone` caps separators only through its `maxLength`, since the digit count is bounded and the separator runs are not.

### 2.3 Form definition

A form is ordered steps of pinned question references, visibility rules and comparisons. Pins are `{questionId, version}` pairs - the question-level versioning of ADR-02 with launch-minimal UX (manual pinning).

```ts
const QuestionRef = z.object({
  questionId: QuestionId,
  version: z.number().int().positive(), // pinned; drafts may float, snapshots never do
});

const Step = z.object({
  stepId: StepId,
  title: LocalizedText,
  items: z.array(QuestionRef).min(1),
});

const Comparison = z.object({
  comparisonId: ComparisonId,
  left: QuestionId, // two questions; never a literal operand
  operator: z.enum(["equals", "lt", "lte", "gt", "gte"]),
  right: QuestionId,
  message: LocalizedText.optional(),
});

const FormDefinition = z.object({
  formId: FormId,
  defaultLocale: LocaleCode,
  title: LocalizedText,
  steps: z.array(Step).min(1),
  rules: z.array(VisibilityRule), // §3
  comparisons: z.array(Comparison).optional(), // ADR-47; absent, never defaulted to []
});
```

**Comparisons between two answers (ADR-47, task 128).** A comparison states that one
answer must stand in a fixed relation to another: an end date on or after a start date, a
confirmed address equal to the first one. It is **form-level, beside `steps` and `rules`,
and deliberately narrow**: two questions of one type, no literal operand, no combinator and
no arithmetic, so the list cannot grow into a second rule engine. It has no effect on
visibility, no rule can read it, and the evaluator never sees it, so `FlowState` is exactly
what it was. Publish refuses a comparison it could never judge: a duplicate
`comparisonId`, a question the form does not pin, two sides of different types, a question
compared with itself, an operator the type does not admit (`equals` on `shortText`,
`number` and `date`; the four ordered operators on `number` and `date` alone), and a pair
whose sides sit in different repetition scopes, because there is no one instance to check
it within. Inside a repeating group it is checked **per live instance** and never across
two. `comparisons` is **absent** from a form that declares none rather than an empty
array, which is what keeps every stored definition parsing to exactly what it parses to
today.

### 2.4 Canonical AnswerValue encodings

Decided at design time because they freeze into snapshots, ledger rows, exports, and rule comparisons. **Implemented by task 002 in `@roonga/qcms-core` (`answer-value.ts`); this is the contract:**

| Question type            | Canonical encoding                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shortText` / `longText` | NFC-normalized string (normalized on parse, not rejected)                                                                                                                 |
| `number`                 | finite IEEE double; `integer` is a validation constraint, not an encoding                                                                                                 |
| `date`                   | timezone-less ISO `YYYY-MM-DD`, validated as a real calendar date; no time, no offset - respondent-local by design; ordering is lexicographic (correct for this encoding) |
| `boolean`                | JSON boolean                                                                                                                                                              |
| `singleChoice`           | `OptionId`                                                                                                                                                                |
| `multiChoice`            | `OptionId[]`, deduplicated, order-preserving                                                                                                                              |

`Comparable` (for `gt/gte/lt/lte`) = number \| date string; cross-type comparison is a typed error and unreachable post-publish (rule type-checking, §3).

**Value equality (ADR-21).** `equals`/`notEquals`/`in` compare canonical encodings: strict equality for scalars (strings after NFC normalization; numbers by IEEE-double equality - authoring guidance warns against `equals` on non-integer number questions), and **set equality** for `multiChoice` arrays (order- and duplicate-insensitive; the canonical encoding is already deduplicated). `in` is membership by this same equality. Containment _within_ a multiChoice answer is expressed with `contains`/`containsAny` (§3), never with `equals`. Implemented and exported as `valuesEqual` (task 002).

**Ordered comparison (task 002).** `compareValues(a, b)` implements the DSL's `gt/gte/lt/lte` over `Comparable`: numbers compare numerically; dates compare **lexicographically on the canonical `YYYY-MM-DD` encoding**, which is equivalent to calendar order for this fixed-width form. Number-vs-date returns a typed `COMPARE_TYPE_MISMATCH` error; any operand outside `Comparable` (boolean, array, non-date string, non-finite number) returns `NOT_COMPARABLE`. Both are unreachable post-publish (rule type-checking) but defined, typed, and never thrown.

**Parse surface (task 002).** Each encoding exports a Zod schema (source of truth; types via `z.infer`) plus a `parseX` helper returning a typed `Result` - `INVALID_TEXT_ANSWER`, `INVALID_NUMBER_ANSWER`, `INVALID_DATE_ANSWER`, `INVALID_BOOLEAN_ANSWER`, `INVALID_SINGLE_CHOICE_ANSWER`, `INVALID_MULTI_CHOICE_ANSWER`, `INVALID_ANSWER_VALUE` (union), `INVALID_COMPARABLE`. Parsing normalizes rather than rejects where the contract says so: text is NFC-normalized on parse; multiChoice arrays are deduplicated preserving first-occurrence order. Error messages never echo answer values (SECURITY_DESIGN: answer values are never logged).

## 3. Rules DSL (ADR-03, semantics per ADR-16)

A closed, typed condition language. Closed is the feature: it makes publish-time validation against pinned question versions possible, keeps evaluation deterministic and auditable, and lets a visual builder emit the format later. Nesting depth is capped at **8**, publish-validated.

```ts
const Condition: z.ZodType<Condition> = z.lazy(() =>
  z.discriminatedUnion("op", [
    z.object({ op: z.literal("equals"), questionId: QuestionId, value: AnswerValue }),
    z.object({ op: z.literal("notEquals"), questionId: QuestionId, value: AnswerValue }),
    z.object({ op: z.literal("in"), questionId: QuestionId, values: z.array(AnswerValue).min(1) }),
    z.object({ op: z.literal("gt"), questionId: QuestionId, value: Comparable }),
    z.object({ op: z.literal("gte"), questionId: QuestionId, value: Comparable }),
    z.object({ op: z.literal("lt"), questionId: QuestionId, value: Comparable }),
    z.object({ op: z.literal("lte"), questionId: QuestionId, value: Comparable }),
    z.object({ op: z.literal("answered"), questionId: QuestionId }),
    z.object({ op: z.literal("contains"), questionId: QuestionId, value: OptionId }), // multiChoice only (ADR-21)
    z.object({
      op: z.literal("containsAny"),
      questionId: QuestionId,
      values: z.array(OptionId).min(1),
    }), // multiChoice only (ADR-21)
    z.object({ op: z.literal("and"), conditions: z.array(Condition).min(1) }),
    z.object({ op: z.literal("or"), conditions: z.array(Condition).min(1) }),
    z.object({ op: z.literal("not"), condition: Condition }),
  ]),
);

const VisibilityRule = z.object({
  ruleId: RuleId,
  when: Condition,
  show: z.array(z.union([QuestionId, StepId])).min(1),
});
```

**Containment operators (ADR-21):** `contains` is true when the multiChoice answer includes the given `optionId`; `containsAny` when it includes at least one listed `optionId`. Both are type-valid only against `multiChoice` questions - publish rejects other uses (`RULE_TYPE_MISMATCH`). `equals` on multiChoice is whole-answer **set equality** (§2.4), not containment.

**Visibility semantics:** targets listed in _any_ rule are **conditional** - hidden by default, shown when at least one targeting rule matches. Items never targeted by a rule are unconditionally visible. A `StepId` target expands to all its questions.

**Implementation (task 005, `@roonga/qcms-core`).** `Condition`/`VisibilityRule` are exported with typed parse helpers; the depth cap (`CONDITION_MAX_DEPTH = 8`) is validated at parse with `RULE_DEPTH_EXCEEDED`, and `parseFormDefinition` validates every rule entry in place. The publish-time graph machinery lives alongside as pure functions over a `FormDefinition`: `documentOrder`, `ruleReferences`, `ruleTargets` (a `StepId` target expands to the step's questions), `analyzeRuleGraph` (typed `RULE_BACKWARD_TARGET`/`RULE_CYCLE` findings, invariant I10), and `checkRuleTypes(form, resolveQuestion)` (typed `RULE_TYPE_MISMATCH`/`DANGLING_OPTION_REF` findings; the injected lookup keeps the kernel I/O-free, R3). `compileDraft` (008) runs them at publish; the admin editor (033) runs them live.

**Evaluation semantics (ADR-16, frozen with each snapshot as `semanticsVersion = 1`):**

1. Evaluation is a **single forward pass in document order** - not a fixpoint. This is well-defined because publish rejects any rule whose targets do not appear strictly _after_ every question its condition references (`RULE_BACKWARD_TARGET`) and any cycle in the reads→shows graph (`RULE_CYCLE`).
2. Conditions over unanswered questions are `false`, except `answered`, which is the explicit existence test. This includes `notEquals`: an unanswered question does not satisfy `notEquals` - the condition is `false`, not `true`.
3. Answers of questions evaluated as _hidden_ are excluded from all subsequent condition evaluation and from the locked submission - well-defined because a referenced question's visibility was settled earlier in the walk.
4. Same `(snapshot, answers, rosters)` → same `FlowState`, forever. Changing these numbered semantics requires a new `semanticsVersion`; old snapshots evaluate under their recorded version.
5. **A repeating group's span is walked once per live instance** (ADR-42, task 071), within `semanticsVersion` 1. A rule whose `show` target sits inside group G is evaluated once per live instance of G, and a reference to a question inside G resolves to **that instance's** answer; `anyInstance`, `everyInstance` and `instanceCount` read a whole group from outside it, and `everyInstance` over a group with no live instance is **false** by decision rather than vacuously true. The **roster** is the third input and is passed in already derived, never read out of the answer keys, which is why the determinism statement above names it. A form with no repeating group evaluates byte-identically and produces a `FlowState` carrying none of the fields marked optional below.

_(v1 of this document described evaluation as a "pure fixpoint"; that formulation was unsound under hidden-answer exclusion - visibility could oscillate with no unique fixpoint. ADR-16 records the analysis and decision.)_

**Evaluator (task 006, `@roonga/qcms-core` `evaluate-rules.ts`).** `SEMANTICS_VERSION = 1` is exported and stamped into snapshots by `compileDraft` (008). `evaluateRules` dispatches on a snapshot's `semanticsVersion` to the evaluator for that version; `SUPPORTED_SEMANTICS_VERSIONS` lists them (today `[1]`), and a bare `FormDefinition` evaluates under `SEMANTICS_VERSION` (ADR-16's Note). The implemented signature is:

```ts
evaluateRules(
  snapshot: FrozenSnapshot | FormDefinition,
  answers: AnswerMap,                     // ReadonlyMap<QuestionId, AnswerValue> - current answers,
                                          // latest-per-question resolution happens in storage (I5)
  resolveQuestion: ResolveQuestion,       // questionId → pinned QuestionDefinition
): Result<FlowState, EvalError>
```

`resolveQuestion` is the same injected-lookup pattern as `checkRuleTypes` (005): `required` lives on `QuestionDefinition`, not on the form, and the kernel stays I/O-free (R3) - the caller owns loading the pinned versions. It must be a pure lookup; determinism (I7) is over `(snapshot, answers, resolved definitions)`.

```ts
const FlowState = z.object({
  visible: z.array(
    z.object({ stepId: StepId, questionId: QuestionId, instanceId: InstanceId.optional() }),
  ),
  // document then roster order; the `instanceId` KEY is absent outside a group
  visibleSteps: z.array(StepId), // steps contributing ≥1 visible question, PLUS every step-visible
  // step that holds a repeating group (Q30, 2026-10-03: the group's own chrome, its heading and
  // its Add control, is content a respondent can act on, and before this such a step was
  // unreachable). A step with no group whose questions are all rule-hidden renders nothing and is
  // still not listed; a step a STEP RULE hides is not listed either, group or no group
  currentStep: StepId.nullable(), // semantic: first visible step with a visible unanswered *required*
  // question, else the first visible step with work left in it in DOCUMENT order - a visible
  // unanswered question, or a repeating group whose roster is empty (Q30) - else null
  answeredRequired: z.array(QuestionId), // visible required questions with an answer, document order
  missingRequired: z.array(QuestionId), // visible required questions without one, document order;
  // a REPEATED question is listed once and is missing when any live instance of it is unanswered
  complete: z.boolean(), // missingRequired is empty (I9's precondition; the sweep is 009)
  // The four below are ADR-42's, and each is ABSENT ENTIRELY from a form with no repeating group.
  // They are parallel to the fields above rather than replacing them, because widening those would
  // need a `semanticsVersion` bump that cannot be taken; collapsing them is the first job of
  // multi-version evaluation (ADR-16's amendment).
  visibleStepViews: z
    .array(z.object({ stepId: StepId, instanceId: InstanceId.nullable() }))
    .optional(),
  missingRequiredInstances: z
    .array(z.object({ questionId: QuestionId, instanceId: InstanceId.nullable() }))
    .optional(),
  answeredRequiredInstances: z
    .array(z.object({ questionId: QuestionId, instanceId: InstanceId.nullable() }))
    .optional(),
  rosters: z.array(z.object({ groupId: GroupId, instances: z.array(InstanceId) })).optional(),
});
```

Step-level and question-level targeting are separate layers that **AND** together: a `StepId` in a rule's `show` conditions the _step_ (settled at step entry; a hidden step contributes no visible questions regardless of per-question rules), a `QuestionId` conditions only that question (settled at its document position, within a visible step). A question is answered iff the answer map has a **non-blank** entry for it, where blank means an empty or whitespace-only text value (issue #128, the ADR-16 amendment): `answered` is therefore true for falsy answers that are still values (`false`, `0`, `[]`) and false for `""` or `" "`. Blankness settles the presence test only - the stored value is never trimmed or rewritten - and it applies to every operator rather than to `answered` alone, so one question has one answer to "is this answered?".

Totality: the evaluator never throws. Malformed input returns a typed `EvalError` - `INVALID_FORM_DEFINITION`, `UNSUPPORTED_SEMANTICS_VERSION` (a snapshot recording a version this evaluator does not implement), `UNRESOLVED_QUESTION_PIN`, `MALFORMED_ANSWER_VALUE`, `CONDITION_TYPE_MISMATCH` (an operator over incompatible runtime types) - every one unreachable on publish-validated input, and none ever echoes an answer value. Deterministic extensions for unvalidated input: a reference whose visibility is not yet settled at the point of evaluation (backward/self reference, or an id not pinned in the form) reads as unanswered; answer-map keys not pinned in the form are ignored.

## 4. Lifecycles

### 4.1 Form: draft → publish (the aggregate, ADR-01/02/14/16)

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Draft : create form
    Draft --> Draft : edit steps / rules\nrepin question versions
    Draft --> Validating : publish requested
    Validating --> Draft : PublishError[]\n(typed, atomic - nothing persisted)
    Validating --> Compiling : invariants hold
    Compiling --> Published_vN : snapshot frozen\n(definition + compiled A2UI + version stamps)
    Published_vN --> Draft : new draft opened\n(seeded from vN)
    Published_vN --> Closed : closed in ONE environment
    Closed --> Published_vN : reopened there
    note right of Published_vN
        Immutable (R1).
        A new session binds to the version
        RELEASED to its environment
        (ADR-40); in-flight sessions finish
        on the version they started.
    end note
```

**`Closed` is per (form, environment), and that is the whole of the change task 066 made
to this state machine** (Q18, ADR-39's Amendment). It used to be a column on the form,
`forms.status`, so closing stopped new sessions **everywhere**; closing `prod` while a
test run continues is an ordinary operation, so the state moved onto the per-environment
release state as a `closed` flag on `control.form_releases`, read as the newest row for the
pair. `forms.status` and the `form_status` enum are gone, and what a screen calls a form's
status is derived per environment.

Two readings follow from that and are worth stating, because the diagram cannot:

- **The same form is `Published_vN` in one environment and `Closed` in another.** The
  diagram above is one environment's view of the form.
- **Reopening is reopening**, not "a new version". The old transition read
  `Closed --> Draft : reopened via new version`, which described a model where there was
  nowhere to store "open again"; there is now, so reopening appends a row carrying the
  released version forward with the flag cleared, and it is an operation rather than a
  consequence. A **release** into a closed environment does not reopen it: closing is a
  deliberate act and releasing a version is not a request to reopen it.

The `Validating → Compiling → Published` path is one atomic core call, `compileDraft(draft)`:

```mermaid
flowchart LR
    A[FormDraft] --> B{Invariants}
    B -->|"pins resolve and reference\npublished question versions only\n(DANGLING_QUESTION_REF /\nUNPUBLISHED_QUESTION_PIN)"| B
    B -->|"rule refs/targets resolve, incl.\noptionIds against the pinned version\n(DANGLING_QUESTION_REF / _STEP_REF /\n_OPTION_REF)"| B
    B -->|"rule graph forward-only + acyclic -\nanalyzeRuleGraph (ADR-16, I10:\nRULE_BACKWARD_TARGET / RULE_CYCLE)"| B
    B -->|"condition types check against pinned\nversions - checkRuleTypes (ADR-21:\nRULE_TYPE_MISMATCH); nesting depth\ncap (RULE_DEPTH_EXCEEDED)"| B
    B -->|"defaultLocale complete for every\nLocalizedText in form and pinned\nversions (LOCALE_INCOMPLETE); no\nwhitespace-only value in any locale\n(BLANK_LOCALIZED_TEXT)"| B
    B -- any fail --> E["PublishResult.err\nPublishError[] (all errors, not first)"]
    B -- all hold --> C["PublishOutcome:\nFrozenSnapshot (FormDefinition +\nresolved QuestionVersionRecords,\ndeep-frozen clone, + semanticsVersion\n+ schemaVersion)\n+ PublishWarning[] (never blocking)"]
    C --> D["@roonga/qcms-a2ui-compiler\nFormDefinition → A2UI docs/step\n+ compilerVersion + a2uiSpecVersion"]
    D --> F["FormVersion vN\ndefinition + compiled + stamps + publishedAt"]
```

**Publishing ends there, and a release is a second act (ADR-40, tasks 064 and 065).** The
diagram once ended in an `outbox: form.published` node; publishing queues nothing now
(Q60). A version lives once in `control` and is shared by every environment (ADR-18), and
what makes it live somewhere is a **release**: one `control.form_releases` row per release,
naming the environment, the version, who released it and where it was promoted from, with
`form.released` written into that environment's `outbox` in the same transaction (Q49). So
a published version is served nowhere until it is released, and promotion is a record
rather than a copy:

```mermaid
flowchart LR
    F["FormVersion vN\n(one copy, in control)"] --> R1["form_releases\n(test, vN)"]
    F --> R2["form_releases\n(prod, vN)"]
    R1 --> O1["data_test.outbox:\nform.released"]
    R2 --> O2["data_prod.outbox:\nform.released"]
```

**Implementation (task 008, `@roonga/qcms-core` `compile-draft.ts`).** The implemented signature is `compileDraft(draft: DraftInput): PublishResult` with `DraftInput = { definition: FormDefinition, resolveQuestion: (questionId, version) => QuestionVersionRecord | undefined, publishedQuestionVersions: ReadonlyMap<QuestionId, ReadonlySet<number>> }` - the caller supplies both lookups; core never does I/O (R3). On success the `FrozenSnapshot` carries the definition plus the resolved `QuestionVersionRecord` per pin (document order), deep-frozen as a clone (the caller's draft stays editable), stamped `{ semanticsVersion: SEMANTICS_VERSION, schemaVersion: SNAPSHOT_SCHEMA_VERSION }`. Compiled A2UI and its stamps are attached by the API slice using 011's compiler (nodes D/F above are 011/013/022) - core does not import the compiler. Parse-level refinements (duplicate step/question pins, the condition depth cap) are re-checked with structured domain paths, so a hand-built definition still yields a complete publish report.

**Warnings (issue #123).** The success branch is `PublishOutcome = { snapshot: FrozenSnapshot, warnings: readonly PublishWarning[] }`. A warning is **never** blocking and is only ever raised on a draft that produced a snapshot, so a result carrying warnings always carries a snapshot too and a caller that reads only `snapshot` behaves as it did before the channel existed. `PublishWarning` mirrors `PublishError`: a closed union on `code`, a human `message`, and a structured domain path, so the admin renders both through one list. Two codes at launch - `MULTICHOICE_SAME_STEP_TARGET` (a rule reading a multiChoice answer whose target sits on the same step; ADR-31 commits multiChoice on group exit, so the reveal cannot happen while the respondent is still inside the group, and a cross-step target is the ordinary case and never warns) and `PATTERN_CLASS_SET_AMBIGUOUS` (a shortText `pattern` whose character class carries an unescaped `&&` or `--` and compiles under both the `u` and `v` regex flags, meaning different things under each with no error anywhere downstream).

**Blank authored text (issue #366).** `BLANK_LOCALIZED_TEXT` refuses a whitespace-only `LocalizedText` value at publish, naming the question and the locale, and every locale is checked rather than only the default. `LocalizedText` itself stays `z.string().min(1)` and is deliberately not tightened to `.trim().min(1)`: published snapshots are re-parsed on the serving path, so a schema tightening would make an already-published form containing a blank label fail to parse at serve time (R1). It does not remove the need for the portal's positional fallback either - a genuinely absent label remains possible whatever this rule says.

### 4.2 Question versions

The stored shape per version (task 003) - `questionId` is identity, `version` is content; immutability of published versions is enforced by storage + publish (tasks 013/021), not by the schema:

```ts
const QuestionVersionRecord = z.object({
  questionId: QuestionId,
  version: z.number().int().positive(),
  definition: QuestionDefinition, // §2.2
});
```

```mermaid
stateDiagram-v2
    direction LR
    [*] --> QDraft : create / new version
    QDraft --> QDraft : edit definition
    QDraft --> QPublished : question publish
    QPublished --> Referenced : pinned by a published FormVersion
    Referenced --> Referenced : immutable - edits create\nthe next QDraft version
    QPublished --> Deprecated : soft-retire
    Referenced --> Deprecated : soft-retire\n(existing pins unaffected)
    note right of Deprecated
        Deprecated blocks NEW pins only.
        History never breaks: any version
        ever referenced by a published
        form remains resolvable forever.
    end note
```

Launch cut-line (R7): no auto-upgrade, no impact analysis - a draft's pin moves only when the author moves it. The cascade UX arrives in Phase 4 without touching this model.

### 4.3 Session and answers (ADR-07, ADR-17)

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Created : start-session\n(anonymous | secure_link)\npins formVersion
    Created --> InProgress : first answer appended
    InProgress --> InProgress : answer appended\n(insert-only; latest-per-questionId wins)\nrules re-evaluated → FlowState
    InProgress --> Submitted : submit\nvalidate all · lock answer set
    Submitted --> [*]
    Created --> Expired : retention sweep
    InProgress --> Expired : retention sweep
    InProgress --> Erased : ADR-17 erasure\n(any state may erase)
    Submitted --> Erased : ADR-17 erasure\n(delete + tombstone)
    note right of Submitted
        Lock = the audit boundary:
        the answer ledger up to lock
        is the complete history of
        what changed and when.
        Emits response.submitted
        via outbox (at-least-once).
    end note
```

**Answer validation and the submission lock (task 009, `@roonga/qcms-core` `validate-answer.ts` / `prepare-submission.ts`).** `validateAnswer(question, value, context?)` parses the value against the canonical encoding for the question's type (§2.4), then checks **every** constraint (§2.2) and returns all failures - errors carry `{ code, constraint, message, params? }` (codes and `params` are the localization contract, worded by the apps; `params` holds the `limit`, resolved `day` or standalone `optionId` a wording needs; messages are English for logs and may quote constraint bounds but never the submitted value). `required` is not checked there: presence is the submission sweep's concern. The one value-shape rule that is not a §2.2 constraint is `EMPTY_ANSWER_NOT_ALLOWED` (constraint `encoding`): `""` and `[]` are refused for every question, required or not, because empty text and empty selections are absence rather than answers (ADR-33) - the message names the `null` retraction as the way to clear an answer, and the value is refused rather than converted into one. `prepareSubmission(snapshot, answers, rosters?, context?)` performs the I9 sweep over the evaluated flow: every visible required question must hold a valid **non-blank** answer (`MISSING_REQUIRED` - a whitespace-only text value is absence, §3), present non-blank answers for visible questions are re-validated (`INVALID_ANSWER`), hidden questions' answers are excluded from the locked set (I6), and answer keys not pinned in the form are rejected (`UNKNOWN_QUESTION`, ledger-drift defense). The resulting `LockedSubmission` is `{ answers, flowState, evaluatedOn?, contentHash }` - answers in document order, values canonical; `evaluatedOn` is present only when the snapshot holds a date bound relative to today (§2.2) and records the day the sweep judged it on - where `contentHash` is the lowercase-hex SHA-256 (WebCrypto, fetch-pure) of `canonicalJson` over the same content minus the hash: JSON with object keys sorted lexicographically at every depth, arrays in order, no whitespace, primitives exactly as `JSON.stringify`. The golden hash for the §6 insurance submission is committed in the core fixture set (`fixtures/submissions/insurance-golden.json`); a mismatch on any machine or Node version is canonicalization drift.

**Ordering, now that a question can be answered more than once (ADR-42, task 075).** The locked set's order is **document order for questions and roster order for instances**: one entry per `(visible question, live instance)`, the instances of a group in the order the roster minted them, with removed instances absent (I6 as ADR-42 reuses it). A `LockedAnswer` inside a group carries an `instanceId`; outside one the key is **absent** rather than null. `canonicalJson` preserves array order, and its own contract says order is meaning, so **a form with no repeating group produces a byte-identical `LockedSubmission` and therefore a byte-identical `contentHash`** - which the committed insurance golden hash above asserts for free, and which is also why the hash is not a second thing to keep in step. The same order reaches the webhook payload's `answers` member (`docs/webhooks.md`) and the reporting view's per-group array (`docs/reporting-view.md`), because both are projections of this set rather than re-derivations of it.

**The option that stands alone (task 125, ADR-46).** A `multiChoice` option may carry `exclusive: true`, at most one per question and never on a `singleChoice`. `validateAnswer` refuses a deduplicated selection holding it and any other option with `EXCLUSIVE_OPTION_COMBINED`, constraint `exclusive`, and the submission sweep refuses it again. **Both count bounds read the ordinary options only:** parse counts them for `MIN_SELECTED_ABOVE_OPTION_COUNT` and `MAX_SELECTED_ABOVE_OPTION_COUNT`, and `validateAnswer` counts the ordinary ticks of whatever was selected. A selection holding the standalone option beside others is therefore weighed by those others, so `EXCLUSIVE_OPTION_COMBINED` may be its only refusal or may be followed by a count bound. The standalone option on its own waives `minSelected` and `maxSelected` alike, and each half is coded rather than implied, because its zero ordinary ticks are not what the bound wants. The minimum's half carries any positive `minSelected`. The maximum's half shows only below zero: neither bound has a lower bound at parse, so `maxSelected: -1` parses, and only the waiver lets a lone tick through it. Parse is not tightened to make that unreachable, because a definition that parses today keeps parsing. `exclusive` joins `ValidationMessageKey`, authorable only on a question that has such an option. Rules are untouched: the evaluator never sees the marker, so `equals [opt_none]` and `contains opt_none` read the answer as they always have (ADR-21).

**The comparison half of the sweep (task 128, ADR-47).** A comparison is enforced at
**Submit alone**, never at answer save: `validateAnswer` judges one answer against its own
question, and a comparison is a statement about two, which the respondent cannot satisfy
while still filling the first of them in. `prepareSubmission` checks each comparison after
the per-question pass and before the repeat-count refusals, over the answers that pass
**accepted**: a side that is hidden (I6), unanswered, blank or individually invalid leaves
the comparison **unjudged rather than failed**, because a `COMPARISON_FAILED` beside the
refusal that already names the real problem would be noise. A failure is one
`COMPARISON_FAILED` naming `comparisonId`, `leftQuestionId`, `rightQuestionId` and, inside
a repeating group, the `instanceId` it failed in; the message never quotes an answer value,
on ADR-32's terms. Equality is the engine's one equality (`valuesEqual`, exact on the NFC
string), and the ordered operators are its one ordering (`compareValues`), so a comparison
and a rule reading the same two answers can never disagree.

**The validation golden corpus (task 123, ADR-18's phase-4 batch Note).** Both enforcement moments are frozen as data under `packages/core/golden/validation/`, in two guarded halves: `answers/` pins `validateAnswer` outcomes as `{ definition, value, today?, expected }`, one file per scenario, and `submissions/` pins `prepareSubmission` sweeps against a published form. The runner is `packages/core/src/validation-corpus.test.ts`, so a new constraint adds a scenario file and nothing else. Both halves are in `GUARDED_PREFIXES`, so the corpus is append-only by CI rather than by prose; each half's `CORPUS.md` carries its format, what a scenario pins and what it deliberately does not, and stays editable so an amendment can be written into it. A scenario pins codes, constraints and ids, never the built-in message: a message is presentation content an author overrides per constraint (ADR-32) and the catalogue localizes.

**The snapshot stamp (task 123).** `SNAPSHOT_SCHEMA_VERSION` is **3**, and it is a constant only: nothing persists or dispatches on it, no migration is written for it, and published snapshots serve unchanged. The phase-4 engine batch moves it once, for the whole batch, because `FormDefinition` and three question types gain optional fields; every one of them is **absent rather than defaulted**, which is what keeps a stored definition parsing to exactly what it parses to today. The compiler stamp moves with it, to `0.4.0`, and opens `packages/a2ui-compiler/golden/v5/` (`docs/a2ui-mapping.md` carries the generation log); `SEMANTICS_VERSION` stays **1**, and the evaluator corpus loses nothing and gains one form and one scenario, which pin that a rule reads an option that stands alone exactly as it reads any other.

## 5. Invariants → owning core function

| #   | Invariant                                                                                                                                                                                                                                                                                                  | Enforced by                                                                                              | Task          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------- |
| I1  | Published `FormVersion` and referenced `QuestionVersion`s are immutable                                                                                                                                                                                                                                    | `compileDraft` freeze + no mutating API + DB rejection                                                   | 008, 013      |
| I2  | Every rule reference resolves against pinned question versions (incl. `optionId`s, types)                                                                                                                                                                                                                  | `compileDraft` validation; the admin draft preview alone relaxes the published-pin gate (Note on ADR-02) | 008           |
| I3  | `defaultLocale` complete for all `LocalizedText` in the snapshot                                                                                                                                                                                                                                           | `compileDraft` validation                                                                                | 008           |
| I4  | Sessions pin a version at creation; never migrate                                                                                                                                                                                                                                                          | session creation; absent update path                                                                     | 014, 018      |
| I5  | Answers are append-only; current = latest per `(questionId, instanceId)` (the instance joined the key with ADR-42 and is NULL outside a repeating group), unless that latest row is a **retraction**, which resolves to unanswered (ADR-33) (sole exception to append-only: whole-session erasure, ADR-17) | ledger schema; no UPDATE path; scoped erasure door; retraction CHECK                                     | 013, 016, 072 |
| I6  | Hidden answers excluded from evaluation and from the locked submission                                                                                                                                                                                                                                     | `evaluateRules` + submit lock                                                                            | 006, 009      |
| I7  | Same `(snapshot, answers, rosters)` → same `FlowState`, forever (the roster joined it with ADR-42; order is meaning and is never set-compared)                                                                                                                                                             | forward-pass purity; `semanticsVersion` stamped per snapshot                                             | 006, 008      |
| I8  | `questionId` / `optionId` never reused with a different meaning                                                                                                                                                                                                                                            | authoring API refusal + R6 review rule                                                                   | 021           |
| I9  | Submission validates every visible required answer before lock                                                                                                                                                                                                                                             | `prepareSubmission` sweep                                                                                | 009, 020      |
| I10 | Rule graph is forward-only and acyclic in every published snapshot (ADR-16)                                                                                                                                                                                                                                | `analyzeRuleGraph` in `compileDraft`                                                                     | 005, 008      |
| I11 | Erasure removes content, preserves existence (tombstone), excludes from reporting (ADR-17)                                                                                                                                                                                                                 | `eraseSession` transaction                                                                               | 016           |

## 6. Worked example

A fragment of the insurance fixture: drivers with an at-fault accident get a follow-up.

```json
{
  "formId": "frm_auto_quote",
  "defaultLocale": "en",
  "title": { "en": "Vehicle insurance quote" },
  "steps": [
    {
      "stepId": "stp_history",
      "title": { "en": "Driving history" },
      "items": [
        { "questionId": "q_at_fault_accident", "version": 2 },
        { "questionId": "q_accident_count", "version": 1 }
      ]
    }
  ],
  "rules": [
    {
      "ruleId": "rul_accident_followup",
      "when": { "op": "equals", "questionId": "q_at_fault_accident", "value": true },
      "show": ["q_accident_count"]
    }
  ]
}
```

The rule is valid under ADR-16: its target (`q_accident_count`) appears after its referenced question (`q_at_fault_accident`) in document order. Publish freezes this with `q_at_fault_accident@2` / `q_accident_count@1`, compiles the step's A2UI document, and stores both with version stamps. Both questions are `required` in their pinned definitions.

Evaluating (task 006) as answers arrive - `evaluateRules(snapshot, answers, resolveQuestion)`:

| answers (latest per question)                           | visible                                   | currentStep   | missingRequired       | complete |
| ------------------------------------------------------- | ----------------------------------------- | ------------- | --------------------- | -------- |
| `{}`                                                    | `q_at_fault_accident`                     | `stp_history` | `q_at_fault_accident` | `false`  |
| `q_at_fault_accident=true`                              | `q_at_fault_accident`, `q_accident_count` | `stp_history` | `q_accident_count`    | `false`  |
| `q_at_fault_accident=true, q_accident_count=2`          | `q_at_fault_accident`, `q_accident_count` | `null`        | -                     | `true`   |
| `q_at_fault_accident=false, q_accident_count=2` (stale) | `q_at_fault_accident`                     | `null`        | -                     | `true`   |

The last row is hidden-answer exclusion (I6) at work: a session answering `q_at_fault_accident=true`, then `q_accident_count=2`, then `q_at_fault_accident=false` leaves three ledger rows; the forward pass sees the latest per question, hides `q_accident_count`, excludes its stale `2` from every later condition, and does not count it against completeness. The eventual submission excludes the orphaned answer from the locked set - while the ledger still shows it was once given, which is the audit property working as designed.
