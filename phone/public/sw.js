// Keeps the site on the phone, so it opens without signal. Records and photos are never kept here.
const CACHE = 'landscape-BUILD', BASE = new URL('.', location.href).pathname, FILES = ['', 'assets/app.css', 'assets/app.js', 'data/site.js', 'manifest.webmanifest', 'assets/icon-192.png'].map((f) => BASE + f);
const good = (r) => r.ok && r.type === 'basic' && !r.redirected; // not the login page
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map(async (f) => {
  const r = await fetch(f, { cache: 'no-cache' }); if (!good(r)) throw Error('Not signed in'); await c.put(f, r);
}))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('landscape-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith(BASE + 'api') || u.pathname.startsWith('/cdn-cgi/') || u.pathname.startsWith(BASE + 'manager')) return;
  if (e.request.mode === 'navigate') { // the network first, so an expired login is noticed. Weak signal: the kept copy after 4 seconds
    e.respondWith((async () => {
      const kept = await caches.match(BASE), net = fetch(e.request);
      if (!kept) return net;
      net.catch(() => {});
      return Promise.race([net.catch(() => kept), new Promise((done) => setTimeout(() => done(kept), 4000))]);
    })());
  } else e.respondWith(caches.match(u.pathname).then((r) => r || fetch(e.request))); // one version at a time; a new one replaces all files
});
