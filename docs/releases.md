# Release and verification register

Each Sprint 1 release below was promoted by a reviewed `sprint-1-staging` → `main` PR that the teammate approved and merged. The initial documentation bootstrap (`a4cced2`) is not a release.

| Accepted release / assessment | Main tag / full commit | Source tested and result/run | Integration and release PRs | Image digest / running revision | Deployment / smoke / UAT evidence |
| --- | --- | --- | --- | --- | --- |
| Sprint 1 first release (Lab 5 first deploy) | `bbf7c4a168b6b3585c4e973bb78faf7f233fd11b` | Release PR CI [#64](https://github.com/Palapluem/pocket-ledger/actions/runs/43905359658); main CI [#66](https://github.com/Palapluem/pocket-ledger/actions/runs/43911059795) | Integrations #18, #19, #22, #23, #25, #27; release #28 | `sha256:83a5c319aa4259b8a75521fce5af17a07c2dba195ee0d54f1aae41ca355851a6`; revisions `pocket-ledger-00001-dnf`, and `pocket-ledger-00002-r2w` after the Lab 5 restart check | [Deploy 43911059895](https://github.com/Palapluem/pocket-ledger/actions/runs/43911059895) smoke passed; Lab 5 C-04 and C-05 (restart) in `docs/labs/lab-05/deployment.md` |
| **Sprint 1 accepted release (PD1)** | `265c99596dd55f3ab91f5ea3db7632df05ab5a65` | Release PR #32 `build-test` (runs 44551484832, 44551469216 on `c7109e9`); main CI [44563996778](https://github.com/Palapluem/pocket-ledger/actions/runs/44563996778); clean-checkout TEST-27 (20 Nov): 131 server / 13 E2E tests passed | Integrations #29, #30, #31, #33; release #32. Application code is unchanged from `bbf7c4a`; the release adds Lab 5 tooling, tests, docs and the docs-only deploy filter | Push digest `sha256:df61eee957b04694aef8a1e9c2234f52bc693944060a98b3292daffae3a837df`; revision `pocket-ledger-00003-5rh` (100% traffic) | [Deploy 44563996620](https://github.com/Palapluem/pocket-ledger/actions/runs/44563996620) smoke passed; Lab 5 C-05 after redeploy: 14/14, with `/api/health` reporting `265c995` |
| Sprint 1 maintenance release (Lab 7 pre-change baseline) | `37593da1cb3cd881e6b22845a2b4a929dbf6bc8e` | Release PR #38 `build-test` (runs 44885196777, 44885428585 on `f7974a2`); main CI [44885832238](https://github.com/Palapluem/pocket-ledger/actions/runs/44885832238). TEST-27 was not repeated: the application code is identical to `265c995` | Integrations #35, #36, #37; release #38. Changes only the TEST-28 E2E wait (#37) and documentation | Push digest `sha256:d105b5a2b0dcb89e5da652719eccc28ac2792d0eb778d24fd4eb0396adf229c7`; revision `pocket-ledger-00004-hxk` (100% traffic) | [Deploy 44885832231](https://github.com/Palapluem/pocket-ledger/actions/runs/44885832231) smoke passed; Lab 5 C-05 after the second redeploy: 14/14, with `/api/health` reporting `37593da` |
| **Lab 7 maintenance release D-08 (current `main`, deployed)** | `825e7fed20440c2d6d04619c253a3bd21095d5ec` | PR #54 CI `build-test` on `8a15b39` (152 server tests, E2E 14); staging CI [46150907961](https://github.com/Palapluem/pocket-ledger/actions/runs/46150907961) on `efbd5e1`; main CI [46151584067](https://github.com/Palapluem/pocket-ledger/actions/runs/46151584067) | Integrations #48, #53, #54; release #55. Adds the owner-set payment limit on Loan Taken accounts and migration `0005_payment_limit` | Push digest `sha256:c266b089276df0810744d87ea36277fc4987219f7762318bc5a9e964b2d40872`; revision `pocket-ledger-00006-tmt` (100% traffic) | [Deploy 46151584054](https://github.com/Palapluem/pocket-ledger/actions/runs/46151584054) smoke passed, `/api/health` reporting `825e7fe`; post-deployment D-08 check 26/26 (`docs/labs/lab-07/change-and-metrics.md`) |

Keep the original Sprint 1 and Sprint 2 releases identifiable. Record the actual final version for final verification, not only a previous sprint's green run. Mark failures/skips and unresolved defects explicitly.

Do not create a new PR merely to record a preceding merge SHA. Final merge identity can be read from the release PR and CI/deployment metadata and cited directly in the course report. Assemble related release documentation in the release change; keep evidence of any post-merge main run in its immutable run/artifact record.

Preserve contract revisions, implementation history and CI runs. Main source commit, image digest and running revision identify different things; a database migration is not reverted simply by rolling back an app image.

## Sprint 2 post-deployment check (`scripts/live-check-s2.ts`)

A synthetic check of the Sprint 2 features (F-03 accounts, F-04/F-05 flows, F-06 filters and category summaries, F-07 in-place correction) against a deployed service. It uses only HTTP and works for any base URL. Issue #68.

Credentials are synthetic accounts taken from environment variables only. They are never printed, logged or written to the receipt. Set these variables (values come from the private course handoff, never from Git):

| Variable | Account |
| --- | --- |
| `S2_LIVE_USER_A_EMAIL`, `S2_LIVE_USER_A_PASSWORD` | User A, owner of the synthetic dataset |
| `S2_LIVE_USER_B_EMAIL`, `S2_LIVE_USER_B_PASSWORD` | User B, used for the ownership checks |
| `S2_LIVE_ADMIN_EMAIL`, `S2_LIVE_ADMIN_PASSWORD` | Administrator, used for the `403` checks |

```bash
bun scripts/live-check-s2.ts record <outDir> --base <url>                  # creates the dataset and checks it
bun scripts/live-check-s2.ts verify <outDir> --base <url> [--commit <sha>] # read-only; run after a restart or redeploy
bun scripts/live-check-s2.ts f08 <outDir> --base <url>                     # F-08 favourite and duplicate (after #66 is deployed)
```

- Each check prints `PASS` or `FAIL` with an id (`S2-LC-...`) and a final `RESULT:` line. The exit code is `0` when every check passed, `1` on a failure or an early stop, `2` for a usage error or a missing variable.
- `record` creates six accounts named `S2 check <runId> <label>`, eight transactions with memos `S2 check <runId> tN` and one in-place correction. Expected balances are written out in the script, independent of the server. Unrelated data of User A is not touched.
- The receipt `<outDir>/s2-record.json` is created exclusively (`O_EXCL`) before the first write and updated after each created record. While any receipt exists, `record` refuses to run and writes nothing, so neither a rerun nor two concurrent runs can duplicate data (the loser stops with "already exists"). Resolve an `incomplete` receipt by inspecting the records named `S2 check <runId> ...`; remove the receipt by hand only after confirming that nothing it names can still commit. Only a fully passing run becomes `complete`, the baseline for `verify`.
- `f08` is skipped (`RESULT: SKIPPED`, exit `0`) while `GET /api/favourites` returns `404`. When it runs it first creates `<outDir>/s2-f08.json` exclusively, then creates one duplicate transaction dated on the current Bangkok date; a rerun or concurrent run is refused. The receipt stores that date. A later `verify` includes the duplicate in the category totals of its own date: added to the dataset's salary line when it is the record date, otherwise checked as a separate line on the duplicate's date, so running `f08` on a later day still verifies.
- `S2_LIVE_RECORD_DATE` (`YYYY-MM-DD`, not after today) dates the `record` dataset on an earlier day. It exists only to test the next-day `f08` case locally; do not set it in production.
- Logs are appended to `<outDir>/s2-<command>-log.txt`.

Keep the output directory outside the repository or in an ignored path; it contains the synthetic dataset ids but no credentials.
