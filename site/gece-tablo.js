// Puan durumu görseli, "Gece" tasarımı (kullanıcı seçimi 2026-12-21: ölçüt sütunu lig renginde; eski şablonlu hali program.js).
// Puan sütunu yok: TBL galibiyet yüzdesine, BSL galibiyete göre; alt lige düşen BSL son 2, TBL son 1. Mantıksal tuval 1080x1350, çıktı 1.5 kat.
// Puan durumu görseli için alternatif tasarımlar (deneme). Mantıksal tuval 1080 genişlik; çıktı 1.5 kat (1620).
import { baslik } from './ortak.js';

const YAZI = 'https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@500;600;700;800&family=Inter:wght@500;600;700;800&display=block';
let yaziHazir;
function yazilar() {
  yaziHazir ??= new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = YAZI; l.onload = ok; l.onerror = ok; document.head.append(l); })
    .then(() => Promise.all(['100px Anton', '500 40px "Barlow Condensed"', '600 40px "Barlow Condensed"', '700 40px "Barlow Condensed"', '800 40px "Barlow Condensed"',
      '500 40px Inter', '600 40px Inter', '700 40px Inter', '800 40px Inter'].map(f => document.fonts.load(f, 'PUAN DURUMU İŞĞÜÇÖ ışğüçö 0123%+-'))));
  return yaziHazir;
}
const resimler = new Map();
const resim = url => {
  if (!resimler.has(url)) resimler.set(url, new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; }));
  return resimler.get(url);
};

// Ligin renkleri
const LIG = {
  tbl: { ad: 'TÜRKİYE BASKETBOL LİGİ', kisa: 'TBL', ana: '#0b2a5b', koyu: '#06142e', vurgu: '#e3262e', ikinci: '#2f8cff', ikinci2: '#1b56c9', acik: '#9fd3ff', alt: 'Galibiyet yüzdesine göre' },
  bsl: { ad: 'BASKETBOL SÜPER LİGİ', kisa: 'BSL', ana: '#1d2a9c', koyu: '#0a0f4a', vurgu: '#e3262e', ikinci: '#7b5cff', ikinci2: '#4a2fd6', acik: '#c3b4ff', alt: '' },
};
// Bölgeler (app.js BOLGELER ile aynı)
const BOLGE = {
  tbl: [[1, 'ust', 'Üst lige çıkar'], [7, 'po', 'Play-off'], [11, 'pi', 'Play-in']],
  bsl: [[1, 'ust', 'Lider'], [8, 'po', 'Play-off']],
};
const DUSME = { tbl: 1, bsl: 2 };  // tablonun sonundan alt lige düşen takım sayısı
const bolge = (lig, sira, n) => (sira > n - DUSME[lig] ? 'dus' : BOLGE[lig].find(([son]) => sira <= son)?.[1] ?? null);
const RENK = { ust: '#f5b800', po: '#18b07b', pi: '#f08a24', dus: '#ef4444' };

const kisaAd = ad => String(ad ?? '').replace(/Büyükşehir Belediye(si)?( Spor)?/u, 'BŞB').replace(/Belediyesi/u, 'Bld.')
  .replace(/ (Basketbol|Basket)$/u, '').trim().replace(/^Cedi Osman$/u, 'CO Basket');
const isaret = n => (n > 0 ? `+${n}` : String(n));
const yuzde = t => `%${(Math.round((t.o ? t.g / t.o : 0) * 1000) / 10).toLocaleString('tr-TR')}`;

function kutu(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
// Yazı: sığmazsa önce küçülür (en çok %75'e), sonra yatay sıkışır
function yaz(g, metin, x, y, { boy, font, renk, hiza = 'left', enGenis, aralik = 0, taban = 'middle', enAz = 0.75 }) {
  g.save();
  g.textAlign = hiza; g.textBaseline = taban; g.fillStyle = renk; g.letterSpacing = `${aralik}px`;
  let b = boy;
  g.font = font(b);
  while (enGenis && b > boy * enAz && g.measureText(metin).width > enGenis) { b -= 1; g.font = font(b); }
  const w = g.measureText(metin).width, o = enGenis ? Math.min(1, enGenis / w) : 1;
  g.translate(x, y); g.scale(o, 1); g.fillText(metin, 0, 0);
  g.restore();
  return w * o;
}
const inter = a => b => `${a} ${b}px Inter`;
const barlow = a => b => `${a} ${b}px "Barlow Condensed"`;
const anton = b => `${b}px Anton`;

async function logoCiz(g, lig, id, cx, cy, boyut) {
  const l = await resim(`data/${lig}/logo-k/${id}.webp`);
  if (!l) return;
  const o = Math.min(boyut / l.width, boyut / l.height);
  g.drawImage(l, cx - l.width * o / 2, cy - l.height * o / 2, l.width * o, l.height * o);
}
async function markaCiz(g, cx, cy, r, zemin) {
  if (zemin) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = zemin; g.fill(); }
  const l = await resim('marka/logo.webp');
  if (l) g.drawImage(l, cx - r * 1.1, cy - r * 1.1, r * 2.2, r * 2.2);
}
function formCiz(g, son5, x, y, { r = 7, ara = 20, renkG = '#18b07b', renkM = '#ef4444', bos = 'rgba(255,255,255,.15)', harf = false, harfRenk = '#fff', kare = false } = {}) {
  const l = (son5 ?? []).slice(-5);
  for (let i = 0; i < 5; i++) {
    const s = l[i];
    const cx = x + i * ara;
    g.fillStyle = s === 'G' ? renkG : s === 'M' ? renkM : bos;
    if (kare) { kutu(g, cx - r, y - r, r * 2, r * 2, 3); g.fill(); } else { g.beginPath(); g.arc(cx, y, r, 0, Math.PI * 2); g.fill(); }
    if (harf && s) yaz(g, s, cx, y + 1, { boy: r * 1.25, font: inter(800), renk: harfRenk, hiza: 'center' });
  }
}
function tuval(w, h, olcek = 1.5) {
  const c = document.createElement('canvas'); c.width = w * olcek; c.height = h * olcek;
  const g = c.getContext('2d'); g.scale(olcek, olcek);
  return { c, g };
}
const blob = c => new Promise(ok => c.toBlob(ok, 'image/png'));
// Lig logosu (kullanıcının gönderdiği, beyaz zeminli): beyaz yuvarlatılmış kart içinde; genişliği döner
async function ligKart(g, lig, x, y, h, { hiza = 'left', cerceve } = {}) {
  const l = await resim(`program/lig/${lig}.png`); if (!l) return 0;
  const pad = h * 0.1, lh = h - pad * 2, lw = l.width * lh / l.height, w = lw + pad * 2;
  const x0 = hiza === 'right' ? x - w : hiza === 'center' ? x - w / 2 : x;
  g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 18; g.shadowOffsetY = 4;
  kutu(g, x0, y, w, h, h * 0.18); g.fillStyle = '#fff'; g.fill(); g.restore();
  if (cerceve) { kutu(g, x0, y, w, h, h * 0.18); g.strokeStyle = cerceve; g.lineWidth = 1.5; g.stroke(); }
  g.imageSmoothingQuality = 'high'; g.drawImage(l, x0 + pad, y + pad, lw, lh);
  return w;
}
// @PotaAltıTV ve yanında Pota Altı logosu (sağa ya da ortaya)
async function imza(g, W, y, { renk = '#fff', zemin, orta = false, boy = 21 } = {}) {
  if (orta) { await markaCiz(g, W / 2 - 92, y, 24, zemin); yaz(g, '@PotaAltıTV', W / 2 - 58, y + 1, { boy, font: inter(700), renk }); return; }
  await markaCiz(g, W - 48 - 24, y, 24, zemin);
  yaz(g, '@PotaAltıTV', W - 48 - 60, y + 1, { boy, font: inter(700), renk, hiza: 'right' });
}
const tarihYazisi = () => new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
function lejant(g, lig, x, y, { renk, boy = 19, ara = 28 }) {
  let xx = x;
  for (const [, s, ad] of [...BOLGE[lig], [0, 'dus', 'Alt lige düşer']]) {
    g.fillStyle = RENK[s]; kutu(g, xx, y - 8, 16, 16, 4); g.fill();
    xx += 24 + yaz(g, ad, xx + 24, y + 1, { boy, font: inter(600), renk }) + ara;
  }
  return xx;
}

// ---------- A: Gece (koyu, cam satırlar) ----------
export async function gece({ lig, tablo, olcut = 'renk' }) {
  await yazilar();
  const L = LIG[lig], W = 1080, H = 1350;
  const { c, g } = tuval(W, H);
  const z = g.createLinearGradient(0, 0, W, H); z.addColorStop(0, L.ana); z.addColorStop(0.55, L.koyu); z.addColorStop(1, '#03050c');
  g.fillStyle = z; g.fillRect(0, 0, W, H);
  const p = g.createRadialGradient(W - 80, 40, 10, W - 80, 40, 620); p.addColorStop(0, `${L.ikinci}88`); p.addColorStop(1, `${L.ikinci}00`);
  g.fillStyle = p; g.fillRect(0, 0, W, H);
  // Saha çizgileri (doku)
  g.save(); g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 3;
  g.beginPath(); g.arc(W + 40, H + 40, 520, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(W + 40, H + 40, 260, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(-120, 120, 300, 0, Math.PI * 2); g.stroke();
  g.restore();
  // Başlık
  await ligKart(g, lig, W - 44, 52, 92, { hiza: 'right' });
  yaz(g, 'PUAN DURUMU', 52, 104, { boy: 96, font: anton, renk: '#fff', aralik: 1 });
  yaz(g, [L.alt, '2026–27 sezonu'].filter(Boolean).join(' · '), 56, 172, { boy: 25, font: inter(500), renk: 'rgba(255,255,255,.7)' });
  // Sütunlar
  const tbl = lig === 'tbl';
  // Puan yok (kullanıcı 2026-12-21): sıralama ölçütü vurgulu kutuda — TBL galibiyet yüzdesi, BSL galibiyet
  const X = tbl ? { sira: 84, logo: 140, ad: 180, o: 590, g: 640, m: 690, av: 770, form: 828, yz: 978 }
    : { sira: 84, logo: 140, ad: 180, o: 540, g: 600, m: 660, a: 722, y: 786, av: 856, form: 912 };
  const kw = tbl ? 92 : 58;
  const adW = X.o - 30 - X.ad;
  const ust = 202, alt = 1252, n = tablo.length, h = (alt - ust - 34) / n;
  const bas = ust + 14;
  const etiket = (t, x, hiza = 'center') => yaz(g, t, x, bas, { boy: 16, font: inter(700), renk: 'rgba(255,255,255,.5)', hiza, aralik: 1.5 });
  etiket('#', X.sira); etiket('TAKIM', X.ad, 'left'); etiket('O', X.o); etiket('G', X.g); etiket('M', X.m);
  if (tbl) etiket('GAL. %', X.yz); else { etiket('A', X.a); etiket('Y', X.y); }
  etiket('AV', X.av); etiket('SON 5', X.form + 38);
  for (let i = 0; i < n; i++) {
    const t = tablo[i], y = ust + 34 + i * h, yc = y + h / 2, b = bolge(lig, i + 1, n);
    kutu(g, 44, y + 3, W - 88, h - 6, 12);
    if (i === 0) { const lz = g.createLinearGradient(44, 0, W - 44, 0); lz.addColorStop(0, 'rgba(245,184,0,.28)'); lz.addColorStop(1, 'rgba(245,184,0,.06)'); g.fillStyle = lz; }
    else g.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.04)';
    g.fill();
    if (b) { g.fillStyle = RENK[b]; kutu(g, 44, y + 3, 6, h - 6, [12, 0, 0, 12]); g.fill(); }
    yaz(g, String(i + 1), X.sira, yc + 1, { boy: 30, font: barlow(800), renk: '#fff', hiza: 'center' });
    g.beginPath(); g.arc(X.logo, yc, h * 0.36, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    await logoCiz(g, lig, t.id, X.logo, yc, h * 0.56);
    yaz(g, baslik(t.ad), X.ad, yc + 1, { boy: 23, font: inter(700), renk: '#fff', enGenis: adW });
    const sayi = (v, x, renk = 'rgba(255,255,255,.88)') => yaz(g, v, x, yc + 1, { boy: 28, font: barlow(600), renk, hiza: 'center', enGenis: 70 });
    const kx = tbl ? X.yz : X.g;
    const deger = tbl ? yuzde(t) : String(t.g), oran = t.o ? t.g / t.o : 0;
    if (olcut === 'cubuk') {
      // Sayı ve altında galibiyet oranı kadar dolu ince çubuk
      const bw = tbl ? 84 : 52, by = yc + h * 0.22;
      g.fillStyle = 'rgba(255,255,255,.14)'; kutu(g, kx - bw / 2, by, bw, 5, 2.5); g.fill();
      const cz = g.createLinearGradient(kx - bw / 2, 0, kx + bw / 2, 0); cz.addColorStop(0, L.ikinci); cz.addColorStop(1, L.acik);
      g.fillStyle = cz; kutu(g, kx - bw / 2, by, Math.max(5, bw * oran), 5, 2.5); g.fill();
      yaz(g, deger, kx, yc - 4, { boy: 29, font: barlow(800), renk: '#fff', hiza: 'center', enGenis: bw });
    } else {
      kutu(g, kx - kw / 2, yc - h * 0.34, kw, h * 0.68, 10);
      if (olcut === 'kapsul') { g.fillStyle = 'rgba(255,255,255,.12)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5; g.stroke(); }
      else { const lz = g.createLinearGradient(kx - kw / 2, 0, kx + kw / 2, 0); lz.addColorStop(0, L.ikinci2); lz.addColorStop(1, L.ikinci); g.fillStyle = lz; g.fill(); }
      yaz(g, deger, kx, yc + 1, { boy: 30, font: barlow(800), renk: '#fff', hiza: 'center', enGenis: kw - 10 });
    }
    sayi(String(t.o), X.o); if (tbl) sayi(String(t.g), X.g); sayi(String(t.m), X.m);
    if (tbl) { /* yüzde kutuda */ } else { sayi(String(t.atilan), X.a, 'rgba(255,255,255,.65)'); sayi(String(t.yenilen), X.y, 'rgba(255,255,255,.65)'); }
    sayi(isaret(t.averaj), X.av, t.averaj > 0 ? '#5ee0a8' : t.averaj < 0 ? '#ff8a8a' : '#fff');
    formCiz(g, t.son5, X.form, yc, { r: 7, ara: 19 });
  }
  lejant(g, lig, 48, 1296, { renk: 'rgba(255,255,255,.75)' });
  await imza(g, W, 1296);
  return blob(c);
}
