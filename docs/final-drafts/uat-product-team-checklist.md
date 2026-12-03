# Product Team checklist: final UAT (Sprint 2, F-08, payment limit)

Draft, 3 December 2026. For Wisit and Natthawat. Tick only with evidence. The pack is [`uat-instructions-final.md`](uat-instructions-final.md).

## Accounts to seed

| Label | Role | Sign-in email |
| --- | --- | --- |
| `UAT-A`, `UAT-A2` | user | synthetic, chosen at seeding; never written here |
| `UAT-B`, `UAT-B2` | user | as above |
| `UAT-R`, `UAT-R2` | user | as above |
| `UAT-ADMIN` | administrator | as above |

Do not reuse the Lab 6 accounts or the author's live-check accounts. Display name = label.

### How to seed (production action: a student reviews and runs it)

**Not executed or verified for this draft.** Based on `docs/labs/lab-05/deployment.md` and `.github/workflows/deploy.yml`.

1. In a file outside the repository, write only the new users: `[{"email":"…","displayName":"UAT-A","role":"user","password":"…"}, …]`. Generate strong passwords in a password manager. Seeding inserts missing users only; existing users are never changed.
2. Add it as a new version of the seed secret:
   `gcloud secrets versions add pl-seed-users --data-file=<path outside Git>`
3. Run the existing migration job, which keeps the deployed image and therefore the commit:
   `gcloud run jobs execute pocket-ledger-migrate --region asia-southeast3 --wait`
   Check first that the job still points at the `48ff93b` image. Running the Deploy workflow instead is only equivalent while `main` is still `48ff93b`.
4. Delete the local file.
5. Confirm `/api/health` still reports `48ff93b…`.

## Before sending

- [ ] `/api/health` reports `48ff93b0782fb1d6a128f9cd15c092a42d1326c1` (author-side check 3 Dec 14:06; re-check on the day)
- [ ] Wisit has reviewed the pack
- [ ] Accounts seeded; sign in once as each, **without** creating any data (a fresh account must stay fresh)
- [ ] `UAT-ADMIN` has no financial accounts
- [ ] Optional but recommended: walk the cases on the deployed app with **additional** author-only accounts (not the testers' accounts or spares) and label it an author check, not UAT
- [ ] All **TBC** fields filled: contact, credential channel, testers
- [ ] Re-test window agreed (proposed 10 to 12 December)
- [ ] Restart for UAT2-08 step 9: decide whether to offer it, and announce the time in advance. A restart is a cloud change: `gcloud run services update pocket-ledger --region asia-southeast3 --update-env-vars UAT_RESTART=<timestamp>`
- [ ] Do not deploy during the test window without telling the testers

## Deliver privately (never in Git, Issues or the PDF)

- Emails and passwords for `UAT-A`, `UAT-B`, `UAT-R`, `UAT-ADMIN` (spares only when needed)
- Confirm the channel works; record only "delivered", with date and time

## Send with the message

- The pack and the tester record, as files or as links to a pushed commit (until the drafts are merged, link the commit on the pull request branch)

## After results arrive

- [ ] Keep the testers' record unchanged; do not write or edit their decision
- [ ] Triage each finding with a rationale; open an Issue for accepted ones
- [ ] Fix with a red regression test, reviewed PR, CI, release
- [ ] Tell the testers the new commit **before** deploying; they re-test
- [ ] Update the [defect register](defect-debt-register.md) with fix and re-test versions
- [ ] Confirm both partner students took part and record their names

## Handoff record

| Item | Value |
| --- | --- |
| Sent (date, time, by) | TBC |
| Partner team and testers | TBC |
| Credentials delivered privately | TBC |
| Results received | TBC |
| Partner's record (link or file) | TBC |
