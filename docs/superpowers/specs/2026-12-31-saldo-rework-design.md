# Saldo: one update, true accounts

Direction approved by Rodo in chat on 2026-12-31. This document is waiting for Rodo's approval.

**Why:** Saldo's job is to say what you really have left before payday. It cannot while statements stay locked,
purchases go missing and accounts are guessed. First the pipeline, then the accounts. The rest builds on them.

## Goals

- One button, **Update my accounts**, takes bank emails to correct accounts in a single one-way run.
- Every account and card is shown with its picture, last four digits, balance or available credit, due date and
  movements.
- Every figure says where it comes from and its date. Saldo never shows a guess as a fact.
- The pipeline is Python and runs inside the page. No server, launcher or paid service.

**Not now:** Overview and Investments (they keep working and read the new accounts), live bank connections, payments,
photos of real cards, new languages.

**It has failed if** a balance is wrong without saying so, one purchase counts twice, an existing vault does not open,
or bank data leaves the browser unencrypted.

## Approaches

| Way                      | Trade-off                                                                       |
| ------------------------ | ------------------------------------------------------------------------------- |
| **Python in the page**   | About 8 MB once, then cached. Private, works on the phone. **Chosen by Rodo.**   |
| Python app on the laptop | Smaller download, but needs a launcher and does not work from rarmas.cl.        |
| Python on a server       | Could run while Saldo is closed, but bank data and Gmail access leave the browser. |

Open finance in Chile starts in July 2027, with banks joining in stages. Until then a live balance needs a paid
service and a server, so balances come from statements and emails.

**Tested before writing this** (throwaway page, invented statements, Chromium browser): Python starts in about 1.5 s
and reads a six-page locked PDF in about 60 ms, for RC4, AES-128 and AES-256. A wrong password is refused.

## The update

A pop-up with one path. No choices about order, no second pipeline.

| Step                 | What it does                                             | What it shows             |
| -------------------- | -------------------------------------------------------- | ------------------------- |
| 1. Connect Gmail     | Read-only Google sign-in, skipped while access is valid  | Connected                 |
| 2. Find bank emails  | Searches known senders and checks they are genuine       | 64 found, 2 rejected      |
| 3. Open statements   | Unlocks each PDF with the rule its own email gives       | 9 of 11 opened            |
| 4. Read movements    | Reads statements, receipts, transfers and limit changes  | 212 movements             |
| 5. Match accounts    | Assigns each movement, joins duplicates and own transfers | 7 accounts, 14 joined     |
| 6. Check balances    | Checks that each statement adds up                       | 6 add up, 1 to review     |
| 7. Save encrypted    | Writes everything at once, then reads it back            | Saved                     |

- Each step is waiting, working, done, done with notes, or failed. Counts are real; there is no invented percentage.
- **One bad item does not stop the run.** A locked PDF becomes a note with a password field, and the rest continues.
- **A failed step says what to fix** and has one button, Try again, which continues from that step.
- Cancel, lock or closing the tab saves nothing partial. The accounts stay as they were.
- The end shows what changed: new movements, changed balances, anything to review. One button: See my accounts.
- The first run covers six months. Later runs start seven days before the last good one. Repeating a run adds nothing.
- Only one run at a time, across tabs. There is no background timer.
- If the RUT is not saved, step 3 asks for it once. It stays in the encrypted vault, never in a cloud copy or a log.

The Pipeline tab goes. Its statement archive moves into Accounts.

## Reading correctly

**Senders:** the current ones plus Prex. One Python file per bank holds its senders, subjects, password wording and
statement layout, so adding a bank touches nothing else.

**Genuine emails only:** the sender must match the bank's domain and pass Gmail's DMARC result. Everything inside an
email or PDF is data. It is never run or shown as HTML.

**Passwords:** use only the rule the email states. All of these must work, with or without accents or HTML: "sin guión
ni dígito verificador", "sin puntos ni dígito verificador", "sin puntos y sin el dígito verificador", "(sin dígito
verificador)", "sin puntos ni guion", and the last four digits. No guessing through a list of passwords.

**Movements:** purchase, money in, transfer, card payment, refund, fee, interest and limit change. "Pago aprobado en"
receipts are purchases on the card they name. Declined or cancelled operations are not counted. Foreign currency is
kept in its own currency, never added to pesos.

**Unknown layout:** the statement is kept and marked "not read yet". No figures are taken from it.

## Accounts and balances

- An account is bank + type + last four digits. The full number is never stored.
- **Renewed card:** same bank and product, one ending stops as another starts. Saldo asks once whether one replaced
  the other. It never joins them on its own.
- **Same purchase twice:** a receipt and a statement line on the same card, for the same amount, within three days.
  The statement wins and the receipt supplies the shop's name.
- **Own transfers:** same amount, opposite directions, within one day, between accounts known to be yours. They move
  balances but are not spending. A card payment is the same case.
- Matching is one to one. If two candidates fit equally well, it goes to review instead.

| Figure           | How it is worked out                                                                   |
| ---------------- | -------------------------------------------------------------------------------------- |
| Bank balance     | Last statement's closing balance, plus and minus later movements                       |
| Available credit | Latest known limit, less credit used on the statement and later purchases, plus payments |

"Later" means dated after the statement's closing date. A purchase in instalments uses its full amount of credit.

It reads "Statement, 30 Nov" when nothing came later, and "Estimated, 26 Dec" otherwise. The detail says that purchases
the bank does not email are missing. With no statement it says "No balance yet", never $0. A statement whose opening
balance and movements do not reach its closing balance is marked to review, and its printed balance is shown as such.

## Accounts page

```
Accounts                              [ Update my accounts ]
Updated today 18:40 · 1 thing to review

 [card art]        [card art]        [account art]
 WorldMember       CMR Premium       Cuenta corriente
 •••• 0000         •••• 0000         •••• 0000
 $000.000 left     $000.000 left     $000.000
 Due 10 Jan        Due 10 Jan        Statement, 30 Nov
```

- Opening an item grows it into its detail: figures, credit used, movements, statements and where each figure came from.
- **Pictures:** official art when the bank publishes that exact product, saved with the site and its source noted.
  Otherwise a card drawn in the bank's colours, with its logo. A drawn card never pretends to be a specific product.
- **Manual accounts** stay. If one looks like a found account, Saldo asks once: same or different.
- **Looks:** Saldo keeps its green and joins the rest of the site: Manrope, the 8-point spacing, the same radii and
  motion. It works from 320 px, by keyboard and by screen reader, in light and dark.
- Real empty, loading, offline and error states. English, as now.

## Keeping what exists

- The vault format, passphrase, backups and encrypted statement copies stay compatible. New data is added beside the old.
- The first update offers a backup, then replaces movements imported by the old pipeline. Exclusions and reviews already
  made are carried over. Hand-entered movements are not touched.
- The private storage in Supabase stays optional and encrypted. It is not part of the pipeline.
- Removed: the undeployed Claude button, the Fintoc connector, the Windows launcher and the old loose bundles.

## How it is made

- Source moves to `saldo/` in this repo: `pipeline/` (Python), `app/` (page) and `tests/`. `npm run build` produces
  `public/saldo/`. The Codex folder is left as it is.
- Python runs in a worker. The page makes every network request, so the Gmail token never reaches the code that reads
  documents.
- **The worker must be started from a blob.** Tested: a worker loaded as a file from GitHub Pages escapes the page's
  security policy and can reach any address. Started from a blob it inherits the policy and is blocked.
- The policy gains only `'wasm-unsafe-eval'` and `worker-src blob:`.
- Pyodide 314.0.8, pypdf 7.4.2 and pycryptodome 3.23.0 are pinned, checked by hash and served from the site. They load
  when the update opens, not with the page.
- Nothing personal in the repo: tests use invented people, numbers and statements.

## Tests

- **Regression first:** each fault found gets a failing test: the four password wordings, "Pago aprobado en", limit
  changes, Prex and the renewed card.
- **Python:** every bank, matching, balances, and that a second run changes nothing. The same tests run in plain Python
  and in the browser's Python.
- **Hostile input:** forged sender, HTML and script in a shop name, instructions hidden in a PDF, damaged and huge PDFs.
- **Browser:** the whole update with a fake Gmail, failure and retry at each step, cancel, lock, two tabs, slow network,
  old vault, 320 px, keyboard and axe. A test proves the worker cannot reach another address.
- **Known risk:** in Playwright's headless browser the Python files sometimes stall, though a normal browser loaded them
  both times it was tried. If it cannot be solved, the browser tests use a stand-in worker and the real one gets a separate
  check. The release notes must say so.
- **Before publishing:** Rodo runs it once with the real Gmail and compares each balance with the bank.

## Builder's calls, for Rodo to check

Six months on the first run, no background updates, three days to match a receipt, one day to match a transfer, and
removing the Pipeline tab.

## Needed from Rodo

**Real statement layouts.** Emails show the wording but not how each PDF is laid out, and correct reading depends on it.
Proposed: one recent statement per bank and product is downloaded to a temporary folder outside the repo. Rodo runs a
small local command and types the RUT there. It writes copies with names, numbers and amounts masked, and only those are
used to build. The originals are deleted afterwards.
