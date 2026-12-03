# PocketLedger final UAT: tester record, defect report and decision

Completed by the **UAT team only**. Cases are in [`uat-instructions-final.md`](uat-instructions-final.md). Use account labels, never passwords.

## Run identity

| Field | Value |
| --- | --- |
| UAT team | |
| Testers (name, student ID) | |
| Tested commit (from `/api/health`) | |
| Browser(s) and version | |
| Start / end (Asia/Bangkok) | |

## Execution record

| Case | Tester | Date and time | Account | Actual result (what you saw) | Evidence IDs | PASS / FAIL / BLOCKED / NOT RUN | Defect ID |
| --- | --- | --- | --- | --- | --- | --- | --- |
| UAT2-01 | | | UAT-A | | | | |
| UAT2-02 | | | UAT-A | | | | |
| UAT2-03 | | | UAT-A | | | | |
| UAT2-04 | | | UAT-A | | | | |
| UAT2-05 | | | UAT-A | | | | |
| UAT2-06 | | | UAT-A | | | | |
| UAT2-07 | | | UAT-A, UAT-B, UAT-ADMIN | | | | |
| UAT2-08 (steps 1 to 8) | | | UAT-R, UAT-A | | | | |
| UAT2-08 step 9 (optional restart) | | | UAT-R, UAT-A | | | | |

## Defect report (one per failure)

| Field | Content |
| --- | --- |
| Defect ID | `UAT2-DEF-01` |
| Reporter, date and time | |
| Tested commit | |
| Case, step, requirement/AC | |
| Account label and state before | |
| Reproduction steps (from sign-in) | |
| Expected result | |
| Actual result (include message text) | |
| Severity and reason | Critical / Major / Minor |
| Evidence IDs | |

| Severity | Meaning | Effect on acceptance |
| --- | --- | --- |
| Critical | Exposes or changes another user's data, lets the Administrator reach financial data, loses or corrupts money data, wrong balances, or nobody can sign in | Blocks acceptance; fix and re-test |
| Major | A required behaviour or rule does not work or is not enforced, with no reasonable workaround | Blocks acceptance; fix and re-test |
| Minor | Cosmetic, wording or small usability issue; the result is correct | Fix, or accept as a documented limitation |

## Product Team triage (filled by the Product Team, kept separate from the testers' findings)

| Defect ID | Accepted / Duplicate / Not a defect / Enhancement | Rationale | Issue / PR | Fix commit | Owner |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

## Re-test record

| Defect ID | Re-tester | Date and time | Re-tested commit | Account | Actual result | Evidence | PASS / FAIL |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

## Acceptance decision (UAT team only)

| Field | Value |
| --- | --- |
| Decision | Accepted / Accepted with documented minor limitations / Not Accepted |
| Release tested (commit) | |
| Not covered by this decision | Monthly report (AC-S3-R-01 to AC-S3-R-04): INCOMPLETE, not tested, not accepted |
| Testers and team | |
| Date | |
| Counts (PASS / FAIL / BLOCKED / NOT RUN) | |
| Open defects and limitations accepted | |
| Reasons and conditions | |

Rule: **Not Accepted** if a Critical or Major defect is unresolved or not re-tested, or if UAT2-01 to UAT2-08 (steps 1 to 8) include a BLOCKED or NOT RUN case. Step 9 is optional and does not count. Acceptance applies only to the commit and scope recorded here; it never covers the incomplete monthly report.
