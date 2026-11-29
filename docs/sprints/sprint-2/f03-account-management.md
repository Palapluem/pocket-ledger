# Sprint 2 F-03 account management contract

Version 1.2, 29 November 2026. Issue #46. Branch `feature/46-account-management` from `sprint-2-staging`. Author: Natthawat (`N0TAW00D`); reviewer: Wisit (`Palapluem`).

## Revision record

| Version | Date | Change | Approval and implementation impact |
| --- | --- | --- | --- |
| 1.0 | 29 November 2026 | First Sprint 2 F-03 contract: create accounts of all five types, list/detail, rename; opening state required before transaction use; per-owner case-insensitive unique names (D-09); migration `0006` | Student-approved scope from Issue #46 (26 November 2026) and D-09 as proposed in PR #57 (agreed there on 29 November 2026). Teammate review happens on the implementation PR; this commit precedes every test and code change of the feature. The Sprint 1 contract (`docs/sprints/sprint-1/contract.md`, revision 1.4) and its AC-01 to AC-34 expected results are not changed |
| 1.1 | 29 November 2026 | Implementation clarifications, no change to AC expected results: (1) the Sprint 1 test "accounts with equal type and name are ordered by ID" (`apps/server/tests/accounts.api.test.ts`) inserted two accounts both named `Bank`, which D-09 now forbids; its tie now uses `Café` in NFC and NFD form, which compare equal for display ordering but are distinct stored names, so the ID tie-break assertion is unchanged; (2) a Loan account's opening editor stays on its card after the first save until the page is reloaded; (3) a Drizzle insert in S2-F03-STS-09 is awaited inside an async function so the red run exercised the database | Recorded on the implementation PR for review |
| 1.2 | 29 November 2026 | PR #63 review corrections: (1) a name containing U+0000 (NUL) is rejected `400 INVALID_INPUT` `field: "name"` on create and rename, because PostgreSQL `text` cannot store it and the request previously failed with `500`; (2) migration `0006` starts with a preflight that stops the upgrade, before any change, when existing accounts of one owner have names equal ignoring case or a name outside the new check, and the reviewed remediation below is documented; (3) new S2-F03-AC-11 with S2-F03-STS-11/12 upgrade tests, and NUL inputs added to S2-F03-STS-02/07; (4) D-09 status updated to agreed; (5) stray duplicated cells removed from the S2-F03-AC-10 and S2-F03-STS-10 table rows (their text is unchanged). No other AC expected result changes; the `PAYMENT` not-initialized code stays `422 INVALID_DATE` | Requested in Wisit's PR #63 review; red tests committed before the fix on the same PR. D-09 agreed by Wisit in the PR #57 review on 29 November 2026 |

## Linked requirements and decisions

| Item | Use in this contract |
| --- | --- |
| FR-03 | A User creates and manages owned accounts across all five account types (create, list/detail, rename) |
| FR-04 | Opening amount and effective date are set explicitly with the existing opening-balance operation |
| BR-01, BR-02, NFR-01 | Owner-only reads and writes; Administrator `403`; anonymous `401`; foreign or unknown account `404` with no disclosure |
| BR-04, BR-05 | Transaction type compatibility and balance effects are unchanged; a renamed account keeps every effect |
| BR-08 | D-04 date policy: a balance-bearing account without an opening date cannot be used in a transaction |
| BR-12, NFR-04 | Rerunning the seed never changes or conflicts with user-created accounts; the migration runs on a clean and on an existing database |
| NFR-03 | The create and rename controls are labelled, keyboard-usable and show readable validation feedback |
| D-03, D-04, D-08 | Unchanged. Amount, sign, compatibility, date and payment-limit rules apply to new accounts exactly as to seeded ones |
| D-09 (agreed by Wisit and Natthawat, PR #57, 29 November 2026) | Names are trimmed, nonempty, at most 80 characters and unique per owner ignoring letter case, checked by the API and by a database unique index; rename keeps ID, type, opening state and transaction links |

## Feature SDS

### Scope

In scope: create an account of type `CASH`, `LOAN_GIVEN`, `LOAN_TAKEN`, `INCOME` or `EXPENSE`; list and open owned accounts (existing routes); rename an owned account; set the opening state of a new Cash or Loan account through the existing `PUT /api/accounts/:id/opening-balance`.

Out of scope (rejected or simply absent): deleting, archiving or closing an account; changing an account's type; changing currency; setting the opening state in the create request; bulk import; a per-owner account count limit.

### Workflow

1. The signed-in User opens Accounts, enters a name, chooses one of the five types and submits **Create account**.
2. The server trims the name, validates name and type, checks the owner's existing names ignoring case, and inserts the row with a generated ID and account key. A `CASH`, `LOAN_GIVEN` or `LOAN_TAKEN` account starts **not initialized**: `openingAmount` `"0.00"` and `openingDate` `null`. An `INCOME` or `EXPENSE` account also has `openingDate` `null` but is usable at once because D-04 opening cut-offs only apply to balance-bearing accounts.
3. The UI reloads the account list. A not-initialized balance account shows "Opening date: Not set" and the opening-balance form.
4. The User saves an opening amount and date with the existing opening-balance operation. Only then can the account be the primary account or an allocation of a transaction.
5. The User renames an account at any time, including after transactions exist. The account ID, type, opening state, payment limit and every transaction/allocation reference stay the same. History and detail views resolve account IDs to the current name.

### Representation of "not initialized"

A balance-bearing account whose `openingDate` is `null` is not initialized. No new column is added: the existing nullable `opening_date` already expresses it, and the opening-balance PUT always sets amount and date together, so a non-null date means an explicit opening state was saved (seeded starter accounts keep their Sprint 1 seed-time date). `saveTransaction` rejects any transaction that references a not-initialized balance account, before the other D-04 date checks, with:

- `PAYMENT`: `422 INVALID_DATE` (the same code the Sprint 1 test "a balance account without an opening date cannot be used yet" asserts; kept for compatibility) and the message `Set the opening amount and date of "<current name>" before using it in a transaction.`
- `RECEIVE`: `422 RULE_VIOLATION` (Sprint 1 RECEIVE convention) with the same message.

Nothing is written. The message names only the caller's own account, which the earlier ownership lock has already confirmed.

## API definitions

All routes require a signed-in User. Errors use `{ code, message }`; validation errors add `field`. Account DTO (unchanged from Sprint 1 revision 1.4): `{ id, name, type, currency, openingAmount, openingDate, balance, paymentLimit }`.

### `POST /api/accounts` (new)

Request: `{ "name": "Savings", "type": "CASH" }`. Exactly these two keys; any other key is rejected.

| Case | Response |
| --- | --- |
| Valid | `201` account DTO: generated `id`, trimmed `name`, `type`, `currency` `"THB"`, `openingAmount` `"0.00"`, `openingDate` `null`, `balance` `"0.00"`, `paymentLimit` `null` |
| Body is not a JSON object, or has a key other than `name`/`type` | `400 INVALID_INPUT`, `field` = the first unexpected key, or `"body"` |
| `name` not a string, containing U+0000 (NUL), empty after trimming, or longer than 80 characters after trimming | `400 INVALID_INPUT`, `field: "name"` |
| `type` not one of the five values (exact, upper case) | `400 INVALID_INPUT`, `field: "type"` |
| Owner already has an account whose trimmed name matches ignoring case | `409 DUPLICATE_NAME`, `field: "name"`; nothing inserted |
| Anonymous / Administrator | `401 UNAUTHENTICATED` / `403 FORBIDDEN`; nothing inserted |

### `PATCH /api/accounts/:id` (new, rename)

Request: `{ "name": "Everyday bank" }`. Only `name` is accepted; `type`, `openingAmount`, `currency` or any other key is rejected, so type conversion is impossible through this route.

| Case | Response |
| --- | --- |
| Valid owned account | `200` account DTO with the new name and unchanged `id`, `type`, `openingAmount`, `openingDate`, `balance`, `paymentLimit` |
| Same name with a different letter case for the same account (`bank` to `Bank`) | `200`; not a duplicate of itself |
| Body not an object, or a key other than `name` | `400 INVALID_INPUT`, `field` = the first unexpected key, or `"body"` |
| Invalid name (as for create) | `400 INVALID_INPUT`, `field: "name"` |
| Unknown, malformed or foreign ID | `404 NOT_FOUND`; foreign account unchanged |
| Another account of the owner has the name ignoring case | `409 DUPLICATE_NAME`, `field: "name"`; unchanged |
| Anonymous / Administrator | `401` / `403`; unchanged |

Input validation precedes the ID check, as in the existing PUT routes.

### Existing routes

`GET /api/accounts`, `GET /api/accounts/:id`, `PUT /api/accounts/:id/opening-balance` and `PUT /api/accounts/:id/payment-limit` keep their Sprint 1 behavior and also apply to created accounts. `POST /api/transactions` gains the not-initialized rejection above.

## Validation and boundaries

- Name: a string containing U+0000 anywhere is rejected (PostgreSQL `text` cannot store it); other characters are accepted. JavaScript `String.prototype.trim()` is applied; the trimmed length is counted in Unicode code points; 1 to 80 inclusive is valid (80 accepted, 81 rejected, whitespace-only rejected). Internal spaces are kept as typed.
- Duplicate check: `lower(trimmed name)` equal to `lower(name)` of another account of the same owner. Different owners may use the same name.
- Type: exactly `CASH`, `LOAN_GIVEN`, `LOAN_TAKEN`, `INCOME` or `EXPENSE`.
- Concurrency: two simultaneous creates or renames to names equal ignoring case produce one success and one `409 DUPLICATE_NAME`; the database unique index decides and its violation is mapped to `409`, never `500`.

## Data definition and migration `0006`

- `accounts.account_key` for a created account is `user-<account id>`, generated server-side; it never collides with the seeded starter keys (`bank`, `credit-card`, `salary`, `dining`, `groceries`).
- New unique index `accounts_owner_name_lower_unique` on `(owner_id, lower(name))`.
- New check `accounts_name_valid`: `char_length(name) BETWEEN 1 AND 80 AND name = btrim(name)`.
- Migration `packages/db/src/migrations/0006_account_names.sql` with its Drizzle snapshot/journal entry. Seeded data is compatible: starter names are distinct per owner and within the bounds. No existing row, transaction or allocation is modified.
- Preflight: the Sprint 1 schema did not forbid two accounts of one owner with names equal ignoring case, or a name with leading/trailing spaces or outside 1 to 80 characters. Before creating the index and check, `0006` looks for such rows. If any exist it raises `check_violation` with the message `PocketLedger migration 0006_account_names stopped before changing anything. ...`, listing the affected owner and account IDs (never the names) and pointing to this section. Drizzle applies pending migrations in one database transaction, so the failed run leaves every row unchanged and does not record `0006`; the server release must not be deployed until the migration succeeds. The migration never renames, merges or deletes an account itself.

### Remediation for an upgrade stopped by the `0006` preflight

The accounts are the owner's financial records, so the names are chosen by the owner and the change is reviewed by both students before it runs. It is a name-only change: transactions and allocations reference account IDs and are not touched.

1. Keep the previous release running; do not deploy the F-03 release.
2. With the migration credential, list the affected rows (output is the owner's data: share it only through the private course handoff, never in Git, CI logs or the report):

   ```sql
   SELECT owner_id, id, name, created_at FROM accounts a
   WHERE EXISTS (SELECT 1 FROM accounts b WHERE b.owner_id = a.owner_id AND b.id <> a.id AND lower(b.name) = lower(a.name))
      OR NOT (char_length(name) BETWEEN 1 AND 80 AND name = btrim(name))
   ORDER BY owner_id, lower(name), created_at;
   ```

3. Ask each affected owner which new name each account should have (for example `Bank (old)`). The new names must be distinct ignoring case from the owner's other names, trimmed and 1 to 80 characters.
4. Record the planned statements in the release PR for the teammate's review, then run them in one transaction, one row per statement and by ID only:

   ```sql
   BEGIN;
   UPDATE accounts SET name = '<owner-chosen name>', updated_at = now() WHERE id = '<account id>';
   -- repeat for each listed account, then rerun the query from step 2: it must return no rows
   COMMIT;
   ```

5. Rerun the migration (`bun run db:migrate`, or the Cloud Run migrate job). It now applies `0006`; then deploy the release.

S2-F03-STS-11 exercises this path on a scratch database, and S2-F03-STS-12 the clean upgrade.
- Seed: the starter-account insert ignores any unique conflict (not only the owner/key one) so a rerun can never fail or rename because a user already owns an account with a starter name.

## Permissions

Owner only. Administrator `403 FORBIDDEN` and anonymous `401 UNAUTHENTICATED` on both new routes, with no write. A foreign account ID on rename returns the same `404 NOT_FOUND` as an unknown ID and leaves the account unchanged.

## UI definition (Accounts page)

- **Create account** form above the account list: text input labelled "Account name" (`maxlength` 80), select labelled "Account type" with the five types, button "Create account" (disabled while pending). Server validation and duplicate errors show in an alert; success shows the status "Account created." and the list is reloaded from the server.
- Each account card has a rename form: input labelled "New name for <name>", button "Rename" with accessible name "Rename <name>". Errors appear in an alert inside the card; success shows "Account renamed." and the card shows the server's name.
- The opening-balance form is shown for every Cash account (Sprint 1 behavior) and for a Loan account whose opening date was not set when its card first appeared (it stays until the page is reloaded so the save confirmation remains visible). A not-initialized balance account shows "Opening state not set: save an opening amount and date before using this account."

## Acceptance criteria

| AC | Observable expected outcome | Requirements | STS |
| --- | --- | --- | --- |
| S2-F03-AC-01 | The owner creates an account of each of the five types; each returns `201` with the trimmed name, type, THB, `openingAmount` `"0.00"`, `openingDate` `null`, and a fresh list/detail read returns it | FR-03 | S2-F03-STS-01 |
| S2-F03-AC-02 | Names are trimmed; empty, whitespace-only, non-string and 81-character names and invalid types or extra keys are rejected `400 INVALID_INPUT` with the field; an 80-character name is accepted; nothing is inserted on rejection | FR-03; D-09 | S2-F03-STS-02 |
| S2-F03-AC-03 | A name equal to another of the owner's account names ignoring case is rejected `409 DUPLICATE_NAME` on create and rename (also under concurrent creates); another owner may use the same name | FR-03; D-09 | S2-F03-STS-03, S2-F03-STS-04 |
| S2-F03-AC-04 | A new Cash/Loan account cannot be used in a `PAYMENT` or `RECEIVE` (as primary or allocation) until its opening state is saved; the rejection is `422` with the not-initialized message and writes nothing; after the opening PUT the same transaction is accepted | FR-04; BR-08; D-04 | S2-F03-STS-05 |
| S2-F03-AC-05 | New Income/Expense accounts are usable at once; transactions on new accounts follow the unchanged D-03 compatibility and balance rules | FR-03; BR-04/05 | S2-F03-STS-06 |
| S2-F03-AC-06 | Rename after transactions exist keeps the account ID, type, opening state, balance and payment limit and every transaction/allocation reference; history detail shows the current name | FR-03; D-09 | S2-F03-STS-07, S2-F03-STS-10 |
| S2-F03-AC-07 | Rename cannot change the type or any other field (extra keys `400`) and there is no delete route | FR-03 | S2-F03-STS-07 |
| S2-F03-AC-08 | Administrator `403`, anonymous `401` on create/rename; renaming another owner's account is `404` and leaves it unchanged; lists show only the owner's accounts | BR-01/02; NFR-01 | S2-F03-STS-08 |
| S2-F03-AC-09 | The database enforces case-insensitive name uniqueness per owner and the name bounds even when the API is bypassed; migration and rerun seed keep existing data | D-09; BR-12; NFR-04 | S2-F03-STS-09 |
| S2-F03-AC-10 | In the browser the owner creates a Loan given account, sees validation for a duplicate name, sets its opening state, renames it, and sees the current name in the list and in transaction history | FR-03; NFR-03 | S2-F03-STS-10 |
| S2-F03-AC-11 | Upgrading a database at migration `0005` whose names conflict ignoring case (or break the name check) stops `0006` with an error naming the migration, the affected account IDs (not names) and this contract, and changes nothing (same rows, `0006` not recorded, no index); after the documented name-only remediation the migration succeeds with every transaction and allocation unchanged. A database with valid names upgrades with every row unchanged | D-09; BR-12; NFR-04 | S2-F03-STS-11, S2-F03-STS-12 |

## Software test specification

U = unit; I = HTTP API with the real isolated PostgreSQL test database; E = Playwright browser journey against the real server and test database. Expected values are written independently of production helpers.

| Test ID | Level / file | Inputs | Expected outcome |
| --- | --- | --- | --- |
| S2-F03-STS-01 | I / `apps/server/tests/account-management.api.test.ts` | User A posts `"  Savings  "`/`CASH`, `Lent to Ben`/`LOAN_GIVEN`, `Car loan`/`LOAN_TAKEN`, `Bonus`/`INCOME`, `Rent`/`EXPENSE` | Each `201` with trimmed name, type, `THB`, `"0.00"`, `null` date, `"0.00"` balance, `null` limit; fresh `GET /api/accounts/:id` and list equal the response; key in DB is `user-<id>` |
| S2-F03-STS-02 | I / same file | Names `""`, `"   "`, `42`, missing, 81 × `a`, `"Wal\u0000let"`, `"\u0000"`; 80 × `a` (accepted); type `"cash"`, `"SAVINGS"`, missing; extra key `openingAmount`; body `[]` | `400 INVALID_INPUT` with `field` `name`/`type`/`openingAmount`/`body`; 80 accepted `201`; DB account count unchanged after each rejection |
| S2-F03-STS-03 | I / same file | A creates `bank` and ` BANK ` (starter `Bank` exists); B creates `Bank` | A: `409 DUPLICATE_NAME` `field: "name"`, count unchanged; B: `201` |
| S2-F03-STS-04 | I / same file | Two concurrent creates `Travel` and `TRAVEL` for A; rename `Dining` to `groceries`; rename `Bank` to `bank` | Exactly one `201` and one `409`; rename to another account's name `409` and unchanged; own case change `200` |
| S2-F03-STS-05 | I / same file | New `CASH` `Wallet` and `LOAN_GIVEN` `Lent to Ben`: payment from Wallet; Bank payment allocated to Lent to Ben; receive into Wallet; then PUT opening `500.00`/`2026-11-01` on Wallet and repeat the payment 100 | `422 INVALID_DATE` (PAYMENT) / `422 RULE_VIOLATION` (RECEIVE) with message containing the account name and "opening"; transaction count unchanged; after the opening PUT `201` and Wallet balance `"400.00"` |
| S2-F03-STS-06 | I / same file | New `EXPENSE` `Rent` used at once by a Bank payment 300 (Bank opening 1,000); new `LOAN_TAKEN` `Car loan` with opening 0 as a RECEIVE allocation, then `Rent` (Expense) as a RECEIVE allocation | Payment `201`, Rent balance `"300.00"`, Bank `"700.00"`; the Car loan RECEIVE is `201` (new borrowing, S2-F04-AC-01); the Expense RECEIVE is rejected `422 RULE_VIOLATION` (D-03 unchanged) |
| S2-F03-STS-07 | I / same file | After a card charge 1,200 (700/500), rename `Credit card` to `Visa` and `Dining` to `Eating out`; PATCH with `type`; PATCH with `""`, 81 × `x`, `7`, `"Ba\u0000nk"`, `"Main\u0000"`; `DELETE /api/accounts/:id` | `200` with same id/type/opening/balance `"1200.00"`/limit; transaction and allocation rows in DB identical before/after; `400 INVALID_INPUT` with the field for `type` and each invalid name, name unchanged; DELETE not `2xx` and account still present |
| S2-F03-STS-08 | I / same file | Anonymous and Administrator POST/PATCH; B PATCHes A's `Bank`; B lists accounts after A creates `Savings` | `401`/`403`, no write; B gets `404`, A's `Bank` name unchanged; B's list has no `Savings` |
| S2-F03-STS-09 | I / same file | Direct DB inserts: `BANK` for A, a name with a leading space, an 81-character name; rerun `seedStarterAccounts` after A renamed `Bank` to `Main` and created `Bank` | DB rejects the three inserts (unique / check); seed reports 0 inserted and A's accounts and names are unchanged |
| S2-F03-STS-10 | E / `e2e/sprint-2/account-management.spec.ts` | Dedicated E2E user: create `Lent to Ben` (Loan given); create `lent to ben` again; save its opening `1000.00`; create `Gifts` (Expense); record a Bank payment of 50.00 allocated to `Gifts`; rename `Gifts` to `Presents` | Duplicate alert shown and no second card; opening date shown; after the rename the account list and the transaction-history detail show `Presents`, not `Gifts` |
| S2-F03-STS-11 | I / `apps/server/tests/migration-0006.integration.test.ts` | A uniquely named scratch database (`pocket_ledger_test_mig_` plus 16 hex digits, generated per test, dropped only if this run created it, also after setup failures) on the owned test server migrated to `0005` only (journal prefix); A owns `Bank` (opening 1,000.00), `bank`, ` Wallet ` and `Dining` with a Bank payment 120.00 to Dining; B owns `Bank`; run all migrations; then rename `bank` to `Bank (old)` and trim ` Wallet ` by ID and rerun | First run rejects; the PostgreSQL message contains `0006_account_names`, "ignoring letter case", the IDs of `Bank`, `bank` and ` Wallet `, `f03-account-management.md` and not the name `Wallet`; all user/account/transaction/allocation rows equal the snapshot, 6 migrations recorded, no name index. Second run succeeds: all migrations recorded, index present, transactions and allocations equal the snapshot, names `Bank`, `Bank (old)`, `Wallet` |
| S2-F03-STS-12 | I / same file | Scratch database at `0005` with valid names (A: `Bank`, `Dining`, `Credit card`; B: `Bank`) and one payment; run all migrations; insert `BANK` for A | Migration succeeds with every row equal to the snapshot and the index present; the `BANK` insert is rejected |

## Definition of Done

- This contract committed before any test or code of the feature; red tests committed and run before the implementation with failure counts recorded on the PR.
- Both new routes, the not-initialized rule, migration `0006`, seed hardening and the UI implemented as specified; existing tests unchanged and passing.
- `bun run check-types`, `bunx biome check .`, `bun test apps/server`, `bun run build:web` and `bun run test:e2e` pass on the PR head after merging the current `sprint-2-staging`; exact commits and counts recorded on the PR.
- PR to `sprint-2-staging` linked to Issue #46, reviewed and merged by Wisit; no self-approval.

## State layers needing no change

- Transaction and allocation tables, their DTOs and their foreign keys (references are by account ID, so renames need no data change).
- D-03 compatibility, D-04 date and D-08 payment-limit logic other than the not-initialized precondition.
- Opening-balance and payment-limit routes, the summary route, authentication, session and administration.
- Sprint 1 AC-01 to AC-34 and their expected results. One Sprint 1 test fixture is adapted (revision 1.1) because its precondition, two equal names for one owner, is now impossible.
