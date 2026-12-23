// Ağ öncelikli önbellek: bağlantı yokken ya da zayıfken son görülen sayfa dosyaları ve veriler açılır.
// Sadece sitenin kendi dosyaları önbelleğe alınır (Firebase ve diğer adresler doğrudan ağa gider).
const ONBELLEK = 'pota-alti-v112';
const BEKLEME = 3000;  // zayıf bağlantıda ağ bu kadar gecikirse önbellekteki kopya açılır (ağ arkada önbelleği yeniler)
const GORSEL_SINIRI = 400;  // önbellekteki fotoğraf/logo sayısı sınırı (eskiler silinir)
const KABUK = ['./', 'index.html', 'style.css', 'cila.css', 'mobil.css', 'masaustu.css', 'app.js', 'ortak.js', 'yayin.js', 'indir.js', 'tema.js', 'manifest.webmanifest', 'icon-64.png', 'icon-192.png', 'data/meta.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(ONBELLEK).then(c => c.addAll(KABUK)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(adlar => Promise.all(adlar.filter(a => a.startsWith('pota-alti-') && a !== ONBELLEK).map(a => caches.delete(a))))
    .then(() => self.clients.claim()));
});

const gorselMi = url => /\.(webp|png|jpe?g|gif|svg)$/i.test(url);
// Fotoğraf ve logolar sınırsız birikmesin: sınır aşılınca en eski eklenenler silinir (keys() ekleme sırasıyla gelir)
async function gorselleriBuda() {
  const c = await caches.open(ONBELLEK);
  const gorseller = (await c.keys()).filter(r => gorselMi(r.url) && !KABUK.some(k => r.url.endsWith(`/${k}`)));
  await Promise.all(gorseller.slice(0, Math.max(0, gorseller.length - GORSEL_SINIRI)).map(r => c.delete(r)));
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const anahtar = e.request.url.split('?')[0];
  // Eski kod kullanılmasın: her istekte sunucuya güncel mi diye sorulur (sayfa gezinmesi değiştirilemez)
  const istek = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
  let kayit = null;
  const ag = fetch(istek).then(yanit => {
    if (yanit.ok) {
      const kopya = yanit.clone();
      kayit = caches.open(ONBELLEK).then(c => c.put(anahtar, kopya)).then(() => (gorselMi(anahtar) && Math.random() < 0.05 ? gorselleriBuda() : null));
    }
    return yanit;
  });
  // Önbellekteki kopya verildikten sonra da ağ cevabı önbelleğe yazılabilsin (waitUntil olay sırasında çağrılmalı)
  e.waitUntil(ag.then(() => kayit).catch(() => {}));
  const yedek = () => caches.match(anahtar);
  e.respondWith(new Promise(coz => {
    let bitti = false;
    const ver = y => { if (!bitti && y) { bitti = true; coz(y); } };
    // Ağ BEKLEME süresinde cevap vermezse önbellekteki kopya (varsa); yoksa ağ beklenir
    const zaman = setTimeout(() => yedek().then(ver), BEKLEME);
    ag.then(y => { clearTimeout(zaman); ver(y); })
      .catch(() => { clearTimeout(zaman); yedek().then(y => y ?? caches.match('./')).then(y => ver(y ?? Response.error())); });
  }));
});
