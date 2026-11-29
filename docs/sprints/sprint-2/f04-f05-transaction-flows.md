# Sprint 2 F-04/F-05 contract: remaining receive, payment, loan and transfer combinations

Version 1.0, 29 November 2026. Issue #59. Branch `feature/s2-receive-payment-flows` from `sprint-2-staging`. Owner: Natthawat (`N0TAW00D`); reviewer: Wisit (`Palapluem`).

| Revision | Date | Change | Approval and implementation impact |
| --- | --- | --- | --- |
| 1.0 | 29 November 2026 | First Sprint 2 contract for the remaining F-04/F-05 combinations of the agreed D-03 effect matrix; lifts the Sprint 1 salary-only receive boundary (Sprint 1 contract revision 0.8) | Committed before any Sprint 2 test or code for Issue #59. Subject to teammate review in the feature PR. No data or migration change |

## Linked requirements and decisions

| Item | Use in this contract |
| --- | --- |
| FR-05 | Payment or charge from Cash or Loan Taken allocated to Expense, Loan Taken (repayment), Loan Given (loan given) or Cash (transfer) |
| FR-06 | Receive money into Cash allocated to Income, Loan Given (repayment received), Loan Taken (new borrowing) or Cash (transfer) |
| BR-01 | Every referenced account is owned by the acting User; foreign or unknown references are `404 NOT_FOUND` |
| BR-03 | Allocation amounts sum exactly to the total |
| BR-04 | Only compatible primary/allocation types (D-03 and the System SDS effect matrix) |
| BR-05 | Each committed transaction applies the matrix effects to every affected balance |
| BR-06 | Borrowing, loans given, repayments and transfers never count as income or expense |
| BR-07 | A rejection or persistence failure writes nothing |
| BR-08 / BR-10 | D-04 date bounds and D-03 amount format, unchanged |
| BR-13 | Forms keep the Sprint 1 no-auto-retry and pending-submission behavior (AC-28) |
| BR-14 | The D-08 payment limit still applies only to a `PAYMENT` whose primary account is a limited Loan Taken account |
| NFR-01 | Owner scope and Administrator exclusion are unchanged |
| NFR-03 | Labelled fields and readable alerts on both forms |
| D-03, D-04, D-08 | Calculation, date and limit policy; no decision is changed by this contract |

## Feature SDS

Sprint 1 implemented the whole D-03 effect matrix in `apps/server/src/money.ts`, but `saveTransaction` additionally limited `RECEIVE` to Income allocations ("Salary receipts require an Income allocation account.") and the receive page listed only Income accounts. Sprint 2 removes that extra restriction, so the agreed matrix becomes the only type rule.

Calculation baseline (System SDS "Money representation and effect matrix", unchanged):

| Form | Primary account | Allowed allocation types and effect on each allocation account |
| --- | --- | --- |
| `RECEIVE` | Cash: plus total | Income plus (income); Loan Given minus (repayment received); Loan Taken plus (new borrowing); Cash minus (transfer sent from that Cash account) |
| `PAYMENT` | Cash: minus total (payment); Loan Taken: plus total (charge) | Expense plus; Loan Taken minus (repayment); Loan Given plus (loan given); Cash plus (transfer received) |

Any other primary type (Income, Expense, Loan Given, or Loan Taken for `RECEIVE`) and any other allocation type (Expense on `RECEIVE`, Income on `PAYMENT`) is rejected.

Workflow for `POST /api/transactions` (order unchanged from Sprint 1 and D-08):

1. Authentication (401), User role (403).
2. Structural parse (`parseTransaction`, 400 `INVALID_INPUT` with `field`).
3. Inside one database transaction, `validateTransaction`: lock every referenced owned account (`FOR UPDATE`, ID order); missing or foreign reference 404; distinct lines not on the primary; exact sum; primary and allocation types from the effect matrix; D-08 payment limit; D-04 dates; no negative Cash, Loan Taken or Loan Given balance after the effect.
4. Insert the transaction and its allocation lines; return 201.

`validateTransaction(tx, ownerId, input, options?)` is a single exported function in `apps/server/src/finance.ts` that performs step 3 and throws the domain rejection. `saveTransaction` calls it. An optional `excludeTransactionId` leaves one saved transaction out of the balance derivation so a later correction (F-07) can validate a replacement with the same rules. This contract does not define correction behavior.

## UI, API and data definitions

- **API:** no route, request or response shape changes. `POST /api/transactions` accepts every combination in the table above.
- **Error codes (unchanged):** for `RECEIVE`, every domain rule failure stays `422 RULE_VIOLATION` (Sprint 1 contract); for `PAYMENT`, the Issue #21 codes stay `INVALID_ALLOCATION`, `ALLOCATION_MISMATCH`, `INCOMPATIBLE_ACCOUNT`, `INVALID_DATE`, `INSUFFICIENT_BALANCE` and the D-08 `PAYMENT_LIMIT_EXCEEDED`.
- **Messages:** the two salary-specific receive messages are replaced. A non-Cash receive primary returns "Money can only be received into a Cash account."; an incompatible allocation on either form returns the existing "An allocation account type is not allowed for this form." All other messages are unchanged. No existing test asserts the replaced wording.
- **Receive UI (`/transactions/receive`):** the "Cash account" select is unchanged. Each allocation line has an "Allocation account" select listing the owned Income, Loan Given, Loan Taken and Cash accounts other than the selected primary and other lines, labelled `Name (Type)`. The first line defaults to the first Income account, so the Sprint 1 salary journey is unchanged. The page requires a Cash account and at least one other compatible account; the description names income, borrowing, repayments received and transfers. Server rejections are shown in the existing `role="alert"` region and entered values are kept.
- **Payment UI (`/transactions/new`):** unchanged; it already lists every compatible allocation account (Expense, Loan Taken, Loan Given, Cash) except the primary.
- **Data:** no data change. No schema change and no migration.

## Validation, boundaries and permissions

- Amount and date format are the D-03/D-04 Sprint 1 rules (AC-16).
- A receipt from a Loan Given account cannot exceed its receivable; a transfer cannot exceed the sending Cash balance; a repayment cannot exceed the loan debt; a payment cannot exceed the paying Cash balance. Each is `INSUFFICIENT_BALANCE` (`PAYMENT`) or `RULE_VIOLATION` (`RECEIVE`) and writes nothing.
- An allocation to another Cash account requires both Cash accounts to have an opening date on or before the transaction date.
- Only the owner's accounts can be referenced; Administrators have no access (AC-08, AC-21 unchanged).

## Acceptance criteria

| AC | Observable expected outcome | Requirements | STS |
| --- | --- | --- | --- |
| S2-F04-AC-01 | Receiving new borrowing into Cash (Loan Taken allocation) increases the Cash balance and the loan debt by the amount; income and expense do not change | FR-06; BR-05/06 | S2-TEST-01, S2-TEST-14 |
| S2-F04-AC-02 | Receiving a loan repayment (Loan Given allocation) increases Cash and reduces the receivable; receiving more than the receivable is rejected with no effect | FR-06; BR-05/06/07 | S2-TEST-02, S2-TEST-14 |
| S2-F04-AC-03 | A Cash-to-Cash transfer in (Cash allocation) increases the receiving Cash account and reduces the sending one; more than the sender holds is rejected with no effect | FR-06; BR-05/06/07 | S2-TEST-03 |
| S2-F04-AC-04 | A mixed receipt (Income + Cash + Loan Taken lines) is saved with all lines; only the Income line counts as income | FR-06; BR-03/05/06 | S2-TEST-04 |
| S2-F04-AC-05 | An Expense allocation, a Loan Given or Loan Taken primary, and a foreign allocation account are still rejected (`422 RULE_VIOLATION` or `404`) with no effect | BR-01/04/07 | S2-TEST-05 |
| S2-F05-AC-01 | Giving a loan from Cash (Loan Given allocation) reduces Cash and increases the receivable; expense does not change | FR-05; BR-05/06 | S2-TEST-06, S2-TEST-14 |
| S2-F05-AC-02 | A transfer to another Cash account reduces the paying Cash and increases the receiving Cash | FR-05; BR-05/06 | S2-TEST-07, S2-TEST-14 |
| S2-F05-AC-03 | Repaying a non-card Loan Taken account from Cash reduces both; repaying more than the debt is rejected with no effect | FR-05; BR-05/06/07 | S2-TEST-08 |
| S2-F05-AC-04 | A Cash payment to an Expense account reduces Cash and increases expense by the exact amount | FR-05; BR-05 | S2-TEST-09 |
| S2-F05-AC-05 | A mixed Cash payment (Expense + Loan Taken + Loan Given + Cash lines) applies each line's effect; only the Expense line counts as expense | FR-05; BR-03/05/06 | S2-TEST-10 |
| S2-F05-AC-06 | A Loan Taken charge allocated to Expense and Cash increases the debt by the total, the Cash by its line and expense by its line; D-08 still rejects a charge above the account's limit | FR-05; BR-05/14 | S2-TEST-11 |
| S2-F05-AC-07 | An Income allocation, a Loan Given primary, an overdraft from a mixed payment, and a foreign Loan Given line are still rejected with the Issue #21 codes or `404`, with no effect | BR-01/04/07 | S2-TEST-12 |
| S2-F04-AC-06 | The receive form offers every compatible owned allocation account and shows a server rejection in its alert while keeping the entered values | FR-06; NFR-03 | S2-TEST-14 |
| S2-AC-08 | Sprint 1 AC-13 to AC-24, AC-28 and D-08 AC-32/AC-33 results are unchanged | FR-05/06 | S2-TEST-13 (regression suite) |

## Software Test Specification

Fixture (integration, `apps/server/tests/transaction-flows.api.test.ts`): `financeFixture()` starter accounts for User A, opening date 2026-11-01, plus three accounts inserted directly for User A: **Wallet** (Cash, opening 800.00), **Loan to Sam** (Loan Given, opening 0.00) and **Family loan** (Loan Taken, opening 0.00). Bank opening is 10,000.00; every other opening is 0.00. Expected values are written by hand, not computed by `deriveBalances`. "No effect" means transaction and line counts read directly from the database and all API balances are unchanged. I = HTTP API against a real disposable PostgreSQL database; E = Playwright against the built client and real server.

| STS | Level | Input (dates 2026-11-02 to 2026-11-05) | Expected result |
| --- | --- | --- | --- |
| S2-TEST-01 | I | `RECEIVE` Bank 5,000.00; Family loan 5,000.00 | 201; Bank 15,000.00; Family loan 5,000.00; summary income 0.00, expense 0.00; 1 transaction, 1 line in the database |
| S2-TEST-02 | I | `PAYMENT` Bank 3,000.00 to Loan to Sam; then `RECEIVE` Bank 1,250.50 from Loan to Sam; then `RECEIVE` Bank 1,749.51 from Loan to Sam | 201, 201; Bank 8,250.50; Loan to Sam 1,749.50; income 0.00; third request 422 `RULE_VIOLATION`, still 2 transactions and the same balances |
| S2-TEST-03 | I | `RECEIVE` Bank 300.00 from Wallet; then `RECEIVE` Bank 500.01 from Wallet | 201; Bank 10,300.00; Wallet 500.00; second 422 `RULE_VIOLATION`, no effect; income 0.00 |
| S2-TEST-04 | I | `RECEIVE` Bank 2,600.00: Salary 2,000.00, Wallet 100.00, Family loan 500.00 | 201 with 3 lines in that order; Bank 12,600.00; Salary 2,000.00; Wallet 700.00; Family loan 500.00; income 2,000.00 |
| S2-TEST-05 | I | `RECEIVE` Bank 1.00 to Dining; `RECEIVE` primary Loan to Sam 1.00 from Salary; `RECEIVE` primary Family loan 1.00 from Salary; `RECEIVE` Bank 1.00 from User B's Bank | 422 `RULE_VIOLATION` ×3 (receive primary message "Money can only be received into a Cash account."); 404 `NOT_FOUND`; 0 transactions |
| S2-TEST-06 | I | `PAYMENT` Bank 3,000.00 to Loan to Sam | 201; Bank 7,000.00; Loan to Sam 3,000.00; expense 0.00 |
| S2-TEST-07 | I | `PAYMENT` Bank 1,500.00 to Wallet | 201; Bank 8,500.00; Wallet 2,300.00; income and expense 0.00 |
| S2-TEST-08 | I | `RECEIVE` Bank 5,000.00 from Family loan; `PAYMENT` Bank 2,000.00 to Family loan; `PAYMENT` Bank 3,000.01 to Family loan | 201, 201; Bank 13,000.00; Family loan 3,000.00; third 422 `INSUFFICIENT_BALANCE`, still 2 transactions |
| S2-TEST-09 | I | `PAYMENT` Bank 250.75 to Dining | 201; Bank 9,749.25; Dining 250.75; expense 250.75 |
| S2-TEST-10 | I | Card charge 1,200.00 (Dining 700.00, Groceries 500.00); then `PAYMENT` Bank 4,700.00: Groceries 200.00, Credit card 1,000.00, Loan to Sam 2,500.00, Wallet 1,000.00 | 201, 201; Bank 5,300.00; Credit card 200.00; Loan to Sam 2,500.00; Wallet 1,800.00; Groceries 700.00; Dining 700.00; expense 1,400.00; income 0.00 |
| S2-TEST-11 | I | `PAYMENT` primary Credit card 600.00: Dining 100.00, Wallet 500.00; then set Credit card limit 300.00 and charge Credit card 300.01 to Dining | 201; Credit card 600.00; Wallet 1,300.00; Dining 100.00; expense 100.00; second 422 `PAYMENT_LIMIT_EXCEEDED`, no effect |
| S2-TEST-12 | I | `PAYMENT` Bank 1.00 to Salary; `PAYMENT` primary Loan to Sam 1.00 to Dining; `PAYMENT` Bank 10,000.01: Dining 0.01, Wallet 10,000.00; `PAYMENT` Bank 1.00 to User B's Loan Given account (created directly) | 422 `INCOMPATIBLE_ACCOUNT` ×2; 422 `INSUFFICIENT_BALANCE`; 404 `NOT_FOUND`; 0 transactions; Bank 10,000.00, Wallet 800.00 |
| S2-TEST-13 | I+E | Existing Sprint 1 and Lab 7 suites (TEST-13 to TEST-31) | All pass. TEST-15's receive case "Loan Taken allocation" (1.00 new borrowing, previously expected 422) is removed from the rejection list because S2-F04-AC-01 makes it valid; it is asserted as accepted in S2-TEST-01 |
| S2-TEST-14 | E | `e2e/sprint-2/transaction-flows.spec.ts`; E2E user Fay with starter accounts plus Wallet (Cash), Loan to Sam (Loan Given) and Family loan (Loan Taken), all opening 0.00 today. Receive Bank 5,000.00 from "Family loan (Loan taken)"; pay from Bank 3,000.00: "Loan to Sam (Loan given)" 2,000.00 and "Wallet (Cash)" 1,000.00; receive Bank 2,000.01 from "Loan to Sam (Loan given)"; correct the amount to 500.00 and save | Bank · ฿5000.00 after the first receipt; overview Bank 2,000.00, Loan to Sam 2,000.00, Wallet 1,000.00, Family loan 5,000.00, income 0.00, expense 0.00; the over-receivable receipt shows the alert "This would make an account balance negative." and keeps 2,000.01; after the correction the Cash account reads Bank · ฿2500.00 and overview shows Loan to Sam 1,500.00 |

## Definition of Done

- This contract is committed before the tests and implementation; changes are new revisions in this file.
- S2-TEST-01 to S2-TEST-12 and S2-TEST-14 are written first and fail for the right reason (rejected salary-only receive, or the missing receive-form choice); the red commit and counts are recorded in the PR.
- Implementation passes `bun run check-types`, `bunx biome check .`, `bun test apps/server`, `bun run build:web` and `bun run test:e2e` against a disposable PostgreSQL 18.4 database, after merging the latest `sprint-2-staging`.
- No existing test is weakened or skipped; the single justified TEST-15 change is described in the PR.
- No migration, no shared-document edits; the PR to `sprint-2-staging` links Issue #59 and is reviewed and merged by the teammate.
