// Change VERSION whenever you edit the app itself (html, css, js, icons).
// Set times and stages in data/ don't need it: the app checks those for updates on its own.
const VERSION = '10';
const SHELL = `up19-shell-${VERSION}`, DATA_CACHE = 'up19-data';
const FILES = ['./', 'style.css', 'app.js', 'lib.js', 'i18n.js', 'config.js', 'manifest.webmanifest', 'fonts/anybody.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'icons/flag-en-US.svg', 'icons/flag-pt-BR.svg', 'data/sets.csv', 'data/stages.json'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('up19-shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), scope = self.registration.scope;
  if (e.request.method !== 'GET' || !url.href.startsWith(scope) || url.search === '?fresh') return;
  const path = url.href.slice(scope.length).split(/[?#]/)[0];
  e.respondWith((async () => {
    const shell = await caches.open(SHELL);
    if (path === '' || path === 'index.html') return (await shell.match('./')) || fetch(e.request);
    const data = path.startsWith('data/') && await (await caches.open(DATA_CACHE)).match(scope + path);
    return data || (await shell.match(scope + path)) || fetch(e.request);
  })());
});
