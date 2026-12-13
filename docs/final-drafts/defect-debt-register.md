# Defect and debt register

Updated 13 December 2026: the release and status wording of rows G1 and G7 now refers to `main` `f04fdde` (deployed as revision `pocket-ledger-00009-8qz`). Rows G4 and G5 still cite their staging evidence (`1d405c6`) and still call for a repeat on the final main; matching final-main evidence for them has not been recorded in this register. No other row was re-assessed and the 3 December assessment below otherwise stands. Draft, 3 December 2026. Assessed code: `48ff93b`. **Severities are proposals for both students to confirm.** Scale: Critical / Major / Minor (definitions in the UAT record). "Re-test" separates author-run, CI and independent evidence. **No item has an independent re-test.** Sources: sprint plan D1 to D8, contract revisions, PR history, Lab 5/6/7 records and a readiness review on 3 December.

## 1. Open defects

| ID | Severity | Affected behaviour | Requirement | Status / fix version | Re-test | Next action |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Minor (proposed) | A payment referencing a financial account with no opening state returns `422 INVALID_DATE`; a receipt returns `RULE_VIOLATION`. Both reject the write and explain the missing opening state. | FR-04; S2-F03-AC-04 | Existing F-03 contract behavior retained for compatibility | S2-F03-STS-05; no independent re-test recorded | Disclose as a known limitation. Keep any error-code change pending team decision in Issue #76. |
| DEF-A1 | Minor (proposed) | A Loan taken / Loan given opening balance can be set once in the UI but not edited there afterwards (the API allows it); the starter Credit card cannot be edited in the UI | FR-04 | Open; found by reading `finance-pages.tsx` | none | Check against the F-03 contract: defect or accepted limitation |

No accepted Lab 6 defect: Pockit's recorded decision for Sprint 1 (`37593da`) reports 0 accepted.

## 2. Incomplete scope and verification gaps (not technical debt)

| ID | Severity if left | Item | Status | Next action |
| --- | --- | --- | --- | --- |
| G1 | Major if absent from final release | Monthly report (AC-S3-R-01 to 04) | PR #79 merged into `sprint-2-staging` at `1d405c6` on 13 December 2026 (+07). [staging CI 49004983294](https://github.com/Palapluem/pocket-ledger/actions/runs/49004983294) passed. Released to `main` as `f04fdde` (release PR #83) and deployed as revision `pocket-ledger-00009-8qz` on 13 December 2026 (the final-revision post-deployment check and a production check of the monthly report were not run). | Verify on the assessed release |
| G2 | TBC | F-02 "remaining access-management details": unspecified | **INCOMPLETE**; outcome not recorded | Record the agreed outcome (Issue #76) |
| G3 | Major | No independent UAT of Sprint 2/3 or D-08; no independent access case at all (UAT-04/05 withdrawn) | **NOT RUN** | Send the final UAT pack |
| G4 | Minor | BR-13 guard for correction and duplicate | PASS on `1d405c6` ([staging CI 49004983294](https://github.com/Palapluem/pocket-ledger/actions/runs/49004983294)) | Repeat on final main |
| G5 | Minor | NFR-03 widths and keyboard checks | Original R11 PASS on `1d405c6` ([staging CI 49004983294](https://github.com/Palapluem/pocket-ledger/actions/runs/49004983294)). The follow-up checks Tab focus on named actions and adds Receive money | Use follow-up CI evidence and repeat on final main |
| G6 | Minor | No repository test for anonymous/Administrator on `GET /api/accounts/:id` and `PUT …/opening-balance` (author probe: 401/403) | Test gap | Add tests |
| G7 | Minor | Persistence after restart not re-checked on the final release (Sprint 2 data survived redeploy 00007 → 00008, author-run `verify` 20/20) | **NOT RUN** on `f04fdde` (revision `pocket-ledger-00009-8qz`) | Run, or state that it was not run |

## 3. Accepted limitations and technical debt

| ID | Severity | Compromise and impact | Next action |
| --- | --- | --- | --- |
| D5 / L1 | Major (security) as proposed | The formal Origin/CSRF policy deferred (D-05 in `docs/decisions.md`; PR #24 closed unmerged): a settled deferral and a disclosed limitation. Current implementation behaviour: HttpOnly, SameSite=Lax, Secure cookie, and a tested exact-Origin check on writes; the check is not an adopted team policy | Keep disclosed; revisit in a future security review |
| L2 | Minor | Token valid up to 1 h after sign-out, disable or role change, including financial writes | Disclose (D-05) |
| L3 | Minor | No server idempotency key; a deliberate resend can duplicate a record | Disclose (D-04, BR-13) |
| L4 | Minor | No sign-in rate limiting found in `apps/server/src` | Record as debt |
| L5 | Minor | `created_at` is time-zone-naive; correct in production (UTC), shifts in non-UTC local runs | File Issue or disclose |
| L6 | Minor | Overview has no Favourites link; Receive page needs a reload before the next receipt | Usability follow-up |
| D2 | Minor | Unreachable opening-date branches remain in `apps/server/src/finance.ts` (about lines 350 to 363) | Remove with suites unchanged, or keep |
| D3 | Minor | Starter-account seed uses untargeted `onConflictDoNothing()` (`packages/db/src/seed.ts`), which can hide unexpected conflicts | Narrow or document |
| D4 | Minor | One unexplained server-test failure and one timeout seen locally; not reproduced. The 3 Dec runs passed 268/0 twice | Watch CI |
| D8 | Minor | S2-F03-STS-06 adapted after #61; the original input is no longer asserted | Disclose |
| T1 | Minor | TEST-F07-16/17 are regression guards that never ran red | Disclose |
| T2 | Minor | No timing test for a payment-limit change racing a payment; relies on row lock | Disclose |
| T3 | Minor | Opening-state validation reads at read-committed inside its locking write (PR #64 note) | Disclose |
| O1 | Minor | Rollback / roll-forward never exercised; no procedure recorded | Write procedure; exercise optional |
| O2 | Minor | Post-deploy checks of Sprint 2/3 are API-only and author-run; no browser journey on Cloud Run | Run browser check on final release |
| O3 | Minor | Documents carry stale status text; README on `main` has no run commands | Final docs PR (draft: `readme-setup-section.md`) |

## 4. Fixed review findings (history)

Found in teammate review before release. Re-test here means repository tests in CI on the PR and in the author-run suite on `48ff93b` (3 Dec, 268 server / 28 browser, all passed).

| ID | Severity (proposed) | Finding | Fix | Released in |
| --- | --- | --- | --- | --- |
| F1 | Major | PR #54: non-object JSON body on the payment-limit PUT returned 500 | red `ebf81a9`, fix `8a15b39` | `825e7fe` |
| F2 | Major | PR #63: migration `0006` on conflicting names and NUL account names | `100b0b7` (PR #63) | `21c8025` |
| F3 | Major | PR #62: a stale detail response could replace a newer one (S2-F06-AC-13) | PR #62 | `21c8025` |
| F4 | Major | PR #64: reads during a correction could mix two versions (AC-F07-12) | PR #64 | `21c8025` |
| F5 | Major | PR #66: favourite/detail/filter response races (AC-F08-15 to 21) | PR #66 | `48ff93b` |
| F6 | Minor | Flaky browser tests (history count; selection races) | PRs #37, #72 | `37593da`, `48ff93b` |

Severity and one-line summaries in this section come from the traceability and contract records; confirm each against its PR before quoting it in the PDF.
