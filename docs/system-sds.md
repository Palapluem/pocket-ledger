# System-Level Software Design Specification

Draft 0.13, updated 29 November 2026 (PR state read at 14:13 +07). Revision 0.13 refreshes the status below after Wisit's review and changes no design. Revision 0.12 (Sprint 2/3 baseline for Project Deliverable 2) records the design of the Sprint 2 features and the started Sprint 3 F-08 work: new server modules `accounts.ts` and `reports.ts`, the shared `validateTransaction`, new routes, migrations `0006`, `0007` and `0010`, the not-initialized account rule, in-place correction, editable duplicate and favourites. **Status at 14:13 (+07):** PR #57 (CI trigger and D-09) and PR #61 (F-04/F-05) are merged into `sprint-2-staging`; PR CI passed on the current head of each of #57, #61, #62, #63, #64 and #66. PR #63 is approved (head `100b0b7`) and not merged. PRs #62 (`13be759`), #64 (`58da4f0`) and #66 (`74d562d`) have review fixes in progress and await re-review. The local dry-run integration `f33694c` is a historical author-run integration of earlier heads, not evidence that the updated heads were tested together. The integrated `sprint-2-staging` CI run, the release to `main` and deployment are PENDING. In-place correction and account-name rules follow D-09, which Wisit accepted in the PR #57 review (see `decisions.md`). The feature contracts under `docs/sprints/sprint-2/` and `docs/sprints/sprint-3/contract.md` are authoritative for details. Revision 0.11 (Lab 7, D-08, agreed 28 November 2026; released in `825e7fe` (release PR #55) and deployed as Cloud Run revision `pocket-ledger-00006-tmt` on 28 November 2026) adds an optional owner-set payment limit on Loan Taken accounts: one nullable account field and migration, one owner-scoped endpoint, an account DTO field and a transaction rule with its error. The text below is otherwise the draft 0.10 baseline. Draft 0.10 summary: Better T Stack and first-party stateless JWT for Sprint 1 seeded-user authentication are selected. Both students accepted D-01 to D-07 through PR #15 at `98afb3b`. The F-01–F-06 Sprint 1 increment is integrated into `sprint-1-staging` at `53c20ff`; PR #25 was approved by N0TAW00D, and CI #59 passed on its head `420c6bd`. Clean-checkout TEST-27 also passed on `53c20ff`. These checks are staging evidence, not an accepted release. The team is in Section 1 (regular program). PR #24, which proposed an Origin/CSRF policy, was closed unmerged; the policy remains deferred and is disclosed as a known limitation of the current public deployment. The accepted Sprint 1 release on `main` is `265c995` (release PR #32; see `docs/releases.md`), and release-matched TEST-27 passed on it. Release PR #38 then advanced `main` to `37593da`, which deploys the same application code with only a TEST-28 test fix and documentation (`docs/releases.md`). The PD1 submission remains outstanding. The SRS defines required product behavior.

## Architecture and responsibilities

Use a modular monolith with three logical layers. The team selected Better T Stack configured with TanStack Router for the frontend, Elysia for the backend, Bun as runtime and package manager, PostgreSQL with Drizzle ORM, Docker for local database setup and web/server deployment packaging, and Biome, Husky and Turborepo add-ons. Better Auth was part of the initial preset choice; for Sprint 1 seeded-user authentication, the team selected first-party stateless JWT instead. API add-ons, payments and examples are disabled. D-02 records the selected stack and current pin locations: Bun 1.4.4 in package metadata and CI, and PostgreSQL 18.4 in the CI service and `scripts/test-db.sh`. The `oven/bun:1.4.4` base image and deployment image configuration remain Lab 5 targets; feature-level behavior is specified and reviewed with each implementation PR. The staging candidate implements the Sprint 1 browser UI, Elysia API, Drizzle persistence and PostgreSQL data path for F-01–F-06; integration and clean-checkout results are recorded in the STS. Three logical layers do not require three servers or microservices.

```text
TanStack Router browser UI
  -> Elysia HTTP API
     -> identity / administration / financial application services
        -> exact money rules and ownership checks
           -> Drizzle ORM -> PostgreSQL
```

The browser owns input presentation and feedback. The Elysia application verifies the signed JWT, enforces product permissions and ownership, validates the complete transaction and controls the database transaction through Drizzle. PostgreSQL persists users, financial accounts, transactions and allocation lines. Client-supplied owner or role values never establish authority. The implemented token uses `sub`, `displayName`, `role`, `iss`, `aud`, `iat` and `exp`; D-05 sets a 3600-second lifetime, HS256 signing with `jose`, issuer `pocket-ledger` and audience `pocket-ledger-web`. The exact verification behavior is covered by the F-01 contract and the results recorded in the STS.

Server modules (revision 0.12, as integrated in the dry-run): `apps/server/src/app.ts` mounts session, administration and health routes plus the feature routes; `finance.ts` owns account reads, the opening-balance and payment-limit PUTs, transaction create/read/correct, favourites and the summary, and exports `loadLedger`, `accountDtos` and `validateTransaction`; `accounts.ts` (new, PR #63) owns account create and rename and the name parser; `reports.ts` (new, PR #62) owns the history query parser/matcher used by `GET /api/transactions` and the category summary route; `money.ts` keeps the exact amount parser and the D-03 effect functions. On the web side, `apps/web/src/reports.tsx` (new) holds the history filter and category summary page, and `finance.tsx`/`finance-pages.tsx` hold the shared transaction form used for create, correction and duplicate.

Balances are derived from opening balances and persisted transaction/allocation effects rather than maintained in a second mutable balance cache. A query uses the agreed D-03 sign rules. Test expected values must be independently calculated. If a later design chooses a cache or a different persistence model, document its atomicity and reconciliation before implementation.

## Major data model

| Entity | Main fields and relationships | Constraints and lifecycle |
| --- | --- | --- |
| UserAccount | id, email, displayName, passwordHash, role, enabled, timestamps | Unique normalized identity; User or Administrator; no plaintext password |
| JWT credential | sub, displayName, role, iss, aud, iat, exp claims | Signed, not encrypted; held in an HttpOnly cookie and not persisted as a server-side session; existing claims remain effective until expiry while the signing key is accepted |
| FinancialAccount | id, ownerId, name, type, currency, openingAmountMinor, openingDate; revision 0.11: paymentLimitSatang (nullable `bigint`, column `payment_limit_satang`) | Five required types; owner is a User; opening policy D-03/D-04. Revision 0.11: `CHECK (payment_limit_satang IS NULL OR payment_limit_satang BETWEEN 1 AND 100000000000)`; null by default; meaningful only for Loan Taken. The database cannot restrict it to Loan Taken per row without a trigger, so the application enforces that; migration `0005_payment_limit.sql`. Revision 0.12 (PR #63, D-09 agreed): created accounts get `accountKey` `user-<id>`; a Cash/Loan account starts with `openingDate` null (not initialized); unique index `accounts_owner_name_lower_unique` on `(owner_id, lower(name))` and check `accounts_name_valid` (trimmed, 1 to 80 characters), migration `0006_account_names.sql`. Type and currency never change after creation; there is no delete |
| FinancialTransaction | id, ownerId, form, primaryAccountId, date, totalMinor, memo, createdAt | Positive exact total under D-03; supported form; primary account owned by same User. Revision 0.12: nullable `correctedAt` (column `corrected_at`, migration `0007_transaction_corrected_at.sql`, PR #64), set by each correction; nullable `favouritedAt` (column `favourited_at`, migration `0010_transaction_favourite.sql`, PR #66), set when marked as a favourite. Neither changes any financial value |
| AllocationLine | id, transactionId, accountId, amountMinor, position | Positive exact amount; all accounts owned by transaction owner; sum equals total |
| Favourite / correction records | Revision 0.12: no separate tables. A correction keeps one current record per transaction (D-09 agreed; no history table); a favourite is the `favouritedAt` flag (model still pending Wisit's confirmation in PR #66). A duplicate is an ordinary new transaction with no stored link to its source | Not yet released; see the status above (#66 awaits re-review) |

Use foreign keys and, where supported, owner/account composite references so cross-owner links cannot be introduced accidentally. A cross-row sum is validated inside the application/database transaction; do not claim that a simple per-row CHECK proves the allocation total. Record a migration and safe seed procedure with the first implementation. Re-running seed must preserve existing financial activity.

## Money representation and effect matrix

Agreed D-03 in PR #15 specifies THB with two decimal places, amounts greater than 0 and at most 1,000,000,000.00, parsed exactly into integer satang (`bigint`); do not use binary floating-point arithmetic. Opening balances are at least 0, and a transaction that would make a Cash, Loan Taken or Loan Given balance negative is rejected atomically (D-03, D-04). The two transaction forms are `PAYMENT` ("Make a payment or record a charge") and `RECEIVE` ("Receive money"). A `PAYMENT` whose primary account is Cash is a payment; one whose primary account is Loan Taken (for example a credit card) is a charge. `RECEIVE` requires a Cash primary account. The following normal-balance convention defines each effect's sign.

| Form / side | Account type | Change to its normal balance |
| --- | --- | --- |
| PAYMENT primary (payment) | Cash | Minus transaction total |
| PAYMENT primary (charge) | Loan Taken | Plus transaction total (debt grows) |
| Payment allocation | Expense | Plus allocation (expense grows) |
| Payment allocation | Loan Taken | Minus allocation (debt repayment) |
| Payment allocation | Loan Given | Plus allocation (receivable grows) |
| Payment allocation | Cash | Plus allocation (transfer received) |
| Receive primary | Cash | Plus transaction total |
| Receive allocation | Income | Plus allocation (income grows) |
| Receive allocation | Loan Given | Minus allocation (repayment received) |
| Receive allocation | Loan Taken | Plus allocation (new borrowing) |
| Receive allocation | Cash | Minus allocation (transfer sent) |

Income/expense summaries include only their relevant classification effects within the inclusive Asia/Bangkok calendar-date range agreed in D-04. Opening balances, transfers, borrowing and debt repayments are excluded. A transaction date must be on or after the opening date of its primary account and every referenced balance-bearing account (Cash, Loan Taken or Loan Given), and no later than today. Income/Expense classification accounts do not impose an opening-date cutoff. An opening balance/date can be revised after activity only if no resulting balance is negative and no existing transaction falls before the revised opening date; the change recalculates derived history and creates no separate audit event in Sprint 1. The PAYMENT allocation rows apply to both a Cash and a Loan Taken primary account; for example, a card charge allocates to Expense, and a bank-to-card repayment is a PAYMENT from Cash allocated to the card (Loan Taken). Allocation rules (D-03): at least one line; each line references a different owned account; no line references the primary account; mixed lines of different allowed types in one transaction are allowed (for example Expense plus Loan Taken repayment); any other form/type combination, including an Income or Expense primary account, is rejected. Sprint 1 tests the salary, card-charge and repayment combinations; Sprint 2 completes tests for the remaining allowed combinations. Revision 0.12 (PR #61): the effect matrix itself is unchanged; the Sprint 1 extra rule that a `RECEIVE` must allocate only to Income is removed, so the matrix is the only type rule, and S2-TEST-01 to S2-TEST-12 cover every allowed and several rejected combinations. Revision 0.12 (PR #63): a Cash, Loan Taken or Loan Given account whose `openingDate` is null cannot be the primary or an allocation account of any transaction; it is rejected before the other D-04 date checks with `422 INVALID_DATE` for `PAYMENT` (kept for compatibility with a Sprint 1 test; see the known defect in the sprint plan) and `422 RULE_VIOLATION` for `RECEIVE`.

### Owner-set payment limit on Loan Taken accounts (D-08, revision 0.11, agreed)

Loan Taken is one account type covering a credit card and any other loan the user owes, so this rule is defined by type. An owner may store an optional `paymentLimitSatang` on each own Loan Taken account (null by default). In `saveTransaction`, when the locked primary account is Loan Taken (a `PAYMENT` charge) and has a limit, a parsed exact satang total greater than the limit is rejected with `422 PAYMENT_LIMIT_EXCEEDED`; a total equal to the limit is accepted. The rule does not apply to a Cash-primary `PAYMENT` (including a repayment into the loan) or to any `RECEIVE`, and the D-03 amount parser, 400 outcomes and effect matrix above are unchanged. It is evaluated only when a transaction is created; saved rows are not re-validated.

Validation order for `POST /api/transactions`: authentication (401) and role (403); structural validation in `parseTransaction` (400: shape, form, exact amount, calendar-date shape, lines, memo), which runs before any database access and does not move; then inside `saveTransaction`: owner-scoped, locked account lookup (404 for a foreign or unknown ID); distinct-line and primary-line check (`INVALID_ALLOCATION`); allocation sum (`ALLOCATION_MISMATCH`); primary and allocation type checks (`INCOMPATIBLE_ACCOUNT`); **payment limit (`PAYMENT_LIMIT_EXCEEDED`, new)**; the D-04 date-bound checks (`INVALID_DATE`: not later than today, not before an affected opening date); balance check (`INSUFFICIENT_BALANCE`). Only the limit check is new; it precedes the D-04 date bounds and the balance check. Revision 0.12: these checks are one exported function, `validateTransaction(tx, ownerId, input, options)`, called by `POST /api/transactions` and by the correction `PUT /api/transactions/:id`, so no rule is duplicated. Its order is: lock owned referenced accounts (plus, for a correction, the original version's accounts) `FOR UPDATE` in ID order; 404; distinct/primary lines; allocation sum; primary and allocation types; D-08 limit; not-initialized account; not later than today; not before an affected opening date; then the balance check on a ledger that excludes the corrected transaction's original version. In the integrated tree the later "Cash account without an opening date" `RECEIVE` check and the `openingDate === null` branch of the opening-date check can no longer be reached because the not-initialized check runs first (recorded as debt in the sprint plan).

Concurrency: `saveTransaction` locks the referenced account rows `FOR UPDATE` in one database transaction and reads the limit from the locked primary row. The setter locks the same row, so a concurrent limit change and payment are serialized.

Setter: `PUT /api/accounts/:id/payment-limit` follows `PUT /api/accounts/:id/opening-balance`: sign-in and User role (401/403); structural validation of the body (400 `INVALID_INPUT` with `field: "paymentLimit"`); non-UUID or unknown or foreign ID (404 `NOT_FOUND`); the row is locked and re-read in a database transaction; a non-Loan-Taken account is `422 RULE_VIOLATION` (consistent with the opening-balance endpoint's response for an unsupported account type; the request is well-formed but the account's type forbids it, and this includes clearing with null); the update changes only `payment_limit_satang` and `updated_at`. The same cross-site Origin guard applies as for every PUT.

### Transaction correction (F-07, D-09 agreed, revision 0.12)

`PUT /api/transactions/:id` takes the `POST /api/transactions` body. Order: 401; 403; structural validation (400); non-UUID, unknown or foreign transaction (404 "Transaction not found."); `form` differs from the saved form (`422 FORM_CHANGE_NOT_ALLOWED`); then `validateTransaction` with the original version replaced, giving the same codes as POST; database failure 500. One database transaction locks the transaction row `FOR UPDATE`, then the accounts of both versions, validates, updates the row, deletes the original allocation lines, inserts the corrected lines and sets `correctedAt`. Two corrections of one transaction serialize on its row; a correction and a POST or opening-balance update serialize on the shared account rows. Every account referenced by either version must stay non-negative. ID, form and `createdAt` never change; history keeps its date/`createdAt`/ID order.

### Editable duplicate and favourites (F-08, Sprint 3, revision 0.12)

The duplicate adds no server code: the client reads `GET /api/transactions/:id`, opens the shared form prefilled with the original's form, primary account, total, lines and memo and today's Asia/Bangkok date, and saves with `POST /api/transactions`, so every rule is applied at save time. Favourites: `PUT` and `DELETE /api/transactions/:id/favourite` set or clear `favouritedAt` idempotently (no body read; 401, 403, then 404), and `GET /api/favourites` lists the owner's favourites newest marked first with their current (corrected) values. A favourite's "Start new entry" opens the duplicate form.

### History filter and category summary (F-06, revision 0.12)

`GET /api/transactions` accepts optional `from`, `to`, `accountId`, `form` and `q`, combined with AND, applied after the owner scope by `reports.ts`; unknown, repeated or malformed parameters are `400 INVALID_INPUT` with `field`; a foreign or unknown `accountId` is the same `404 NOT_FOUND`; no parameters gives the unchanged Sprint 1 response. `GET /api/summary/categories?from=&to=` (both required, inclusive) returns every owned Income and Expense account with its exact satang total and line count, ordered by name, plus grand totals equal to `GET /api/summary` for the range; a bad range is `400 INVALID_RANGE`. Both are computed from persisted rows on every request; nothing is cached and no write occurs.

## Role and ownership matrix

| Operation | User | Administrator / anonymous |
| --- | --- | --- |
| Login / current identity / logout | Own credential | Administrator uses own session; anonymous cannot read a protected identity |
| List platform identities; enable/disable | Forbidden | Administrator only, subject to agreed safeguards |
| Financial account, opening balance and transaction read/write | Own records and owned allocation references only | Forbidden for Administrator; anonymous unauthenticated |
| Balances, summaries, history and later favourites/duplicates | Own data only | Forbidden for Administrator; anonymous unauthenticated |
| Revision 0.12: account create/rename, transaction correction, favourite mark/unmark/list, history filter and category summary | Own records only; a foreign ID is the same safe 404 as an unknown ID | Administrator 403; anonymous 401; no write |

Agreed baseline error precedence: establish authentication; enforce role; validate structural input; resolve the resource inside the caller's ownership scope; apply domain validation; persist atomically. An out-of-scope resource returns a safe not-found response; it must not disclose another user's name, amount or existence. List/summary queries are scoped before aggregation, not filtered after calculating global totals.

## Authentication and configuration

D-05 records the selected first-party stateless signed JWT in an HttpOnly cookie for Sprint 1 seeded-user authentication. The approved lifetime is 3600 seconds, signed with HS256 using `jose`. Logout clears the browser cookie but cannot revoke a copied token before expiry while its signing key remains accepted; role changes and account disable likewise do not affect an existing token until expiry. Retiring a signing key can invalidate outstanding tokens earlier. Validate signature, fixed algorithm, issuer, audience and expiry. Use HttpOnly, SameSite=Lax and Secure under HTTPS. The current implementation reads the key from `JWT_SECRET`. Wisit accepted keeping a cryptographically random key of at least 32 bytes in an ignored local `.env` or deployment secret store, rotating manually by replacing the secret and restarting, invalidating all tokens on rotation, and retaining no old key. Origin/CSRF protection remains deferred; PR #24 was closed unmerged, and the limitation is disclosed for the current public deployment. The current Origin check is optional hardening rather than the agreed policy. Revisit the policy in a future security review.

The [auth/setup decision](sprints/sprint-1/auth-setup-proposal.md) records the accepted JWT scope, logout/account-change limits and key-management policy. Origin/CSRF protection remains deferred; PR #24 was closed unmerged, and the limitation is disclosed for the current public deployment. Revisit it in a future security review.

Keep real credentials outside Git and the report. The first implementation supplies placeholder configuration for database connection, session/cookie settings, allowed origin, runtime port and any seed identity inputs. Actual variable names, defaults and required/secret classifications are recorded in .env.example and deployment.md when selected; no runtime command is invented in this draft.

## UI structure and conventions

| Screen | Role and main interaction | Required observable states |
| --- | --- | --- |
| Sign in | Anonymous enters identity and password; authenticated users reach their allowed home | Ready, submitting, safe invalid-login message, unavailable service |
| Financial overview | User sees owned bank/card balances and income/expense totals | Loading, no activity, loaded, retryable failure |
| Accounts / opening balance | User selects an owned seeded bank account and records opening amount/date | Field errors, submitting, saved/retrieved value, forbidden/not found |
| New transaction | User chooses payment/charge or receive, primary account, date, total and allocation lines | Remaining/summed allocation feedback, field/domain rejection, submitting, saved result |
| Transaction history/detail | User retrieves saved records and allocations | Empty, loaded, safe inaccessible record, load failure |
| Platform users | Administrator sees identities and enables/disables under the agreed policy | Loading, loaded, rejected operation, success; no financial navigation |
| Accounts: create and rename (revision 0.12, PR #63) | "Account name", "Account type", "Create account"; per-card "New name for <name>" and "Rename <name>"; opening form for a not-initialized Loan account | Field/duplicate errors in an alert, pending, "Account created."/"Account renamed.", "Opening state not set" notice |
| Receive money (revision 0.12, PR #61) | Each line's "Allocation account" lists owned Income, Loan Given, Loan Taken and other Cash accounts as `Name (Type)` | Server rejection in the existing alert with entered values kept |
| History filter (revision 0.12, PR #62) | "From", "To", "Account", "Type", "Memo contains", "Apply filters", "Clear filters"; Memo column | Loading, filtered empty "No transactions match these filters.", server error alert with the table hidden |
| Category summary `/summary` (revision 0.12, PR #62) | From/To and "Show summary"; tables "Income by account" and "Expense by account" with Total rows | Loading, error alert without stale figures |
| Correct transaction `/transactions/$transactionId/correct` (revision 0.12, PR #64) | Shared form prefilled; form type fixed; "Save correction"; detail shows "Last corrected" | Loading, not found, load failure, pending, server rejection keeps input |
| Duplicate `/transactions/$transactionId/duplicate` and Favourites `/favourites` (revision 0.12, PR #66) | "Duplicate as new transaction", "Save new transaction", "Mark as favourite"/"Remove from favourites", "Start new entry" | Loading, not found, load failure, empty favourites, server rejection keeps edits |

Agreed baseline route labels are /login, /overview, /accounts, /transactions/new, /transactions, and /admin/users under D-07; feature PRs review any refinements. Use labelled fields, meaningful button names, keyboard access and readable status messages. Validate on both UI and server; retain entered values after a rejected submission. Revision 0.11: each Loan Taken account card on the Accounts screen shows a small "Payment limit" editor beside the opening-balance editor (set and clear; server errors in a `role="alert"` region; success in a status region), and the account list shows the current limit or "No limit". The payment form shows the server's `PAYMENT_LIMIT_EXCEEDED` message in its existing alert and keeps the entered values. The server remains the authority. Revision 0.12 adds the routes `/transactions/receive` (already present), `/summary`, `/favourites`, `/transactions/$transactionId/correct` and `/transactions/$transactionId/duplicate`; the 390/768/1280 px and keyboard checks of the new screens are not yet run. Disable duplicate UI submission while the request is pending; this alone does not establish an idempotent server API.

## Sprint 1 baseline API contract (agreed)

These are the agreed Sprint 1 baseline public interfaces. The session, administration, account/opening-balance, transaction and summary/history paths needed for F-01–F-06 are implemented on `sprint-1-staging`; later-sprint extensions remain contract-only. Monetary DTO fields are decimal strings under D-03; dates follow D-04. Each success returns only authorized data. Errors use a stable code and safe message, with field details only for the caller's own input. A reviewed feature contract may refine an interface before implementation and tests.

| Method / path | Input and success | Access and relevant errors |
| --- | --- | --- |
| POST /api/session | email/password -> current identity; session cookie | Generic invalid login; disabled user follows same safe message; service failure |
| GET /api/session | -> id, displayName, role claims from the verified token | 401 for a missing, invalid or expired token; role/account state may be stale until expiry under D-05 |
| DELETE /api/session | -> 204; clear the current browser cookie | No server-side revocation; a copied JWT remains valid until expiry under D-05 |
| GET /api/admin/users | -> identity list only | Administrator only; 401/403 |
| PATCH /api/admin/users/:id | enabled boolean -> updated safe identity | Administrator only; safeguards D-05; no financial properties; an already-issued token is unaffected until expiry (D-05) |
| GET /api/accounts | -> owned account identities/types and balances; revision 0.11: each account also carries `paymentLimit` (decimal string with two places, or null) | User only; scoped before query |
| GET /api/accounts/:id | -> one owned account and its opening/balance state; revision 0.11: includes `paymentLimit` | User only; safe 404 outside ownership scope |
| PUT /api/accounts/:id/opening-balance | amount/date -> updated owned opening state | User only; safe 404 outside scope; opening/date/amount errors |
| PUT /api/accounts/:id/payment-limit | (revision 0.11, D-08, agreed; released in `825e7fe` (release PR #55) and deployed as Cloud Run revision `pocket-ledger-00006-tmt` on 28 November 2026) `{ "paymentLimit": "100.00" }` or `{ "paymentLimit": null }` -> 200 updated owned account DTO with the new `paymentLimit` | User only; 401, 403 (Administrator), 400 `INVALID_INPUT` (`field: "paymentLimit"`) for a missing, non-string, malformed or out-of-range value, 404 outside ownership scope, 422 `RULE_VIOLATION` if the account is not Loan Taken |
| POST /api/transactions | form, primaryAccountId, date, total, allocations, optional memo -> 201 saved transaction | User only; reject mismatched total, incompatible/foreign accounts, invalid amount/date; atomic failure; revision 0.11: a `PAYMENT` whose Loan Taken primary account has a payment limit lower than the total returns `422 PAYMENT_LIMIT_EXCEEDED`, atomic, nothing written (D-08) |
| GET /api/transactions and /api/transactions/:id | -> owned history or saved transaction with allocations | User only; safe 404 for inaccessible detail; later search/pagination specified separately |
| GET /api/summary?from=...&to=... | -> owned balances, income and expense for the agreed inclusive Asia/Bangkok reporting period | User only; validate range; no administrator/global aggregation |

Card charge example (PAYMENT with a Loan Taken primary account, allocated to two Expense accounts):

```json
{"form":"PAYMENT","primaryAccountId":"owned-card-id","date":"2026-11-02","total":"1200.00","allocations":[{"accountId":"owned-dining-id","amount":"700.00"},{"accountId":"owned-groceries-id","amount":"500.00"}]}
```

Error outcomes relevant to revision 0.11 (existing codes are unchanged; one is added):

| Status / code | When | Revision |
| --- | --- | --- |
| 401 `UNAUTHENTICATED`; 403 `FORBIDDEN` (Administrator) | No/invalid credential; Administrator caller, on every route above | Unchanged; also on the new PUT; precede the limit |
| 400 `INVALID_INPUT` (with `field`) | Transaction shape, form, exact amount, calendar-date shape, lines, memo; for the PUT, `field: "paymentLimit"` | Unchanged for transactions; new field on the PUT |
| 404 `NOT_FOUND` | Any referenced account outside the caller's scope or unknown | Unchanged; precedes the limit |
| 422 `INVALID_ALLOCATION`, `ALLOCATION_MISMATCH`, `INCOMPATIBLE_ACCOUNT` | Allocation and type rules | Unchanged; precede the limit |
| **422 `PAYMENT_LIMIT_EXCEEDED`** | Payment total above the primary Loan Taken account's payment limit | New in 0.11 (D-08); message template: "A payment from this account cannot exceed THB {limit}." where {limit} is that account's stored limit as a plain two-decimal string (for example `100.00` or `2500.50`), the same format as the DTO |
| 422 `RULE_VIOLATION` | PUT payment-limit on an account that is not Loan Taken | New use of an existing code |
| 422 `INVALID_DATE`, `INSUFFICIENT_BALANCE` | D-04 date bounds and balance rules | Unchanged; follow the limit |
| 500 `INTERNAL_ERROR` | Persistence failure after rollback | Unchanged |

### Sprint 2/3 API additions (revision 0.12; #61 is merged into `sprint-2-staging`, the other PRs are open, nothing is released)

| Method / path | Input and success | Access and relevant errors | PR / contract |
| --- | --- | --- | --- |
| POST /api/accounts | `{name, type}` -> 201 account DTO, `openingAmount` "0.00", `openingDate` null | 400 `INVALID_INPUT` (`name`, `type`, unexpected key or `body`); 409 `DUPLICATE_NAME`; 401/403 | #63, F-03 contract 1.1 |
| PATCH /api/accounts/:id | `{name}` -> 200 DTO with the new name, other fields unchanged | 400; 404 unknown/foreign; 409 `DUPLICATE_NAME`; 401/403 | #63 |
| GET /api/transactions?from&to&accountId&form&q | -> filtered owned history, Sprint 1 DTO and order | 400 `INVALID_INPUT` with `field` (`range` for from > to); 404 foreign/unknown account; 401/403 | #62, F-06 contract 1.0 |
| GET /api/summary/categories?from&to | -> `{from, to, income:{total, accounts[]}, expense:{total, accounts[]}}` | 400 `INVALID_RANGE`; 401/403 | #62 |
| PUT /api/transactions/:id | POST body -> 200 transaction DTO with `correctedAt` | 400; 404 "Transaction not found."; 422 `FORM_CHANGE_NOT_ALLOWED`; POST rule codes; 500 with rollback; 401/403 | #64, F-07 contract 0.1 |
| PUT / DELETE /api/transactions/:id/favourite | no body -> 200 transaction DTO with `favouritedAt` set / null (idempotent) | 404 "Transaction not found."; 401/403 | #66, Sprint 3 contract 0.2 |
| GET /api/favourites | -> owned favourites, newest marked first | 401/403 | #66 |

Every transaction DTO gains `correctedAt` (PR #64) and `favouritedAt` (PR #66), both `string | null`. Added error codes: `409 DUPLICATE_NAME`, `422 FORM_CHANGE_NOT_ALLOWED`; `INVALID_INPUT` and `INVALID_RANGE` gain the query uses above. A Sprint 3 `GET /api/reports/monthly?month=YYYY-MM` is proposed in the Sprint 3 contract and not implemented.

The example identifiers are fixtures, not deployed resources. D-07 approves these baseline DTOs, HTTP outcomes and error semantics; a feature PR may propose a reviewed refinement before tests and implementation. Tests must assert approved public responses and persisted outcomes.

## Atomicity, failures and delivery

Validate every allocation, date and ownership reference before committing. Save the transaction and allocation lines as one database transaction. Any rejected input or database failure leaves no partial financial record. D-03 rejects any transaction that would make a Cash, Loan Taken or Loan Given balance negative; lock the affected accounts and check their balances inside the same database transaction so competing writes cannot bypass the rule. Sprint 1 has no server idempotency key: the UI blocks repeat submissions while a request is in flight, clients do not automatically retry transaction POSTs, and a user checks history before manually retrying after an ambiguous timeout. A repeated POST can still create a duplicate; the system does not promise exactly-once delivery.

Lab 5 packages this application with Docker, runs meaningful build/tests on staging and main PRs, requires the passing checks, and deploys accepted main releases to GCP with durable storage. The starter kit is reference material. The planned service/database/registry, credentials, migrations and exact release commands remain unconfigured until the team selects and reviews them. Identify commit, image and running revision separately.

Migrations (revision 0.12): the integrated journal applies `0000` to `0005` (Sprint 1 and D-08), then `0006_account_names` (PR #63), `0007_transaction_corrected_at` (PR #64) and `0010_transaction_favourite` (PR #66); numbers `0008` and `0009` are unused. Drizzle orders by the journal entry, so `0006` must stay before `0007` when the PRs merge. In the dry-run a fresh database applied all nine migrations and the seed ran twice idempotently; the upgrade from a database at `0005` ran for `0007` on PR #64. Each is additive (one index and check, two nullable columns) and modifies no existing financial row. The seed's starter-account insert now uses an untargeted `onConflictDoNothing()`, which skips any unique conflict, including one caused by a user-created account with a starter name; it would also hide an unexpected conflict (debt in the sprint plan). None of these migrations has run against the deployed Cloud SQL database.
