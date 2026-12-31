# rarmas.cl: two spaces, personal hints, owner mode

Date: 2026-12-30 · Branch: `two-spaces` · Status: approved in conversation

## Intent

In Rodo's words: "my space to show myself and about me to the world. Not necessarily my whole CV in the
page." The site has two spaces, **Professional** and **Card**. Professional shows the person behind the CV
through visual sections on his interests, and lists what he builds outside his 9-5. Signing in is optional;
when it is Rodo (`rodoarmas@gmail.com`), and only then, admin features appear.

## Goals

- Two spaces. The former Personal page folds into Professional; old links still land in the right place.
- Five interest chapters with visuals that resemble them: astronomy, photography, motorcycling, robotics,
  adventure (ski, tennis, hiking).
- "Out of my 9-5": the project list, with agricultura openable when Rodo is signed in.
- A new project, AI Designing: all 102 phrases Rodo listed, public to read; per-project checklists private.
- One sign-in for the whole site.
- Placeholders for future images.
- The CV Rodo supplied on 2026-12-30 is the source of truth for facts.

## Non-goals

- Visitor accounts, visitor emails, comments, payments.
- Rebuilding the agricultura panel or bot.
- Moving off GitHub Pages. New subdomains (they only matter once the site sends email or hosts an app).

## Anti-goals (failure even if it works)

- Private content or admin data present in the public HTML, JavaScript or repository.
- A page that reads as a pasted CV.
- Visuals that look like stock icons, or that make the page slow on a phone.

## Constraints

- Static Astro on GitHub Pages; the repository `armas01/rarmas` is public.
- At most 60 KB gzip of initial JavaScript per page (today: `/` 57.8, `/card/` 59.9). New behaviour loads on demand.
- No UI framework. gsap, lenis and plain TypeScript, following `src/motion/`.
- English and Spanish complete for every public string. Admin-only UI is English only (as Card stats is today).
- Existing look stays: tokens in `src/styles/tokens.css`, Manrope, dark base with the blue-violet accent.
- `RESPECT_REDUCED_MOTION` stays `false` (Rodo's earlier decision).

## Facts (from the CV)

- Role: **Strategy & Planning Analyst**, Uber Eats, July 2026 to present; intern Sep 2025 to Jun 2026.
- **Summa Cum Laude, top 1%**, Industrial Engineering with Diploma in Information Technologies, PUC, 2021 to 2026.
  Replaces "13 of 931" and "top 1.4%".
- Robotics with Distinction (2024). Academic Certificate in Fundamental Astronomy (2024).
- National #1 score, PTU 2021. Lead TA, Manufacturing Processes, Jul 2024 to Dec 2025; TA Mar 2022 to Jul 2025.
- Finalist, BCG Case Competition and Banco Itaú Trading Challenge. Platanus Hack: AI finance assistant in 36 hours.
- Big Sur Lodge, California, Dec 2024 to Mar 2025. Drummer in a rock band.
- Never on the pages: Uber dollar figures, the phone number. The downloadable CV is the PDF Rodo supplied, unchanged
  (his decision, 2026-12-30).
- The LinkedIn post quoted on the page keeps its original wording ("Coordinator"): it is a quotation.

## The Professional page

Order: Hero, Stats, About, Work, AI agents, Path, **Beyond the CV**, **Out of my 9-5**, LinkedIn, Contact.
"How I work" and "The toolkit" are removed; they read as CV filler.

- **Hero** keeps its copy and orbs and gains a star field that drifts with the pointer.
- **Beyond the CV** (`#beyond`): intro, then five chapters. Each has one interactive visual, a title, one or two
  sentences, and a strip of image slots.

| id | Visual | Interaction |
| --- | --- | --- |
| `astronomy` | Southern Cross, Orion and Scorpius, each with its true shape and the way up it has from Santiago (Orion upside down, the Cross upright); arranged together for the composition | Hover, tap or focus a constellation: its lines draw and its name appears |
| `photography` | A layered Andes scene, out of focus, seen through a lens ring with aperture blades | The lens follows the pointer; inside it the scene is sharp. A slider changes the aperture |
| `motorcycling` | A winding mountain road with a motorcycle | Scrolling draws the road; the bike rides along it, leaning into curves |
| `robotics` | A two-joint arm on a workbench | The gripper follows the pointer (inverse kinematics); a tap closes it |
| `adventure` | One continuous line: ski track, tennis ball arc, hiking trail to a summit | Three buttons pick the segment; it draws with its own rhythm |

  Drawing style: line art at one stroke weight, one ambient hue per chapter, no emoji, no icon-set art.
  Without JavaScript each visual shows its finished static state. Touch works wherever hover does.
- **Image slots**: `src: null` renders a labelled frame ("Photo coming soon"); setting a path fills it. No code change.
- **Out of my 9-5** (`#projects`): cards for agricultura, AI Designing, Lucas and Macropad. Each has a name, one
  sentence, a status, an image slot and a link when public. agricultura says "Private" to visitors and becomes
  "Open" for Rodo. Projects that are not public yet live only in the database, and only Rodo sees them; their names never enter this
  repository.

## Sign-in and owner mode

- One Google login, the one agricultura already uses (Supabase project `agricultura`). The database already refuses
  every account except Rodo's.
- A discreet account button in the navbar of both spaces. Visitors who never sign in download no login code.
- After signing in, Rodo returns to the page he started from.
- Ownership is decided by the database on each load, never by the email stored in the browser.
- Owner mode adds a slim bar: AI Designing checklists, Card stats, agricultura, sign out.
- Card: owner tools unlock by signing in; the `?admin=` and `?me` links go away. The device remembers that it is
  Rodo's so that sharing and the QR still work offline at an event. Statistics always need the live session.
  A bad signal or a server fault never removes the tools; signing out does.

## AI Designing

- `/ai-designing/` and `/es/ai-designing/`, linked from "Out of my 9-5" (not a third space in the switch).
- 102 entries: Principles and motion 36, Safety 6, Hack validation 14, Domains 6, Must-do 40. Each has a title and
  one or two sentences that say what it is and when to use it.
- Search, and a filter by group. The 16 motion entries have a small live demo.
- For Rodo: choose a project, mark each checklist entry To do, Done or Not applicable, add a note, see progress.
  Rodo can add a project. "rarmas.cl" is first, with its statuses filled in from what this work verified.

## Data

Everything lives in the `agricultura` Supabase project, which has the login. The `rarmas-stats` project is paused;
its counts are copied across, topped up right after launch, and then nothing depends on it.

- `sitio_proyectos`, `sitio_checks`: readable and writable only by Rodo (row-level security via `private.es_dueno()`).
- `card_events`: visitors can insert anonymous counts, never read; limited to 120 inserts per minute.
- `soy_dueno()`, `card_stats(days)`: signed-in calls; the second refuses anyone but Rodo.

## Applying the checklist to this site

Applies: CI, unit, smoke, regression and end-to-end tests, sitemap, robots, structured data, alerting and uptime
(a scheduled check that emails on failure), dependency audit, rate limit on inserts, secrets out of the repository,
404, empty and loading states, accessibility, privacy page, preview images, image optimisation, slow-network and
multi-device tests, rollback notes, README.
Not applicable now: payments, visitor accounts, password reset, email verification, email sending domains, cookie
consent (no cookies are set for visitors), and model-API items (the site calls no model).
Rodo's to do: SPF/DKIM/DMARC when he sends mail from the domain, Google Search Console, spend caps on Supabase and Anthropic.

## Approaches

1. **Extend the current static site, owner data from Supabase after verification (chosen).** Free, fast, keeps
   what works. Trade-off: nothing private may be built into a page.
2. Move to a server-rendered host. Private pages could be rendered on the server, but it means new hosting, cost and
   a migration for one admin user.
3. Separate admin app on `app.rarmas.cl`. Cleaner isolation, but a second site to maintain, and the owner features
   Rodo asked for appear inside the pages themselves.

## Left to the builder

Exact drawing of each visual within the style above, Spanish wording, microcopy, component internals.
