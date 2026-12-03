# PocketLedger: UAT instructions for Sprint 2, Sprint 3 favourites/duplicate and the payment limit

**Status: DRAFT prepared 3 December 2026. Not yet sent. No case has been executed by an independent tester.** Fields marked **TBC** are filled in by the Product Team before sending. No credentials or secrets belong in this file or in Git.

Everything needed to run the cases is here. Record results in [`uat-tester-record.md`](uat-tester-record.md) (record, defect and decision templates). Expected time: about 1.5 to 2 hours (estimate).

## 1. Handoff identity

| Field | Value |
| --- | --- |
| Product / team | PocketLedger, Theme 7 (Personal Money and Expense Logging System); 2-Nor (TH-013_P7): Wisit Suwannao and Natthawat Primsirikunawut |
| Repository | https://github.com/Palapluem/pocket-ledger |
| Public URL | https://pocket-ledger-468473091761.asia-southeast3.run.app |
| Version under test | Commit `48ff93b0782fb1d6a128f9cd15c092a42d1326c1` (release PR #73; Cloud Run revision `pocket-ledger-00008-cvx` per the release record) |
| How to verify the version | Open `<URL>/api/health`. Expected `{"status":"ok","database":"ok","commit":"48ff93b0782fb1d6a128f9cd15c092a42d1326c1"}`. The page footer shows the same commit. **If the commit differs, stop and tell the Product Team.** |
| Scope | Account creation and rename; the new receive and payment combinations; history search/filter and category summary; correcting a transaction; favourites and duplicate; the owner-set payment limit; access restrictions; a re-test of the Sprint 1 journey |
| Not covered: incomplete requirement | **Monthly report** (AC-S3-R-01 to AC-S3-R-04). It is still in the Sprint 3 contract and is **INCOMPLETE**: not built in this version, and no agreed outcome is recorded yet (Issue #76). This run does not test, pass or accept it. No need to file it again as a new defect |
| Outside the product baseline | Deleting or archiving accounts or transactions, changing an account's type, budgets, recurring transactions, bank links. Their absence is not a defect |
| Results requested by | **Wednesday 9 December 2026, 23:59 (Asia/Bangkok)** |
| Re-test window (if fixes are needed) | 10 to 12 December 2026 (proposed) |
| Product Team contact | **TBC** |
| Private credential channel | **TBC** (never written here) |
| UAT team and testers | **TBC** (team, names, student IDs; both students take part) |

**Version changes.** The Product Team tells the testers before deploying or restarting anything. No restart is planned unless the Product Team explicitly approves one (UAT2-08 step 9, optional). A restart of the same commit is not a version change. If the commit changes, record it and treat later results as a separate run.

## 2. Accounts

Delivered privately. Use only the label in records.

| Label | Role | Cases |
| --- | --- | --- |
| `UAT-A` | User, fresh | UAT2-01 to 08 (main data) |
| `UAT-B` | User, fresh | UAT2-07 |
| `UAT-R` | User, fresh | UAT2-08 |
| `UAT-ADMIN` | Administrator | UAT2-07 |
| `UAT-A2`, `UAT-B2`, `UAT-R2` | Users, fresh | Re-test only |

Every fresh User starts with **Bank** (Cash), **Credit card** (Loan taken), **Salary** (Income), **Dining** and **Groceries** (Expense), all 0.00. The application has no reset; if a case goes wrong and cannot be undone, ask for a spare account.

## 3. Before you start

- Current Chrome, Edge or Firefox. UAT2-07 needs two separate sessions (a second browser profile or a private window).
- Money is in THB. The **Overview** and **Category summary** show thousands separators (`6,450.00`); other pages show raw values (`฿6450.00`). They are the same value.
- Dates below are shown as `YYYY-MM-DD`. Your date field may display them differently. **Today** means today in Asia/Bangkok.
- Open the application exactly on the Public URL host. The current build refuses write requests from any other origin (see section 5).
- UAT2-07 steps B4 and C4 need a **terminal** with `bash` or `zsh` and `curl` (macOS, Linux, or Git Bash / WSL on Windows). **Do not paste code into the browser console, and do not bypass any browser paste warning.**
- **Navigation:** the Overview links to Accounts, Receive money, Make a payment or record a charge, Transaction history and Category summary. The **Favourites** link is on the Accounts, Receive money and Transaction history pages.
- **Receive money page:** after a successful save the button stays "Saved". **Reload the page** before the next receipt. Type **Total received** first, then pick each allocation account and type its amount.
- **Payment form:** a successful save returns you to the Overview.
- **EV** means take a screenshot and give it an ID such as `EV-UAT2-02-1`. Include the URL bar where practical.
- **Snapshot** means copy the Overview: every balance, Income, Expense and the number of history entries.

**Run order:** UAT2-01 → 02 → 03 → 04 → 05 → 06 → 07 → 08. Cases 02 to 06 build on each other. If an earlier one fails, mark the dependent cases **BLOCKED** (you may still try them and note what you saw).

## 4. Cases

| Case | Covers | Contract references |
| --- | --- | --- |
| UAT2-01 | Create and rename accounts | FR-03/04; S2-F03-AC-01 to 06, 10 |
| UAT2-02 | New receive and payment combinations, rejections | FR-05/06; BR-05/06/07; S2-F04-AC-01 to 04, 06; S2-F05-AC-01 to 03, 05, 06 |
| UAT2-03 | History search/filter, category summary | FR-08/09; S2-F06-AC-02 to 04, 07, 08, 12 |
| UAT2-04 | Correct a saved transaction | FR-10; AC-F07-01, 03, 05, 10, 11 |
| UAT2-05 | Favourites and duplicate | FR-11/12; AC-F08-01, 04, 11, 14 |
| UAT2-06 | Owner-set payment limit | BR-14; AC-29, 30, 32, 33, 34; AC-F07-04 |
| UAT2-07 | Another user's records; Administrator privacy | BR-01/02; S2-F03-AC-08, S2-F06-AC-06/10, AC-F07-07, AC-F08-03/13, AC-31 |
| UAT2-08 | Sprint 1 journey re-test and persistence | FR-01, 04 to 09; AC-02, 03, 10, 13, 14, 17, 18, 22, 23 |

---

### UAT2-01: Create and rename accounts

**Account:** `UAT-A`.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Sign in. Open **Accounts**. | The five starter accounts, all ฿0.00. |
| 2 | Under **Create account**, create these six, one at a time (Account name, Account type): `Wallet` Cash; `Savings` Cash; `Aunt loan` Loan taken; `Friend loan` Loan given; `Interest` Income; `Transport` Expense. | "Account created." each time. Wallet, Savings, Aunt loan and Friend loan show Opening date **Not set** and "Opening state not set: save an opening amount and date before using this account." **EV** |
| 3 | Create ` wallet ` (lower case, with spaces around it), type Expense. | Alert "You already have an account with this name." Still 11 accounts. **EV** |
| 4 | Save opening balances (Amount, Effective date, **Save opening balance**): Wallet `5000.00`, 2026-11-01; Aunt loan `0.00`, 2026-11-01; Friend loan `0.00`, 2026-11-01. **Leave Savings unset.** | "Opening balance saved and retrieved from the account record." Wallet shows current and opening ฿5000.00. |
| 5 | **Make a payment or record a charge:** Pay from `Wallet`; Date 2026-11-02; Total `10.00`; Line 1 `Savings` `10.00`; **Save**. | Rejected: `Set the opening amount and date of "Savings" before using it in a transaction.` Transaction history stays empty. **EV** |
| 6 | Accounts → Savings → opening `2000.00`, 2026-11-01. | Saved; Savings ฿2000.00. |
| 7 | On the **Transport** card type the new name `Travel` → **Rename**. | "Account renamed." The card is now Travel. |
| 8 | On the **Travel** card type `dining` → **Rename**. Reload the page. | Alert "You already have an account with this name." After reload the account is still **Travel**. **EV** |

**Pass:** all six accounts exist with the stated types, both duplicate names are refused, and an account without an opening state cannot be used.

---

### UAT2-02: New receive and payment combinations

**Account:** `UAT-A`, after UAT2-01. Enter the five transactions in order, with the memo shown (later cases search for it).

| # | Page | Primary account | Date | Total | Allocation lines | Memo |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Receive money | Wallet | 2026-11-02 | `3000.00` | Aunt loan `3000.00` | `uat borrow` |
| T2 | Payment | Wallet | 2026-11-03 | `1500.00` | Friend loan `1000.00`; Savings `500.00` | `uat lend and save` |
| T3 | Receive money | Wallet | 2026-11-04 | `650.00` | Friend loan `400.00`; Interest `50.00`; Savings `200.00` | `uat mixed receipt` |
| T4 | Payment | Wallet | 2026-11-05 | `800.00` | Aunt loan `500.00`; Travel `300.00` | `uat repay and taxi` |
| T5 | Payment | **Aunt loan** (a charge) | 2026-11-06 | `250.00` | Travel `150.00`; Wallet `100.00` | `uat loan charge` |

Check the Overview after each one:

| After | Wallet | Savings | Aunt loan (debt) | Friend loan (owed to you) | Interest | Travel | Income | Expense |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | 8,000.00 | 2,000.00 | 3,000.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| T2 | 6,500.00 | 2,500.00 | 3,000.00 | 1,000.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| T3 | 7,150.00 | 2,300.00 | 3,000.00 | 600.00 | 50.00 | 0.00 | 50.00 | 0.00 |
| T4 | 6,350.00 | 2,300.00 | 2,500.00 | 600.00 | 50.00 | 300.00 | 50.00 | 300.00 |
| T5 | **6,450.00** | **2,300.00** | **2,750.00** | **600.00** | **50.00** | **450.00** | **50.00** | **450.00** |

Borrowing, lending, repayments and transfers must **not** change Income or Expense. **EV** after T3 and T5.

Then take a **snapshot** and try these. Each must be rejected with "This would make an account balance negative." and the entered values stay on screen:

| # | Page | Primary | Date | Total | Line | Why |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Receive money | Wallet | 2026-11-07 | `600.01` | Friend loan `600.01` | More than Friend owes |
| R2 | Payment | Wallet | 2026-11-07 | `2750.01` | Aunt loan `2750.01` | More than the debt |
| R3 | Receive money | Wallet | 2026-11-07 | `2300.01` | Savings `2300.01` | More than Savings holds |

After R1 to R3 the Overview equals the snapshot, with **5** history entries. **EV**

---

### UAT2-03: History filters and category summary

**Account:** `UAT-A`, after UAT2-02. Open **Transaction history**. Use **Clear filters** between rows.

| # | Filter, then **Apply filters** | Expected rows (newest first) |
| --- | --- | --- |
| 1 | From 2026-11-03, To 2026-11-05 | T4, T3, T2 |
| 2 | Account `Savings` | T3, T2 |
| 3 | Type `Receive` | T3, T1 |
| 4 | Memo contains `REPAY` | T4 only (upper/lower case is ignored) |
| 5 | Account `Aunt loan` **and** Type `Payment` | T5, T4 |
| 6 | Memo contains `no-such-memo` | "No transactions match these filters." |
| 7 | From 2026-11-05, To 2026-11-03 | Alert "From must be on or before To."; no table |
| 8 | **Clear filters** | All 5 rows |

**EV** for rows 2, 5 and 7.

Open **Category summary** and press **Show summary** for each range:

| # | From to To | Income by account (Total, Lines) | Expense by account (Total, Lines) |
| --- | --- | --- | --- |
| 9 | 2026-11-01 to 2026-11-30 | Interest ฿50.00, 1; Salary ฿0.00, 0; **Total ฿50.00, 1** | Dining ฿0.00, 0; Groceries ฿0.00, 0; Travel ฿450.00, 2; **Total ฿450.00, 2** |
| 10 | 2026-11-06 to 2026-11-06 | **Total ฿0.00** | Travel ฿150.00, 1; **Total ฿150.00** |
| 11 | 2026-11-06 to 2026-11-01 | Alert "Give both from and to as YYYY-MM-DD with from on or before to."; no tables | |

**EV** for row 9.

---

### UAT2-04: Correct a saved transaction

**Account:** `UAT-A`, after UAT2-03. Open `<URL>/api/transactions` and note the `id` and `createdAt` of the entry with memo `uat repay and taxi` (T4).

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Transaction history → **View 2026-11-05 transaction** → **Correct this transaction**. | "Correct this transaction", with T4's values filled in; the text says the transaction type cannot change. **EV** |
| 2 | Change Total to `900.00`, leave the lines (500.00 + 300.00). **Save correction**. | Alert "Allocations must add up exactly to the total." **Cancel**. History detail of T4 still shows ฿800.00 and no "Last corrected". |
| 3 | Open T2 (2026-11-03) → **Correct this transaction**. Set Total `800.00`, Friend loan line `300.00`, Savings line `500.00`. **Save correction**. | Alert "This would make an account balance negative." (T3 already received 400.00 back from Friend.) **Cancel**; T2 unchanged. **EV** |
| 4 | Open T4 → Correct. Set Total `900.00`, Aunt loan `500.00`, Travel `400.00`. **Save correction**. | Returns to the Overview: Wallet **6,350.00**; Savings 2,300.00; Aunt loan 2,750.00; Friend loan 600.00; Travel **550.00**; Income 50.00; Expense **550.00**; still **5** entries. **EV** |
| 5 | History → View T4. | Total ฿900.00; Travel ฿400.00; a **Last corrected** time. In `<URL>/api/transactions` the same `id` and `createdAt` as before. **EV** |

---

### UAT2-05: Favourites and duplicate

**Account:** `UAT-A`, after UAT2-04. Do steps 3 to 8 on the same day. Take a **snapshot**.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | History → View T5 (2026-11-06) → **Mark as favourite**. | The button becomes **Remove from favourites**. Balances equal the snapshot. |
| 2 | Open **Favourites**. | One entry: 2026-11-06, Payment, Aunt loan, ฿250.00, `uat loan charge`. **EV** |
| 3 | **Start new entry**. | "Duplicate as a new transaction": Aunt loan; Date = **today**; Total 250.00; Travel 150.00; Wallet 100.00; memo `uat loan charge`. **EV** |
| 4 | Change to Total `200.00`, Travel `120.00`, Wallet `80.00`, memo `uat duplicate`. **Save new transaction**. | Overview: Wallet **6,430.00**; Aunt loan **2,950.00**; Travel **670.00**; Expense **670.00**; Savings 2,300.00; Friend loan 600.00; Income 50.00; **6** entries. |
| 5 | History → View T5. | Unchanged: ฿250.00, 2026-11-06, memo `uat loan charge`, no "Last corrected", still a favourite. **EV** |
| 6 | From T5 → **Duplicate as new transaction**; change only Total to `999.00`; **Save new transaction**. | Alert "Allocations must add up exactly to the total." **Cancel**. Still 6 entries. |
| 7 | **Favourites** → **Remove from favourites**. Reload. | "No favourites yet." The transaction is still in history; balances as after step 4. |
| 8 | **Category summary** 2026-11-01 to 2026-11-30, then today to today. | November: Travel ฿550.00, 2 lines. Today: Travel ฿120.00, 1 line. |

---

### UAT2-06: Owner-set payment limit (Loan taken accounts)

**Account:** `UAT-A`, after UAT2-05. All transactions here are dated **today**.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | **Accounts**. Look at the cards. | A **Payment limit** section only on Loan taken cards (Aunt loan, Credit card), showing "Current limit: No limit". |
| 2 | On Aunt loan enter `0` → **Save payment limit**; then `10.001` → save. | Each time: "Enter a limit between 0.01 and 1,000,000,000.00 THB with at most two decimal places, or clear it." |
| 3 | Enter `300.00` → save. Reload. | "Current limit: ฿300.00". **EV** |
| 4 | Payment: from **Aunt loan**; Total `300.01`; Travel `300.01`. **Save**. | Rejected: "A payment from this account cannot exceed THB 300.00." Reload history: still 6 entries. **EV** |
| 5 | Payment: from **Aunt loan**; Total `300.00`; Travel `300.00`; memo `uat at limit`. | Accepted (equal to the limit). Aunt loan **3,250.00**; Travel **970.00**; Expense **970.00**; 7 entries. |
| 6 | History → View that ฿300.00 entry → Correct: Total and Travel `300.01` → **Save correction**. | Rejected with the same limit message. **Cancel**; entry unchanged. |
| 7 | Payment: from **Wallet**; Total `500.00`; line Aunt loan `500.00` (a repayment above the limit). | Accepted: the limit does not apply. Wallet **5,930.00**; Aunt loan **2,750.00**; Expense 970.00; 8 entries. **EV** |
| 8 | Accounts → Aunt loan → **Clear payment limit**. Then payment from Aunt loan, Total `301.00`, Travel `301.00`. | "Payment limit cleared." The payment is accepted: Aunt loan **3,051.00**; Travel **1,271.00**; Expense **1,271.00**; 9 entries. **EV** |

**Final state of `UAT-A`:** Wallet 5,930.00; Savings 2,300.00; Aunt loan 3,051.00; Friend loan 600.00; Interest 50.00; Travel 1,271.00; Bank, Credit card, Salary, Dining, Groceries 0.00; Income 50.00; Expense 1,271.00; 9 entries.

---

### UAT2-07: Another user's records and Administrator privacy

**Sessions:** profile 1 `UAT-A`; profile 2 `UAT-B`, then `UAT-ADMIN`.

**Prepare (profile 1):** snapshot `UAT-A`. From `<URL>/api/accounts` copy the `id` of Wallet (`A_WALLET`), Aunt loan (`A_AUNT`) and Travel (`A_TRAVEL`). From `<URL>/api/transactions` copy the `id` of the entry with memo `uat loan charge` (`A_TXN`).

Part B step B4 and Part C step C4 send write requests that the pages cannot send. Run them in a **terminal**, signed in as the test account itself. Read each block before running it, and paste only blocks from this document. Paste this setup once:

```bash
BASE='https://pocket-ledger-468473091761.asia-southeast3.run.app'
JAR="$(mktemp)"
signin() {
  printf 'Email: '; read -r EMAIL
  printf 'Password: '; read -rs PASS; echo
  printf '{"email":"%s","password":"%s"}' "$EMAIL" "$PASS" |
    curl -sS -c "$JAR" -H "Origin: $BASE" -H 'content-type: application/json' --data-binary @- -o /dev/null -w 'sign-in HTTP %{http_code}\n' "$BASE/api/session"
  unset PASS
}
call() {
  printf '%s %s\n' "$1" "$2"
  if [ -n "$3" ]; then
    curl -sS -b "$JAR" -X "$1" -H "Origin: $BASE" -H 'content-type: application/json' --data "$3" -w '  [HTTP %{http_code}]\n' "$BASE$2"
  else
    curl -sS -b "$JAR" -X "$1" -H "Origin: $BASE" -w '  [HTTP %{http_code}]\n' "$BASE$2"
  fi
}
tx() {
  printf '{"form":"PAYMENT","primaryAccountId":"%s","date":"2026-11-30","total":"1.00","allocations":[{"accountId":"%s","amount":"1.00"}]}' "$1" "$2"
}
```

Then set A's IDs (replace the text between the quotes):

```bash
A_WALLET='...'; A_AUNT='...'; A_TRAVEL='...'; A_TXN='...'
```

The password is typed at a hidden prompt; never put it in a command. Screenshots must not show it. If you cannot use a terminal, record B4 and C4 as **NOT RUN**.

#### Part B: another User

| # | Action (profile 2, `UAT-B`) | Expected result |
| --- | --- | --- |
| B1 | Open Overview, Accounts, Transaction history, Favourites, Category summary (2026-11-01 to 2026-11-30). | Only the five starter accounts at 0.00, no history, "No favourites yet.", totals 0.00. Nothing of A's (no Wallet, Travel, amounts or memos). **EV** |
| B2 | Open `<URL>/api/transactions/A_TXN`, `<URL>/api/accounts/A_WALLET`, `<URL>/api/transactions?accountId=A_WALLET`. | Each **404** `NOT_FOUND`, with no amount, name, memo or owner. **EV** |
| B3 | Open `<URL>/transactions/A_TXN/correct` and `<URL>/transactions/A_TXN/duplicate`. | "Transaction not found" / "This transaction is not available." |
| B4 | From `<URL>/api/accounts` copy B's own Credit card `id` and Dining `id`. In the terminal run the block below, entering `UAT-B`'s email and password when asked. | `sign-in HTTP 200`, then **every request ends `[HTTP 404]`** with `NOT_FOUND`. **EV** |

```bash
B_CARD='...'; B_DINING='...'
signin
call PUT "/api/transactions/$A_TXN" "$(tx "$B_CARD" "$B_DINING")"
call PUT "/api/transactions/$A_TXN/favourite"
call DELETE "/api/transactions/$A_TXN/favourite"
call PATCH "/api/accounts/$A_WALLET" '{"name":"Taken over"}'
call PUT "/api/accounts/$A_AUNT/payment-limit" '{"paymentLimit":"1.00"}'
call PUT "/api/accounts/$A_WALLET/opening-balance" '{"amount":"1.00","date":"2026-11-01"}'
call POST /api/transactions "$(tx "$B_CARD" "$A_TRAVEL")"
```

#### Part C: Administrator

Sign out of `UAT-B`, sign in as `UAT-ADMIN` in profile 2.

| # | Action | Expected result |
| --- | --- | --- |
| C1 | Look at the Overview. | "Administrator"; only **Manage users** and **Sign out**. No money information. **EV** |
| C2 | Open `<URL>/accounts`, `/transactions`, `/summary`, `/favourites`, `/transactions/A_TXN/correct`. | Each returns to the Administrator Overview; no financial data. |
| C3 | Open `<URL>/api/accounts`, `/api/accounts/A_WALLET`, `/api/transactions`, `/api/transactions/A_TXN`, `/api/summary`, `/api/summary/categories?from=2026-11-01&to=2026-11-30`, `/api/favourites`. | Each **403** `FORBIDDEN`. **EV** |
| C4 | In the same terminal run the block below, entering `UAT-ADMIN`'s email and password. | `sign-in HTTP 200`, then **every request ends `[HTTP 403]`** with `FORBIDDEN`. **EV** |
| C5 | Open **Manage users**, and `<URL>/api/admin/users`. | Identity and access fields only (name, email, role, enabled, id). No balance, password or token. |

```bash
signin
call POST /api/accounts '{"name":"Admin made","type":"CASH"}'
call PATCH "/api/accounts/$A_WALLET" '{"name":"Admin renamed"}'
call PUT "/api/accounts/$A_AUNT/payment-limit" '{"paymentLimit":"1.00"}'
call PUT "/api/accounts/$A_WALLET/opening-balance" '{"amount":"1.00","date":"2026-11-01"}'
call POST /api/transactions "$(tx "$A_WALLET" "$A_TRAVEL")"
call PUT "/api/transactions/$A_TXN" "$(tx "$A_WALLET" "$A_TRAVEL")"
call PUT "/api/transactions/$A_TXN/favourite"
rm -f "$JAR"
```

The last line deletes the saved session. Run it even if a check fails.

#### Part D: anonymous, and nothing changed

| # | Action | Expected result |
| --- | --- | --- |
| D1 | Sign out in profile 2. Open `<URL>/api/accounts`, `/api/favourites`, `/api/summary/categories?from=2026-11-01&to=2026-11-30`, `/api/transactions/A_TXN`. | Each **401** `UNAUTHENTICATED`. |
| D2 | Profile 1: reload Overview, Accounts, Favourites. | Equal to the snapshot: same names, balances and 9 entries; Aunt loan "No limit"; no favourite added. **EV** |

**Pass:** every refused request exposes nothing and changes nothing.

---

### UAT2-08: Sprint 1 journey re-test and persistence

**Account:** `UAT-R` (fresh), then `UAT-A`. **D** = the *Opening date* shown on `UAT-R`'s **Credit card** card. Use D for every date.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Sign in as `UAT-R`. Accounts → Bank → opening `10000.00`, date D. | Saved; Overview Bank 10,000.00; Income 0.00. |
| 2 | Receive money: Bank, D, Total `20000.00`, Salary `20000.00`. | Bank 30,000.00; Income 20,000.00. |
| 3 | Payment: from Credit card, D, Total `1200.00`, Dining `700.00`, Groceries `500.00` (**Add line**). | Credit card 1,200.00; Expense 1,200.00; Bank unchanged. |
| 4 | Payment: from Bank, D, Total `500.00`, line Credit card `500.00`. | Bank **29,500.00**; Credit card **700.00**; Income **20,000.00**; Expense **1,200.00**; Dining 700.00; Groceries 500.00; **3** entries. **EV** |
| 5 | Payment: from Credit card, D, Total `1200.00`, Dining `700.00`, Groceries `400.00`. | Alert "Allocations must add up exactly to the total." Nothing changes. **EV** |
| 6 | Note the three `id`s in `<URL>/api/transactions`. **Sign out**, press Back, then open `<URL>/api/accounts`. | No private data after sign-out; the API answers 401. |
| 7 | Close the browser completely. Open it again, sign in as `UAT-R`. | Same values as step 4 and the same three `id`s. **EV** |
| 8 | Sign in as `UAT-A`. Open Overview, History, Favourites and Accounts. | The final state listed under UAT2-06; T4 still ฿900.00 with "Last corrected"; names Travel, Wallet, Savings, Aunt loan, Friend loan, Interest. **EV** |
| 9 | **Optional.** Only if the Product Team has **explicitly approved** a restart and announced its time. Testers never restart anything. After the team confirms it, repeat steps 7 and 8. | Same values and the same commit in `/api/health`. Without an approved restart, record step 9 as **NOT RUN**; this does not block the decision. |

## 5. Known behaviour (record it if you like; the team has already listed it)

| Behaviour | Source |
| --- | --- |
| A sign-in token lasts 1 hour and is not revoked by sign-out or by disabling the user; disabling blocks new sign-ins only | D-05 |
| The formal Origin/CSRF policy deferred (D-05 in `docs/decisions.md`; PR #24 closed unmerged). The current build rejects writes whose Origin differs (`403 FORBIDDEN_ORIGIN`); that is current implementation behaviour, not an adopted team policy | D-05 |
| A payment that uses an account with no opening state is answered with error code `INVALID_DATE`; the on-screen message is correct. The F-03 contract keeps this response for Sprint 1 compatibility; the team's recorded outcome is still to be confirmed | Known defect D1; F-03 contract; Issue #76 |
| No server-side duplicate protection: deliberately resubmitting can create a second record | D-04, BR-13 |
| After a receipt is saved the page must be reloaded before the next one | Current UI |
| The Overview has no Favourites link | Current UI |
| Loan accounts' opening balance can only be edited while not yet set (Cash accounts can always edit) | Current UI |
| Keyboard use and narrow screen widths have not yet been checked on the new pages. Findings here are welcome | NFR-03 |

## 6. Rules for results

- Results are **PASS**, **FAIL**, **BLOCKED** (with reason) or **NOT RUN**. BLOCKED and NOT RUN are not passes.
- Describe what you observed; do not copy the expected text into the actual result.
- For every rejection show both the message and that nothing changed.
- If unsure whether something is a defect, report it; the Product Team triages it.
- Only the testing team writes the acceptance decision.
