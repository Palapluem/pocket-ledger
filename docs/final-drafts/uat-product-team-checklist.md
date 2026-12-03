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

**The `gcloud` steps have not been executed or verified.** Based on `docs/labs/lab-05/deployment.md`, `.github/workflows/deploy.yml` and `packages/db/src/seed.ts`.

**Rule:** the migration job reads `pl-seed-users:latest` and seeding inserts only the users listed there. A new version must therefore contain the **complete existing synthetic seed set** (baseline Users and Administrator included) **plus** the new UAT users. Never add a version with only the UAT users. Existing users are never changed by seeding.

Use a private terminal (no screen sharing or recording). Do not print the files, and do not put them in Git, Issues, chat or the report.

1. Copy the current manifest into a private temporary folder:
   ```bash
   umask 077
   WORK="$(mktemp -d)"
   gcloud secrets versions list pl-seed-users          # note the current version number
   gcloud secrets versions access latest --secret=pl-seed-users > "$WORK/current.json"
   ```
2. In an editor, create `$WORK/uat.json` containing only the new users: `[{"email":"…","displayName":"UAT-A","role":"user","password":"…"}, …]`. Generate strong passwords in a password manager; avoid `"` and `\` so testers can use the terminal sign-in in UAT2-07.
3. Merge. This prints counts only:
   ```bash
   python3 -I - "$WORK" <<'PY'
   import json, os, sys
   work = sys.argv[1]
   def load(name):
       with open(os.path.join(work, name)) as f:
           return json.load(f)
   cur, new = load("current.json"), load("uat.json")
   need = {"email", "displayName", "role", "password"}
   assert all(need <= u.keys() and u["role"] in ("user", "administrator") for u in cur + new), "an entry is incomplete or has an unknown role"
   emails = lambda users: [u["email"].strip().lower() for u in users]
   assert len(set(emails(cur))) == len(cur), "duplicate email in the current manifest"
   assert len(set(emails(new))) == len(new), "duplicate email among the new users"
   assert not set(emails(cur)) & set(emails(new)), "a new email already exists"
   with open(os.path.join(work, "merged.json"), "w") as f:
       json.dump(cur + new, f)
   print("existing", len(cur), "new", len(new), "merged", len(cur) + len(new))
   PY
   ```
   **Stop** if it fails, or if `existing` is not the number of seed users you expect.
4. Add the merged manifest: `gcloud secrets versions add pl-seed-users --data-file="$WORK/merged.json"`
5. Check that the job still uses the `48ff93b` image: `gcloud run jobs describe pocket-ledger-migrate --region asia-southeast3`. Then run it, which keeps the deployed service and commit: `gcloud run jobs execute pocket-ledger-migrate --region asia-southeast3 --wait`. Running the Deploy workflow instead is only equivalent while `main` is still `48ff93b`.
6. Delete the temporary folder: `rm -rf "$WORK"`.
7. Confirm `/api/health` still reports `48ff93b…`.

If a wrong version was added, do not leave it as the latest: rebuild the complete set from the version noted in step 1 and add it as a new version.

## Before sending

- [ ] `/api/health` reports `48ff93b0782fb1d6a128f9cd15c092a42d1326c1` (author-side check 3 Dec 14:06; re-check on the day)
- [ ] Wisit has reviewed the pack
- [ ] Accounts seeded; sign in once as each, **without** creating any data (a fresh account must stay fresh)
- [ ] `UAT-ADMIN` has no financial accounts
- [ ] Optional but recommended: walk the cases on the deployed app with **additional** author-only accounts (not the testers' accounts or spares) and label it an author check, not UAT
- [ ] All **TBC** fields filled: contact, credential channel, testers
- [ ] Re-test window agreed (proposed 10 to 12 December)
- [ ] Restart (UAT2-08 step 9) is **optional** and not planned by default. It creates a new production revision, so nobody runs it without the Product Team's **explicit approval**, recorded below. If approved: announce the time to the testers first, then a team member (never a tester) runs `gcloud run services update pocket-ledger --region asia-southeast3 --update-env-vars UAT_RESTART=<timestamp>` (not executed or verified). If not approved: step 9 stays NOT RUN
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
| Who sends the pack | TBC |
| Partner team can test | TBC |
| Partner team and testers | TBC |
| Restart approved (by whom, when) | Not approved |
| Credentials delivered privately | TBC |
| Results received | TBC |
| Partner's record (link or file) | TBC |
