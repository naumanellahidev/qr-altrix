// QR ALTRIX phone app (owner, 5 Dec 2026; as in the Resin Art admin app):
// - App files (/_next/static, hashed, never change): kept on the phone the first time they load.
// - Dashboard pages: fresh from the internet; the last copy is shown when there is no internet, or when the
//   internet takes longer than 5 s and a copy exists. Cleared on sign-out (topbar).
// - Everything else (API, scans, public pages) is not touched.
const STATIC = 'qra-static-v1';
const PAGES = 'qra-pages-v1';
const KEEP = [STATIC, PAGES];
const SLOW_MS = 5000;

const OFFLINE =
  '<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">' +
  '<meta name=theme-color content="#4F46E5"><title>Offline · QR ALTRIX</title>' +
  '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f8fafc;color:#0f172a;font:16px system-ui,sans-serif;text-align:center;padding:24px">' +
  '<div><h2 style="font-size:26px;margin:0 0 8px">You are offline</h2>' +
  '<p style="margin:0 0 20px;color:#64748b">Connect to the internet to open this page.</p>' +
  '<button onclick="location.reload()" style="border:0;border-radius:999px;background:#4F46E5;color:#fff;padding:12px 22px;font:700 15px system-ui">Try again</button></div></body></html>';
const offlinePage = () => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('qra-') && !KEEP.includes(k)) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);

async function page(req) {
  const c = await caches.open(PAGES);
  const net = fetch(req).then(async (r) => {
    if (r.ok && !r.redirected && r.headers.get('content-type')?.includes('text/html')) await c.put(req, r.clone());
    return r;
  });
  net.catch(() => {});
  const kept = () => c.match(req, { ignoreSearch: false }).then((hit) => hit || c.match('/dashboard'));
  const slow = new Promise((res) => setTimeout(res, SLOW_MS)).then(async () => (await kept()) || net);
  try {
    return await Promise.race([net, slow]);
  } catch {
    return (await kept()) || offlinePage();
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  if (p.startsWith('/_next/static/') || p === '/icon-192.png' || p === '/icon-512.png' || p === '/icon.svg') {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then(async (res) => {
            if (res.ok && res.type === 'basic') (await caches.open(STATIC)).put(req, res.clone());
            return res;
          }),
      ),
    );
    return;
  }
  if (req.mode === 'navigate' && (p === '/dashboard' || p.startsWith('/dashboard/'))) e.respondWith(page(req));
});
