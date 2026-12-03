# Product Definition of Done: review against evidence

Draft, 3 December 2026. Assessed code `48ff93b` (deployed). Status words: **MET**, **PARTIAL**, **NOT MET**, **UNVERIFIED**. This is a draft reading; both students must confirm it. It must be repeated on the final release commit.

## Against the Final handout (Part D) and the Sprint 1 "Product Definition of Done"

| # | Criterion | Status | Evidence | What closes it |
| --- | --- | --- | --- | --- |
| 1 | Applicable decisions agreed before dependent work | PARTIAL | D-01 to D-04 and D-06 to D-09 recorded; D-05 settled, with the formal Origin/CSRF policy deferred; favourite model not in `decisions.md`; three outcomes (F-06 monthly report, F-02, D1) not yet recorded (Issue #76) | Record the three agreed outcomes, citing the approval |
| 2 | Required behaviour complete across Sprints 1 to 3 | **NOT MET** | F-01 to F-08 and D-08 implemented; monthly report (AC-S3-R-01 to 04, still in the Sprint 3 contract) **INCOMPLETE**; F-02 later scope has no contract. No agreed outcome for either is recorded | Record outcomes (#76); change contracts only on a recorded approval; the report stays incomplete unless delivered |
| 3 | Automated/regression tests pass with meaningful assertions, none disabled | MET for `48ff93b` | 3 Dec clean clone: server 268 pass / 0 fail, browser 28 passed; earlier same day 268 / 28; CI run 46260171873; no `.skip`/`.only`/`.todo` found. Author-run and CI | Repeat on final commit |
| 4 | Build, types, lint, migrations consistent | MET for `48ff93b` | `check-types`, Biome, web build, Docker/Compose build, `db:generate` "No schema changes" (3 Dec) | Repeat on final commit |
| 5 | Red-before-green kept for a financial rule and an access restriction | MET (as recorded) | e.g. D-08 `cf24c9a` → `e6ee2e7`; F-07 `3c96f0e`; F-03 `45424eb`/`74a1d51`. Red runs were not re-executed in this review | Pick excerpts for the PDF |
| 6 | Backend authentication, roles, ownership verified | PARTIAL | [Access matrix](access-matrix.md): author probe all as expected; two test gaps; no independent check | Independent UAT2-07; add two tests |
| 7 | Teammate review and staging integration | PARTIAL | Reviewed PRs and releases for S1, S2; Sprint 3 F-08 went through `sprint-2-staging`; no Sprint 3 staging; branches report protected (rule details not readable by this account) | Final work through an agreed staging branch and release PR |
| 8 | Both students' meaningful participation recorded | PARTIAL | No Sprint 2/3 implementation commits by Wisit since `825e7fe`; `docs/team.md` stops at Sprint 1 | Real remaining work shared; update contributions |
| 9 | Independent acceptance and re-tests | **NOT MET** | Sprint 1 only (`37593da`), partial; nothing for S2/S3/D-08 | UAT pack, results, re-test |
| 10 | Accepted critical defects resolved; defects and debt listed with severity | PARTIAL | No accepted critical defect known; [register](defect-debt-register.md) is a draft | Confirm severities |
| 11 | Final release on `main`, deployed through the pipeline, post-deploy checks | PARTIAL | `48ff93b` deployed, health matches (3 Dec 14:06); post-deploy checks author-run. It is not yet the final release | Final deploy; checks |
| 12 | Durable data after restart/redeployment | PARTIAL | Lab 5 restart and redeploys (S1); S2 data across redeploy (author-run); local Compose down/up kept a record (3 Dec) | Restart check on final release |
| 13 | Reproducible setup, configuration examples, migrate/seed, build/test/deploy | PARTIAL | `.env.example`, Dockerfile, Compose, runbook exist; verified commands are only in the [draft](readme-setup-section.md); deploy and cloud setup not re-run | Merge README section |
| 14 | Documents describe the released behaviour | PARTIAL | Documents exist but are "Draft" with stale statements | Final documentation PR |
| 15 | Immutable release, final test version, known incomplete work recorded; no secrets | NOT MET (not due yet) | No tag; final commit not chosen | After code freeze |

## Sprint 3 contract DoD

| Item | Status |
| --- | --- |
| Contract reviewed before implementation; favourite model confirmed | PARTIAL: accepted through PR #66 approval, still marked open in the contract |
| Red-before-green and green checks on PR head | MET for F-08 (as recorded) |
| Reviewed PRs with Development links | PARTIAL: #70 and #72 show no closing-issue link |
| Lab 6 findings reconciled | MET: 0 accepted defects (partner's record) |
| Sprint 1 and 2 suites pass on the final version; TEST-27 rerun | NOT RUN on a final version |
| New pages meet width and keyboard checks | NOT MET |
| Release register, STS results, limitations match the final release | NOT MET yet |

## Blockers, plainly

1. No independent UAT of Sprint 2/3.
2. Monthly report incomplete; its outcome and the F-02 outcome are not recorded (Issue #76).
3. Final commit, tag and deployment do not exist yet.
