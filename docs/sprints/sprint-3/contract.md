# Sprint 3 feature engineering contracts

Draft 0.8, 29 November 2026. Revision 0.8 corrects the status column after PR #66 merged (no AC or test change). Draft 0.7, 29 November 2026. Revision 0.7 answers the fifth PR #66 review: list and detail reads are ordered by sequence numbers and a favourite response never writes a row or the detail, so an in-flight read that captured the old row cannot repopulate it (AC-F08-20, AC-F08-21, TEST-F08-20, TEST-F08-21). Draft 0.6, 29 November 2026. Revision 0.6 answers the fourth PR #66 review: a delayed favourite response cannot put a stale row back in the history list (AC-F08-20, TEST-F08-20). Draft 0.5, 29 November 2026. Revision 0.5 answers the third PR #66 review: a delayed favourite response for A cannot replace a newer read of the same A (AC-F08-19, TEST-F08-19). Draft 0.4, 29 November 2026. Revision 0.4 answers the second PR #66 review: the favourite response and the favourites list read from one snapshot (AC-F08-16, AC-F08-17), and an older detail response cannot overwrite the same transaction's updated favourite (AC-F08-18). Draft 0.3, 29 November 2026. Revision 0.3 answers the PR #66 review: a late response for one transaction must not replace the detail of another the User has since selected (AC-F08-15, TEST-F08-15). Draft 0.2, 29 November 2026. Revision 0.2 moves F-08 favourites to in progress (implementation on this branch) before its tests are written. Draft 0.1, 29 November 2026. Issue #65; branch `feature/s3-f08-duplicate` (built on `feature/s2-f07-correction`, PR #64, because the duplicate reuses the F-07 transaction form and the shared validation). Implementer Natthawat; reviewer Wisit (Palapluem). This revision is written before any Sprint 3 test or code.

Sprint 3 goal (`docs/sprints/plan.md`): implement F-08 favourites and editable duplication, finish reports, reconcile UAT, regression, usability and release debt. Meaningful tested progress is due on 29 November 2026; the complete verified product is due at Final Delivery, 13 December 2026.

| Feature | Status in this revision |
| --- | --- |
| F-08 editable duplicate (FR-12) | **Implemented and tested** (merged PR #66, `8940685`); deployment and post-deployment check PENDING |
| F-08 favourites (FR-11) | **Implemented and tested** (merged PR #66, `8940685`, migration 0010); the flag model was accepted with Wisit's approval of #66; deployment and post-deployment check PENDING |
| F-06 report polish (Sprint 3 part) | **Planned**: interface below; depends on the Sprint 2 F-06 history filter and category summary |
| UAT reconciliation, regression, usability and release debt | **Planned**: process items in the DoD; no product interface |

| Revision | Reason | Approval and implementation impact |
| --- | --- | --- |
| 0.1, 29 November 2026 | First Sprint 3 contract: F-08 duplicate (in progress), F-08 favourites and report polish (planned), AC, STS and DoD | Pre-code revision. No result is claimed. Duplicate tests are written next (red), then the implementation |
| 0.2, 29 November 2026 | Start F-08 favourites with the proposed flag model; add the precise error order and STS rows | Pre-code revision for favourites. If Wisit prefers a separate template record, the favourites part of this branch is revised before merge |
| 0.3, 29 November 2026 | PR #66 review (Wisit): a delayed favourite response for A replaced the selected detail after the User had moved to B, so Correct or Duplicate could target the wrong record. The same race existed for a delayed detail read | Adds AC-F08-15 and TEST-F08-15 (red first). The history page applies a favourite or detail response to the detail only while that transaction is still the selected one; the favourite itself is still saved and the list entry updated. No API, data or money rule changes |
| 0.4, 29 November 2026 | Second PR #66 review (Wisit): a favourite update read its row and allocations in separate statements and the favourites list read outside a snapshot, so a concurrent correction could mix two versions; and the selected-ID guard could not tell two overlapping requests for the same transaction apart, so an older detail GET could overwrite a newer favourite update | Adds AC-F08-16 to AC-F08-18 and TEST-F08-16 to TEST-F08-18 (red first). The favourite response and the list use the F-07 `readSnapshot` read (AC-F07-12); the history page numbers detail requests and applies a response only if it is the latest, and a successful favourite update for the selected transaction invalidates older pending reads. No API shape, data or money rule changes |
| 0.5, 29 November 2026 | Third PR #66 review (Wisit): a delayed favourite response for A could replace a newer detail read of the same A with stale fields, because the guard compared only the selected ID. Branch also reconciled with #64 and sprint-2-staging (#62 added its own detail sequence) | Adds AC-F08-19 and TEST-F08-19 (red first). The favourite update records the shared detail sequence when it starts. If it has not moved on arrival, the response is applied and older pending reads are invalidated. If a newer read was issued meanwhile, the response is not applied and the detail is read again after the update, which is the latest request and carries every field. No API, data or money rule changes |
| 0.6, 29 November 2026 | Fourth PR #66 review (Wisit): the favourite response replaced the full history row before the sequence guard, so a list that had already read a correction of the same transaction could get the old total, date and memo back. Branch also integrated with the merged #64 (including its category-summary snapshot read) and the ordered 0006/0007/0010 migration metadata | Adds AC-F08-20 and TEST-F08-20 (red first). The response replaces the list row only if no detail or list read was issued since the update started; otherwise the row is read again after the update and replaced only by the latest such read, and a later list read supersedes it. No API, data or money rule changes |
| 0.7, 29 November 2026 | Fifth PR #66 review (Wisit): a filter read could capture the old row and stay in flight while the favourite refresh mapped over the list that was still empty and loading, so the earlier filter response then populated the stale row | Replaces the row-patching refresh. The history page numbers list reads and detail reads separately; only the latest-issued read of each kind is applied. A successful favourite update writes neither the list nor the detail: it issues a new list read with the current filter and, if the transaction is selected, a new detail read, both after the commit and therefore the latest and fresh. Older reads, including ones issued before the commit, are dropped. The button label follows the updated flag until the fresh detail lands. Adds AC-F08-21 and TEST-F08-21 (red first); rewords AC-F08-20. No API, data or money rule changes |
| 0.8, 29 November 2026 | Status correction after PR #66 merged into `sprint-2-staging` as `8940685` (approved by Wisit on `6a33bc3`, PR CI passed; follow-up #72 `2f6c3ef` made the race E2E tests deterministic). The feature table and the Status column of TEST-F08-01 to TEST-F08-21 now read "Implemented and tested (merged PR #66)" instead of "In progress". The flag model was accepted with Wisit's approval; the "open for confirmation" wording in the Decision basis and Interface sections records the pre-review state and is kept unchanged | Documentation status only: no AC, test, interface or data change. Release #73 and deployment of F-08 stay PENDING; TEST-S3-R-01 to 04 stay planned |

## Decision basis

- D-04 already places the editable duplicate in Sprint 3. D-09 (proposed, PR #57) fixes the correction method that the duplicate must not be confused with: a correction changes the original in place; a duplicate never changes the original.
- D-03, D-04 and D-08 apply unchanged to every saved duplicate because it is saved through `POST /api/transactions`.
- No new decision is needed for the duplicate. Favourites need one small team confirmation before implementation (marked **open** below): whether a favourite is a flag on a saved transaction (proposed) or a separate saved template.

## F-08 Editable duplicate (FR-12) — in progress

User goal: record a transaction that repeats an earlier one (a monthly bill, a regular split purchase) without retyping it, and adjust it before saving.

Flow: in Transaction history the User opens an entry's detail and chooses **Duplicate as new transaction**. The transaction form opens prefilled with the original's form, primary account, total, allocation lines and memo. The date is **today in Asia/Bangkok** by default, not the original date. The User may edit every field and chooses **Save new transaction**. The client sends a normal `POST /api/transactions`; on success the User returns to the overview, where the new entry appears alongside the original.

API: no new endpoint. The draft is built from `GET /api/transactions/:id` (owner-scoped; another User's or an unknown ID is `404`, an Administrator `403`, anonymous `401`) and saved with `POST /api/transactions`. Every POST rule applies to the saved duplicate, judged at save time: ownership, form/type compatibility, exact allocation sum, D-08 payment limit, D-04 dates and balances. A duplicate that was valid when the original was saved can therefore be rejected now (for example the card's limit was lowered or the bank balance is lower).

Data: none. A duplicate is an ordinary new transaction with its own ID, `createdAt` and `correctedAt = null`. No link to the original is stored (provenance is out of scope). The original's row, lines, `correctedAt` and balances effect are not touched.

UI: route `/transactions/:id/duplicate`, reusing the shared transaction form (the F-07 form). Heading **Duplicate as a new transaction**; the form type is fixed to the original's form; button **Save new transaction**. Loading, not-found and load-failure states as for the correction page. Submission follows AC-28: one request while pending, no automatic retry, and the "check history" message after an uncertain outcome (a repeated POST could create a second copy). A rule rejection shows the server message and keeps the User's edits.

| AC | Observable expected outcome | Requirements | STS |
| --- | --- | --- | --- |
| AC-F08-01 | Saving a duplicate creates a new transaction (new ID, its own `createdAt`, `correctedAt` null) with the edited values; the original's detail, lines and `correctedAt` are unchanged; balances include both | FR-12; BR-05 | TEST-F08-01 |
| AC-F08-02 | A duplicate is revalidated at save time: above a payment limit set after the original, a negative balance, a mismatched sum or a pre-opening date is rejected with the POST code, and nothing is written | FR-12; BR-03/07/08/10; D-08 | TEST-F08-02 |
| AC-F08-03 | Only the owner can read the original to duplicate it: another User and unknown IDs get `404`, an Administrator `403`, anonymous `401` | BR-01/02; NFR-01 | TEST-F08-03 |
| AC-F08-04 | In the browser, Duplicate as new transaction opens the form prefilled with the original's primary account, lines, total and memo, dated today; the User edits and saves a new transaction; history shows both entries and the original keeps its values; an invalid edit shows the server message and adds nothing | FR-12; NFR-02 | TEST-F08-04 |

## F-08 Favourites (FR-11) — in progress

User goal: keep frequently repeated transactions one click away and start a new entry from one.

Interface (**open for confirmation**: "a favourite is a flag on a saved transaction" is proposed by Natthawat and implemented on this branch; Wisit confirms it in review. The alternative, a separate template record, would change the data model below. Favourites change no money, date or ownership rule, so no D-03/D-04/D-08 decision is affected):

- Data: migration `0010_transaction_favourite.sql` adds nullable `transactions.favourited_at timestamp`. `NULL` means not a favourite. The value is the time it was marked. Favouriting changes no financial value and no balance.
- API (User only; 401 anonymous, 403 Administrator, 404 for another User's, unknown or non-UUID ID):
  - `PUT /api/transactions/:id/favourite` marks the transaction; repeating it is idempotent (keeps the first `favouritedAt`); `200` with the transaction DTO.
  - `DELETE /api/transactions/:id/favourite` unmarks it; idempotent; `200` with the transaction DTO.
  - `GET /api/favourites` lists the owner's favourites, most recently marked first, as transaction DTOs.
  - The transaction DTO gains `favouritedAt: string | null`.
  - A correction (F-07) keeps the favourite flag; the favourite always shows the current corrected values.
  - Error order for the PUT and DELETE: 401, 403, then 404 (`Transaction not found.`) for a non-UUID, unknown or foreign ID. No request body is read.
- UI: a **Mark as favourite / Remove from favourites** toggle on the history detail; a **Favourites** page linked from the financial navigation, with an empty state; each favourite has **Start new entry**, which opens the editable duplicate form above (today's date; saved by POST).

| AC | Observable expected outcome | Requirements | STS |
| --- | --- | --- | --- |
| AC-F08-11 | The owner marks and unmarks a transaction; a fresh read shows `favouritedAt` set or null; repeats are idempotent; balances and summaries do not change | FR-11 | TEST-F08-11 |
| AC-F08-12 | `GET /api/favourites` returns only the owner's favourites, newest marked first, with current corrected values | FR-11; BR-01 | TEST-F08-12 |
| AC-F08-13 | Anonymous 401, Administrator 403, another User's or unknown transaction 404 on every favourite operation; the target is unchanged | BR-01/02; NFR-01 | TEST-F08-13 |
| AC-F08-14 | In the browser, the User marks a favourite, opens Favourites, chooses Start new entry, saves it and sees a new history entry; the favourite is unchanged | FR-11/12; NFR-02 | TEST-F08-14 |
| AC-F08-15 | On the history page, a favourite or detail response for transaction A that arrives after the User has selected B leaves B on screen; Correct and Duplicate target B; A's favourite is still saved | FR-11/12; NFR-02 | TEST-F08-15 |
| AC-F08-16 | The favourite update response returns the transaction and its allocations from one snapshot: with a correction committing between the two reads, the response is wholly the old or wholly the new version | FR-11; NFR-02; AC-F07-12 | TEST-F08-16 |
| AC-F08-17 | `GET /api/favourites` returns each transaction with allocations from one snapshot under the same interleaved correction | FR-11; NFR-02; AC-F07-12 | TEST-F08-17 |
| AC-F08-18 | On the history page, an older detail GET for A that arrives after a successful favourite update for A does not overwrite the updated favourite state; the detail still shows A as a favourite | FR-11; NFR-02 | TEST-F08-18 |
| AC-F08-19 | On the history page, a favourite update response for A that arrives after a newer detail read of A (issued after the update started, with a corrected memo) does not replace those fields; the detail shows the corrected memo and A as a favourite | FR-11; NFR-02 | TEST-F08-19 |
| AC-F08-20 | On the history page, a favourite update response never writes a list row or the detail. After a successful update the list and, if selected, the detail are read again; only the latest-issued read of each kind is applied, so a favourite response that arrives after a newer list read of the same transaction (total and memo corrected) does not put the old total or memo back | FR-11; NFR-02 | TEST-F08-20 |
| AC-F08-21 | A filter read that captured the old row and is still in flight when the favourite update succeeds is dropped when it arrives; the list keeps the fresh row from the later read | FR-11; NFR-02 | TEST-F08-21 |

## F-06 report polish (Sprint 3 part) — implemented on `feature/s3-monthly-report` (review pending)

User goal: understand a month's money at a glance after Sprint 2's history filter and category summary.

Proposed interface (depends on the Sprint 2 F-06 work on `sprint-2-staging`; the endpoint names are revised to match it before implementation if needed):

- API: `GET /api/reports/monthly?month=YYYY-MM` (User only; 401/403; a malformed or future month is `400 INVALID_RANGE`). Response `{ month, income, expense, net, previous: { income, expense }, expenseByAccount: [{ accountId, name, amount }], incomeByAccount: [...] }`. Amounts are two-decimal strings (D-03); the month uses Asia/Bangkok calendar dates (D-04); `net = income − expense`; category rows are ordered by amount descending, then name. Opening balances, transfers, borrowing and repayments are excluded as in the F-06 summary.
- UI: a **Monthly report** page with a month picker (default: current Bangkok month), the totals with the change from the previous month, and per-category tables. Loading, empty-month and load-failure states; it fits the target widths and is keyboard-usable (TEST-25 style). No chart library is required.
- Data: none (derived from transactions).

Implementation decisions to confirm in review: category rows list only accounts with a non-zero amount in the month (a month without activity returns empty lists); the report UI is at `/report` ("Monthly report" link on the overview); `previous` is the calendar month before `month`; any repeated or unknown query parameter is `400 INVALID_RANGE`.

| AC | Observable expected outcome | Requirements | STS |
| --- | --- | --- | --- |
| AC-S3-R-01 | For the STS fixture month 2026-11 the report shows income 20,000.00, expense 1,200.00, net 18,800.00, Dining 700.00 and Groceries 500.00; the repayment and the opening balance are excluded | FR-08/09; BR-06 | TEST-S3-R-01 |
| AC-S3-R-02 | Month boundaries are inclusive Bangkok calendar dates; a malformed or future month is `400 INVALID_RANGE`; the previous month's totals are correct | BR-08 | TEST-S3-R-02 |
| AC-S3-R-03 | Only the owner's data is reported; Administrator 403; anonymous 401 | BR-01/02 | TEST-S3-R-03 |
| AC-S3-R-04 | In the browser the report shows the fixture values, an empty state for a month without activity and a safe failure state | NFR-02/03 | TEST-S3-R-04 |

## Software test specification

Fixture: the Sprint 1 independent fixture (`apps/server/tests/finance-helpers.ts`): Bank opening 10,000.00 on 2026-11-01; salary 20,000.00 on 2026-11-02; card charge 1,200.00 (Dining 700.00, Groceries 500.00) on 2026-11-03; repayment 500.00 on 2026-11-04. Expected values are written by hand.

| Test / AC / level and file | Action | Expected outcome | Status |
| --- | --- | --- | --- |
| TEST-F08-01 / AC-F08-01 / I; `apps/server/tests/duplicate.api.test.ts` | Read the charge, build a draft dated today with Groceries changed to 300.00 and total 1,000.00, POST it | 201 with a new ID, `correctedAt` null; the original GET equals its pre-duplicate value; Credit card 1,700.00, Dining 1,400.00, Groceries 800.00; expense 2,200.00; 4 transactions and 6 lines | Implemented and tested (merged PR #66) |
| TEST-F08-02 / AC-F08-02 / I; same file | Set the card limit to 1,000.00, then POST an unchanged duplicate of the 1,200.00 charge (`PAYMENT_LIMIT_EXCEEDED`); duplicate a 25,000.00 Bank payment twice (second `INSUFFICIENT_BALANCE`); a duplicate with 700 + 400 (`ALLOCATION_MISMATCH`); a duplicate dated 2026-10-31 (`INVALID_DATE`) | Each rejection writes nothing and leaves the original unchanged | Implemented and tested (merged PR #66) |
| TEST-F08-03 / AC-F08-03 / I; same file | User B, Administrator and anonymous read A's charge to duplicate it; unknown UUID | 404 / 403 / 401 / 404; no A values disclosed | Implemented and tested (merged PR #66) |
| TEST-F08-04 / AC-F08-04 / E; `e2e/sprint-3/duplicate.spec.ts` | Dedicated E2E User records a 1,200.00 card charge (700/500) with memo; History → View → Duplicate as new transaction; checks prefilled values and today's date; changes to 1,000.00 = 700.00 + 300.00; saves; then tries an invalid duplicate (700 + 400 against 1,200) | Card 2,200.00, Dining 1,400.00, Groceries 800.00, two history entries, original detail still 1,200.00; invalid attempt shows the mismatch alert and history still has two entries | Implemented and tested (merged PR #66) |
| TEST-F08-11 / AC-F08-11 / I; `apps/server/tests/favourites.api.test.ts` | Mark the charge twice, read it, unmark it twice; compare balances and summary before and after | `favouritedAt` set and unchanged by the second mark; null after unmark; balances and summary identical throughout; `favourited_at` column set/cleared in the database | Implemented and tested (merged PR #66) |
| TEST-F08-12 / AC-F08-12 / I; same file | Mark the salary, then the charge; User B marks their own charge; correct A's charge to 1,500.00 | A's list is [charge, salary] (newest marked first) and shows total 1,500.00; B's list holds only B's charge; an empty list is `[]` | Implemented and tested (merged PR #66) |
| TEST-F08-13 / AC-F08-13 / I; same file | Anonymous, Administrator, User B on A's charge, unknown UUID and `not-a-uuid`, for PUT, DELETE and `GET /api/favourites` | 401 / 403 / 404 with `Transaction not found.`; A's flag unchanged | Implemented and tested (merged PR #66) |
| TEST-F08-14 / AC-F08-14 / E; `e2e/sprint-3/favourites.spec.ts` | Dedicated E2E User records a charge; History → View → Mark as favourite; Favourites page → Start new entry → Save new transaction; then Remove from favourites | Favourites lists the charge; the new entry appears in history (two entries) while the favourite remains one; after removal the Favourites page shows its empty state | Implemented and tested (merged PR #66) |
| TEST-F08-15 / AC-F08-15 / E; `e2e/sprint-3/selection-race.spec.ts` | Dedicated E2E User records charges A and B. (1) View A, Mark as favourite with the PUT held by `page.route`, View B, then release the PUT. (2) With A's detail GET held, View A then View B, then release the GET | (1) The detail still shows B with Mark as favourite; Correct and Duplicate link to B's ID; Duplicate opens B's 400.00; Favourites lists only A. (2) The detail still shows B and Correct links to B | Implemented and tested (merged PR #66) |
| TEST-F08-16 / AC-F08-16 / I; `apps/server/tests/correction.api.test.ts` | A second connection locks the allocation table so `PUT /api/transactions/:id/favourite` blocks at its allocation read; the connection corrects the charge (1,200.00 to 1,500.00) and commits | The response total and allocation amounts belong to the same version; `favouritedAt` is set | Implemented and tested (merged PR #66) |
| TEST-F08-17 / AC-F08-17 / I; same file | Same interleaving for `GET /api/favourites` with the charge already marked | The listed charge's total and allocations belong to the same version | Implemented and tested (merged PR #66) |
| TEST-F08-18 / AC-F08-18 / E; `e2e/sprint-3/selection-race.spec.ts` | Dedicated E2E User records charges A and B; View A; the next detail GET for A is fetched but its response held; Mark as favourite (PUT succeeds); release the held GET | The detail still shows A with Remove from favourites | Implemented and tested (merged PR #66) |
| TEST-F08-19 / AC-F08-19 / E; `e2e/sprint-3/selection-race.spec.ts` | Dedicated E2E User records charges A and B; View A; Mark as favourite with the PUT response held after the server committed it; correct A through the API (memo `Corrected memo`); View A again; release the PUT response | The detail shows `Corrected memo` and Remove from favourites | Implemented and tested (merged PR #66) |
| TEST-F08-20 / AC-F08-20 / E; `e2e/sprint-3/selection-race.spec.ts` | Dedicated E2E User records charges A and B; View A; Mark as favourite with the PUT response held after the server committed it; correct A through the API (total 295.00, memo `List memo`); Apply filters to re-read the list; release the PUT response | The row for A still shows 295.00 and `List memo`; no row shows the old 290.00 | Implemented and tested (merged PR #66) |
| TEST-F08-21 / AC-F08-21 / E; `e2e/sprint-3/selection-race.spec.ts` | Dedicated E2E User records charges A (300.00) and B; View A; Mark as favourite with the PUT response held after the commit; Apply filters with that GET response held after the server read it (old row); correct A through the API (total 305.00, memo `Refreshed memo`); release the PUT response; then release the held filter response | After the PUT response the list shows 305.00 and `Refreshed memo`; after the old filter response is released the row is unchanged and no 300.00 row appears | Implemented and tested (merged PR #66) |
| TEST-S3-R-01 to TEST-S3-R-04 / AC-S3-R-01 to AC-S3-R-04 / I+E; `apps/server/tests/reports.api.test.ts`, `e2e/sprint-3/report.spec.ts` | As in the AC table | As in the AC table | Implemented locally (author-run, 28 Nov-onward revision): red `e0d6f2f` (API, 0 pass / 10 fail) and `5ec14b7` (E2E, 1 fail); green `af9643e` and `c0d6f3d`; full server 278 pass / 0 fail, E2E 29 passed. Not yet reviewed, merged or released |

Red-before-green note for the duplicate: the duplicate adds no server code; it saves through the existing POST. TEST-F08-01 to TEST-F08-03 therefore guard existing server behavior and are expected to **pass** on the red commit; they are written first so the duplicate's server-side guarantees are fixed before the UI. The red evidence for the new behavior is TEST-F08-04, which must fail on the red commit because the Duplicate action does not exist.

## Definition of Done (Sprint 3)

- Each feature's contract section is reviewed before its implementation; favourites' open data-model question is confirmed first.
- Red-before-green evidence per feature; green with `bun run check-types`, `bunx biome check .`, `bun test apps/server`, `bun run build:web` and `bun run test:e2e` on the PR head; no existing test weakened or skipped.
- PRs to the sprint staging branch reviewed by the other student; Issue Development links set.
- UAT findings from the independent partner team (Lab 6) are reconciled: each is fixed with a regression test, or recorded as known debt with a reason.
- Regression: the Sprint 1 and Sprint 2 suites pass on the final assessed version; release-matched TEST-27 is rerun.
- Usability: new pages meet the TEST-25 widths and keyboard checks.
- Release debt: the release register, STS results and known limitations match the final assessed `main` release.
