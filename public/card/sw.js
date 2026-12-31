// Offline support for rarmas.cl/card/ only (scope: /card/).
// Network-first for the page so updates show up; cache-first for hashed build assets.
// A page is only saved once the files it needs are, so the saved copy always opens.
const CACHE = `card-v6:${new URL(self.registration.scope).pathname}`;
const SCOPE = new URL(self.registration.scope).pathname; // '/card/' or '/es/card/'
const PRECACHE = ['/rodo-armas.vcf', '/logo.png'];
const SLOW = 3000; // on a weak signal, answer from the cache after this long

// A built file as HTML, CSS and JavaScript name it: "/_astro/x.js", "_astro/x.js", `./x.js`, url(/_astro/x.woff2)
const REF = /["'`(](?:\.\/|\/?_astro\/)[\w.~-]+\.(?:js|css|woff2|png|jpe?g|webp|avif|svg)(?=["'`)])/g;
const IMPORTED = /(?:\bfrom|\bimport)\s*["'`](\.\/[^"'`]+\.js)/g;
/** The name without its hash, the same from one build to the next. */
const stem = (path) => path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+(?=\.[^.]+$)/, '');

/**
 * Saves `page` under `key` after everything it needs: its scripts and styles, what those import, and
 * whatever this device has used before (the owner's tools, the fonts). Throws, keeping the previous
 * page, if any of that fails. With `prune`, then drops the files the page no longer names.
 */
async function keepPage(key, page, prune) {
  const cache = await caches.open(CACHE);
  const saved = async () =>
    (await cache.keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith('/_astro/'));
  const used = new Set((await saved()).map(stem));
  const named = new Set();
  const seen = new Set();

  async function need(path) {
    if (seen.has(path)) return;
    seen.add(path);
    let res = await cache.match(path);
    if (!res) {
      res = await fetch(path);
      if (!res.ok) throw new Error(path);
      await cache.put(path, res.clone());
    }
    if (/\.(js|css)$/.test(path)) await follow(await res.text(), path);
  }

  async function follow(text, from) {
    const base = new URL(from, self.location.origin);
    const at = (ref) => new URL(ref.startsWith('_astro/') ? `/${ref}` : ref, base).pathname;
    const inPage = !from.startsWith('/_astro/');
    const imported = new Set([...text.matchAll(IMPORTED)].map((m) => at(m[1])));
    for (const [match] of text.matchAll(REF)) {
      const path = at(match.slice(1));
      named.add(path);
      if ((inPage && /\.(js|css)$/.test(path)) || imported.has(path) || used.has(stem(path)))
        await need(path);
    }
  }

  await follow(await page.clone().text(), key);
  await cache.put(key, page);
  if (!prune) return;
  for (const path of await saved()) if (!named.has(path) && !seen.has(path)) await cache.delete(path);
}

/** The network's answer, unless it fails, errs or dawdles while there is a saved copy. */
function respond(event, key, isPage) {
  const network = fetch(event.request);
  // Copied as soon as it arrives, before the page reads it.
  const copy = network.then((res) => (res.ok ? res.clone() : null));
  const answer = (async () => {
    const cache = await caches.open(CACHE);
    const saved = (await cache.match(key)) || (isPage ? await cache.match(SCOPE) : undefined);
    if (!saved) return { res: await network };
    const late = new Promise((done) => setTimeout(done, SLOW));
    const res = await Promise.race([network.catch(() => undefined), late]);
    return res && res.status < 500 ? { res } : { res: saved, old: true };
  })();
  event.respondWith(answer.then((a) => a.res));
  event.waitUntil(
    Promise.all([copy, answer])
      .then(async ([fresh, a]) => {
        if (!fresh) return;
        // The old files stay while the old page is the one on screen.
        if (isPage) await keepPage(key, fresh, !a.old);
        else await (await caches.open(CACHE)).put(key, fresh);
      })
      .catch(() => {}),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await (await caches.open(CACHE)).addAll(PRECACHE);
      const page = await fetch(SCOPE);
      if (!page.ok) throw new Error(SCOPE);
      await keepPage(SCOPE, page, false);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          // Only clean this scope's old caches (and unscoped names); the other language's card keeps its own.
          keys
            .filter((k) => k !== CACHE && (k.endsWith(`:${SCOPE}`) || !k.includes(':')))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// The page lists what it loaded before this worker took over, so those work offline too.
self.addEventListener('message', (event) => {
  const keep = event.data?.keep;
  if (!Array.isArray(keep)) return;
  const assets = keep.filter((u) => String(u).startsWith(`${self.location.origin}/_astro/`));
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(assets.map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => {}))))),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Stored without the query: ?met= is read by the page itself, so one copy serves every link.
    respond(event, url.pathname === `${SCOPE}index.html` ? SCOPE : url.pathname, true);
    return;
  }
  if (url.pathname === '/rodo-armas.vcf') {
    respond(event, url.pathname, false);
    return;
  }

  if (url.pathname.startsWith('/_astro/') || url.pathname === '/logo.png') {
    event.respondWith(
      caches.match(req, { cacheName: CACHE }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
