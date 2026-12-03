# Final Delivery drafts

Drafts prepared 3 December 2026. **Drafts: not yet approved, not sent.** Code basis: `48ff93b` (deployed).

| File | Purpose | Priority |
| --- | --- | --- |
| [uat-instructions-final.md](uat-instructions-final.md) | UAT pack for the partner team | send first |
| [uat-tester-record.md](uat-tester-record.md) | Record, defect, triage, re-test and decision templates | send first |
| [pockit-message.md](pockit-message.md) | Message to Pockit | send first |
| [uat-product-team-checklist.md](uat-product-team-checklist.md) | Seeding and handoff steps for us | before sending |
| [defect-debt-register.md](defect-debt-register.md) | Defects, gaps, debt | supporting |
| [definition-of-done-review.md](definition-of-done-review.md) | DoD against evidence | supporting |
| [access-matrix.md](access-matrix.md) | Route-by-route access | supporting |
| [readme-setup-section.md](readme-setup-section.md) | Replacement README setup text | supporting |

## How the expected values were checked (author-run, not UAT)

Worked by hand from the contracts and source at `48ff93b`. Then a scripted browser replay of UAT2-01 to UAT2-07 and UAT2-08 steps 1 to 8 ran against a **local** build of the same commit with fresh synthetic users, and passed. Not replayed: UAT2-08 step 9 (restart), and the Category summary page for the other user in B1. The deployed service was only read anonymously; its `/api/health` reported `48ff93b` on 3 December at 14:06. The replay does not make any UAT case PASS.
