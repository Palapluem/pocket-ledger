# Sprint 2 F-07 transaction correction contract

Draft 0.5, 29 November 2026. Issue #60; branch `feature/s2-f07-correction`; implementer Natthawat; reviewer Wisit (Palapluem). **Status: in progress.** This revision is written before any F-07 test or code. It applies decision D-09 together with D-03, D-04 and D-08. D-09 is AGREED: Wisit approved it in his PR #57 review on 29 November 2026 ("I agree to the proposed per-owner case-insensitive account-name rule and in-place transaction correction with atomic revalidation, unchanged ID, unchanged form and no deletion in Sprint 2"). The decision register status is updated by the Sprint 2 integration work.

| Revision | Reason | Approval and implementation impact |
| --- | --- | --- |
| 0.1, 29 November 2026 | First F-07 contract: in-place correction under D-09, API, data, UI, AC, STS and DoD | Pre-code revision. No result is claimed. Tests are written next (red), then the implementation |
| 0.2, 29 November 2026 | PR #64 review (Wisit): reads could combine two versions of a corrected transaction because detail, history, accounts and summary read the transaction rows and allocation rows in separate queries. Adds the consistent-read rule, AC-F07-12 and TEST-F07-12; records D-09 as AGREED | Changes read behavior only; no API shape, data or rule change. TEST-F07-12 is committed and run red before the fix |
| 0.3, 29 November 2026 | Sprint 2 PR #61 (F-04/F-05) is merged into staging and widens the RECEIVE/PAYMENT combinations (Loan Taken, Loan Given, Cash and Income allocations for RECEIVE; Cash and Loan Taken primaries for PAYMENT). Wisit's integration note: retain those combinations in the shared validator and verify correction of those transactions. Adds AC-F07-13/14 and TEST-F07-13/14 | No API shape, data or rule change: correction uses the shared `validateTransaction` with `replacing`. Tests are added after the merge; whether they were red is recorded in the PR |
| 0.4, 29 November 2026 | Sprint 2 PR #62 (F-06 history filters and category summary) is merged into staging. Wisit: a correction committed between separate reads can mix versions, so every multi-query read, including the F-06 reads, must use the one consistent snapshot. Extends AC-F07-12 with TEST-F07-15 (filtered history) and TEST-F07-16 (category summary) | Read behavior only; no API shape, data or rule change. The filtered history reads through `readSnapshot` after the merge; the category summary reads its account list and line totals in one snapshot; `readSnapshot` moves to `apps/server/src/snapshot.ts` |
| 0.5, 29 November 2026 | Sprint 2 PR #63 (F-03 account management) is merged into staging. Wisit: the account mutation DTO must use the same consistent-snapshot approach, and the 0006/0007 migration metadata must be reconciled. Adds TEST-F07-17 (create/rename account response during a correction) and TEST-F07-18 (correction after renames and with new-rule accounts). Journal order 0006 (idx 6) then 0007 (idx 7); the 0007 snapshot is rebuilt on the 0006 snapshot | Read behavior only for the DTO: create/rename and the opening-state and payment-limit account responses are read through `readSnapshot` after the write commits. No API shape, data or rule change |

## Requirement and decision basis

- FR-10: a User can correct a transaction with consistent balances and an explainable history. BR-01 (ownership), BR-05 (derived balances), BR-06 (classification), BR-07 (atomicity), BR-08 (dates) and BR-10 (amounts) apply.
- D-09 correction method: in place. The correction replaces the date, primary account, total, allocations and memo of one transaction and re-runs every D-03, D-04 and D-08 rule in one database transaction, as if the corrected transaction were being saved, with the original's effects removed first. A rejected correction changes nothing. A successful correction keeps the transaction ID and records when it was last corrected. The form cannot change. Deletion is out of scope.
- D-03, D-04 and D-08 are not changed. Administrator and anonymous financial access remains forbidden (D-05).

## User goal and flow

The User notices a mistake in a saved transaction (wrong amount, split, account, date or memo). From Transaction history they open the entry's detail, choose **Correct this transaction**, and the same transaction form opens prefilled with the saved values. They change the fields and choose **Save correction**. On success the history shows one entry with the corrected values and a "Last corrected" time, and every balance and summary is recalculated from the corrected record. On a rule failure the form shows the server's message and the saved transaction stays exactly as it was.

## API

`PUT /api/transactions/:id`

- Request body: the same shape as `POST /api/transactions`: `{ form, primaryAccountId, date, total, allocations: [{ accountId, amount }], memo? }`. `form` is required and must equal the saved form. An omitted, `null` or empty memo clears the memo.
- Success: `200` with the transaction DTO. The ID, form and `createdAt` are unchanged; `correctedAt` is the time of this correction.
- Transaction DTO (all transaction responses: POST, PUT, GET list and GET detail): the Sprint 1 fields plus `correctedAt: string | null` (ISO 8601; `null` until the first correction). This is an additive field.
- History order is unchanged: date descending, then `createdAt` descending, then ID. A correction that changes the date moves the entry to its new date position; it does not move it to the top.

Error precedence (first match wins):

| Order | Condition | Response | Effect |
| --- | --- | --- | --- |
| 1 | No or invalid credential | `401 UNAUTHENTICATED` | None |
| 2 | Administrator caller | `403 FORBIDDEN` | None |
| 3 | Body fails the POST structural validation (shape, form value, exact amount, real date, 1 to 50 lines, memo at most 200 characters, non-object body) | `400 INVALID_INPUT` with `field` | None |
| 4 | `:id` is not a UUID, unknown, or owned by another User | `404 NOT_FOUND` ("Transaction not found.") | None; no existence disclosure |
| 5 | `form` differs from the saved form | `422 FORM_CHANGE_NOT_ALLOWED` | None |
| 6 | Any rule of `POST /api/transactions` fails for the corrected version, in the POST order: account outside scope (`404 NOT_FOUND`, "Account not found."), repeated/primary allocation, allocation sum, form/type compatibility, D-08 payment limit, D-04 dates, no negative balance | The same status and code as POST (`PAYMENT`: `INVALID_ALLOCATION`, `ALLOCATION_MISMATCH`, `INCOMPATIBLE_ACCOUNT`, `PAYMENT_LIMIT_EXCEEDED`, `INVALID_DATE`, `INSUFFICIENT_BALANCE`; `RECEIVE`: `RULE_VIOLATION`, except `PAYMENT_LIMIT_EXCEEDED`, which applies only to payments) | None |
| 7 | Database failure | `500 INTERNAL_ERROR` | Rolled back; original unchanged |

Rule semantics for the corrected version:

- The D-04 date bounds use the accounts of the corrected version only: on or after the opening date of each balance-bearing account it references and no later than today in Asia/Bangkok.
- The D-08 limit uses the corrected primary account and total.
- The balance rule derives every balance from the owner's ledger **without the original version and with the corrected version**. Every balance-bearing account referenced by the original **or** the corrected version must be non-negative. This catches a correction that removes money an account already depended on (for example moving a card charge to another account after a repayment into the card).

## Concurrency and atomicity

One database transaction performs, in order: lock the owned transaction row (`FOR UPDATE`); check the form; lock every account referenced by the original and the corrected version (`FOR UPDATE`, ordered by ID, the same order as POST); run the shared validation; update the transaction row; delete the original allocation lines and insert the corrected lines. Two corrections of one transaction serialize on its row. A correction and a POST, or a correction and an opening-balance update, that touch the same account serialize on the account row, so their combined effect cannot make a balance negative. Any rejection or failure rolls back every step.

Consistent reads: every read that builds one response from several queries (transaction detail, transaction history, account list and detail, summary) runs in one read-only `REPEATABLE READ` database transaction, so all its queries see one snapshot. A correction that commits during the read is either wholly visible or wholly invisible: a response never combines the old total or primary account with the new allocations, or the reverse, and balances and income/expense come from the same version as the transactions. Writes keep their row locks under the default isolation; they read the ledger after locking every account they check.

The validation is the same function for POST and PUT; the correction only supplies the transaction to exclude and the extra accounts to lock and check.

## Data

Migration `0007_transaction_corrected_at.sql` adds one nullable column `transactions.corrected_at timestamp` (no default). Existing rows keep `NULL`. A successful correction sets it to the current time. No other schema change; no history table (D-09 keeps one current record per transaction).

Migration ordering note: the F-03 Sprint 2 branch reserves `0006`. Drizzle applies migrations by journal timestamp, so `0006` must carry an earlier journal timestamp than `0007` when both are integrated.

## UI

- Transaction history detail: a **Correct this transaction** link opens `/transactions/:id/correct`. The detail shows "Last corrected" with the time when `correctedAt` is set.
- The correction page reuses the transaction form used for payments, prefilled with the saved primary account, date, total, lines and memo. For `PAYMENT` the primary choices are Cash and Loan Taken accounts; for `RECEIVE` they are Cash accounts. The form type is shown and cannot be changed.
- The page has loading, not-found and load-failure states. Submission is blocked while pending and is never retried automatically (AC-28 behavior). The button reads **Save correction**. On success the User returns to the overview, where balances and history are refreshed. A rule rejection shows the server message and keeps the User's input for another attempt.

## Acceptance criteria

| AC | Observable expected outcome | Requirements | STS |
| --- | --- | --- | --- |
| AC-F07-01 | The owner corrects the total, split, date and memo of a saved transaction. The response and a fresh GET show the same ID, form and `createdAt`, the corrected values and a non-null `correctedAt`; history has the same number of entries; balances and income/expense equal the independent expected values (the original's effect is removed, not added to) | FR-10; BR-05/06 | TEST-F07-01 |
| AC-F07-02 | The owner changes the primary account or the allocation accounts; the removed accounts lose the original effect and the new accounts gain the corrected effect; allocation rows are replaced, not appended | FR-10; BR-05 | TEST-F07-02 / AC-F07-02 / I; same file | (a) Correct the charge to one line, Dining 1,200.00. (b) Correct the repayment's line from Credit card to Dining (500.00), then correct the charge's primary from Credit card to Bank with its original lines | (a) Dining 1,200.00, Groceries 0.00, Credit card 700.00; the charge has exactly one line. (b) Credit card 0.00, Bank 28,300.00, Dining 1,200.00, Groceries 500.00, expense 1,700.00; 4 lines in total |
| AC-F07-03 | A correction that breaks any D-03 rule (mismatched sum, repeated/primary line, incompatible type, malformed value) is rejected with the POST code; the transaction, its lines and all balances are unchanged | FR-10; BR-03/04/07/10 | TEST-F07-03 |
| AC-F07-04 | A correction that breaks D-04 (future date, date before an affected account's opening date) or D-08 (above the primary account's payment limit; equal accepted) is rejected with the POST code and changes nothing | FR-10; BR-08; D-08 | TEST-F07-04 |
| AC-F07-05 | A correction that would make any account referenced by the original or the corrected version negative is rejected with `INSUFFICIENT_BALANCE` (`RULE_VIOLATION` for `RECEIVE`) and changes nothing | FR-10; BR-05/07 | TEST-F07-05 |
| AC-F07-06 | Changing the form returns `422 FORM_CHANGE_NOT_ALLOWED` and changes nothing | D-09 | TEST-F07-06 |
| AC-F07-07 | Anonymous `401`; Administrator `403`; another User's, unknown or non-UUID transaction `404` with no disclosure; a correction referencing another User's account `404`; the target is unchanged | BR-01/02; NFR-01 | TEST-F07-07 |
| AC-F07-08 | A database failure during the correction (after the lines are replaced) returns `500 INTERNAL_ERROR` and leaves the original transaction and lines exactly as before | BR-07 | TEST-F07-08 |
| AC-F07-09 | Concurrent writes cannot jointly bypass the balance rule: a correction and a POST that are each valid alone but together overdraw an account leave exactly one applied and a non-negative balance; two concurrent corrections of one transaction leave one complete version with no extra lines | BR-05/07 | TEST-F07-09 |
| AC-F07-10 | `corrected_at` exists, is `NULL` for a new transaction and is set by a correction; `created_at` does not change | FR-10 | TEST-F07-10 |
| AC-F07-12 | A read that runs while a correction commits (transaction detail, history, account balances, summary) returns one complete version of the transaction, either the original or the corrected one, never the original total with the corrected allocations; balances and income/expense in the same response match that version | BR-05/07 | TEST-F07-12, TEST-F07-15, TEST-F07-16, TEST-F07-17 |
| AC-F07-11 | In the browser, the User opens a history entry, chooses Correct this transaction, sees the saved values prefilled, saves a corrected split and sees the corrected balances, one history entry and a "Last corrected" time; an invalid correction shows the server message and the saved values stay unchanged | FR-10; NFR-02 | TEST-F07-11 |
| AC-F07-13 | A transaction created with a #61 RECEIVE combination (Income + Cash + Loan Taken lines, or a Loan Given repayment) can be corrected in place; the original effect is replaced, income counts only Income lines, and a repayment equal to the receivable is accepted | FR-06/10; BR-05/06 | TEST-F07-13 |
| AC-F07-14 | A correction of such a transaction that breaks a #61 RECEIVE rule (Expense allocation, Loan Given primary, more than the Cash sender holds, more than the receivable, a borrowing lowered below a later repayment, another User's account) is rejected with the POST code and changes nothing | FR-06/10; BR-01/04/07 | TEST-F07-14 |
| AC-F07-15 | A rename does not change any saved transaction, and a correction can use a renamed account and a newly created account; the balances are reported under the new names | FR-10; D-09 | TEST-F07-18 |

## Software test specification

Fixture: the Sprint 1 independent fixture (`apps/server/tests/finance-helpers.ts`): Bank opening THB 10,000.00 and Credit card opening 0 on 2026-11-01; salary 20,000.00 on 2026-11-02; card charge 1,200.00 (Dining 700.00, Groceries 500.00) on 2026-11-03; repayment 500.00 from Bank to the card on 2026-11-04. Expected values are written by hand, never computed with production helpers. "Unchanged" means a fresh `GET /api/transactions/:id`, the owner's account balances and the database row/line counts all equal their pre-request values.

| Test / AC / level and file | Action | Expected outcome |
| --- | --- | --- |
| TEST-F07-01 / AC-F07-01 / I; `apps/server/tests/correction.api.test.ts` | Correct the card charge to 1,500.00 = Dining 900.00 + Groceries 600.00, date 2026-11-05, memo "Corrected receipt" | 200; same ID/form/`createdAt`; `correctedAt` set; Bank 29,500.00, Credit card 1,000.00, Dining 900.00, Groceries 600.00, Salary 20,000.00; summary income 20,000.00, expense 1,500.00; 3 transactions and 4 lines in the database; history order by the new date |
| TEST-F07-02 / AC-F07-02 / I; same file | (a) Correct the charge to Dining 1,200.00 only; (b) correct the 500.00 repayment's primary from Bank to... a new Cash account is not seeded, so instead move the charge's primary from Credit card to Bank with the same lines | (a) Groceries 0.00, Dining 1,200.00, one line for the charge; (b) is covered as a rejection in TEST-F07-05 because the card would be negative; a valid primary move: after removing the repayment dependency (correct the repayment to Dining), moving the charge to Bank gives Bank 30,000 − 500 − 1,200 = 28,300.00 and Credit card 0.00 |
| TEST-F07-03 / AC-F07-03 / I; same file | Corrections of the charge with 700 + 400 against 1,200 (`ALLOCATION_MISMATCH`), Dining twice (`INVALID_ALLOCATION`), Credit card as a line (`INVALID_ALLOCATION`), Salary as a payment line or as the primary account (`INCOMPATIBLE_ACCOUNT`), total `"12.345"` (`400`, `field: "total"`), a non-object body (`400`); the salary corrected with an Expense line (`422 RULE_VIOLATION`) | Each rejected with the stated code; unchanged |
| TEST-F07-04 / AC-F07-04 / I; same file | Charge corrected to tomorrow (Bangkok) and to 2026-10-31 (`INVALID_DATE`); limit 1,000.00 set on the card then the charge corrected to 1,300.00 (`PAYMENT_LIMIT_EXCEEDED`) and to 1,000.00 (200) | Rejections unchanged; equal-to-limit accepted |
| TEST-F07-05 / AC-F07-05 / I; same file | (a) Move the charge's primary to Bank while the 500.00 repayment remains: card would be −500.00; (b) add a 25,000.00 Bank payment to Groceries on 2026-11-04, then correct the salary to 15,000.00: Bank would be −500.00; (c) correct the salary to 20,000.00 again (no change) | (a) `422 INSUFFICIENT_BALANCE`; (b) `422 RULE_VIOLATION`; both unchanged; (c) 200 with Bank 4,500.00 (proves the original is removed, not double-counted) |
| TEST-F07-06 / AC-F07-06 / I; same file | Correct the charge with `form: "RECEIVE"` | `422 FORM_CHANGE_NOT_ALLOWED`; unchanged |
| TEST-F07-07 / AC-F07-07 / I; same file | Anonymous, Administrator, User B on A's charge, unknown UUID, `not-a-uuid`; User B corrects their own transaction using A's Dining account | 401; 403; 404 `{code:"NOT_FOUND",message:"Transaction not found."}` with no A values; 404 "Account not found."; A's and B's records unchanged |
| TEST-F07-08 / AC-F07-08 / I; same file | A database trigger refuses one corrected line (amount 500.01) after the update and the first insert | 500 `INTERNAL_ERROR` with the safe message; original total, lines, `correctedAt` (null) and balances unchanged |
| TEST-F07-09 / AC-F07-09 / I; same file | Bank opening 10,000.00 only plus payment P 4,000.00 Bank → Dining; concurrently correct P to 8,000.00 and POST 5,000.00 Bank → Groceries. Separately, two concurrent corrections of one charge (Dining 1,200.00 vs Groceries 1,200.00) | Exactly one of the first pair returns 422; Bank is 2,000.00 or 1,000.00, never negative. The second pair: both 200; the charge has exactly one line equal to one of the two versions |
| TEST-F07-10 / AC-F07-10 / I; same file | Read `corrected_at` and `created_at` directly from the database before and after a correction | `NULL` then non-null; `created_at` equal |
| TEST-F07-12 / AC-F07-12 / I; `apps/server/tests/correction.api.test.ts` | For each of `GET /api/transactions/:id`, `GET /api/transactions`, `GET /api/accounts` and `GET /api/summary`: a second connection locks `transaction_allocations` (`ACCESS EXCLUSIVE`), the read starts and is observed (in `pg_stat_activity`) waiting at its allocation query after reading the transaction rows; that connection then corrects the charge to 1,500.00 = Dining 900.00 + Groceries 600.00 and commits; the read completes | 200 with one version only. Original: total 1,200.00, lines 700.00/500.00, Credit card 700.00, Dining 700.00, Groceries 500.00, expense 1,200.00. Corrected: total 1,500.00, lines 900.00/600.00, Credit card 1,000.00, Dining 900.00, Groceries 600.00, expense 1,500.00. Bank 29,500.00 and Salary 20,000.00 either way. Red reason before the fix: total 1,200.00 with lines 900.00/600.00 |
| TEST-F07-11 / AC-F07-11 / E; `e2e/sprint-2/correction.spec.ts` | Dedicated E2E User records a 1,200.00 card charge (700/500); opens history detail; Correct this transaction; checks the prefilled values; saves 1,500.00 = 900.00 + 600.00; checks overview and the history detail's "Last corrected"; then tries 900 + 500 against 1,500 | Card 1,500.00, Dining 900.00, Groceries 600.00, expense 1,500.00, one history entry; the invalid attempt shows the mismatch alert and a reload shows 1,500.00 unchanged |
| TEST-F07-13 / AC-F07-13 / I; `apps/server/tests/correction.api.test.ts` | Receipt Bank 2,600.00 (Salary 2,000.00, Wallet 100.00, Family loan 500.00) corrected to Bank 3,000.00 (Salary 1,500.00, Wallet 500.00, Family loan 1,000.00); Bank 3,000.00 paid to Loan to Sam, a 1,000.00 repayment received then corrected to 3,000.00 | 200; same ID, `correctedAt` set; Bank 32,500.00, Salary 21,500.00, Wallet 300.00 (the Cash allocation is money moved out of it), Family loan 1,000.00, income 21,500.00, expense 1,200.00, 4 transactions and 7 lines; after the repayment correction Loan to Sam 0.00 and Bank 32,500.00 |
| TEST-F07-14 / AC-F07-14 / I; same file | Corrections: Expense allocation (Dining); Loan to Sam as primary; Wallet 800.01 against 800.00; repayment 3,000.01 against 3,000.00; borrowing lowered to 300.00 after a 400.00 repayment; another User's Bank | `422 RULE_VIOLATION` ×5; `404 NOT_FOUND`; each leaves detail, balances and counts unchanged and `correctedAt` null |
| TEST-F07-15 / AC-F07-12 / I; same file | Same interleave as TEST-F07-12 against `GET /api/transactions?accountId=<Dining>` | 200; one entry (the charge) whose lines match its total: 1,200.00 with 700.00/500.00 or 1,500.00 with 900.00/600.00. A probe with the history read taken outside `readSnapshot` fails this test with mixed totals and lines |
| TEST-F07-16 / AC-F07-12 / I; same file | Same interleave against `GET /api/summary/categories?from=2026-11-01&to=2026-11-30` | 200; expense total and the Dining/Groceries totals match one version: 1,200.00 with 700.00/500.00, or 1,500.00 with 900.00/600.00. The line totals come from one join statement, so this test passed before the change; it guards the snapshot |
| TEST-F07-17 / AC-F07-12 / I; same file | Same interleave against `PATCH /api/accounts/:id` renaming Credit card to "Visa card" and Dining to "Eating out" | 200; name as requested; balance is a value of one version (Credit card 700.00 or 1,000.00; Dining 700.00 or 900.00). One account's DTO depends on either a transaction's total or its lines, never both, so this test cannot expose a mixed read: a bypass probe (reading the DTO ledger without the snapshot) did not turn it red. It is a regression guard; the snapshot is a consistency rule applied to every multi-query read |
| TEST-F07-18 / AC-F07-15 / I; same file | Rename Dining to "Eating out"; create Expense account "Coffee"; correct the charge to Eating out 900.00 + Coffee 300.00 | Rename 200 and the charge unchanged (`correctedAt` null, same allocation account IDs); correction 200; Eating out 900.00, Coffee 300.00, Groceries 0.00, Credit card 700.00; 3 transactions and 4 lines |

Red-before-green: every TEST-F07 test is committed and run before the implementation; the expected red reason is the missing route (`404`) or missing column/DTO field, not a test error. The counts are recorded in the PR.

## Definition of Done (F-07)

- This contract is committed before tests; D-09 is AGREED by Wisit in the PR #57 review.
- Red TEST-F07 commit and counts recorded; green implementation with `bun run check-types`, `bunx biome check .`, `bun test apps/server`, `bun run build:web` and `bun run test:e2e` passing on the PR head; no existing test weakened or skipped.
- The validation is shared by POST and PUT (no duplicated rule code).
- Migration 0007 applies on a clean database and on a database at 0005/0006.
- PR to `sprint-2-staging` with the AC-to-test table, reviewed by Wisit, linked to Issue #60.
- Not done by this contract: shared SRS, feature inventory, traceability, System SDS and decision-register updates (owned by the Sprint 2 integration work), deletion and correction audit history.
