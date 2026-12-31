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
| `/agricultura/`                       | Private panel, also where sign-in returns                |
| `/life/`                              | Old Personal page; redirects into the Professional page  |

The Professional page reads in this order: opening, `#strategy`, `#agents` and `#robotics`, `#path`, `#projects`, LinkedIn, `#photos`, `#contact`. One landscape sits behind all of it and each section sets the light it is seen in. Former addresses such as `#work` or `#beyond` still land on the matching section.

- Pages are built ahead of time and hold only public content. Anything private is fetched after sign-in, never built into a page or committed here.
- All public text is in `src/content/content.json` and `content.es.json`, validated by `src/content/schema.ts`. Change both together. Owner-only screens are in English.
- Synced GitHub and LinkedIn data, identity and links live in `src/data/`.

## Sign-in and owner mode

There is one Google login for the whole site, through the `agricultura` Supabase project (URL and publishable key in `src/data/privado.json`; both are public by design). Signing in from any page sends Google back to `/agricultura/`, which returns you to the page you started from. That address has to stay in the project's allowed redirect URLs.

Ownership is decided by the database (`soy_dueno()`) on each load, never by what the browser has stored. Other accounts are refused by the database. Visitors who never sign in download no login code.

For the owner a slim bar appears with links to AI Designing, Card stats and agricultura, and a Sign out button. Owner mode also adds an Open link on private project cards and shows the projects that exist only in the database. The Card remembers that the device is yours, so sharing and the QR keep working without signal; statistics need a live session. "See it as a visitor" on the Card hides the tools and the bar for that page view, without signing out.

Signing out (from the bar, the account button or the agricultura panel) removes the tools and forgets, on this device, that it is yours, the last shared event and the last checklist project. A session the server refuses does the same. A refresh that fails for lack of signal or because of a rate limit removes nothing.

The checklist is on AI Designing, above the library: choose a project, mark each entry To do, Done or N/A, and add notes. "Only pending" filters the library to what is left.

## Database

Everything is in the same `agricultura` project. `supabase/migrations/` holds what this site added, in order:

| Object                            | Access                                                                    |
| --------------------------------- | ------------------------------------------------------------------------- |
| `sitio_proyectos`, `sitio_checks` | Projects and their checklists. Owner only (row-level security)            |
| `card_events`                     | Anonymous counts. Visitors can insert, never read; at most 120 per minute |
| `soy_dueno()`, `card_stats(days)` | Signed-in calls; `card_stats` refuses anyone but the owner                |

`soy_dueno()` and `private.es_dueno()` already existed in that project.

To check the permissions, run `supabase/tests/sitio.sql` in the Supabase SQL editor (or with `psql -f`). It acts as a visitor, a stranger and the owner, ends with `all assertions passed` and rolls everything back. Run it after any change to tables or policies. Automated tests never call the real database, login or analytics.

## Adding content

**A photo.** Put the file under `public/photos/` (resize it first; aim for well under 300 KB), then edit both content files:

- Gallery: in `gallery.photos[]`, set `src` (for example `"/photos/andes.jpg"`) on one of the six frames, with a real `alt` and `caption`. While `src` is `null`, the frame shows the drawing named by `drawing`, from `src/components/drawings/`.
- Project: in `projects.items[]`, set `photo` to `{ "src": "/photos/name.jpg", "alt": "..." }`. While it is `null`, the card shows its drawing.

The frames crop to fill, so keep the subject near the middle. No code change is needed.

**A public project.** Add an entry to `projects.items` in both content files: `id`, `name`, `summary`, `status`, `href` (public link or `null`), `ownerHref` (link only the owner gets, or `null`), `line` (`ski`, `tennis` or `hike`: the kind of effort it was) and `photo` (or `null`).

**A project that is not public yet.** While signed in, press Add project in the checklist on AI Designing and give it a name and, if it has one, a link (`https://…`, or a path on this site). It is stored only in the database; do not write its name in this repository. Its card on the Professional page is marked Private; a summary and status show only if set on its row in `sitio_proyectos`.

**CV.** To update it, replace `public/cv/Rodo-Armas-CV.pdf` with the new PDF, keeping the file name so existing links work. It is served exactly as supplied.

**Link previews.** After changing headlines or the card, run `npm run og`.

**Card links.** `rarmas.cl/card/?met=BCG` greets the reader with the event name.

## Motion and lazy visuals

`src/motion/` is a small registry. Markup opts in with `data-motion="name"`; options are `data-motion-*` attributes, passed as `ctx.options`. `registry.ts` looks each name up in `modules/index.ts` and calls the module with `(el, ctx)`; it may return a cleanup function. An unknown name or a thrown error shows the element in its final state.

Anything heavy is wrapped in `lazyVisual` (`src/motion/lazy.ts`), so its code is downloaded only when the section it is in comes near the screen or anything in that section gets focus. The visuals in `src/motion/visuals/` work this way: use the `gsap` and `ScrollTrigger` given in `ctx`, stop any animation loop off screen and in a hidden tab, and keep the static drawing complete without JavaScript.

The OS "reduce motion" setting is deliberately ignored (`RESPECT_REDUCED_MOTION` in `src/motion/prefers.ts`). Without JavaScript all content is visible.

**JavaScript budget:** at most 60 KB gzip of initial JavaScript per page (`npm run budget`). Put new behaviour behind `import()`.

## Checks

| Script                         | What it does                                                  |
| ------------------------------ | ------------------------------------------------------------- |
| `npm run check`                | Type check (`astro check`)                                    |
| `npm test`                     | Node and Vitest unit tests                                    |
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
