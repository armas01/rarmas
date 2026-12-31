# Two Spaces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn rarmas.cl into two spaces (Professional, Card) with interactive interest chapters, a projects section, the AI Designing library, and owner features that appear only for Rodo.

**Architecture:** Static Astro pages carry only public content. Heavy visuals and owner code are dynamic imports. Owner data and the ownership decision live in the `agricultura` Supabase project behind row-level security.

**Tech Stack:** Astro 7, TypeScript, gsap, lenis, zod, @supabase/supabase-js, vitest (happy-dom), Playwright, axe.

**Spec:** `docs/superpowers/specs/2026-12-30-two-spaces-design.md`

## Global Constraints

- Initial JavaScript per page at most 60 KB gzip (`npm run budget`). New behaviour goes behind `import()`.
- Public strings live in both `src/content/content.json` and `content.es.json`. Admin-only UI is English only.
- Role is exactly `Strategy & Planning Analyst`. Never write "Coordinator" except in `src/data/linkedin.json` and the Spanish/English name of the teaching role.
- Never publish Uber dollar figures or the phone number.
- No private data, project notes or names of unannounced projects in the repository (docs and tests included) or built files.
- User-supplied or database text is rendered with `textContent`, never `innerHTML`.
- Tokens from `src/styles/tokens.css`; spacing on its 4/8 px scale; touch targets at least 44 px.
- `RESPECT_REDUCED_MOTION` stays `false`. All content visible without JavaScript.
- Pin exact dependency versions. Commit by path; never push; never touch `main` or `redesign`.
- Before every commit: `npm run check && npm test && npm run lint`.

## Review Focus

1. Someone edits their browser storage to claim Rodo's email: no admin UI, no data (Task 2, Task 3).
2. Rodo is at an event with no signal: the Card still opens with sharing and QR (Task 9).
3. Someone follows an old `/life/#photography` link: they land on the photography chapter (Task 1).
4. A phone with touch only, 320 px wide: every visual responds and nothing overflows (Tasks 4 to 6, Task 11).
5. A note or project name containing HTML is shown as text (Task 8).

## Execution order

Task 1, then 2 and 3 together. After those merge, **Tasks 4 to 10 run in parallel**, one Sonnet subagent per git worktree
(`git worktree add ../rarmas-wt/<task> -b two-spaces-<task> two-spaces`, then `npm ci`; e2e port `PORT=43xx`).
Each is reviewed, then merged. Task 11 is last. File ownership below is exclusive, so merges do not collide.

---

### Task 1: Foundation: structure, facts, content model

**Files:**
- Modify: `src/content/{schema.ts,content.json,content.es.json}`, `src/data/site.json`, `src/views/ProPage.astro`, `src/views/CardPage.astro` (nav links only), `src/components/layout/Navbar.astro`, `src/layouts/BaseLayout.astro`, `src/motion/modules/index.ts`, `src/pages/{life,es/life}.astro`, `astro.config.mjs`, `playwright.config.ts`, `package.json`, `package-lock.json`, `tests/unit/content.test.ts`, `tests/e2e/site.spec.ts`
- Create: `src/motion/lazy.ts`, `src/motion/card.ts`, `src/components/sections/Beyond.astro`, `src/components/ui/PhotoSlot.astro`, stubs `src/components/chapters/{Astronomy,Photography,Motorcycling,Robotics,Adventure}.astro`, `src/motion/visuals/{night-sky,constellations,lens,road,arm,trail}.ts`, `src/components/sections/Projects.astro`, `tests/unit/lazy.test.ts`
- Delete: `src/views/LifePage.astro`, `src/components/sections/{Life,Gallery,Bento,Skills}.astro`, `src/components/ui/Marquee.astro`, `src/motion/modules/{marquee,pin-story}.ts` and their tests (confirm unused with grep first)

**Interfaces, produces:**
- `lazyVisual(load: () => Promise<{ default: MotionModule }>): MotionModule`: when the element is within 300 px of the viewport, loads and runs the module; its cleanup works before or after loading; a failed load leaves the static state.
- Registry names: `night-sky`, `constellations`, `lens`, `road`, `arm`, `trail`. Each visual file default-exports a `MotionModule`.
- `PhotoSlot` props: `{ src: string | null; alt: string; caption?: string; ratio?: string }`.
- Chapter props: `{ chapter: Content['beyond']['chapters'][number] }`.
- Content types:

```ts
const Slot = z.object({ src: Text.nullable(), alt: Text, caption: z.string() });
const ChapterId = z.enum(['astronomy', 'photography', 'motorcycling', 'robotics', 'adventure']);
beyond: z.object({
  eyebrow: Text, title: Text, body: Text,
  chapters: z.array(z.object({
    id: ChapterId, eyebrow: Text, title: Text, body: Text, hint: Text, // hint: how to interact
    labels: z.record(z.string(), Text),                                 // visual-specific strings
    cta: Link.nullable(), photos: z.array(Slot).min(2),
  })).length(5),
}),
projects: z.object({
  eyebrow: Text, title: Text, body: Text,
  labels: z.object({ private: Text, open: Text, visit: Text }),
  items: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/), name: Text, summary: Text, status: Text,
    href: Text.nullable(), ownerHref: Text.nullable(), image: Slot,
  })).min(4),
}),
```

  `nav.views` becomes length 2; `lifeLinks`, `lifeHero`, `lifeMeta`, `life`, `galleries`, `bento`, `skills` are removed.
  `nav.links`: Work `#work`, AI agents `#agents`, Path `#timeline`, Beyond `#beyond`, Projects `#projects`.
  Navbar `view` becomes `'pro' | 'card' | 'sub'`; `sub` (AI Designing, privacy) shows no active view and links to `/#work` (`/es/#work`) and so on.
  `BaseLayout` gains `motion?: 'full' | 'card'`. `card` loads `src/motion/card.ts`: only the modules the Card uses, without SplitText or lenis.
  Content also gains `privacy` (`title`, `intro`, `sections: { title, body }[]`) and `ui.privacy`, both written here in both languages, as is all chapter and project copy. Robotics mentions the bench-press spotter and the distinction.
  `ui` gains `account` ("Sign in" / "Entrar"). `labels` keys: astronomy `crux, orion, scorpius`; photography `aperture`; adventure `ski, tennis, hike`.

- [ ] **Step 1: Write failing tests**

```ts
// content.test.ts, for both locales
expect(c.nav.views.map((v) => v.href)).toEqual(locale === 'es' ? ['/es/', '/es/card/'] : ['/', '/card/']);
expect(c.card.role).toBe('Strategy & Planning Analyst');
expect(c.beyond.chapters.map((x) => x.id)).toEqual(['astronomy', 'photography', 'motorcycling', 'robotics', 'adventure']);
expect(c.projects.items.map((p) => p.id)).toEqual(['agricultura', 'ai-designing', 'lucas', 'macropad']);
expect(c.projects.items[0]).toMatchObject({ href: null, ownerHref: '/agricultura/' });
expect(JSON.stringify(c)).not.toMatch(/931|1[.,]4 ?%|\$ ?\d|\+56/);
// lazy.test.ts: 'loads only when near', 'cleanup before load prevents init', 'failed load marks the element done'
```

  e2e: replace the `/life/` cases with `/life/ → /#beyond`, `/life/#photography → /#photography`, `/life/#making → /#robotics`, `/life/#sport → /#adventure`, and the same for `/es/life/`. Update the nav-section lists, the view-switch test and the Spanish hreflang test.
- [ ] **Step 2: Run `npx vitest run tests/unit/content.test.ts tests/unit/lazy.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Stats: `1` "National #1 score, university admission test"; `1` + `%` "Top of my engineering class, summa cum laude"; `36h`; `4` years. Path entries follow the spec's Facts; the Uber entry says "Analyst since July 2026, after joining as an intern in 2025." About is first person and warm, mentions building with AI agents and what the reader will find in Beyond. `/life/` pages are `noindex`, with a canonical, a meta refresh and an inline script that maps the hash. The navbar gets `<button data-account aria-label={content.ui.account}>` (wired in Task 2) in the bar on desktop and Card, and inside the menu on phones. `playwright.config.ts` takes its port from `PORT`, default 4321.
- [ ] **Step 4: Run `npm audit fix`,** then raise direct dependencies that still have high or critical advisories to the lowest fixed version. Run `npm audit --omit=dev --audit-level=high`. Expected: exit 0. If a fix needs a major version, stop and report it.
- [ ] **Step 5: Run `npm run check && npm test && npm run lint && npm run build && npm run budget && npm run test:e2e`.** Expected: all pass, `/` under 58 KB and `/card/` under 56 KB.
- [ ] **Step 6: Commit** `Two spaces: fold Personal into Professional, CV facts, content model`

### Task 2: Sign-in and owner mode

**Files:**
- Create: `src/scripts/owner/{session,client,boot,mode}.ts`, `src/styles/owner.css`, `tests/unit/owner.test.ts`, `tests/e2e/owner.spec.ts`, `tests/e2e/helpers/owner.ts`
- Modify: `src/layouts/BaseLayout.astro` (boot call), `src/scripts/agricultura.ts`, `tests/e2e/agricultura.spec.ts`

**Interfaces:**
- Consumes: `[data-account]`; `src/data/privado.json` `{ url, key }`; database function `soy_dueno(): boolean` (mocked here).
- Produces:

```ts
// session.ts, small, no supabase import
export const AUTH_KEY = 'sb-jkdtfvknsfnteyyvksts-auth-token';
export const RETURN_KEY = 'owner:return';
export function hasStoredSession(win: Window): boolean;
export function safeReturnPath(raw: string | null): string | null;
export function onOwner(cb: (sb: SupabaseClient) => void): void; // also fires if already announced
export type Verdict = 'owner' | 'denied' | 'offline';
export function onVerdict(cb: (v: Verdict) => void): void;       // also fires if already known
export function announce(v: Verdict, sb?: SupabaseClient): void;
// client.ts, loaded on demand
export function getClient(): SupabaseClient;                     // singleton, flowType 'pkce'
export function verifyOwner(sb: SupabaseClient): Promise<Verdict>; // rpc('soy_dueno')
export function signIn(win: Window): Promise<void>;
export function signOut(win: Window): Promise<void>;
// boot.ts
export function bootOwner(doc: Document, win: Window): void;
// mode.ts, loaded on demand
export function startOwnerMode(doc: Document, win: Window): Promise<Verdict>;
// e2e helper: seeds AUTH_KEY with an unexpired fake session and mocks soy_dueno
export function asOwner(page: Page, opts?: { verdict?: boolean }): Promise<void>;
```

- [ ] **Step 1: Write failing tests**

```ts
expect(safeReturnPath('/es/#projects')).toBe('/es/#projects');
for (const bad of ['//evil.cl', 'https://evil.cl', '/\\evil.cl', 'javascript:alert(1)', '', null])
  expect(safeReturnPath(bad)).toBeNull();
```

  e2e: "visitor never requests the login code" (no request for the client chunk on `/` and `/card/`); "owner sees the bar" (`[data-owner-bar]` with AI Designing, Card stats, agricultura, Sign out); "a forged session gets nothing" (`verdict: false`: no bar, `html[data-is-owner]` absent, stored session cleared); "returns to the page where sign-in started"; "a 500 or a timeout keeps `card:owner`"; "Sign out clears the session and `card:owner`"; axe clean with the bar shown.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `signIn` stores `location.pathname + hash` in `sessionStorage[RETURN_KEY]` and uses `redirectTo: origin + '/agricultura/'`, the address already allowed for this login. `agricultura.ts` verifies the owner after sign-in and, if a safe return path is stored, consumes it and goes there; otherwise it opens the panel as today. `verifyOwner` returns `denied` only when `soy_dueno` answers false for a live session or the session is rejected as invalid; that signs out and clears `card:owner`. Network failures, timeouts, 5xx and a failed import are `offline`, which keeps the flag. On `owner`: set `html[data-is-owner]` (not `data-owner`, which `card.ts` uses to hide elements), write `card:owner`, mount the bar. Always call `announce`. Explicit sign-out clears `card:owner`. When signed in, the account button's label becomes "Sign out". Card stats links to `/card/#stats`.
- [ ] **Step 4: Run `npm test && npm run build && npm run budget && npx playwright test owner agricultura`.** Expected: pass, `/card/` at most 60 KB. If it is over, move code from `card.ts` behind an import rather than raising the limit.
- [ ] **Step 5: Commit** `One sign-in for the whole site, owner mode verified by the database`

### Task 3: Database (run by the lead, not a subagent)

**Files:** Create `supabase/migrations/20261230000000_sitio.sql`, `supabase/tests/sitio.sql`

**Interfaces, produces:** `soy_dueno() → boolean`; `card_stats(days int) → jsonb` with the `Stats` shape in `src/scripts/card-owner.ts`; tables:

```sql
sitio_proyectos(id text pk check (id ~ '^[a-z0-9-]{1,40}$'), nombre text not null check (length(nombre) between 1 and 80),
  url text check (length(url) <= 300 and url ~ '^(https://[^[:space:]]+|/[a-z0-9/_-]*)$' and url !~ '^//'),
  resumen text not null default '' check (length(resumen) <= 200), estado text not null default '' check (length(estado) <= 40), creado timestamptz default now())
sitio_checks(proyecto text references sitio_proyectos on delete cascade, item text check (item ~ '^[a-z0-9-]{1,60}$'),
  estado text not null check (estado in ('todo','done','na')), nota text not null default '' check (length(nota) <= 500),
  actualizado timestamptz default now(), primary key (proyecto, item))
card_events(id bigint identity pk, kind text not null check (kind in ('view','save','share','copy','whatsapp')),
  page text check (page in ('card','pro','life')), event text check (length(event) <= 40),
  source text check (source in ('qr','link','direct')), lang text check (length(lang) <= 5), at timestamptz not null default now())
```

- [ ] **Step 1: Restore `rarmas-stats`,** read its `card_stats` definition and `card_events` rows. If it cannot be restored, report that and start counts from zero.
- [ ] **Step 2: Write the SQL test,** wrapped in `begin … rollback`: as `anon`, selecting from any of the three tables fails, inserting one valid `card_events` row succeeds, inserting `kind='x'`, a null kind or an explicit `at` fails, the 121st insert within a minute fails, and calling `soy_dueno` fails; as `authenticated` with another email, `soy_dueno()` is false, `sitio_*` show no rows and `card_stats(30)` raises `42501`; as `authenticated` with the owner's email and the google provider, all work.
- [ ] **Step 3: Write and apply the migration.** RLS on all three tables, after `revoke all … from anon, authenticated` (Supabase grants everything by default); then `authenticated` gets select, insert, update and delete on `sitio_*`; `sitio_*` policies `to authenticated using ((select private.es_dueno())) with check (…)`; `anon` and `authenticated` get only `insert (kind, page, event, source, lang)` on `card_events`; the limit is a `security definer` trigger with an index on `at`; `card_stats` is `security definer` and raises `42501` first unless `private.es_dueno()`; functions set `search_path = ''`, revoke execute from `public, anon` and grant it to `authenticated`.
- [ ] **Step 4: Run the SQL test, then the security advisors.** Expected: all assertions pass, no new advisor findings.
- [ ] **Step 5: Copy the old counts across** and compare totals by `kind` in both projects. Expected: equal. Insert projects `rarmas`, `agricultura`, `ai-designing` and the unannounced one directly in the database, never in a file.
- [ ] **Step 6: Commit** `Owner tables, anonymous counts and stats in one database`

### Task 4: Night sky and Astronomy [parallel]

**Files:** `src/motion/visuals/{night-sky,constellations}.ts`, `src/components/chapters/Astronomy.astro`, `src/components/sections/Hero.astro`, `src/data/stars.ts`, `tests/unit/stars.test.ts`, `tests/e2e/astronomy.spec.ts`

**Interfaces, produces:** `project(star: { ra: number; dec: number }, centre: { ra: number; dec: number }, up: 'north' | 'south'): { x: number; y: number }`, gnomonic, `ra` in hours, `dec` in degrees, `y` down. East is left when north is up and right when south is up. Each constellation uses its own centre and is then placed for the composition: Crux north up (seen facing south), Orion and Scorpius south up (seen facing north).

Star data (name, RA h, Dec °):
- Crux: Acrux 12.443 −63.10, Mimosa 12.795 −59.69, Gacrux 12.519 −57.11, Imai 12.252 −58.75, Ginan 12.356 −60.40. Lines: Acrux–Gacrux, Mimosa–Imai.
- Orion: Betelgeuse 5.919 7.41, Rigel 5.242 −8.20, Bellatrix 5.419 6.35, Mintaka 5.533 −0.30, Alnilam 5.604 −1.20, Alnitak 5.679 −1.94, Saiph 5.796 −9.67. Lines: Betelgeuse–Bellatrix–Mintaka–Rigel–Saiph–Alnitak–Betelgeuse, Mintaka–Alnilam–Alnitak.
- Scorpius: Graffias 16.091 −19.81, Dschubba 16.006 −22.62, Fang 15.981 −26.11, Alniyat 16.353 −25.59, Antares 16.490 −26.43, Paikauhale 16.598 −28.22, Larawag 16.836 −34.29, Xamidimura 16.864 −38.05, Zeta 16.910 −42.36, Eta 17.203 −43.24, Sargas 17.622 −43.00, Iota 17.793 −40.13, Kappa 17.708 −39.03, Shaula 17.560 −37.10. Lines: Graffias–Dschubba–Fang; Dschubba–Alniyat, then the rest in order.

- [ ] **Step 1: Failing tests:** Rigel projects above Betelgeuse on screen (smaller `y`); Gacrux above Acrux; Betelgeuse to the right of Bellatrix; the three belt stars are collinear within 2% of their span. e2e: focusing the "Orion" button draws its lines and shows its label; tapping does the same at 390 px; the hero keeps its heading and buttons clickable.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Constellations are SVG groups inside real `<button>`s. The night sky is one canvas, at most 220 stars and 2x pixel ratio, paused off screen and when the tab is hidden, and `aria-hidden`.
- [ ] **Step 4: Run unit, build, budget and this spec file.** Expected: pass. Commit `Night sky and astronomy chapter`

### Task 5: Photography and Motorcycling [parallel]

**Files:** `src/motion/visuals/{lens,road}.ts`, `src/components/chapters/{Photography,Motorcycling}.astro`, `tests/unit/{lens,road}.test.ts`, `tests/e2e/lens-road.spec.ts`

**Interfaces, produces:** `apertureToView(f: number): { radius: number; blur: number }` for f/1.8 to f/16 (wider aperture: more blur outside and a smaller sharp area); `bikePose(path: SVGPathElement, t: number): { x: number; y: number; angle: number; lean: number }`, lean clamped to ±35°.

- [ ] **Step 1: Failing tests:** `apertureToView(1.8).blur > apertureToView(16).blur` and the reverse for radius; lean has opposite signs in left and right curves and stays in range. e2e: moving the pointer moves the lens; the aperture slider works with arrow keys and announces "f/2.8"; scrolling through the chapter moves the bike from start to end and back.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The scene is drawn twice, blurred and sharp, the sharp one clipped to the lens circle; animate the clip, not the blur. The road uses `stroke-dashoffset` driven by ScrollTrigger scrub without pinning.
- [ ] **Step 4: Run unit, build, budget and this spec file.** Expected: pass. Commit `Photography and motorcycling chapters`

### Task 6: Robotics and Adventure [parallel]

**Files:** `src/motion/visuals/{arm,trail}.ts`, `src/components/chapters/{Robotics,Adventure}.astro`, `tests/unit/arm.test.ts`, `tests/e2e/arm-trail.spec.ts`

**Interfaces, produces:** `solveArm(target: { x: number; y: number }, l1: number, l2: number): { shoulder: number; elbow: number; reached: boolean }`, base at the origin, radians, elbow up, unreachable targets clamped to the nearest reachable point.

- [ ] **Step 1: Failing tests:** for 20 reachable targets, forward kinematics of the result lands within 0.01 of the target; a target beyond `l1 + l2` returns `reached: false` and full extension; a target at the origin returns finite numbers. e2e: the gripper follows the pointer; Enter or a tap toggles it; each Adventure button sets `aria-pressed` and draws its own segment.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** With no pointer nearby the arm idles through a slow pick-and-place.
- [ ] **Step 4: Run unit, build, budget and this spec file.** Expected: pass. Commit `Robotics and adventure chapters`

### Task 7: Out of my 9-5 [parallel]

**Files:** `src/components/sections/Projects.astro`, `src/scripts/projects-owner.ts`, `tests/e2e/projects.spec.ts`

**Interfaces:** Consumes `onOwner`, `asOwner`, `content.projects`, `sitio_proyectos(id, nombre, url, resumen, estado)`, `safeReturnPath` rules for paths.

- [ ] **Step 1: Failing e2e tests:** a visitor sees agricultura marked "Private" with no link and makes no request to `sitio_proyectos`; the owner sees "Open" linking to `/agricultura/` and an extra card (name, summary, status, image slot, link) for each database project missing from the public list, except `rarmas`; a project named `<img src=x onerror=alert(1)>` renders as text; a database error leaves the public cards untouched and shows "Couldn't load private projects".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The owner script loads on demand from `onOwner`. Only `https://` or same-site paths become links.
- [ ] **Step 4: Run unit, build, budget and this spec file.** Expected: pass. Commit `Out of my 9-5 projects`

### Task 8: AI Designing [parallel]

**Files:** `src/content/ai-designing.json`, `src/content/ai-designing.ts`, `src/views/AiDesigningPage.astro`, `src/pages/{ai-designing,es/ai-designing}.astro`, `src/scripts/ai-designing/{library,checklist}.ts`, `src/scripts/ai-designing/demos/*.ts`, `tests/unit/ai-designing.test.ts`, `tests/e2e/ai-designing.spec.ts`

**Interfaces:**
- Produces: `items: { id: string; group: 'principles' | 'safety' | 'hacks' | 'domains' | 'must'; title: { en: string; es: string }; body: { en: string; es: string }; demo?: string }[]`; `filterItems(items, query: string, group: string | null, locale): Item[]`, ignoring case and accents; `progress(items, checks): { done: number; total: number }`, excluding `na`; each demo exports `mount(el: HTMLElement): () => void`.
- Consumes: `onOwner`, `asOwner`, `sitio_proyectos`, `sitio_checks`.

Entries, in this order (Rodo's wording, spelling corrected):
- **principles (36):** Visual hierarchy; 8-point grid; Type scale; Full-bleed hero; Layered glass; Ambient light; Postel's law; Recognition over recall; The labor illusion; Inline validation; Progressive disclosure; Skeleton screens; Optimistic UI; The 0.1 second rule; The defaults effect; Uncertain waits; *Dark mode wipe; Number odometer; Text decode; Drag lift; Avatar fan-out; Toast stack; Swipe actions; Checkmark draw; Carousel depth; Delete collapse; Pulse to confirm; Expand the same element; Crossfade icons with a blur; Rubber band past the edge; Reveal with masks; Stage the focus;* Frequency of use; Fitts's law; Hick's law; Doherty threshold. (The 16 in italics have demos.)
- **safety (6):** Google Fonts: host the files yourself; Analytics: don't record typing; Signup forms: ask age; Profile pictures: check copyright; Stripe checkouts: say when a subscription renews; Launch emails: add unsubscribe and address.
- **hacks (14):** /admin commands; Change the id in the URL; API key in the browser; Edit the price of something; Order -1 items; Fake a payment; Redeem 100 times; Become admin at signup; Guess the login; Prompt-inject the AI; Script in your username; Upload a non-photo; .env in git; Query your database.
- **domains (6):** Main domain (rarmas.cl); Subdomain (app.rarmas.cl); Sign-up and billing mail domain (mail.rarmas.cl); Marketing mail domain (news.rarmas.cl); SPF, DKIM and DMARC; Tell Google to index your site.
- **must (40):** CI/CD; Unit tests; Smoke tests; Regression tests; SEO and AEO (sitemap, robots.txt, structured data); Alerting; Performance monitoring; Analytics; Auth on every endpoint; Dependency audit; Test on multiple devices; Test on slow networks; Spend caps and billing alerts; Back up the database; Test a restore; Rollback plan for bad deploys; Keep secrets out of the repo; Rotate leaked keys; Rate limiting; Error tracking; Logging; Uptime monitoring; Staging environment; Custom domain and SSL; Email auth (SPF/DKIM/DMARC); Real 404, 500, empty and loading states; Evals; Test for prompt injection; Fallback for when the model API is down; Token limits and context overflow; Accessibility; Privacy policy and terms; Cookie consent; Let users delete their account and data; Password reset works; Email verification works; OG images and a favicon; Optimize images; Caching; A proficient README.

- [ ] **Step 1: Failing tests:** 102 items; groups `36/6/14/6/40`; unique ids matching `^[a-z0-9-]{1,60}$`; both languages non-empty with bodies of at most 240 characters; exactly 16 demos, each with a file; `filterItems(items, 'ilusion', null, 'es')` finds the labor illusion; `progress` ignores `na`. e2e: search and group filter update the count and the URL (`?q=&g=`); no results shows an empty state with a "Clear" button; every demo runs from the keyboard; all 102 titles are present without JavaScript; visitors see no checklist UI; the owner marks an item Done and sees it at once; if saving fails the mark reverts and says so; a note containing HTML shows as text; the owner adds a project.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The page demonstrates its own principles: skeleton while checks load, optimistic saves, a status toast. Demos load when they are near the screen. Checklists cover every group except `principles`.
- [ ] **Step 4: Run unit, build, budget and this spec file, plus axe on both languages.** Expected: pass. Commit `AI Designing: library, demos and private checklists`

### Task 9: Card owner tools and statistics [parallel]

**Files:** `src/scripts/{card,card-owner,card-shared,track}.ts`, `src/views/CardPage.astro`, `src/data/site.json` (`analytics` only), `public/card/sw.js`, `public/es/card/sw.js`, `tests/unit/card.test.ts`, `tests/e2e/card.spec.ts` (move the card tests out of `site.spec.ts`)

**Interfaces:** Consumes `onOwner`, `onVerdict`, `asOwner`, `rpc('card_stats', { days })`. `fetchStats(sb: SupabaseClient, days: number): Promise<Stats>`. `site.analytics` points at the `agricultura` project.

- [ ] **Step 1: Failing tests:** `?me` and `?admin=x` unlock nothing and are removed from the URL; a signed-in owner sees sharing, QR and stats; with the `card:owner` flag set and the network off, sharing and QR still work and stats say "You're offline"; "See it as a visitor" hides the tools until the next visit without signing out; an old `card:adminKey` is deleted from storage; the page has two "more" links, Professional and CV.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Raise the service worker cache to `card-v6`. Add `id="stats"` to the stats panel. Keep all existing share-sheet tests passing.
- [ ] **Step 4: Run unit, build, budget and this spec file.** Expected: pass, `/card/` at most 60 KB. Commit `Card owner tools unlock with sign-in`

### Task 10: CV, previews, privacy, monitoring, docs [parallel]

**Files:** `scripts/cv/cv.json`, `public/cv/Rodo-Armas-CV.pdf`, `scripts/og.mjs`, `public/og/*`, `src/views/PrivacyPage.astro`, `src/pages/{privacy,es/privacy}.astro`, `src/components/layout/Footer.astro`, `.github/workflows/{deploy,uptime}.yml`, `scripts/smoke.mjs`, `README.md`, `CONTENT_TODO.md`, `tests/e2e/privacy.spec.ts`

- [ ] **Step 1: Failing tests:** the privacy page exists in both languages and is linked from the footer; `node scripts/smoke.mjs http://127.0.0.1:$PORT` exits 0 on the built site and 1 when a page is missing.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** CV data follows the spec's Facts, without dollar figures or phone, regenerated with `npm run cv`; preview images with `npm run og`, dropping `life*` and adding `ai-designing*` with the titles written in `og.mjs`. Privacy text comes from the content files Task 1 wrote. The privacy page says in plain words what is counted (page, event name in the link, source, browser language), that no cookies, IP addresses or names are stored, and how to opt out. `uptime.yml` runs every 6 hours: `smoke.mjs` against `https://rarmas.cl` plus a health request to the database; a failure makes GitHub email Rodo. `deploy.yml` adds `npm audit --omit=dev --audit-level=high` and a smoke run after deploying. The README covers architecture, sign-in, database, adding photos and projects, and rollback (revert the merge commit and push).
- [ ] **Step 4: Open the generated PDF and images and look at them.** Run unit, build and this spec file. Expected: pass. Commit `CV, previews, privacy page, uptime checks, README`

### Task 11: Integration and final review (lead)

- [ ] **Step 1: Merge Tasks 4 to 10** one at a time, running `npm run check && npm test` after each.
- [ ] **Step 2: Add `tests/e2e/matrix.spec.ts`:** for `/`, `/es/`, `/card/`, `/ai-designing/`, `/privacy/`: no horizontal overflow at 320, 390, 768 and 1440 px; axe reports nothing serious; no console errors; all main content is visible at a throttled 400 kbit/s.
- [ ] **Step 3: Search the build** for `Coordinator`, `931`, `+56`, `service_role`, dollar amounts and the unannounced project's name. Expected: only the quoted LinkedIn post matches `Coordinator`.
- [ ] **Step 4: Run every check in CI order,** then look at each page in the browser at phone and desktop sizes in both languages.
- [ ] **Step 5: Whole-branch review** with superpowers:requesting-code-review and `/security-review`; fix findings.
- [ ] **Step 6: Fill in the rarmas.cl checklist** in `sitio_checks` with only what was verified, each with a short note.
- [ ] **Step 7: Show Rodo the running site** and ask before merging to `main`, which publishes it.
- [ ] **Step 8: Right after launch,** copy the counts recorded in `rarmas-stats` since Task 3, compare totals again, and ask Rodo before pausing that project.
