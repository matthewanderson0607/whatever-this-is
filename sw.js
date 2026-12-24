/* Giữ ứng dụng mở được khi mạng yếu. Không đụng tới bất kỳ yêu cầu nào của YouTube. */
const CACHE = 'tham-nhac-v14';
const FILES = ['./', 'index.html', 'css/app.css', 'data/songs.json', 'manifest.webmanifest', 'icons/icon.svg',
  ...['main', 'util', 'theme', 'songs', 'store', 'packs', 'packview', 'csv', 'player', 'listen', 'lists', 'sheets'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tham-nhac-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const keep = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.hostname === 'fonts.gstatic.com') e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(x => keep(e.request, x))));
  else if (u.hostname === 'fonts.googleapis.com' || u.origin === location.origin)      // mạng trước, bản lưu sau
    e.respondWith(fetch(e.request, u.origin === location.origin ? { cache: 'no-cache' } : undefined).then(x => keep(e.request, x)).catch(async () => (await caches.match(e.request, { ignoreSearch: u.origin === location.origin })) || Response.error()));
});
