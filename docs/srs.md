# Software Requirements Specification

PocketLedger, draft 0.5, updated 29 November 2026. Revision 0.5 (Sprint 2/3 baseline for Project Deliverable 2, 29 November 2026) refines FR-03 to FR-06 and FR-08 to FR-12, BR-04, BR-08, BR-09, BR-12, BR-13, BR-14 and NFR-02 to NFR-04 for the Sprint 2 features F-03 to F-07 and the Sprint 3 F-08 work, and adds BR-15 and BR-16 from proposed decision D-09. **Status of revision 0.5:** the behavior is implemented in open PRs #61, #62, #63, #64 and #66 against `sprint-2-staging` and passed a local dry-run integration of all of them (`f33694c`); none of these PRs is reviewed or merged, staging CI has not run on them, and no Sprint 2 release or deployment exists. D-09 is proposed in PR #57 and still needs Wisit's confirmation; BR-15 and BR-16 become binding only when D-09 is agreed. The Revision 0.5 text marks the requirement baseline these PRs are reviewed against, not a completed result. Revision 0.4 (Lab 7, D-08, agreed 28 November 2026; released in `825e7fe` (release PR #55) and deployed as Cloud Run revision `pocket-ledger-00006-tmt` on 28 November 2026) revises BR-10, adds BR-14 and extends FR-03/FR-05 for an owner-set payment limit on Loan Taken accounts; revision 0.3 (22 November 2026) is the accepted Sprint 1 text. This baseline translates Theme 7 into identified requirements. Assignment-defined behavior is required; policy choices are agreed only where [team decisions](decisions.md) marks them agreed; anything still open requires team review before affected implementation.

## Context and actors

PocketLedger helps a person record where money is held, what is owed, where money came from and what it was spent on. One transaction may allocate its total across several financial accounts. The product must distinguish a purchase from the later repayment of its debt so that spending is not counted twice.

| Actor | Responsibility | Access boundary |
| --- | --- | --- |
| User | Maintain personal financial accounts and transactions; inspect balances, summaries and history | Own financial records only |
| Administrator | Manage platform user accounts and enable or disable access | No financial records or summaries, including other users' data |
| Anonymous visitor | Reach sign-in | No protected financial or administration operations |

A User Account is a sign-in identity. A Financial Account represents Cash, Loan Given, Loan Taken, Income or Expense. Bank and wallet accounts use Cash; a credit card uses Loan Taken. See [GLOSSARY](../GLOSSARY.md).

## Scope and exclusions

The complete three-sprint product covers the five financial account types, opening balances, both allocated transaction forms, balances/debt, income/expense and category summaries, history/search, correction, favourites and editable duplicates. It includes real authentication, backend permissions, a persistent database and, through Lab 5, Docker/GCP delivery.

Sprint 1 is the agreed usable journey described in the sprint plan, not the entire baseline. Real bank integration, real payments, shared/period budgets, automatic recurring transactions, external messaging, microservices and a separate cloud staging environment are outside the supplied scope. Seeded accounts can establish Sprint 1; authentication alone is insufficient.

## Functional requirements

| ID | Observable requirement | Planned feature |
| --- | --- | --- |
| FR-01 | A person can log in, obtain current-user identity and log out; protected operations require a valid, unexpired signed credential; a disabled user cannot sign in again, while an already-issued token remains usable until expiry (D-05, BR-11) | F-01 |
| FR-02 | An Administrator can inspect platform user identities and enable or disable a user without reading their finances | F-02 |
| FR-03 | A User can create and manage owned financial accounts across all five account types. Revision 0.4 (D-08): a User can also set, change or clear an optional payment limit on each owned Loan Taken account (BR-14). Revision 0.5: "manage" means create an account of any of the five types and rename it, keeping its ID, type, opening state, payment limit and every transaction reference; names follow BR-15. Deleting, archiving, changing type or currency are outside the baseline (Sprint 2 F-03 contract, Issue #46) | F-03 |
| FR-04 | A User can establish opening balances with a defined effective date and inspect their effect separately from income/expense. Revision 0.5: a newly created Cash, Loan Given or Loan Taken account starts without an opening date (not initialized) and cannot be used in any transaction until its opening amount and date are saved (BR-08) | F-03 |
| FR-05 | A User can make a payment or record a charge from Cash or Loan Taken, allocating the total to the assignment-defined destination categories. Revision 0.4 (D-08): a payment whose primary account is a Loan Taken account with an owner-set payment limit is rejected when its total exceeds that limit. Revision 0.5: every combination of the System SDS effect matrix is supported: Cash or Loan Taken primary allocated to Expense, Loan Taken (repayment), Loan Given (loan given) or Cash (transfer), including mixed lines | F-05 |
| FR-06 | A User can receive money into Cash, allocating the total to income, loan repayments received, new borrowing or transfers. Revision 0.5: the Sprint 1 Income-only receive limit is removed; Income, Loan Given, Loan Taken and Cash allocations and mixed lines are accepted as the effect matrix defines | F-04 |
| FR-07 | A User can retrieve correct account balances, receivables and debts after a committed transaction | F-06 |
| FR-08 | A User can inspect income/expense and category summaries for a defined date range. Revision 0.5: the category summary lists every owned Income and Expense account with its exact total and line count for an inclusive date range, and its grand totals equal the income/expense summary for that range. A Sprint 3 monthly report (F-06 polish) is planned, not implemented | F-06 |
| FR-09 | A User can retrieve transaction history and search/filter it using the approved later-sprint contract. Revision 0.5: optional inclusive `from`/`to` dates, account (primary or any allocation), form and memo text, combined with AND; without filters the Sprint 1 history is unchanged; malformed or unknown filters are rejected rather than ignored | F-06 |
| FR-10 | A User can correct a transaction with consistent balances and an explainable history. Revision 0.5 (BR-16, D-09 proposed): correction edits the saved transaction in place, revalidates it with every creation rule, keeps its ID and creation time and records when it was last corrected | F-07 |
| FR-11 | A User can mark an existing transaction as a favourite and retrieve the favourite list. Revision 0.5: implemented as a flag on the saved transaction (proposed data model; Wisit's confirmation is pending in PR #66); a favourite can start a new editable entry (FR-12) | F-08 |
| FR-12 | A User can duplicate a transaction into a new editable draft without modifying the original. Revision 0.5: the draft is prefilled from the original, dated today (Asia/Bangkok) and saved as a new transaction through the normal creation rules | F-08 |

## Business rules

| ID | Required rule or policy | Decision dependency |
| --- | --- | --- |
| BR-01 | Every financial read and write is restricted to the acting User's records, including every referenced allocation account | Assignment requirement |
| BR-02 | Administrators cannot view or modify financial accounts, transactions, favourites or summaries | Assignment requirement |
| BR-03 | Allocation amounts sum exactly to the transaction total | Assignment requirement |
| BR-04 | Each transaction form accepts only compatible primary/allocation account types | Assignment categories; detailed combinations D-03. Revision 0.5: the complete D-03 matrix is the only type rule for both forms (Sprint 2 F-04/F-05) |
| BR-05 | A committed transaction applies the documented changes to all affected balances | Assignment requirement; sign convention D-03 |
| BR-06 | Opening balances, transfers, borrowing and loan repayments do not become income or expense | Assignment requirement |
| BR-07 | Validation or persistence failure leaves no partial transaction or balance effect | Atomic design required for correct results; D-03/D-07 |
| BR-08 | Dates, opening cut-offs and reporting boundaries follow one explicit policy. Revision 0.5: a balance-bearing account without an opening date cannot be referenced by a transaction; history filters and category summaries use inclusive Asia/Bangkok calendar dates | D-04 |
| BR-09 | A duplicate is a separate editable record; saving it does not change the source. Revision 0.5: it is revalidated at save time against current balances, limits and dates, stores no link to the source, and follows BR-13 submission behavior | Assignment requirement; Sprint 3 contract draft 0.2 |
| BR-10 | Money precision, valid range, amount signs and rounding are explicit; invalid amounts are rejected without silent rounding. Revision 0.4: the 0.01 to 1,000,000,000.00 range applies to every transaction, and BR-14 adds a stricter optional per-account limit. Before revision 0.4 there was no per-account limit. | D-03; D-08 |
| BR-11 | A disabled identity cannot sign in; effect on an already-issued credential follows the D-05 limits | D-05 |
| BR-12 | Re-running setup does not overwrite existing personal financial activity. Revision 0.5: this includes user-created and renamed accounts; a starter-account insert that conflicts with any unique rule is skipped | Reproducibility safeguard |
| BR-13 | A transaction form sends no automatic retry; it disables further submission while a request is pending and directs the user to check history after an ambiguous result before manually retrying. Sprint 1 does not guarantee server-side exactly-once creation. Revision 0.5: the same applies to the correction and duplicate forms; no server idempotency key is added | D-04 |
| BR-14 | (Revision 0.4, Lab 7, agreed 28 November 2026; released in `825e7fe` (release PR #55) and deployed as Cloud Run revision `pocket-ledger-00006-tmt` on 28 November 2026) The owner of a Loan Taken account (a credit card or any other loan owed) may set an optional per-transaction payment limit, 0.01 to 1,000,000,000.00 with at most two decimals, and may clear it. When it is set, a `PAYMENT` whose primary account is that account and whose total is greater than the limit is rejected with `422 PAYMENT_LIMIT_EXCEEDED` and writes nothing; a total equal to the limit is accepted. With no limit (the default for every existing account) behavior is unchanged. Cash payments, receipts and repayments into the account are not limited. The limit is set only on the owner's own Loan Taken accounts, applies when a transaction is created and does not alter saved transactions | D-08 (revises D-03 for payments on Loan Taken accounts). Revision 0.5: a correction (F-07) applies the limit of the corrected primary account; a duplicate (F-08) applies it at save time |
| BR-15 | (Revision 0.5, proposed with D-09) An account name is trimmed, 1 to 80 characters, and unique per owner ignoring letter case, enforced by the API (`409 DUPLICATE_NAME`) and by a database index; different owners may use the same name; renaming changes no other account field or transaction link | D-09 (proposed, PR #57) |
| BR-16 | (Revision 0.5, proposed with D-09) A correction replaces the date, primary account, total, allocations and memo of one transaction and re-runs every D-03, D-04 and D-08 rule in one database transaction with the original's effects removed first; every account referenced by the original or the corrected version must stay non-negative; a rejected correction changes nothing; the form cannot change; deletion is outside the baseline | D-09 (proposed, PR #57); refines D-04 |

## Non-functional requirements and verification targets

These proposed acceptance targets must be reviewed with the system design. They are measurable checks, not completed results.

| ID | Target | Verification and planned sprint |
| --- | --- | --- |
| NFR-01 | All protected endpoints enforce identity, role and ownership; passwords are stored only as one-way hashes; passwords, signing keys and bearer tokens are not logged | Negative API/database tests and configuration review, Sprint 1; regression thereafter. Revision 0.5: every Sprint 2/3 route has 401/403 tests, plus 404 tests where it takes an ID; the deferred D-05 Origin/CSRF policy remains a disclosed limitation |
| NFR-02 | A saved transaction and its balance effects survive an application restart and a subsequent deployment | Local persistence check in Sprint 1; same-record restart/redeploy evidence in Lab 5. Revision 0.5: Sprint 2/3 reads are computed from persisted rows (S2-F06-TEST-06); restart/redeploy evidence for a Sprint 2 release is pending |
| NFR-03 | Core sign-in and transaction journeys work by keyboard, have labelled fields and readable feedback, and fit 390, 768 and 1280 px widths without clipped controls | Selected UI/browser checks in Sprint 1; remaining screens by Sprint 3. Revision 0.5: the new account, receive, history filter, category summary, correction, duplicate and favourites screens have labelled-control browser journeys; their 390/768/1280 px and keyboard checks are not yet run |
| NFR-04 | A clean checkout can install locked dependencies, migrate/seed safely, build and execute documented tests using placeholder configuration | Independent setup check at every assessed release; Docker version in Lab 5. Revision 0.5: migrations `0006`, `0007` and `0010` must apply on a clean and on an existing database; release-matched TEST-27 is pending for the Sprint 2 release |

## Assumptions, decisions and acceptance boundary

The team selected Theme 7 and PocketLedger; the LEB2 group name is 2-Nor. The D-01 to D-07 choices were accepted by both students and merged through PR #15 (`98afb3b`) into `sprint-1-staging`. The team is in Section 1 (regular program). Origin/CSRF request protection remains deferred; PR #24 was closed unmerged, and the limitation is disclosed for the current public deployment. The example fixture is team-chosen data, not an instructor-supplied calculation. Revision 0.5: D-09 (account names; correction in place) is proposed by Natthawat in PR #57 and awaits Wisit's confirmation; if it changes, BR-15/BR-16 and the F-03/F-07 contracts are revised before those PRs merge. The F-08 favourite data model (flag on a saved transaction) is also awaiting Wisit's confirmation in PR #66.

An accepted Sprint 1 requires the complete agreed journey, actual tests of rules/persistence/access, substantive teammate reviews and a tested release on main. A contract draft or a green documentation check does not establish working product behavior. Later requirements must remain allocated in the feature inventory even when not implemented in Sprint 1.
