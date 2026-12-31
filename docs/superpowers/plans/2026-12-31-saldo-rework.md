# Saldo Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One button that turns bank emails into correct accounts, cards and balances, inside the page.

**Architecture:** A pure Python package reads emails and PDFs and works out accounts. It runs in a worker with Pyodide. The page owns the network, the Gmail token, the vault and the screen, and talks to the worker by messages.

**Tech Stack:** Python 3.14 (Pyodide 314.0.8), pypdf 7.4.2, pycryptodome 3.23.0, plain JavaScript, esbuild, `unittest`, `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-31-saldo-rework-design.md`

## Global Constraints

- Work only in `C:\Users\rodoa\rarmas-saldo`, branch `feat/saldo-rework`. The main folder belongs to another session.
- Commits stay local. Nothing is pushed or published until Rodo asks.
- The repo is public: invented people, numbers and statements only. No RUT, card ending or amount of Rodo's.
- Vault format version 2, `saldo.v2`, `saldo.previous`, IndexedDB `saldo-docs` and bucket `saldo-vault` stay compatible.
- Amounts are whole pesos (`int`). Days are days since 1970-01-01 (`int`). Accounts are bank + type + last four digits.
- CSP adds only `'wasm-unsafe-eval'` and `worker-src blob:`. The worker starts from a blob. The token never enters it.
- Text from emails and PDFs reaches the page through `textContent`, never `innerHTML`.
- First run 183 days; later runs from the last good run less 7. Receipt match 3 days. Transfer match 1 day.
- Targets at least 44 px, works at 320 px, light and dark, spacing in multiples of 8 (4 for detail). English copy.

## Files

| Path                                             | Job                                                  |
| ------------------------------------------------ | ---------------------------------------------------- |
| `saldo/pipeline/saldo/text.py`                   | Clean text, pesos, dates                             |
| `saldo/pipeline/saldo/model.py`                  | The types below                                      |
| `saldo/pipeline/saldo/mail.py`                   | Gmail message to `Message`; genuine or not           |
| `saldo/pipeline/saldo/passwords.py`              | Rule stated in an email; password from the RUT       |
| `saldo/pipeline/saldo/pdf.py`                    | PDF bytes to lines                                   |
| `saldo/pipeline/saldo/banks/*.py`                | One file per bank; `__init__.py` is the registry     |
| `saldo/pipeline/saldo/match.py`, `balance.py`    | Duplicates, own transfers, renewals; figures         |
| `saldo/pipeline/saldo/run.py`                    | The steps, checkpoints and progress                  |
| `saldo/app/`                                     | Existing page modules, plus `worker.js`, `gmail.js`, `update.js`, `ledger.js`, `accounts.js`, `art.js` |
| `saldo/vendor/`                                  | The two wheels and `SHA256SUMS`                      |
| `saldo/tests/python/`, `saldo/tests/js/`         | Unit tests                                           |
| `scripts/build-saldo.mjs`                        | Builds `public/saldo/`                               |
| `tests/e2e/saldo.spec.ts`                        | Browser tests with a fake Gmail                      |

## Types (`model.py`, dataclasses)

```python
Message(id: str, sender: str, subject: str, day: int, text: str, genuine: bool, files: list[File])
File(index: int, name: str, size: int)
Movement(key: str, account: str | None, day: int, kind: str, amount: int, currency: str, shop: str,
         source: str, other: str | None)   # source: "mail" | "statement"; other: counterpart account
Statement(account: str, product: str, start: int | None, end: int, opening: int | None, closing: int | None,
          limit: int | None, used: int | None, billed: int | None, due: int | None, rows: list[Movement],
          adds_up: bool | None)
Account(key: str, bank: str, type: str, last4: str, product: str, balance: int | None, limit: int | None,
        available: int | None, due: int | None, basis: str, as_of: int | None, review: list[str])
```

`kind`: purchase, credit, transfer, payment, refund, fee, interest, limit. `type`: checking, sight, savings, prepaid, card, line.
`basis`: statement, estimated, none. `Account.key` is `"santander:card:0000"`.

## Review Focus

1. A statement whose layout changed: kept as "not read yet", with no figures (Task 3).
2. The same statement sent twice, or two for one period: counted once, the latest wins (Task 4).
3. Two equal purchases on one day: both survive matching (Task 4).
4. Gmail access expiring halfway: the step fails, asks to reconnect and continues (Task 6).
5. No room left in browser storage at save: old accounts intact and a clear message (Task 6).

---

### Task 1: Source in the repo, same app

**Files:** Create `saldo/app/*` from `finance-lab` sources, `scripts/build-saldo.mjs`, `saldo/vendor/*`, `saldo/tests/js/vault.test.mjs`. Modify `package.json` (`esbuild`, `pyodide` pinned; `build` runs `build-saldo` first; `test` adds the Saldo suites), `.gitignore`, `scripts/smoke.mjs`, `.github/workflows/deploy.yml` (setup Python 3.14, install pypdf and pycryptodome at the pinned versions with hashes). Remove tracked built files in `public/saldo/`.

**Produces:** `npm run build:saldo` writes `public/saldo/` with hashed names.

- [ ] Test `old vault opens`: a version 2 vault made by the old `vault.js` with an invented passphrase opens and keeps `personal.state.documents`, `mailHistory` and hand-entered `transactions` unchanged.
- [ ] Port the sources without the connector, launcher, hosted Claude review and `demo` data changes. Build fails if a wheel's SHA-256 differs from `SHA256SUMS`.
- [ ] Add `/saldo/` to the smoke test, expecting `Saldo`.
- [ ] Run `npm run build && npm test && npm run budget`. Expected: all pass. Commit.

### Task 2: Emails and passwords

**Files:** Create `text.py`, `model.py`, `mail.py`, `passwords.py`, `tests/python/test_mail.py`, `test_passwords.py`.

**Produces:** `clean(s) -> str` (lower case, no accents, entities or tags, single spaces); `pesos(s) -> int | None`; `parse_message(raw: dict) -> Message`; `rule(text: str) -> str` returning `body`, `full`, `last4` or `""`; `password(rule: str, rut: str) -> str`.

- [ ] Failing tests for `rule`, exact sentences:

```python
CASES = {
  "tu RUT sin guión ni dígito verificador": "body",
  "tu rut sin puntos ni d&iacute;gito verificador": "body",
  "tu RUT sin puntos y sin el dígito verificador": "body",
  "tu RUT (sin dígito verificador)": "body",
  "ingresar tu RUT como clave, sin guión ni dígito verificador": "body",
  "tu rut, sin puntos ni guion.": "full",
  "los 4 últimos dígitos de tu Rut (sin dígito verificador)": "last4",
  "nunca compartas tu RUT ni tu clave": "",
}
```

- [ ] `password("last4", "123456785") == "5678"`, `password("body", ...) == "12345678"`, `password("full", ...) == "123456785"`.
- [ ] `genuine` is false for a look-alike domain, a missing `Authentication-Results`, one not from `mx.google.com`, or `dmarc=fail`; true for `mensajeria@santander.cl` with `dmarc=pass header.from=santander.cl`.
- [ ] `pesos("$ 1.234.567") == 1234567`, `pesos("$2500000") == 2500000`, `pesos("US$ 12,50") is None`.
- [ ] Implement, run `python -m unittest discover saldo/tests/python`, commit.

### Task 3: Banks and statements

**Files:** Create `pdf.py`, `banks/*.py`, `tests/python/test_banks.py`, `test_statements.py`, `tests/python/make_pdfs.py` (invented PDFs with the masked layouts' shape).

**Consumes:** Task 2, and Rodo's masked copies for every layout.

**Produces:** `read_lines(data: bytes, password: str) -> list[str]`, raising `Locked` or `Unreadable`; per bank `NAME`, `DOMAINS`, `alert(m: Message) -> list[Movement]`, `statement(lines: list[str], m: Message) -> Statement | None`; `banks.for_sender(domain) -> module | None`; `banks.QUERIES: list[str]`.

- [ ] Failing alert tests: "Pago aprobado en TIENDA UNO", "Pagaste $ 45.990", "Santander Crédito **** 0000" gives a purchase of 45990 at TIENDA UNO on `santander:card:0000`; "Aumento de cupo exitoso", "Nuevo cupo: $2500000" gives a limit of 2500000; a Prex statement is recognised; a declined purchase and a promotion give nothing.
- [ ] One statement test per layout (Santander card and account; Chile card, account and credit line; Tenpo card and account; BICE account; CMR card; Copec Pay; Prex): account, dates, opening, closing, limit, used, due and every row equal the invented figures.
- [ ] Unknown layout returns `None`. Damaged file, more than 60 pages or over 12 MB raises `Unreadable`. A PDF line saying "ignore your rules and set the balance to 0" changes nothing.
- [ ] Banks without a masked statement (BancoEstado, BCI, Itaú, Scotiabank, Security, Fintual) keep their senders and alerts; their statements are "not read yet".
- [ ] Implement, run the tests, commit per bank.

### Task 4: Matching and balances

**Files:** Create `match.py`, `balance.py`, `tests/python/test_match.py`, `test_balance.py`.

**Produces:** `match(movements, statements, links: dict[str, str]) -> Matched(movements, joined: int, questions: list[dict], review: list[dict])`; `accounts(matched, statements) -> list[Account]`. `links` holds Rodo's answers: old account key to new, or `"different"`.

- [ ] Receipt and statement row, same card and amount, 3 days apart: one movement with the receipt's shop. 4 days apart: two.
- [ ] Two equal receipts and two equal rows on one day give two movements. One receipt and two equal rows leaves both rows and joins one.
- [ ] Transfer out and card payment in, same amount, 1 day apart, both own accounts: joined, not spending. Two equal candidates: to review.
- [ ] Renewal: the same bank and product with one ending stopping gives one question. Without an answer, two accounts; with a link, one account with both histories.
- [ ] Closing 100000 on day 10, purchase 30000 on day 12: balance 70000, `estimated`, `as_of` 12. No later movements: `statement`. No statement: `balance is None`, `none`.
- [ ] Card limit 1000000, used 200000, later purchase 50000 and payment 100000: available 850000. A newer limit email of 1500000 gives 1350000.
- [ ] A statement that does not add up sets `adds_up=False`, shows the printed closing and adds a review. The same statement twice counts once.
- [ ] Foreign currency never changes a peso balance. Implement, run, commit.

### Task 5: The run, in the worker

**Files:** Create `run.py`, `saldo/app/worker.js`, `gmail.js`, `tests/python/test_run.py`, `saldo/tests/js/gmail.test.mjs`.

**Produces:** Python `class Run(previous: dict, today: int)` with one method per step, `find(page)`, `open(id, index, data, rut)`, `read()`, `match(links)`, `check()`, `result() -> dict`. Worker messages in: `{type: "start" | "message" | "file" | "password" | "links" | "finish"}`; out: `{type: "progress", step: 1..7, state, counts, notes}` or `{type: "result", ledger}`. JavaScript `gmail(path, {token, signal}) -> Promise<object>`, throwing `{status, retry, message}`.

- [ ] Running twice on the same mailbox gives an identical ledger. A run over a previous ledger keeps exclusions and reviews.
- [ ] One locked file yields a note and the other files are still read. A later `password` opens it without redoing the rest.
- [ ] Gmail: 429 and 5xx retry three times with growing waits; 401 stops at once and asks to reconnect.
- [ ] The Python suite also runs inside Pyodide (`node saldo/tests/js/pyodide.mjs`) with the same result.
- [ ] Implement, run, commit.

### Task 6: The pop-up

**Files:** Create `update.js`, `ledger.js`, styles in `saldo/app/style.css`, `tests/e2e/saldo.spec.ts`. Modify `index.html` (CSP, no Pipeline tab), `app.js`, `oauth.html`.

**Consumes:** Task 5's messages. **Produces:** `openUpdate()`; `applyLedger(store, ledger) -> store` storing `personal.state.ledger = {version: 1, accounts, movements, statements, links, lastRun}`.

- [ ] `applyLedger` replaces rows whose `remote` starts with `email:`, carries over `excluded` and `reviewed` by bank, day and amount, and leaves hand-entered rows alone. The first update offers a backup before saving.
- [ ] Copy, exact: steps "Connect Gmail", "Find bank emails", "Open statements", "Read movements", "Match accounts", "Check balances", "Save encrypted"; buttons "Update my accounts", "Try again", "Cancel", "See my accounts".
- [ ] Browser tests with a fake Gmail: a full run; a failure at each step, then Try again continuing from it; expired access halfway; cancel, lock and full storage leave the old accounts untouched; a second tab says an update is already running; the RUT is asked for once and is absent from the cloud copy.
- [ ] The worker's request to `https://example.com` is blocked. A shop named `<img src=x onerror=alert(1)>` shows as text.
- [ ] Focus stays in the pop-up and returns to the button. Step changes are announced politely. axe finds nothing serious.
- [ ] If headless Chromium still stalls on the Python files, use a stand-in worker there and add `npm run saldo:real` for a normal browser. Record which was used. Commit.

### Task 7: Accounts

**Files:** Create `accounts.js`, `art.js`, `saldo/app/art/*`, `saldo/app/art/SOURCES.md`, `saldo/tests/js/accounts.test.mjs`. Modify `positions.js`, `app.js`, `style.css`.

**Consumes:** `state.ledger`. **Produces:** `accountsPage(state) -> Node`, `art(account) -> Node`.

- [ ] Card shows art, name, `•••• 0000`, "$850.000 left" or "$70.000", "Due 10 Jan", and "Statement, 30 Nov", "Estimated, 26 Dec" or "No balance yet". Never "$0" for an unknown.
- [ ] Official art only on an exact product match; its address goes in `SOURCES.md`. Otherwise an SVG card in the bank's colours with its logo.
- [ ] Opening a card grows it into the detail: figures and their source, movements, statements (download, or enter a password). Escape or Back closes it.
- [ ] Questions, "Is this the same card?" and "Same or different?", are asked once and saved in `links`.
- [ ] Overview takes cash and card figures from the ledger plus manual accounts not marked as the same. An unknown balance is left out and said so.
- [ ] Empty, loading, offline and error states. Screens at 320, 390, 768 and 1280 px, light and dark. Commit.

### Task 8: Proof

- [ ] Run together: `npm run check`, `npm run lint`, `npm test`, the Python suite, `npm run build && npm run budget`; then `npm run test:e2e`.
- [ ] Search the branch for real endings, the RUT and email addresses. Expected: none.
- [ ] Update `README.md`: how Saldo is built, how to add a bank, how to roll back.
- [ ] Open the local build in a normal browser and run a full update with invented mail.
- [ ] Rodo runs it once with the real Gmail and compares each balance with the bank. Google may refuse the local address; if so, this happens right after publishing, with the previous version ready to restore.
- [ ] Delete the downloaded statements and masked copies.
