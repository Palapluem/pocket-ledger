# Software Requirements Specification

PocketLedger, draft 0.4, updated 28 November 2026. Revision 0.4 (Lab 7, D-08, agreed 28 November 2026; released in `825e7fe` (release PR #55) and deployed as Cloud Run revision `pocket-ledger-00006-tmt` on 28 November 2026) revises BR-10, adds BR-14 and extends FR-03/FR-05 for an owner-set payment limit on Loan Taken accounts; revision 0.3 (22 November 2026) is the accepted Sprint 1 text. This baseline translates Theme 7 into identified requirements. Assignment-defined behavior is required; policy choices are agreed only where [team decisions](decisions.md) marks them agreed; anything still open requires team review before affected implementation.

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
| FR-03 | A User can create and manage owned financial accounts across all five account types. Revision 0.4 (D-08): a User can also set, change or clear an optional payment limit on each owned Loan Taken account (BR-14) | F-03 |
| FR-04 | A User can establish opening balances with a defined effective date and inspect their effect separately from income/expense | F-03 |
| FR-05 | A User can make a payment or record a charge from Cash or Loan Taken, allocating the total to the assignment-defined destination categories. Revision 0.4 (D-08): a payment whose primary account is a Loan Taken account with an owner-set payment limit is rejected when its total exceeds that limit | F-05 |
| FR-06 | A User can receive money into Cash, allocating the total to income, loan repayments received, new borrowing or transfers | F-04 |
| FR-07 | A User can retrieve correct account balances, receivables and debts after a committed transaction | F-06 |
| FR-08 | A User can inspect income/expense and category summaries for a defined date range | F-06 |
| FR-09 | A User can retrieve transaction history and search/filter it using the approved later-sprint contract | F-06 |
| FR-10 | A User can correct a transaction with consistent balances and an explainable history | F-07 |
| FR-11 | A User can mark an existing transaction as a favourite and retrieve the favourite list | F-08 |
| FR-12 | A User can duplicate a transaction into a new editable draft without modifying the original | F-08 |

## Business rules

| ID | Required rule or policy | Decision dependency |
| --- | --- | --- |
| BR-01 | Every financial read and write is restricted to the acting User's records, including every referenced allocation account | Assignment requirement |
| BR-02 | Administrators cannot view or modify financial accounts, transactions, favourites or summaries | Assignment requirement |
| BR-03 | Allocation amounts sum exactly to the transaction total | Assignment requirement |
| BR-04 | Each transaction form accepts only compatible primary/allocation account types | Assignment categories; detailed combinations D-03 |
| BR-05 | A committed transaction applies the documented changes to all affected balances | Assignment requirement; sign convention D-03 |
| BR-06 | Opening balances, transfers, borrowing and loan repayments do not become income or expense | Assignment requirement |
| BR-07 | Validation or persistence failure leaves no partial transaction or balance effect | Atomic design required for correct results; D-03/D-07 |
| BR-08 | Dates, opening cut-offs and reporting boundaries follow one explicit policy | D-04 |
| BR-09 | A duplicate is a separate editable record; saving it does not change the source | Assignment requirement; save/retry policy in later contract |
| BR-10 | Money precision, valid range, amount signs and rounding are explicit; invalid amounts are rejected without silent rounding. Revision 0.4: the 0.01 to 1,000,000,000.00 range applies to every transaction, and BR-14 adds a stricter optional per-account limit. Before revision 0.4 there was no per-account limit. | D-03; D-08 |
| BR-11 | A disabled identity cannot sign in; effect on an already-issued credential follows the D-05 limits | D-05 |
| BR-12 | Re-running setup does not overwrite existing personal financial activity | Reproducibility safeguard |
| BR-13 | A transaction form sends no automatic retry; it disables further submission while a request is pending and directs the user to check history after an ambiguous result before manually retrying. Sprint 1 does not guarantee server-side exactly-once creation | D-04 |
| BR-14 | (Revision 0.4, Lab 7, agreed 28 November 2026; released in `825e7fe` (release PR #55) and deployed as Cloud Run revision `pocket-ledger-00006-tmt` on 28 November 2026) The owner of a Loan Taken account (a credit card or any other loan owed) may set an optional per-transaction payment limit, 0.01 to 1,000,000,000.00 with at most two decimals, and may clear it. When it is set, a `PAYMENT` whose primary account is that account and whose total is greater than the limit is rejected with `422 PAYMENT_LIMIT_EXCEEDED` and writes nothing; a total equal to the limit is accepted. With no limit (the default for every existing account) behavior is unchanged. Cash payments, receipts and repayments into the account are not limited. The limit is set only on the owner's own Loan Taken accounts, applies when a transaction is created and does not alter saved transactions | D-08 (revises D-03 for payments on Loan Taken accounts) |

## Non-functional requirements and verification targets

These proposed acceptance targets must be reviewed with the system design. They are measurable checks, not completed results.

| ID | Target | Verification and planned sprint |
| --- | --- | --- |
| NFR-01 | All protected endpoints enforce identity, role and ownership; passwords are stored only as one-way hashes; passwords, signing keys and bearer tokens are not logged | Negative API/database tests and configuration review, Sprint 1; regression thereafter |
| NFR-02 | A saved transaction and its balance effects survive an application restart and a subsequent deployment | Local persistence check in Sprint 1; same-record restart/redeploy evidence in Lab 5 |
| NFR-03 | Core sign-in and transaction journeys work by keyboard, have labelled fields and readable feedback, and fit 390, 768 and 1280 px widths without clipped controls | Selected UI/browser checks in Sprint 1; remaining screens by Sprint 3 |
| NFR-04 | A clean checkout can install locked dependencies, migrate/seed safely, build and execute documented tests using placeholder configuration | Independent setup check at every assessed release; Docker version in Lab 5 |

## Assumptions, decisions and acceptance boundary

The team selected Theme 7 and PocketLedger; the LEB2 group name is 2-Nor. The D-01 to D-07 choices were accepted by both students and merged through PR #15 (`98afb3b`) into `sprint-1-staging`. The team is in Section 1 (regular program). Origin/CSRF request protection remains deferred; PR #24 was closed unmerged, and the limitation is disclosed for the current public deployment. The example fixture is team-chosen data, not an instructor-supplied calculation.

An accepted Sprint 1 requires the complete agreed journey, actual tests of rules/persistence/access, substantive teammate reviews and a tested release on main. A contract draft or a green documentation check does not establish working product behavior. Later requirements must remain allocated in the feature inventory even when not implemented in Sprint 1.
