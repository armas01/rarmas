// Offline support for rarmas.cl/card/ only (scope: /card/).
// Network-first for the page so updates show up; cache-first for hashed build assets.
// A page is only saved once the files it needs are, so the saved copy always opens.
const CACHE = `card-v6:${new URL(self.registration.scope).pathname}`;
const SCOPE = new URL(self.registration.scope).pathname; // '/card/' or '/es/card/'
const VCARD = '/rodo-armas.vcf';
const SLOW = 3000; // on a weak signal, answer from the cache after this long

// A built file as HTML, CSS and JavaScript name it: "/_astro/x.js", "_astro/x.js", `./x.js`, url(/_astro/x.woff2)
const REF = /["'`(](?:\.\/|\/?_astro\/)[\w.~-]+\.(?:js|css|woff2|png|jpe?g|webp|avif|svg)(?=["'`)])/g;
const IMPORTED = /(?:\bfrom|\bimport)\s*["'`](\.\/[^"'`]+\.js)/g;
/** The name without its hash, the same from one build to the next. */
const stem = (path) => path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+(?=\.[^.]+$)/, '');

/** Caches this worker replaces: this card's older ones, and the unscoped ones. */
const replaced = (name) => name !== CACHE && (name.endsWith(`:${SCOPE}`) || !name.includes(':'));
/** A built file or image, not a web page sent in its place. */
const isFile = (res) => res.ok && !res.headers.get('content-type')?.includes('text/html');

/**
 * Whether an answer really is the card (or the contact) at its own address, not a wifi login or a
 * proxy's page standing in for it.
 */
async function isOurs(res, path) {
  if (!res.ok) return false;
  const url = new URL(res.url);
  if (url.origin !== self.location.origin || url.pathname.replace(/index\.html$/, '') !== path) return false;
  const text = await res.clone().text();
  return path === SCOPE ? /<main\b[^>]*\sdata-card[\s=>]/.test(text) : text.startsWith('BEGIN:VCARD');
}

// One page is saved at a time, so an older one never finishes on top of a newer one.
let saving = Promise.resolve();
function keepPage(key, page, prune) {
  const done = saving.then(() => savePage(key, page, prune));
  saving = done.catch(() => {});
  return done;
}

/**
 * Saves `page` under `key` after everything it needs: its scripts and styles, what those import, and
 * whatever this device has used before (the owner's tools, the fonts). Throws, keeping the previous
 * page, if any of that fails. With `prune`, then drops the files the page no longer names.
 */
async function savePage(key, page, prune) {
  const cache = await caches.open(CACHE);
  const saved = async (store) =>
    (await store.keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith('/_astro/'));
  // While installing, the old worker's caches still exist and say what this device has used.
  const older = (await caches.keys()).filter(replaced).map((name) => caches.open(name));
  const stores = [cache, ...(await Promise.all(older))];
  const used = new Set((await Promise.all(stores.map(saved))).flat().map(stem));
  const named = new Set();
  const seen = new Set();

  async function need(path) {
    if (seen.has(path)) return;
    seen.add(path);
    let res = await cache.match(path);
    if (!res) {
      res = await fetch(path);
      if (!isFile(res)) throw new Error(path);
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
  for (const path of await saved(cache)) if (!named.has(path) && !seen.has(path)) await cache.delete(path);
}

/** The network's answer if it is ours. Otherwise, or if it dawdles, the saved copy. */
function respond(event, path) {
  const network = fetch(event.request);
  const checked = network.then(async (res) => {
    const copy = res.clone(); // before the page reads the body
    return { res, copy: (await isOurs(copy, path)) ? copy : null };
  });
  const answer = (async () => {
    const saved = await (await caches.open(CACHE)).match(path);
    // With nothing better to show, whatever arrives is passed on.
    if (!saved) return { res: await network };
    const late = new Promise((done) => setTimeout(done, SLOW));
    const got = await Promise.race([checked.catch(() => undefined), late]);
    return got?.copy ? { res: got.res } : { res: saved, old: true };
  })();
  event.respondWith(answer.then((a) => a.res));
  event.waitUntil(
    Promise.all([checked, answer])
      .then(async ([{ copy }, a]) => {
        if (!copy) return;
        // The old files stay while the old page is the one on screen.
        if (path === SCOPE) await keepPage(path, copy, !a.old);
        else await (await caches.open(CACHE)).put(path, copy);
      })
      .catch(() => {}),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const logo = await fetch('/logo.png');
      if (!isFile(logo)) throw new Error('/logo.png');
      await cache.put('/logo.png', logo);
      const vcard = await fetch(VCARD);
      if (!(await isOurs(vcard, VCARD))) throw new Error(VCARD);
      await cache.put(VCARD, vcard);
      const page = await fetch(SCOPE);
      if (!(await isOurs(page, SCOPE))) throw new Error(SCOPE);
      await keepPage(SCOPE, page, false);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // Only this card's old caches: the other language's card keeps its own.
      .then((keys) => Promise.all(keys.filter(replaced).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page lists what it loaded before this worker took over, so those work offline too.
self.addEventListener('message', (event) => {
  const keep = event.data?.keep;
  if (!Array.isArray(keep)) return;
  const assets = keep.filter((u) => String(u).startsWith(`${self.location.origin}/_astro/`));
  event.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(
        assets.map(async (u) => {
          if (await c.match(u)) return;
          const res = await fetch(u).catch(() => undefined);
          if (res && isFile(res)) await c.put(u, res);
        }),
      ),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname === VCARD) {
    respond(event, VCARD);
    return;
  }
  if (req.mode === 'navigate') {
    // Saved without the query: ?met= is read by the page itself, so one copy serves every link.
    if (url.pathname.replace(/index\.html$/, '') === SCOPE) respond(event, SCOPE);
    else event.respondWith(fetch(req).catch(() => caches.match(SCOPE, { cacheName: CACHE })));
    return;
  }

  if (url.pathname.startsWith('/_astro/') || url.pathname === '/logo.png') {
    event.respondWith(
      caches.match(req, { cacheName: CACHE }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (isFile(res)) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
