# Rodo Armas, personal site

Static Astro site for `https://rarmas.cl`, deployed with GitHub Pages from `armas01/rarmas`.

## Local use

Use Node 22.23.4 or later, then `npm ci`, `npm run sync` and `npm run dev`. `npm run build` works offline: it reads the checked-in fallbacks when there are no generated snapshots.

## How it is put together

| Page                                  | What it is                                               |
| ------------------------------------- | -------------------------------------------------------- |
| `/`, `/es/`                           | Professional: one trip from night to sunrise (see below) |
| `/card/`, `/es/card/`                 | Business card, works offline through a service worker    |
| `/ai-designing/`, `/es/ai-designing/` | Library of design, safety and engineering checks         |
| `/privacy/`, `/es/privacy/`           | What is counted and how to opt out                       |
| `/saldo/`                             | Personal banking, encrypted on the device (see below)    |
| `/agricultura/`                       | Private panel, also where sign-in returns                |
| `/life/`                              | Old Personal page; redirects into the Professional page  |

The Professional page reads in this order: opening, `#strategy`, `#agents` and `#robotics`, `#path`, `#projects`, LinkedIn, `#photos`, `#contact`. One landscape sits behind all of it and each section sets the light it is seen in. Former addresses such as `#work` or `#beyond` still land on the matching section.

- Pages are built ahead of time and hold only public content. Anything private is fetched after sign-in, never built into a page or committed here.
- All public text is in `src/content/content.json` and `content.es.json`, validated by `src/content/schema.ts`. Change both together. Owner-only screens are in English.
- Synced GitHub and LinkedIn data, identity and links live in `src/data/`.

## Sign-in and owner mode

There is one Google login for the whole site, through the `agricultura` Supabase project (URL and publishable key in `src/data/privado.json`; both are public by design). Signing in from any page sends Google back to `/agricultura/`, which returns you to the page you started from. That address has to stay in the project's allowed redirect URLs.

Ownership is decided by the database (`soy_dueno()`) on each load, never by what the browser has stored. Other accounts are refused by the database. Visitors who never sign in download no login code.

For the owner a slim bar appears with links to AI Designing, Visitors and Agricultura, and a button that opens the CV. The account button at the top signs out. Owner mode also adds an Open link on private project cards and shows the projects that exist only in the database. The Card remembers that the device is yours, so sharing and the QR keep working without signal; statistics need a live session. "See it as a visitor" on the Card hides the tools and the bar for that page view, without signing out.

Signing out (from the account button or the agricultura panel) removes the tools and forgets, on this device, that it is yours, the last shared event and the last checklist project. A session the server refuses does the same. A refresh that fails for lack of signal or because of a rate limit removes nothing.

The checklist is on AI Designing, above the library: choose a project, mark each entry To do, Done or N/A, and add notes. "Only pending" filters the library to what is left.

## Database

Everything is in the same `agricultura` project. `supabase/migrations/` holds what this site added, in order:

| Object                            | Access                                                                    |
| --------------------------------- | ------------------------------------------------------------------------- |
| `sitio_proyectos`, `sitio_checks` | Projects and their checklists. Owner only (row-level security)            |
| `card_events`                     | Anonymous counts. Visitors can insert, never read; at most 120 per minute |
| `sitio-privado` (storage)         | The owner's own files, such as the CV. Owner only                         |
| `soy_dueno()`, `card_stats(days)` | Signed-in calls; `card_stats` refuses anyone but the owner                |

`soy_dueno()` and `private.es_dueno()` already existed in that project.

To check the permissions, run `supabase/tests/sitio.sql`, `visitantes.sql` and `privado.sql` in the Supabase SQL editor (or with `psql -f`). It acts as a visitor, a stranger and the owner, ends with `all assertions passed` and rolls everything back. Run it after any change to tables or policies. Automated tests never call the real database, login or analytics.

## Adding content

**A photo.** Put the file under `public/photos/` (resize it first; aim for well under 300 KB), then edit both content files:

- Gallery: in `gallery.photos[]`, set `src` (for example `"/photos/andes.jpg"`) on one of the six frames, with a real `alt` and `caption`. While `src` is `null`, the frame shows the drawing named by `drawing`, from `src/components/drawings/`.
- Project: in `projects.items[]`, set `photo` to `{ "src": "/photos/name.jpg", "alt": "..." }`. While it is `null`, the card shows its drawing.

The frames crop to fill, so keep the subject near the middle. No code change is needed.

**A public project.** Add an entry to `projects.items` in both content files: `id`, `name`, `summary`, `status`, `href` (public link or `null`), `ownerHref` (link only the owner gets, or `null`), `line` (`ski`, `tennis` or `hike`: the kind of effort it was) and `photo` (or `null`).

**A project that is not public yet.** While signed in, press Add project in the checklist on AI Designing and give it a name and, if it has one, a link (`https://…`, or a path on this site). It is stored only in the database; do not write its name in this repository. Its card on the Professional page is marked Private; a summary and status show only if set on its row in `sitio_proyectos`.

**CV.** Private: it is in the storage bucket `sitio-privado`, which only the owner's login can read, and the CV button in the owner's bar opens it with a link that lasts one minute. The same button replaces it. Never put it in `public/`: anyone can download what is there.

**Link previews.** After changing headlines or the card, run `npm run og`.

**Card links.** `rarmas.cl/card/?met=BCG` greets the reader with the event name.

## Motion and lazy visuals

`src/motion/` is a small registry. Markup opts in with `data-motion="name"`; options are `data-motion-*` attributes, passed as `ctx.options`. `registry.ts` looks each name up in `modules/index.ts` and calls the module with `(el, ctx)`; it may return a cleanup function. An unknown name or a thrown error shows the element in its final state.

Anything heavy is wrapped in `lazyVisual` (`src/motion/lazy.ts`), so its code is downloaded only when the section it is in comes near the screen or anything in that section gets focus. The visuals in `src/motion/visuals/` work this way: use the `gsap` and `ScrollTrigger` given in `ctx`, stop any animation loop off screen and in a hidden tab, and keep the static drawing complete without JavaScript.

The OS "reduce motion" setting is deliberately ignored (`RESPECT_REDUCED_MOTION` in `src/motion/prefers.ts`). Without JavaScript all content is visible.

**JavaScript budget:** at most 60 KB gzip of initial JavaScript per page (`npm run budget`). Put new behaviour behind `import()`.

## Saldo

Source in `saldo/`; `npm run build:saldo` writes `public/saldo/`, which is not committed. Python runs in the page, and nothing in a statement leaves it.

| Folder                  | What it is                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `saldo/pipeline/saldo/` | Python: emails and PDFs in, accounts and movements out. No network, no storage                          |
| `saldo/app/`            | The page: `run.js` (the nine steps), `update.js` (the pop-up), `accounts.js`, `ledger.js`, `cloud.js`   |
| `saldo/vendor/`         | The two Python libraries, checked against `SHA256SUMS` on every build                                   |
| `saldo/tests/`          | Python tests run in the same Python the page uses, so none has to be installed. All people are invented |

**Only statements count, each read by its own template.** `institutions.js` lists the senders whose emails are opened and what can be read from each. Gmail is asked for nobody else. Each genuine PDF is opened in the page with the ID number and passwords in the vault (`passwords.py` tries their usual shapes). `templates.py` lists the formats Saldo knows: Santander's credit card, in pesos, and its checking accounts, in pesos and dollars (`santander.py`), BICE's checking account, credit card in pesos and investments (`bice.py`), Tenpo's account and credit card (`tenpo.py`), and Fintual's certificates (`fintual.py`). `reading.py` checks that what was read adds up; if not, its figures are left out and the pop-up says so. A statement without a template shows as "not supported yet" and is kept.

**Adding a template.** Write a function from lines to an account, add it to `templates.py` and to `reads` in `institutions.js`, and an invented example to `tests/python/layouts.py`. The next update reads what was kept, without Gmail. When something already read should be read again, raise `VERSION` in `run.py` and `app.js`. After changing layouts run `node saldo/tests/make-mailbox.mjs`. Real figures never enter the repository.

Rules that keep it safe: the Google token never enters the Python worker; the worker starts from a blob, because one loaded as a file from GitHub Pages escapes the page's security policy; nothing from an email reaches the page as HTML; no real figures in the repository.

**What you spent and saved.** `saldo/app/report.js` works out pay, own spend, savings and coverage from the pipeline's book and your decisions (`state.money`). It is plain JavaScript, so a correction shows at once. Its first test is the worked example of the finance guide. The category of a purchase comes from the words in its name; your word wins (`categories.js`). A shop that charges about the same, once a month, three months in a row goes to Recurring and subscriptions by itself, unless it is a habit such as groceries or fuel. That group and Maintenance are always listed in What you spent on. Paying a card or a credit line is never spending, whoever issued it: a purchase counts whole, in the month it was made. What was paid to a card whose statements are not here is shown apart (`blind`), because its purchases are missing.

**One update for Google, Drive first.** `run.js` goes through ten steps. It looks in Drive (`drive.js`), reads what is new there and what this device had kept, and then `plan.js` compares the statements in place with those the accounts you use should have by now. Gmail is asked only for what is missing: one search for each institution, from the first of each missing month to the 25th of the next, plus the last two months for what has just arrived. An email seen before is not downloaded again. What the update read and Drive does not hold is filed at the end, whatever was filed before. What you use is ticked in Accounts (`state.notUsed` keeps what is not). Drive needs the Google Drive API turned on in the Google Cloud project and two permissions: `drive.readonly`, and `drive.file`, which lets Saldo add files but not change or delete any it did not make. It opens only `Personal/payslips` and `Personal/statements`. Without Drive the update goes on with Gmail and this device. `tray.js` shows each statement found, while it happens.

**Statements nobody emails.** One added by hand or left in Drive is named by its content. When an account's newest statement came that way, the next is asked for in To do 35 days later (`bring` in `coverage`). If the bank starts emailing it, it is read from there with no change.

**What people send you is money in.** Every deposit counts as money that came in and every purchase counts whole, also when one pays for the other. Only money between your own accounts stays out, and a deposit you said was already yours. Answers about being paid back from an earlier Saldo stay in the vault and are not used.

**From the whole to one purchase.** This month is the only page about spending. Each of its figures opens `deep.js`, a sheet of layers: what you spent, a category, a shop, one purchase, and back. Every layer is a function of the current figures, so a correction shows at once in all of them, and its rows add up to the figure that opened it.

**What was saved and what it earned.** `savings.js` works it out month by month, from statements alone. Added to savings is what went into investments, plus how much the checking accounts grew, less how much card debt grew. Earned is the change in value that was not put in, and interest. BICE Inversiones tells it every month. Fintual (`fintual.py`) emails two certificates only when asked for: together they give all it has earned, and two of them a month apart give that month. What is not known is said to be so, and never shown as zero.

**Gmail is asked for attachments, not for `filename:pdf`.** That filter goes by the name of the file, and Tenpo sends its card's statement without an extension. What is not a PDF is left out on the device. A card that billed nothing in a period sends no statement: when the next one prints a previous bill of zero, that month is not missing.

**A pension stands apart.** `uno.py` reads AFP UNO's monthly statement, whose value is proved by the units held times their price, and the one of each four months, which prints all that moved. What went in and what it earned come only from the latter, because the monthly one leaves out part of what moves. It is not in "Your savings" nor in "What you have": contributions are taken before the salary arrives and the money is not available until retirement.

**In, spent, invested.** The Money page answers three questions for a month, quarter, half or year (`periods.js`). `flows.js` puts every peso in one place, whatever the page shows, and each level adds up to the one above. Pay belongs to the month of its payslip, also when it arrives after that month ends. What was saved is what came in less what was spent. Investing is never spending: `saving()` says how much of it came out of this period's savings and how much was money already there. Where the savings are is explained by the investments, the accounts, the cards and what falls between two months, and anything left is named. `insights.js` writes the sentences by fixed rules: only complete months are compared, and a cause is named only when it explains half of the change. `measure.js` draws amounts against amounts at one scale, `moneypage.js` and `accountpage.js` are the pages. The address holds the place, so a reload stays in it. Back and Escape go up one level, to the bigger picture of the same period; another period is not another place.

**Payslips.** `payslip.py` reads them from `Personal/payslips` and uses one only when earnings less deductions give what was paid. ESPP is taken before the pay reaches the bank: it counts as pay and as invested. Wellbeing inside the pay is shown on a line of its own.

**Receipts.** The last step of an update looks for what shops emailed about each purchase, by searching Gmail for its exact amount around its day (`receipts.js`). One reader serves every shop (`receipts.py`): it lists what was bought only when the names and amounts add up to the purchase, and otherwise shows just who wrote. Promotions, banks and senders that are not who they say are left out. A receipt never adds a movement or changes an amount. Each email goes with one purchase, and a purchase older than ten days is looked for once.

**Your own money moving is not spending.** A transfer is yours when its other side is in another account Saldo reads (`_mark_own` in `ledger.py`), when it carries your own name as your statements print it (`_mark_mine`), when BICE prints your ID number on both sides, or when you said so (`state.money.ownTo`).

**The flow.** Update, To do, This month. `flow.js` decides what Saldo needs from you, in the order that changes the figures most; `pages.js` draws both and `charts.js` the pictures. Something owed to you (`state.money.owed`) stays your spend until it arrives.

**Closed months only.** `coverage` in `report.js` closes a month once the statements of every account in use reach its last day. An account silent for 75 days is taken as no longer in use. Only closed months enter the figures. You can close one as it is, and Saldo then says what it lacks. When the book is worked out differently from the same facts, raise `MADE` in `run.py` and `app.js`.

**The door.** `saldo/app/door.js` makes the same check as `/visitors/`: the database confirms the owner before the app is downloaded. The site is static, so this hides the page; it does not stop someone from fetching its files by address. They hold no personal data: that is in the encrypted vault.

To go back to an earlier version, revert the commit. An older Saldo opens the same vault and ignores what it does not know.

## Checks

| Script                         | What it does                                                  |
| ------------------------------ | ------------------------------------------------------------- |
| `npm run check`                | Type check (`astro check`)                                    |
| `npm test`                     | Node, Vitest and Saldo (JavaScript and Python) unit tests     |
| `npm run lint`                 | ESLint                                                        |
| `npm run build`                | Static build into `dist/`                                     |
| `npm run budget`               | Fails if a page is over the JavaScript budget                 |
| `npm run test:e2e`             | Playwright and axe tests (build first; `PORT` picks the port) |
| `node scripts/smoke.mjs <url>` | Every main page and file answers with the right content       |
| `npm run preview:ci`           | Static server for `dist/`                                     |
| `npm run format`               | Prettier                                                      |

Run `check`, `test` and `lint` before every commit.

## Deploy and monitoring

`.github/workflows/deploy.yml` runs on pushes to main, pull requests, daily and on demand: dependency audit (critical blocks, high only warns), sync, type check, unit tests, build, budget and end-to-end tests (lint is run locally). From `main` it then deploys to GitHub Pages and smoke-tests `https://rarmas.cl`.

`.github/workflows/uptime.yml` runs every 6 hours: the smoke test against the live site and two requests to Supabase: a read of the counts table that must be refused, which proves the database answers and still protects it, and the auth health check. A failed run makes GitHub email the repository owner.

GitHub turns scheduled workflows off after 60 days without repository activity (and may run them late). If that happens, the daily rebuild and the uptime check stop until you re-enable them in the Actions tab. The published site keeps working.

## Rollback

Revert the merge commit and push; the workflow rebuilds and publishes the previous version:

```sh
git revert -m 1 <merge-commit>
git push
```

For a single ordinary commit, leave out `-m 1`. This does not undo database migrations.

## GitHub and LinkedIn sync

`npm run sync:github` fetches only allowlisted public repositories, with a timeout, and keeps the checked-in seed on failure.

`npm run sync:linkedin` reads the latest posts from LinkedIn's Posts API and saves only public display fields. It needs the repository secrets `LINKEDIN_ACCESS_TOKEN` and `LINKEDIN_PERSON_URN`, the variable `LINKEDIN_VERSION` (YYYYMM) and a LinkedIn app approved to read member posts. Without them the site uses `src/data/linkedin.json`; add a new post there (`id`, `canonicalUrl`, `publishedAt`, `text`, `draft: false`).

A post with `"draft": true` in `src/data/linkedin.json` is not shown, and with no post to show the whole section goes. It comes back with the next one.
