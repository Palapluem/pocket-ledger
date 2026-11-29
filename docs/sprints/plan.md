# Three-sprint delivery plan

Draft 0.7, updated 29 November 2026 (PR state read at 14:13 +07). Revision 0.7 refreshes the shared status after Wisit's review: PR #57 (CI trigger and D-09) and PR #61 (F-04/F-05) are merged into `sprint-2-staging`; D-09 was accepted in the #57 review; PR CI passed on the current head of #57, #61, #62, #63, #64 and #66; #63 is approved and awaits merge; #62, #64 and #66 have review fixes in progress and await re-review; the dry-run `f33694c` remains a historical author-run integration of earlier heads. Final integration, release, deployment, post-deployment check and independent UAT remain PENDING. Revision 0.6 records the Sprint 2 status, the early Sprint 3 progress and the remaining work, defects and owners up to Final Delivery for Project Deliverable 2. Draft 0.5 (22 November 2026) recorded Sprint 1: F-01–F-06 were integrated into `sprint-1-staging` at `53c20ff` (PR #25 approved by N0TAW00D; CI #59 passed on head `420c6bd`; clean-checkout TEST-27 passed), the accepted Sprint 1 release on `main` is `265c995` (release PR #32), and release PR #38 advanced `main` to `37593da` with the same application code (`docs/releases.md`). The Lab 7 change D-08 was then released in `825e7fe` (release PR #55) and deployed as `pocket-ledger-00006-tmt`. The confirmed team is 2-Nor (TH-013_P7), Section 1 (regular program).

| Sprint | Goal and included features | Dependencies | Completion outcome | Status on 29 November 2026 |
| --- | --- | --- | --- | --- |
| 1 | Establish F-01/F-02 access, seeded F-03 accounts/opening balance, F-04 salary, F-05 split card purchase/repayment, F-06 balances/summary/history | D-01 to D-07, reviewed baseline and each feature's contract | Tested persistent domain journey, rule/access rejection, reproducible local setup and reviewed release on main; Deliverable 1 (saved handout: 8 November 23:59; student-reported extension to 14 November, official confirmation not recorded here) | DONE: released in `265c995`, deployed; D-08 maintenance change released in `825e7fe` |
| 2 | Complete five-type account management and opening policy, remaining receive/payment/loan/transfer cases, search/filter/category summary, F-07 correction | Accepted S1; each new/changed contract; Lab 6 findings; D-09 | Complete core expansion and accepted S2 release by Deliverable 2, 29 November 23:59 | IN PROGRESS (14:13 +07): #61 (F-04/F-05) is MERGED into `sprint-2-staging`; #63 (F-03) is APPROVED and not yet merged; #62 (F-06) and #64 (F-07) have review fixes in progress and await re-review. Each has its contract and red/green evidence; PR CI passed on the current heads. The earlier local dry-run `f33694c` is a historical author-run integration of earlier heads, not evidence for the updated heads. D-09 is AGREED (accepted in the PR #57 review, merged). Remaining merges, whole-tree staging CI, release, deployment, post-deployment check and independent UAT are PENDING. The accepted Sprint 2 release and deployed candidate required for Deliverable 2 do not exist yet |
| 3 | Implement F-08 favourites/editable duplication, finish reports, reconcile UAT, regression, usability and release debt | S2 interfaces and correction policy | Meaningful tested progress by 29 November; complete verified product by Final Delivery, 13 December 23:59 | IN PROGRESS: F-08 duplicate and favourites implemented in PR #66 (stacked on #64; locally verified; review fixes in progress and awaiting re-review at head `74d562d`, PR CI passed on it; favourite data model awaiting Wisit's confirmation). Monthly report PLANNED, tests not written. UAT reconciliation, final regression, usability and release debt PLANNED |

## Sprint 2 status

GitHub state read at 14:13 (+07) on 29 November 2026. Heads move while review fixes are pushed; "Evidence" test counts were recorded on the earlier head named in the contract or PR and are not re-measured here. Heads and review decisions below were read from GitHub, with no outcome of any pending re-review assumed.

| Feature / Issue | PR (head) and contract | Implementer / reviewer | Evidence | State |
| --- | --- | --- | --- | --- |
| F-03 account management, Issue #46 | #63 (head `100b0b7`; earlier `54e0b33`), `docs/sprints/sprint-2/f03-account-management.md` 1.1 | Natthawat / Wisit | Red `45424eb`/`74a1d51` (0 pass / 26 fail); green on head: server 178/0, E2E 15 (on `54e0b33`) | APPROVED by Wisit on `100b0b7`; PR CI build-test PASS; not merged |
| F-04/F-05 remaining combinations, Issue #59 | #61 (merged as `17515cc`; head `545f51b`; earlier `4bff85c`), `docs/sprints/sprint-2/f04-f05-transaction-flows.md` 1.0 | Natthawat / Wisit | Red `d1ff1d0` (6 pass / 6 fail; E2E 1 fail); green on head: server 164/0, E2E 15 (on `4bff85c`) | MERGED into `sprint-2-staging`; APPROVED on `545f51b`; PR CI build-test PASS |
| F-06 history filter and category summaries, Issue #58 | #62 (head `13be759`; earlier `a849844`), `docs/sprints/sprint-2/f06-history-and-summaries.md` 1.0 | Natthawat / Wisit | Red `1580390` (156 pass / 34 fail; E2E 1 fail); green on head: server 190/0, E2E 15 (on `a849844`) | Changes requested on `13be759`; review fixes in progress; awaiting re-review; PR CI build-test PASS on the head read |
| F-07 correction in place, Issue #60 | #64 (head `58da4f0`; earlier `8d0fc04`), `docs/sprints/sprint-2/f07-transaction-correction.md` 0.1 | Natthawat / Wisit | Red `3c96f0e` (0 pass / 17 fail; E2E 1 fail); green on head: server 169/0, E2E 15 (on `8d0fc04`) | Changes requested on `8d0fc04`; review fixes in progress; awaiting re-review; PR CI build-test PASS on `58da4f0`; D-09 now agreed |
| Sprint 2 setup: CI trigger and D-09, Issue #46 | #57 (`71a21b0`, merged as `1cb4fa8`) | Natthawat / Wisit | Workflow trigger change and decision record; PR CI build-test PASS on `71a21b0` | MERGED; APPROVED by Wisit on `71a21b0`; D-09 accepted in that review |
| Historical dry-run integration (local only, author-run) | Local branch `integration/s2-dryrun` at `f33694c` (earlier heads of #63, #61, #64, #62, #66 and #57 merged in that order, plus one integration-only test adaptation) | Natthawat | check-types, Biome, server 252 pass / 0 fail, build:web, E2E 20/20, fresh migrate (9 migrations) and seed twice, all PASS on 29 Nov. It predates the review fixes | Historical: not pushed, not CI, not a release, and not evidence that the updated heads work together. The integrated rerun on `sprint-2-staging` is PENDING |

All Sprint 2 implementation so far is Natthawat's, with Wisit as the reviewer and merger. CONTRIBUTING expects rotation, so the remaining-work owners below propose that Wisit implements bounded Sprint 3 items; both students must agree the split.

## Remaining work to Final Delivery

Exams run from 1 to 11 December 2026. During that period only short tasks are planned (reviews, merges, CI follow-up, UAT coordination). Implementation is scheduled for 29–30 November and 12 December, with Final Delivery on 13 December 23:59. Owners are proposals until both students accept them.

| ID | Work item (feature / AC or defect) | Owner (proposed) | Depends on | Next action | Target date |
| --- | --- | --- | --- | --- | --- |
| R1 | Confirm D-09 (BR-15, BR-16) and merge PR #57 so `sprint-2-staging` PRs run CI | Wisit | — | DONE: D-09 accepted in the #57 review; #57 merged as `1cb4fa8` (verified 14:13 +07) | 29 Nov |
| R2 | Merge F-03, PR #63 (S2-F03-AC-01 to AC-10) | Wisit reviews and merges; Natthawat fixes | R1 | Approved on `100b0b7` and PR CI passed; merge by Wisit PENDING | 29 Nov |
| R3 | Merge F-04/F-05, PR #61 (S2-F04-AC-01 to AC-06, S2-F05-AC-01 to AC-07, S2-AC-08), carrying the S2-F03-STS-06 adaptation | Natthawat updates the second-merged PR; Wisit reviews and merges | R1; R2 or #61 first | #61 is MERGED (`17515cc`, without the adaptation). The `98307a9` test change and the STS-06 wording are still not in staging (checked 14:13 +07); they must land with #63 and be rerun before it merges | 29 Nov |
| R4 | Merge F-06, PR #62 (S2-F06-AC-01 to AC-12) | Wisit reviews and merges | R1 | Review fixes in progress; awaiting re-review (head `13be759`, 14:13 +07); merge PENDING | 29 Nov |
| R5 | Merge F-07, PR #64 (AC-F07-01 to AC-F07-11) | Natthawat resolves; Wisit reviews and merges | R1, R3 | #61 is merged: merge `sprint-2-staging` into #64 and keep one shared `validateTransaction` (as in the historical dry-run); review fixes in progress (head `58da4f0`, 14:13 +07), re-review and merge PENDING; rerun all checks; remove the dead branch D2 there | 30 Nov |
| R6 | Merge F-08, PR #66 (AC-F08-01 to AC-F08-04, AC-F08-11 to AC-F08-14) | Wisit confirms the favourite flag model and reviews; Natthawat updates | R5 | Confirm or reject the flag model; review fixes in progress (head `74d562d`, 14:13 +07), re-review PENDING; merge staging into #66 after #64; rerun checks | 30 Nov |
| R7 | Sprint 2 release and deployed candidate: staging CI on the merged tree, release PR to `main`, release-matched TEST-27, Cloud Run deployment with migrations `0006`/`0007`/`0010`, post-deployment check, `docs/releases.md` and STS update | Natthawat prepares and runs checks; Wisit reviews and merges the release; the student approves the production step | R2 to R5 (R6 if ready) | Present the exact migration/deploy commands for review before running them | 30 Nov (the Deliverable 2 time of 29 Nov 23:59 is at risk; record the actual time) |
| R8 | Independent UAT of the Sprint 2 release by a partner team; reconcile findings (fix with regression test or record as debt) | Natthawat arranges; both reconcile | R7 | Send the partner team the release, scope and synthetic credentials through the private handoff | Request 30 Nov; results and re-tests by 12 Dec |
| R9 | Sprint 3 monthly report (AC-S3-R-01 to AC-S3-R-04, TEST-S3-R-01 to TEST-S3-R-04) | Wisit | R4 | Decide on 30 Nov whether to implement or descope by recorded agreement; if implementing, commit red tests before code | 12 Dec |
| R10 | BR-13 check for the correction and duplicate forms (pending block, no auto-retry, ambiguous outcome) | Natthawat | R5, R6 | Add a TEST-28-style browser test; red first if behavior is missing | 12 Dec |
| R11 | NFR-03 widths (390/768/1280 px) and keyboard checks for the new screens | Wisit | R2 to R6 | Extend `e2e/sprint-1/usability.spec.ts` coverage to the new routes | 12 Dec |
| R12 | Security review and D-05 Origin/CSRF decision (deferred since PR #24) | Wisit + Natthawat | — | Agree to keep deferred with disclosure or specify a policy; record in `decisions.md` through a reviewed PR | 12 Dec |
| R13 | F-02 Sprint 2 "remaining access-management details": specify or close | Wisit + Natthawat | — | Agree and record the answer in the feature inventory | 30 Nov |
| R14 | Final regression and release: whole suites and TEST-27 on the final `main`, final deployment and post-deployment check, traceability results updated to the final version, final PDF and video | Wisit + Natthawat | R1 to R13 | Freeze scope on 12 Dec | 13 Dec 23:59 |

### Known defects and debt

| ID | Defect / debt | Source | Owner (proposed) | Next action | Target date |
| --- | --- | --- | --- | --- | --- |
| D1 | A `PAYMENT` that references a not-initialized account answers `422 INVALID_DATE`, although the problem is the missing opening state, not a date; `RECEIVE` answers `RULE_VIOLATION`. Kept by the F-03 contract for Sprint 1 test compatibility | PR #63 | Natthawat | Decide with Wisit whether to keep and document or change the code; a change is a contract revision with red-before-green | Decide 30 Nov; fix (if agreed) 12 Dec |
| D2 | PR #61's `RECEIVE` "Cash account without an opening date" check and the `openingDate === null` branch of the opening-date check are unreachable once PR #63's not-initialized check runs first | #61 with #63 | Natthawat | Remove in the R5 merge resolution; the suites must stay green unchanged | 30 Nov |
| D3 | The seed's starter-account insert uses an untargeted `onConflictDoNothing()`, which also hides any unexpected unique conflict | PR #63 | Natthawat | Restrict it to the known unique constraints or document why not; keep S2-F03-STS-09 and TEST-09 passing | 12 Dec |
| D4 | One unidentified server test failure in a 900-second `bun test apps/server` run on PR #66 (175 pass / 1 fail); the immediate rerun passed 176/0 and three focused reruns passed. Cause unproven (suspected machine load) | PR #66 | Natthawat | Run the full suite repeatedly in CI after R1; capture the failing test name if it recurs and open an Issue | 12 Dec |
| D5 | D-05 Origin/CSRF policy deferred; disclosed limitation of the public deployment | PR #24 (closed) | Both | R12 | 12 Dec |
| D6 | D-09 was accepted in the PR #57 review (BR-15/BR-16 binding); PRs #63/#64 still need their re-review and merge | PR #57 | Wisit | R2, R5 | 29 Nov |
| D7 | No independent UAT of Sprint 2; teammate review and the dry-run are not UAT | — | Both | R8 | 12 Dec |
| D8 | The S2-F03-STS-06 adaptation is still only on the local historical dry-run branch (not in `sprint-2-staging` at 14:13 +07) | Dry-run | Natthawat | R3 | 29 Nov |

## Team task allocation

The assignments below record actual and proposed work. Assignment is not evidence of completion. Both students must understand the requirements, tests, design and release steps sampled by a TA.

| Bounded work | Implementer / pair participants | Other teammate's specific review | Issue / evidence |
| --- | --- | --- | --- |
| F-01/F-02 identity/session and minimal administration | Natthawat (PRs #12/#14/#18) | Wisit | Integrated in staging; identity/admin API and browser checks in CI #59 |
| F-03 financial accounts and opening balance | Wisit (Issue #20 / PR #25) | Natthawat | Approved by N0TAW00D; merged at `53c20ff`; CI #59 on head `420c6bd` |
| F-04 salary/receive journey | Wisit (Issue #20 / PR #25) | Natthawat | Approved by N0TAW00D; merged at `53c20ff`; CI #59 on head `420c6bd` |
| F-05 split purchase and repayment | Natthawat (Issue #21 / PR #22) | Wisit | Merged at `7d8be8e`; included in integrated CI #59 |
| F-06 balances, summary and history | Natthawat (Issue #21 / PR #22) | Wisit | Merged at `7d8be8e`; included in integrated CI #59 |
| Lab 7 D-08 payment limit | Natthawat (Issue #52 / PRs #53, #54) | Wisit | Released in `825e7fe` (PR #55); deployed `pocket-ledger-00006-tmt` |
| Sprint 2 F-03 account management | Natthawat (Issue #46 / PR #63) | Wisit | Open; locally verified |
| Sprint 2 F-04/F-05 remaining combinations | Natthawat (Issue #59 / PR #61) | Wisit | Open; locally verified |
| Sprint 2 F-06 history filter and category summaries | Natthawat (Issue #58 / PR #62) | Wisit | Open; locally verified |
| Sprint 2 F-07 correction | Natthawat (Issue #60 / PR #64) | Wisit | Open; locally verified |
| Sprint 3 F-08 duplicate and favourites | Natthawat (Issue #65 / PR #66) | Wisit | Open; locally verified |
| Sprint 3 monthly report, usability checks | Wisit (proposed, R9/R11) | Natthawat | Not started |
| CI and controlled failed-check proof | | | |
| Clean Docker build, deploy and persistence checks | | | |
| Report evidence/content verification and print check | | | |

## Release and assessment gates

Deliverable 1 needs a local working release; completed Docker/GCP/CI is assessed in Lab 5. Lab 6 requires an independent project team, not the two developers reviewing themselves. The later Lab 7 spec-sheet announcement says no Instructor/TA approval is required for the Sprint 1 change request: both students must agree on a substantive, non-trivial change to behavior already implemented in Sprint 1. Do not substitute an unfinished baseline feature for that maintenance exercise.

Deliverable 2 (29 November 2026, 23:59) requires all of Sprint 2, meaningful tested Sprint 3 progress and a deployed integrated candidate. As of 14:13 (+07) on 29 November, #57 and #61 are merged into `sprint-2-staging` with passing PR CI, #63 is approved and unmerged, and #62, #64 and #66 await re-review after review fixes. The historical dry-run `f33694c` does not cover the updated heads. No integrated `sprint-2-staging` CI run, staging-to-`main` release, deployment, post-deployment check or independent UAT exists (all PENDING). Do not claim the Deliverable 2 gate until R2 to R7 have actual evidence. Final Delivery (13 December 2026, 23:59) needs the complete verified product, final-version verification, independent UAT/re-tests and the demonstration video.
