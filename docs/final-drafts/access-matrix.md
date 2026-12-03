# Route-by-route access matrix

Draft, 3 December 2026. Code: `48ff93b`.

**Evidence level:** the "probe" columns are an **author-run** script against a local build of `48ff93b` (clean clone, disposable PostgreSQL 18.4, synthetic users). It is **not** independent UAT and **not** a run against the deployed service. After the probe, user A's accounts, transactions, favourites and the user list were unchanged.

| Method and path | Allowed | Probe: anonymous | Probe: wrong role | Probe: other User | Probe: foreign Origin | Repository tests |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /api/health` | everyone | 200 | n/a | n/a | n/a | `platform.api.test.ts` (route coverage not re-read) |
| `POST /api/session` | everyone | n/a (sign-in; used by the probe) | n/a | n/a | not probed | TEST-01/02; `session.api.test.ts` Origin tests |
| `GET /api/session` | signed in | 401 | n/a | n/a | n/a | TEST-03 (`session.api.test.ts`) |
| `DELETE /api/session` | everyone (clears own cookie) | 204 | n/a | n/a | not probed | TEST-04 |
| `GET /api/admin/users` | Administrator | 401 | User 403 | n/a | n/a | TEST-07 (`administration.api.test.ts`) |
| `PATCH /api/admin/users/:id` | Administrator | 401 | User 403 | n/a | 403 `FORBIDDEN_ORIGIN` | TEST-07; "a cross-origin PATCH is rejected" |
| `GET /api/accounts` | User (own) | 401 | Admin 403 | 200, none of A's IDs | n/a | `accounts.api.test.ts`; TEST-08 |
| `POST /api/accounts` | User | 401 | Admin 403 | n/a | 403 `FORBIDDEN_ORIGIN` | S2-F03-STS-08 |
| `GET /api/accounts/:id` | owner | 401 | Admin 403 | 404 | n/a | other User only (`accounts.api.test.ts`). **No anonymous or Administrator test found** |
| `PATCH /api/accounts/:id` | owner | 401 | Admin 403 | 404 | 403 `FORBIDDEN_ORIGIN` | S2-F03-STS-08 |
| `PUT /api/accounts/:id/opening-balance` | owner | 401 | Admin 403 | 404 | 403 `FORBIDDEN_ORIGIN` | other User only (`accounts.api.test.ts`). **No anonymous or Administrator test found** |
| `PUT /api/accounts/:id/payment-limit` | owner | 401 | Admin 403 | 404 | 403 `FORBIDDEN_ORIGIN` | TEST-31 "access and ownership" |
| `GET /api/transactions` | User (own) | 401 | Admin 403 | 200, none of A's IDs | n/a | TEST-08, TEST-21; S2-F06-TEST-03 |
| `GET /api/transactions?accountId=` | owner of the account | 401 | Admin 403 | 404 | n/a | S2-F06-TEST-03 |
| `POST /api/transactions` | User, own accounts | 401 | Admin 403 | 404 | 403 `FORBIDDEN_ORIGIN` | TEST-08, TEST-21; S2-TEST-05/12 |
| `GET /api/transactions/:id` | owner | 401 | Admin 403 | 404 | n/a | TEST-08, TEST-21; TEST-F08-03 |
| `PUT /api/transactions/:id` | owner | 401 | Admin 403 | 404 | 403 `FORBIDDEN_ORIGIN` | TEST-F07-07 |
| `PUT /api/transactions/:id/favourite` | owner | 401 | Admin 403 | 404 | 403 `FORBIDDEN_ORIGIN` | TEST-F08-13 |
| `DELETE /api/transactions/:id/favourite` | owner | 401 | Admin 403 | 404 | 403 `FORBIDDEN_ORIGIN` | TEST-F08-13 |
| `GET /api/favourites` | User (own) | 401 | Admin 403 | 200, none of A's IDs | n/a | TEST-F08-12/13 |
| `GET /api/summary` | User (own) | 401 | Admin 403 | 200, none of A's IDs | n/a | TEST-08, TEST-21 |
| `GET /api/summary/categories` | User (own) | 401 | Admin 403 | 200, none of A's IDs | n/a | S2-F06-TEST-05 |

Static routes (`GET /*`) serve the built web client only.

## Notes

- Guards: `requireAdmin` in `apps/server/src/app.ts`; `requireUser` in `finance.ts` and `accounts.ts`; an inline check in `reports.ts`. Financial queries filter by owner.
- Current implementation behaviour: every `POST`, `PUT`, `PATCH` and `DELETE` with a different or missing Origin is rejected `403 FORBIDDEN_ORIGIN`. The formal Origin/CSRF policy deferred (D-05 in `docs/decisions.md`; PR #24 closed unmerged); this check is not an adopted team policy.
- Accepted limitation: a token stays valid up to 1 hour after sign-out or disabling (D-05). Not exercised by this probe.
- The "last enabled administrator" safeguard is covered by repository tests, not by this probe.
- Suggested small follow-up: add anonymous and Administrator tests for `GET /api/accounts/:id` and `PUT …/opening-balance`.
- Live deployment: on 3 December only anonymous `GET`s were sent (`/api/accounts`, `/summary`, `/summary/categories`, `/transactions`, `/favourites`, `/admin/users`), all 401. Authenticated live checks were not run.
