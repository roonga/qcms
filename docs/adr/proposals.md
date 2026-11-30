# Decisions on their way into the record

**Status:** nothing is pending. Every decision that was held here has been transcribed into the record indexed in [`README.md`](README.md).

This file is the staging area for a decision that is **proposed** (awaiting a Code Owner ruling, so not binding) or **decided, ADR text pending** (ruled, not yet transcribed). A decision here is cited by its issue number: it holds no ADR number, so no number is reserved or citable early. It takes a number and a row in the index when its text is written into [`core.md`](core.md), [`portal.md`](portal.md) or [`admin.md`](admin.md), and it is deleted from here in the same change.

## What was transcribed

The five phase-4 engine decisions the Code Owner ruled on 2026-11-16 and answered in full on 2026-11-17 (PR #1348), with the build rulings of 2026-11-30 (issue #1434), are in the record:

| Decision                        | Issue | Home                                                                      |
| ------------------------------- | ----- | ------------------------------------------------------------------------- |
| Date bounds relative to today   | #1288 | [ADR-45](core.md#adr-45---date-bounds-relative-to-today), amending ADR-18 |
| Exclusive option                | #1289 | [ADR-46](core.md#adr-46---exclusive-option-on-multi-choice)               |
| Consent that must be agreed to  | #1290 | a Note on [ADR-36](core.md#adr-36---authored-boolean-labels)              |
| Comparisons between two answers | #1291 | [ADR-47](core.md#adr-47---comparisons-between-two-answers)                |
| Decimal-place limit on a number | #1293 | a Note on [ADR-32](core.md#adr-32---authored-validation-messages)         |

All five are Phase 4 and **not built**; each record names its owning task, and ADR-18's own Note carries the version moves, the one golden generation and the validation corpus the batch shares. The work orders are `docs/features/123-*.md` to `130-*.md`.
