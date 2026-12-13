# Product Definition of Done: review against evidence

Updated 13 December 2026: rows 1, 2, 7 and 11 and the notes now cite `main` `f04fdde` (deployed as revision `pocket-ledger-00009-8qz`); the other rows were not re-assessed and still reflect `48ff93b` on 3 December. The full repeat on the final release commit is not done. Draft, 3 December 2026. Assessed code `48ff93b` (deployed). Status words: **MET**, **PARTIAL**, **NOT MET**, **UNVERIFIED**. This is a draft reading; both students must confirm it. It must be repeated on the final release commit.

## Against the Final handout (Part D) and the Sprint 1 "Product Definition of Done"

| # | Criterion | Status | Evidence | What closes it |
| --- | --- | --- | --- | --- |
| 1 | Applicable decisions agreed before dependent work | PARTIAL | F-08 favourite model accepted in PR #66. Monthly report decisions accepted in PR #79. F-02 and a possible D1 change remain open in Issue #76. | Record the remaining team decisions if made |
| 2 | Required behaviour complete across Sprints 1 to 3 | PARTIAL | Monthly report integrated on `1d405c6` ([staging CI 49004983294](https://github.com/Palapluem/pocket-ledger/actions/runs/49004983294)). F-02 later scope has no contract. | Record the F-02 outcome; the report is in `main` `f04fdde` |
| 3 | Automated/regression tests pass with meaningful assertions, none disabled | MET for `48ff93b` | 3 Dec clean clone: server 268 pass / 0 fail, browser 28 passed; earlier same day 268 / 28; CI run 46260171873; no `.skip`/`.only`/`.todo` found. Author-run and CI | Repeat on final commit |
| 4 | Build, types, lint, migrations consistent | MET for `48ff93b` | `check-types`, Biome, web build, Docker/Compose build, `db:generate` "No schema changes" (3 Dec) | Repeat on final commit |
| 5 | Red-before-green kept for a financial rule and an access restriction | MET (as recorded) | e.g. D-08 `cf24c9a` → `e6ee2e7`; F-07 `3c96f0e`; F-03 `45424eb`/`74a1d51`. Red runs were not re-executed in this review | Pick excerpts for the PDF |
| 6 | Backend authentication, roles, ownership verified | PARTIAL | [Access matrix](access-matrix.md): author probe all as expected; two test gaps; no independent check | Independent UAT2-07; add two tests |
| 7 | Teammate review and staging integration | PARTIAL | Reviewed releases for Sprints 1 and 2. Sprint 3 F-08 and monthly report both integrated through `sprint-2-staging` (PRs #66 and #79). | Release PR #83 was approved and merged by Wisit (13 Dec 2026) |
| 8 | Both students' meaningful participation recorded | PARTIAL | No Sprint 2/3 implementation commits by Wisit since `825e7fe`; `docs/team.md` stops at Sprint 1 | Real remaining work shared; update contributions |
| 9 | Independent acceptance and re-tests | **NOT MET** | Sprint 1 only (`37593da`), partial; nothing for S2/S3/D-08 | UAT pack, results, re-test |
| 10 | Accepted critical defects resolved; defects and debt listed with severity | PARTIAL | No accepted critical defect known; [register](defect-debt-register.md) is a draft | Confirm severities |
| 11 | Final release on `main`, deployed through the pipeline, post-deploy checks | PARTIAL | `f04fdde` (release PR #83) deployed on 13 Dec 2026 as revision `pocket-ledger-00009-8qz` by Deploy run 49092696089; its smoke test and `/api/health` matched the commit. The post-deploy checks (`live-check-s2.ts`) were not run on this revision and the earlier ones were author-run | Run the post-deploy check on `f04fdde`, or record that it was not run |
| 12 | Durable data after restart/redeployment | PARTIAL | Lab 5 restart and redeploys (S1); S2 data across redeploy (author-run); local Compose down/up kept a record (3 Dec) | Restart check on final release |
| 13 | Reproducible setup, configuration examples, migrate/seed, build/test/deploy | PARTIAL | `.env.example`, Dockerfile, Compose, runbook exist; verified commands are only in the [draft](readme-setup-section.md); deploy and cloud setup not re-run | Merge README section |
| 14 | Documents describe the released behaviour | PARTIAL | Documents exist but are "Draft" with stale statements | Final documentation PR |
| 15 | Immutable release, final test version, known incomplete work recorded; no secrets | PARTIAL | Final commit `f04fdde` (release PR #83) is deployed (Deploy run 49092696089, revision `pocket-ledger-00009-8qz`) and its TEST-27 is recorded in `docs/sprints/sprint-1/tests.md`. No immutable tag is recorded here; the final-revision post-deployment check was not run; independent acceptance is pending | Record the tag if one is created; run or state the post-deployment check; independent UAT |

## Sprint 3 contract DoD

| Item | Status |
| --- | --- |
| Contract reviewed before implementation; favourite model confirmed | Favourite model accepted through PR #66 approval and recorded in Sprint 3 contract revision 0.8. |
| Red-before-green and green checks on PR head | MET for F-08 (as recorded) |
| Reviewed PRs with Development links | PARTIAL: #70 and #72 show no closing-issue link |
| Lab 6 findings reconciled | MET: 0 accepted defects (partner's record) |
| Sprint 1 and 2 suites pass on the final version; TEST-27 rerun | PASS on `f04fdde` as developer verification (not independent UAT): the clean-checkout TEST-27 is recorded in `docs/sprints/sprint-1/tests.md` (server 282 pass / 0 fail, E2E 32 passed), and Wisit's later rerun from a clean clone (Bun 1.4.4, PostgreSQL 18.7) gave the same server and E2E counts with type checks, Biome and the web build passing (reported on PR #87). CI for the release: main CI run 49092696005. Not covered: the final-revision post-deployment check |
| New pages meet width and keyboard checks | Original R11 PASS on `1d405c6` ([staging CI 49004983294](https://github.com/Palapluem/pocket-ledger/actions/runs/49004983294)). Follow-up and final-main verification are separate. |
| Release register, STS results, limitations match the final release | PARTIAL: the release register (`docs/releases.md`) records `f04fdde`, release PR #83 and deploy run 49092696089; the 3 December rows of this review were not all re-assessed |

## Blockers, plainly

1. No independent UAT of Sprint 2/3.
2. Monthly report is released to `main` as `f04fdde` and deployed. F-02 scope remains open (Issue #76).
3. The final commit `f04fdde` is released and deployed (release PR #83, Deploy run 49092696089). Still outstanding as separate items: an immutable tag (none recorded), the final-revision post-deployment checks and the independent acceptance.
