/* Lets the page open without a connection.
 * Online, the page always comes from the network, so a deploy shows at once; the saved copy is only used when the network fails or is slow.
 * A saved copy is replaced as a whole when index.html changes, so its page and scripts always belong together. Nothing here needs editing for a deploy. */
'use strict';
const APP = 'feas-app-', FONT = 'feas-font', PAGE = new URL('./', location).href, WAIT = 4000;
const LATER = ['exceljs.min.js', 'pdfmake.min.js', 'report-regular.ttf', 'report-bold.ttf']; // loaded by the page only when exporting
const isFont = (url) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url);

const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');

async function save(html) {
  const name = APP + await hash(html), names = (await caches.keys()).filter((n) => n.startsWith(APP));
  const cache = await caches.open(name);
  if (!await cache.match(PAGE)) {
    const files = [...html.matchAll(/(?:src|href)="((?!https?:|data:|#)[^"]+\.(?:js|svg|png|webmanifest)(?:\?[^"]*)?)"/g)].map((m) => m[1]);
    await cache.addAll([...new Set([...files, ...LATER])].map((f) => new Request(new URL(f, PAGE), { cache: 'no-cache' })));
    await cache.put(PAGE, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })); // last: marks the copy as complete
  }
  await Promise.all(names.filter((n) => n !== name).map((n) => caches.delete(n)));
  const css = (html.match(/https:\/\/fonts\.googleapis\.com\/[^"]+/) || [''])[0].replace(/&amp;/g, '&');
  if (css) await saveFonts(css).catch(() => {}); // without them the device's own Thai font is used
}
async function saveFonts(css) {
  const text = await (await font(css)).text();
  await Promise.all([...text.matchAll(/https:\/\/fonts\.gstatic\.com\/[^)]+/g)].map((m) => font(m[0])));
}
async function font(url) {
  const cache = await caches.open(FONT), had = await cache.match(url);
  if (had) return had;
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) await cache.put(url, res.clone());
  return res;
}
async function savedPage() {
  for (const n of await caches.keys()) if (n.startsWith(APP)) { const hit = await (await caches.open(n)).match(PAGE); if (hit) return hit; }
}
async function page(event) {
  const live = fetch(event.request, { cache: 'no-cache' });
  event.waitUntil(live.then(async (res) => { if (res.ok) await save(await res.clone().text()); }).catch(() => {}));
  const copy = await savedPage();
  if (!copy) return live;
  const slow = new Promise((done) => setTimeout(done, WAIT));
  const res = await Promise.race([live.then((r) => (r.ok ? r.clone() : null)).catch(() => null), slow]);
  return res || copy;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(fetch(PAGE, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(save));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event, url = request.url.split('#')[0];
  if (request.method !== 'GET') return;
  if (isFont(url)) event.respondWith(font(url));
  else if (request.mode === 'navigate') { if ([PAGE, PAGE + 'index.html'].includes(url.split('?')[0])) event.respondWith(page(event)); }
  else if (url.startsWith(PAGE)) event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
