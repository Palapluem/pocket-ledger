# Sprint 2 F-06 contract: history search/filter and category summaries

Version 1.1, 29 November 2026. Issue #58. Branch `feature/s2-history-filter-summary` from `sprint-2-staging`. Owner: Natthawat (`N0TAW00D`); reviewer: Wisit (`Palapluem`). This contract was committed before any test or code for this feature. It does not change an agreed decision. It applies D-03 (exact satang, THB) and D-04 (Asia/Bangkok calendar dates, inclusive from/to ranges for history and summaries) to the Sprint 2 expansion of F-06 listed in `docs/features.md`.

## Revision history

| Version | Date | Change | Status |
| --- | --- | --- | --- |
| 1.0 | 29 November 2026 | First contract: history query parameters on `GET /api/transactions`, new `GET /api/summary/categories`, history filter controls and a category summary page; S2-F06-AC-01 to AC-12; S2-F06-TEST-01 to TEST-07 | Proposed for review in the feature PR. Implementation follows only after this commit. |
| 1.1 | 29 November 2026 | Review change on PR #62: added S2-F06-AC-13 and S2-F06-TEST-08 so a transaction detail response that started before a filter change, or before a newer detail request, never replaces the visible state | Proposed for re-review in the same PR. The red test was committed before the fix. |

## Linked requirements and decisions

| ID | How this feature applies it |
| --- | --- |
| FR-08 | Category summaries: per Income and per Expense account totals for a defined date range, plus grand totals |
| FR-09 | History search/filter under this approved later-sprint contract |
| BR-01, BR-02 | Owner scope before any filtering or aggregation; an Administrator receives `403` and no financial data |
| BR-06 | Opening balances, transfers and loan repayments are not counted as income or expense in category totals |
| BR-08, D-04 | Inclusive `from`/`to` calendar dates in `YYYY-MM-DD`, compared as Asia/Bangkok calendar dates (the stored `occurred_on` value) |
| D-03 | Totals are summed as integer satang and returned as two-decimal strings; no floating point and no rounding |
| NFR-02 | All results are computed from persisted rows on each request; nothing is cached |
| NFR-03 | Filter and summary controls are labelled, keyboard-operable and give loading, empty and error feedback |

## Feature SDS

### Workflow

1. The User opens Transaction history. The page loads owned accounts and the unfiltered history (unchanged Sprint 1 behavior).
2. The User sets any combination of From date, To date, Account, Type and Memo contains, then activates "Apply filters". The page calls `GET /api/transactions` with only the non-empty values. The server authenticates, checks the role, validates the query, resolves the account inside the caller's scope, then filters the caller's persisted transactions and returns them in the Sprint 1 order.
3. "Clear filters" resets every control and reloads the unfiltered history.
4. The User opens Category summary, chooses From and To (default: the first day of the current Asia/Bangkok month to today) and activates "Show summary". The page calls `GET /api/summary/categories?from=...&to=...` and shows one table for Income accounts and one for Expense accounts, each with a total row.
5. A `400` response is shown in an alert with the server message; the previous results are removed so no stale figures appear as the answer to the new request.

### Components

- `apps/server/src/reports.ts` (new): history query parsing/matching and the category summary route. It reads only the caller's rows.
- `apps/server/src/finance.ts`: the existing `GET /api/transactions` handler applies the parsed filter. No other route changes.
- `apps/server/src/app.ts`: mounts the reports routes.
- `apps/web/src/reports.tsx` (new): the history filter form and the category summary page.
- `apps/web/src/finance-pages.tsx`, `apps/web/src/main.tsx`, `apps/web/src/api.ts`: wire the filter into the history page, add the `/summary` route and navigation links, and add the API calls.

### Data

No schema change and no migration. The existing `transactions_owner_date_id_idx` index covers the owner and date scan. Filtering by account, form and memo runs on the caller's already owner-scoped rows.

## API definitions

### `GET /api/transactions` (extended, backward compatible)

All query parameters are optional. With no query parameter the response is exactly the Sprint 1 response.

| Parameter | Format | Meaning |
| --- | --- | --- |
| `from` | `YYYY-MM-DD`, a real calendar date | Include transactions with `date >= from` |
| `to` | `YYYY-MM-DD`, a real calendar date | Include transactions with `date <= to` |
| `accountId` | UUID of an account owned by the caller | Include a transaction when this account is its primary account or appears in any allocation line |
| `form` | `RECEIVE` or `PAYMENT` (exact, upper case) | Include only that form |
| `q` | Text, 1 to 100 characters after trimming | Include a transaction whose memo contains the text, compared case-insensitively (Unicode lower case). A transaction without a memo never matches |

- Either bound may be given alone. When both are given, `from` must be on or before `to`; `from = to` selects one day.
- An empty value (`q=`, `from=`) or a `q` that is only spaces is treated as absent, so the UI may send an empty field.
- Filters combine with AND.
- Order (unchanged): date descending, then `createdAt` descending, then `id` descending.
- Response: `200` with the Sprint 1 transaction DTO array `[{id, form, primaryAccountId, date, total, memo, createdAt, allocations: [{accountId, amount}]}]`. Every allocation line of a matching transaction is returned, not only the line that matched `accountId`.

### `GET /api/summary/categories` (new)

| Parameter | Format | Meaning |
| --- | --- | --- |
| `from` | Required, `YYYY-MM-DD` | First included date |
| `to` | Required, `YYYY-MM-DD`, on or after `from` | Last included date |

Response `200`:

```json
{
  "from": "2026-11-01",
  "to": "2026-11-30",
  "income": {
    "total": "20000.00",
    "accounts": [{ "accountId": "...", "name": "Salary", "total": "20000.00", "lines": 1 }]
  },
  "expense": {
    "total": "1245.67",
    "accounts": [
      { "accountId": "...", "name": "Dining", "total": "712.34", "lines": 2 },
      { "accountId": "...", "name": "Groceries", "total": "533.33", "lines": 2 }
    ]
  }
}
```

- `income.accounts` lists every owned Income account and `expense.accounts` every owned Expense account, including accounts with no activity in the range (`"0.00"`, `lines: 0`). Order: name ascending, then id.
- An account's `total` is the exact sum of the allocation amounts to that account on transactions dated within the inclusive range. Under the System SDS effect matrix an Income account is allocated only by `RECEIVE` and an Expense account only by `PAYMENT`, so the account type alone determines the group. `lines` is the number of those allocation lines.
- `income.total` and `expense.total` are the sums of the listed account totals. For the same range they equal `income` and `expense` from `GET /api/summary?from=...&to=...`.
- Opening balances, Cash, Loan Taken and Loan Given accounts are never listed and never contribute (BR-06).

### Errors and precedence

Authentication (`401 UNAUTHENTICATED`), role (`403 FORBIDDEN` for an Administrator), query validation (`400`), owner-scoped account resolution (`404`), then the read.

| Case | Response |
| --- | --- |
| No valid session | `401 {code: "UNAUTHENTICATED"}` |
| Administrator | `403 {code: "FORBIDDEN"}`; no financial data |
| History: impossible or malformed `from`/`to`, `from > to`, `form` not `RECEIVE`/`PAYMENT`, `accountId` not a UUID, `q` longer than 100 characters after trimming, a parameter given more than once, or an unknown parameter name | `400 {code: "INVALID_INPUT", message, field}` where `field` names the offending parameter (`"range"` for `from > to`) |
| History: `accountId` is a well-formed UUID that is unknown or owned by another User | `404 {code: "NOT_FOUND", message: "Account not found."}`; identical for both cases |
| Category summary: `from` or `to` missing, malformed or impossible, or `from > to` | `400 {code: "INVALID_RANGE"}` (the Sprint 1 summary code) |

Unknown history parameters are rejected rather than ignored so a mistyped filter (for example `account=`) cannot silently return the whole history.

## UI definitions

- Transaction history (`/transactions`): a "Filter transactions" form above the table with labelled controls "From", "To", "Account" (option "All accounts" plus each owned account), "Type" ("All types", "Receive", "Payment") and "Memo contains", and the buttons "Apply filters" and "Clear filters". The table gains a "Memo" column. While loading, a status shows "Loading transaction history…". A filtered empty result shows "No transactions match these filters."; the unfiltered empty message is unchanged. A server rejection is shown in a `role="alert"` region and the table is hidden.
- Category summary (`/summary`, User only, linked from the overview and the financial page navigation as "Category summary"): labelled "From" and "To" date inputs, "Show summary" button, two tables captioned "Income by account" and "Expense by account" with one row per account and a final "Total" row. Amounts use the existing thousands-separator format with the `฿` prefix.

## Validation, boundaries and permissions

- Dates follow D-04: real calendar dates in `YYYY-MM-DD`; ranges include both ends. No "not later than today" bound applies to a read range.
- Every filter and aggregation runs after the owner scope; another User's rows never contribute and their account IDs return the same `404` as an unknown ID.
- Totals are integer satang summed with `bigint` and formatted with two decimals.
- No write occurs on any route in this contract.

## Acceptance criteria

| AC | Observable expected outcome | Requirements | STS |
| --- | --- | --- | --- |
| S2-F06-AC-01 | Without query parameters, `GET /api/transactions` returns the same full owned history in the same order as Sprint 1 | FR-09; BR-01 | S2-F06-TEST-01 |
| S2-F06-AC-02 | `from`/`to` include records on both boundary dates and exclude records outside; either bound works alone; `from = to` selects one day | FR-09; BR-08 | S2-F06-TEST-01 |
| S2-F06-AC-03 | `accountId` returns transactions where the account is the primary account or any allocation, with all their allocation lines | FR-09 | S2-F06-TEST-01 |
| S2-F06-AC-04 | `form` returns only that form; `q` matches memo text case-insensitively after trimming; filters combine with AND and keep the stable order | FR-09 | S2-F06-TEST-01 |
| S2-F06-AC-05 | Malformed history queries return `400 INVALID_INPUT` with the offending `field` | FR-09; BR-08 | S2-F06-TEST-02 |
| S2-F06-AC-06 | A foreign or unknown `accountId` returns the same `404 NOT_FOUND`; another User's transactions never appear in any filtered result | BR-01 | S2-F06-TEST-03 |
| S2-F06-AC-07 | Category summary returns every owned Income and Expense account with its exact inclusive-range total and line count, ordered by name, plus grand totals | FR-08; BR-08; D-03 | S2-F06-TEST-04 |
| S2-F06-AC-08 | Category grand totals equal `GET /api/summary` income/expense for the same range; opening balances and repayments are excluded | FR-08; BR-06 | S2-F06-TEST-04 |
| S2-F06-AC-09 | A missing bound, an impossible date or `from > to` on the category summary returns `400 INVALID_RANGE` | FR-08; BR-08 | S2-F06-TEST-05 |
| S2-F06-AC-10 | Both reads return `401` anonymously and `403` to an Administrator with no financial data; another User's allocations never contribute to a category total | BR-01; BR-02 | S2-F06-TEST-03, S2-F06-TEST-05 |
| S2-F06-AC-11 | Results come from persisted rows: rows inserted directly into the database (not through the API) appear in filtered history and category totals on the next read | NFR-02 | S2-F06-TEST-06 |
| S2-F06-AC-12 | In the browser a User filters history by memo text and type, clears the filters, sees a server range error in an alert, and views a category summary with the correct per-account and total figures, using labelled controls | FR-08; FR-09; NFR-03 | S2-F06-TEST-07 |
| S2-F06-AC-13 | A transaction detail response that started before a filter change, or before a newer detail request, is ignored including its error and loading state: the detail never shows a transaction the active filter excludes, and the latest request wins | FR-09; NFR-03 | S2-F06-TEST-08 |

## Software Test Specification

Levels: I = HTTP API with the real isolated PostgreSQL test database; D = database integration (rows written directly through Drizzle, read through the API); E = Playwright browser journey against the real server, built client and test database. Expected values below were written by hand from the fixture, not computed by production code.

### Fixture F06 (API and database tests)

User A starter accounts (fixture opening date 2026-11-01); Bank opening 10,000.00, Credit card opening 0.00. All transactions go through `POST /api/transactions`:

| Ref | Date | Form | Primary | Allocations | Memo |
| --- | --- | --- | --- | --- | --- |
| T1 | 2026-11-02 | RECEIVE | Bank | Salary 20,000.00 | `November salary` |
| T2 | 2026-11-03 | PAYMENT | Credit card | Dining 700.00, Groceries 500.00 | `Weekend MARKET and dinner` |
| T3 | 2026-11-04 | PAYMENT | Bank | Credit card 500.00 | `Card repayment` |
| T4 | 2026-11-05 | PAYMENT | Bank | Dining 12.34, Groceries 33.33 (total 45.67) | `market snacks` |
| B1 | 2026-11-03 | PAYMENT | User B Bank (opening 1,000.00) | User B Dining 999.00 | `market` |

### Test cases

| STS ID | Level and file | Input | Independent expected result |
| --- | --- | --- | --- |
| S2-F06-TEST-01 | I; `apps/server/tests/history-filter.api.test.ts` | Fixture F06 as User A: (a) no query; (b) `from=2026-11-03&to=2026-11-04`; (c) `from=2026-11-04`; (d) `to=2026-11-02`; (e) `from=2026-11-03&to=2026-11-03`; (f) `accountId=Credit card`; (g) `accountId=Dining`; (h) `accountId=Bank`; (i) `form=RECEIVE`; (j) `form=PAYMENT`; (k) `q=market`; (l) `q=MARKET`; (m) `q=%20salary%20`; (n) `q=nomatch`; (o) `form=PAYMENT&accountId=Dining&from=2026-11-04&q=SNACK`; (p) `q=` | (a) T4, T3, T2, T1 (identical to the Sprint 1 list); (b) T3, T2; (c) T4, T3; (d) T1; (e) T2; (f) T3, T2, and T2 still lists Dining 700.00 and Groceries 500.00; (g) T4, T2; (h) T4, T3, T1; (i) T1; (j) T4, T3, T2; (k) T4, T2; (l) T4, T2; (m) T1; (n) empty array; (o) T4; (p) T4, T3, T2, T1 |
| S2-F06-TEST-02 | I; `apps/server/tests/history-filter.api.test.ts` | User A: `from=2026-02-30`; `to=20261104`; `from=2026-11-05&to=2026-11-04`; `form=TRANSFER`; `form=payment`; `accountId=not-a-uuid`; `q` of 101 letters; `account=<uuid>` (unknown name); `form=RECEIVE&form=PAYMENT` | Each `400`, `code: "INVALID_INPUT"`, `field` respectively `from`, `to`, `range`, `form`, `form`, `accountId`, `q`, `account`, `form` |
| S2-F06-TEST-03 | I; `apps/server/tests/history-filter.api.test.ts` | Fixture F06: User A with `accountId=<User B Dining>` and with a random unknown UUID; User A `q=market` and `accountId=<own Dining>`; anonymous and Administrator `GET /api/transactions?form=PAYMENT` | Both foreign and unknown: `404 {code: "NOT_FOUND", message: "Account not found."}` with identical bodies; B1 (999.00) never appears; anonymous `401 UNAUTHENTICATED`; Administrator `403 FORBIDDEN` |
| S2-F06-TEST-04 | I; `apps/server/tests/category-summary.api.test.ts` | Fixture F06 as User A: (a) `from=2026-11-01&to=2026-11-30`; (b) `from=2026-11-03&to=2026-11-04`; (c) `from=2026-11-05&to=2026-11-05`; (d) `GET /api/summary` with the range of (a) | (a) income total 20000.00, Salary 20000.00 / 1 line; expense total 1245.67, Dining 712.34 / 2, Groceries 533.33 / 2 (order Dining, Groceries); no Bank or Credit card entry, so the 500.00 repayment and the 10,000.00 opening are excluded; (b) income total 0.00 with Salary 0.00 / 0; expense total 1200.00, Dining 700.00 / 1, Groceries 500.00 / 1; (c) expense total 45.67, Dining 12.34 / 1, Groceries 33.33 / 1; (d) income 20000.00 and expense 1245.67, equal to (a) |
| S2-F06-TEST-05 | I; `apps/server/tests/category-summary.api.test.ts` | `?from=2026-11-01` only; `?to=2026-11-30` only; no query; `from=2026-02-30&to=2026-03-01`; `from=2026-11-05&to=2026-11-04`; anonymous; Administrator; User B `from=2026-11-01&to=2026-11-30` | Each malformed query `400 INVALID_RANGE`; anonymous `401`; Administrator `403`; User B expense total 999.00 with Dining 999.00 / 1 and Groceries 0.00 / 0, and income total 0.00 (none of User A's values) |
| S2-F06-TEST-06 | D; `apps/server/tests/history-filter.api.test.ts` | Fixture F06, then insert directly with Drizzle one User A `PAYMENT` dated 2026-11-06 from Bank to Groceries 0.01 with memo `Direct row` (transaction and allocation rows) | `GET /api/transactions?from=2026-11-06` returns exactly that row with total 0.01; `GET /api/summary/categories?from=2026-11-01&to=2026-11-30` gives Groceries 533.34 / 3 lines and expense total 1245.68 |
| S2-F06-TEST-07 | E; `e2e/sprint-2/history-filter-summary.spec.ts` (E2E user `gia@e2e.test`, seeded accounts opened today) | Through the API in the signed-in browser context, save today: RECEIVE Bank → Salary 1,000.00 memo `Pay day`; PAYMENT Bank → Dining 120.50 memo `Lunch at MARKET`; PAYMENT Bank → Groceries 80.25 memo `Weekly groceries`. Then in the UI: filter Memo contains `market`; then Type Receive (memo cleared); Clear filters; set From tomorrow and To today; open Category summary for today to today | Memo filter: one row showing ฿120.50; Type Receive: one row showing ฿1000.00; Clear: three rows; reversed range: an alert with the server range message and no table; Category summary: Salary ฿1,000.00, income Total ฿1,000.00, Dining ฿120.50, Groceries ฿80.25, expense Total ฿200.75 |
| S2-F06-TEST-08 | E; `e2e/sprint-2/history-filter-summary.spec.ts` (E2E user `gia@e2e.test`; two PAYMENTs from Bank to Dining saved today through the API: alpha 11.11 and bravo 22.22, each with a unique memo) | (a) Hold the detail GET for alpha with `page.route`; click View on alpha; filter Memo contains the bravo memo and apply; release the held GET. (b) Hold the detail GET for alpha; click View on alpha, then View on bravo; release the held GET | (a) One row showing ฿22.22; after release no Transaction detail, no alpha text and no alert. (b) The detail shows ฿22.22 before and after release and never ฿11.11 |

## Definition of Done

- This contract is committed before tests and code; red tests named with the STS IDs are committed and observed failing for the right reason before the implementation commit.
- All S2-F06 tests pass, together with the unchanged Sprint 1 suite: `bun run check-types`, `bunx biome check .`, `bun test apps/server`, `bun run build:web` and `bun run test:e2e` on the final PR head after merging the current `sprint-2-staging`.
- No existing test is weakened, skipped or disabled; the unfiltered `GET /api/transactions` and `GET /api/summary` responses are unchanged.
- No migration, no secret and no AI attribution in commits or PR text.
- The PR to `sprint-2-staging` links Issue #58, maps every AC to its test, records red and green commits with counts and lists anything not run. Wisit reviews and merges.
