// Haftanın sonuçları / programı görseli, "Gece" tasarımı (kullanıcı seçimi 2026-12-21; eski şablonlu hali program.js).
// Mantıksal tuval 1080x1350, çıktı 1.5 kat. tur: 'sonuc' | 'program'; maclar: [{ tarih, ev, dep, evSkor, depSkor, durum, yayin }]; bay: [ad]
// Başlık "X. HAFTANIN SONUÇLARI/PROGRAMI" (tarih yok); lig logosu (kullanıcının gönderdiği, program/lig/) sağ üstte beyaz kartta.
import { baslik, aramaNorm } from './ortak.js';

const YAZI = 'https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@500;600;700;800&family=Inter:wght@500;600;700;800&display=block';
let yaziHazir;
function yazilar() {
  yaziHazir ??= new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = YAZI; l.onload = ok; l.onerror = ok; document.head.append(l); })
    .then(() => Promise.all(['100px Anton', '600 40px "Barlow Condensed"', '700 40px "Barlow Condensed"', '800 40px "Barlow Condensed"',
      '500 40px Inter', '600 40px Inter', '700 40px Inter', '800 40px Inter'].map(f => document.fonts.load(f, 'SONUÇLAR PROGRAM İŞĞÜÇÖ ışğüçö 0123:-'))));
  return yaziHazir;
}
const resimler = new Map();
const resim = url => {
  if (!resimler.has(url)) resimler.set(url, new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; }));
  return resimler.get(url);
};
const LIG = {
  tbl: { ad: 'TÜRKİYE BASKETBOL LİGİ', kisa: 'TBL', ana: '#0b2a5b', koyu: '#06142e', ikinci: '#2f8cff', ikinci2: '#1b56c9', acik: '#9fd3ff' },
  bsl: { ad: 'BASKETBOL SÜPER LİGİ', kisa: 'BSL', ana: '#1d2a9c', koyu: '#0a0f4a', ikinci: '#7b5cff', ikinci2: '#4a2fd6', acik: '#c3b4ff' },
};
const GUN = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const parca = s => { const [t, sa] = String(s).split('T'); const [y, a, g] = t.split('-').map(Number); return { y, a, g, saat: (sa ?? '').slice(0, 5), gun: new Date(Date.UTC(y, a - 1, g)).getUTCDay() }; };
const saatYazisi = m => (String(m.tarih).endsWith('T00:00:00') ? '—' : parca(m.tarih).saat);
const gunYazisi = (s, kisa = false) => { const p = parca(s); return `${kisa ? GUN[p.gun].slice(0, 3) : GUN[p.gun]} ${p.g} ${AY[p.a - 1]}`; };
function gunlere(maclar) {
  const m = new Map();
  for (const x of [...maclar].sort((a, b) => String(a.tarih).localeCompare(String(b.tarih)))) {
    const k = String(x.tarih).slice(0, 10);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return [...m.entries()].map(([gun, l]) => ({ gun, maclar: l }));
}
function aralik(gunler) {
  const a = parca(gunler[0].gun), b = parca(gunler.at(-1).gun);
  if (gunler.length === 1) return `${a.g} ${AY[a.a - 1]} ${a.y}`;
  return a.a === b.a ? `${a.g}–${b.g} ${AY[a.a - 1]} ${b.y}` : `${a.g} ${AY[a.a - 1]} – ${b.g} ${AY[b.a - 1]} ${b.y}`;
}
const kanal = y => { const x = String(y ?? ''); return /youtube|tbf/i.test(x) ? 'TBF TV' : /\bht\b|ht spor/i.test(x) ? 'HT Spor' : /bein/i.test(x) ? 'beIN Sports' : x; };
const bitti = m => m.durum === 'bitti' && m.evSkor != null && m.depSkor != null;
const kazanan = m => (bitti(m) ? (Number(m.evSkor) > Number(m.depSkor) ? 'ev' : 'dep') : null);
const kisaAd = ad => String(ad ?? '').replace(/Büyükşehir Belediye(si)?( Spor)?/u, 'BŞB').replace(/Belediyesi/u, 'Bld.')
  .replace(/ (Basketbol|Basket)$/u, '').trim().replace(/^Cedi Osman$/u, 'CO Basket');
const tamAd = ad => baslik(ad);
// Orta boy ad: "Büyükşehir Belediye Spor" -> BŞB, "Belediyesi" -> Bld. ("Basketbol" kalır)
const orta = ad => baslik(ad).replace(/Büyükşehir Belediye(si)?( Spor)?/u, 'BŞB').replace(/Belediyesi/u, 'Bld.');
// Bütün maçlar aynı kanaldaysa (BSL: beIN Sports) kanal satırlarda değil başlıkta bir kez yazılır
const tekKanal = maclar => { const k = new Set(maclar.map(m => kanal(m.yayin))); return k.size === 1 ? [...k][0] : null; };
const kisa = ad => kisaAd(baslik(ad));
const anahtar = ad => aramaNorm(String(ad).replace(/İ/g, 'I')).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function kutu(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function yaz(g, metin, x, y, { boy, font, renk, hiza = 'left', enGenis, aralik: ar = 0, taban = 'middle', enAz = 0.75 }) {
  g.save();
  g.textAlign = hiza; g.textBaseline = taban; g.fillStyle = renk; g.letterSpacing = `${ar}px`;
  let b = boy;
  g.font = font(b);
  while (enGenis && b > boy * enAz && g.measureText(metin).width > enGenis) { b -= 1; g.font = font(b); }
  const w = g.measureText(metin).width, o = enGenis ? Math.min(1, enGenis / w) : 1;
  g.translate(x, y); g.scale(o, 1); g.fillText(metin, 0, 0);
  g.restore();
  return w * o;
}
// Ad sığmazsa iki satır (en dengeli bölme), yine sığmazsa küçülür
function adCiz(g, metin, x, y, { boy, font, renk, hiza = 'left', enGenis }) {
  g.save(); g.font = font(boy); const w = g.measureText(metin).width; g.restore();
  if (w <= enGenis || !metin.includes(' ')) return yaz(g, metin, x, y, { boy, font, renk, hiza, enGenis });
  const k = metin.split(' '), b2 = Math.round(boy * 0.86);
  g.save(); g.font = font(b2);
  let en = null;
  for (let i = 1; i < k.length; i++) { const p = [k.slice(0, i).join(' '), k.slice(i).join(' ')], ww = Math.max(...p.map(x => g.measureText(x).width)); if (!en || ww < en.ww) en = { p, ww }; }
  g.restore();
  const ara = b2 * 0.56;
  yaz(g, en.p[0], x, y - ara, { boy: b2, font, renk, hiza, enGenis });
  yaz(g, en.p[1], x, y + ara, { boy: b2, font, renk, hiza, enGenis });
}
const inter = a => b => `${a} ${b}px Inter`;
const barlow = a => b => `${a} ${b}px "Barlow Condensed"`;
const anton = b => `${b}px Anton`;
async function logoCiz(g, lig, ad, cx, cy, boyut) {
  const l = await resim(`data/${lig}/logo-k/${anahtar(ad)}.webp`);
  if (!l) return;
  const o = Math.min(boyut / l.width, boyut / l.height);
  g.drawImage(l, cx - l.width * o / 2, cy - l.height * o / 2, l.width * o, l.height * o);
}
async function diskLogo(g, lig, ad, cx, cy, r) {
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  await logoCiz(g, lig, ad, cx, cy, r * 1.5);
}
async function markaCiz(g, cx, cy, r, zemin) {
  if (zemin) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = zemin; g.fill(); }
  const l = await resim('marka/logo.webp');
  if (l) g.drawImage(l, cx - r * 1.1, cy - r * 1.1, r * 2.2, r * 2.2);
}
function tuval(w, h, olcek = 1.5) {
  const c = document.createElement('canvas'); c.width = w * olcek; c.height = h * olcek;
  const g = c.getContext('2d'); g.scale(olcek, olcek);
  return { c, g };
}
const blob = c => new Promise(ok => c.toBlob(ok, 'image/png'));
const BASLIK = { sonuc: 'SONUÇLAR', program: 'PROGRAM' };
// Başlık: hafta, başlıkla aynı yazı tipi ve renkte ("16. HAFTANIN SONUÇLARI"); kullanıcı 2026-12-21: tarih yok, ayrı rozet istenmedi
const BASLIK_TAM = { sonuc: 'SONUÇLARI', program: 'PROGRAMI' };
function baslikCiz(g, { hafta, tur, x, yc, boy, renk, hiza = 'left', enGenis, aralik: ar = 1 }) {
  yaz(g, `${hafta}. HAFTANIN ${BASLIK_TAM[tur]}`, x, yc, { boy, font: anton, renk, hiza, enGenis, aralik: ar, enAz: 0.8 });
}
const kanalCumlesi = tk => `Tüm maçlar ${tk} ekranlarında`;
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
// Alt bilgi: solda sezon, sağda @PotaAltıTV ve Pota Altı logosu
async function altBilgi(g, W, y, { renk = '#fff', soluk = 'rgba(255,255,255,.55)', zemin, sezon = true, orta = false } = {}) {
  if (orta) {
    await markaCiz(g, W / 2 - 92, y, 24, zemin);
    yaz(g, '@PotaAltıTV', W / 2 - 58, y + 1, { boy: 22, font: inter(700), renk });
    return;
  }
  if (sezon) yaz(g, '2026–27 sezonu', 48, y, { boy: 20, font: inter(600), renk: soluk });
  await markaCiz(g, W - 48 - 24, y, 24, zemin);
  yaz(g, '@PotaAltıTV', W - 48 - 60, y + 1, { boy: 21, font: inter(700), renk, hiza: 'right' });
}
// Satırları günlere bölüp yerleştir: [{ tur: 'gun' | 'mac', y, h, ... }]
function yerlesim(gunler, ust, alt, { gunH, ara, enFazla }) {
  const n = gunler.reduce((s, x) => s + x.maclar.length, 0);
  const rh = Math.min(enFazla, (alt - ust - gunler.length * (gunH + ara)) / n);
  const toplam = gunler.length * (gunH + ara) + n * rh;
  // Artan yer üstte toplanmasın: önce günlerin arasına (en çok 40), kalanı alta ve üste eşit
  const bos = Math.max(0, alt - ust - toplam), ek = gunler.length > 1 ? Math.min(40, bos / (gunler.length - 1)) : 0;
  let y = ust + (bos - ek * (gunler.length - 1)) / 2;
  const l = [];
  gunler.forEach((x, i) => {
    l.push({ tur: 'gun', y, h: gunH, gun: x.gun }); y += gunH;
    for (const m of x.maclar) { l.push({ tur: 'mac', y, h: rh, m }); y += rh; }
    y += ara + (i < gunler.length - 1 ? ek : 0);
  });
  return l;
}

// ---------- A: Gece ----------
export async function gece({ lig, hafta, maclar, tur, bay = [] }) {
  await yazilar();
  const L = LIG[lig], W = 1080, H = 1350, sonuc = tur === 'sonuc';
  const { c, g } = tuval(W, H);
  const z = g.createLinearGradient(0, 0, W, H); z.addColorStop(0, L.ana); z.addColorStop(0.55, L.koyu); z.addColorStop(1, '#03050c');
  g.fillStyle = z; g.fillRect(0, 0, W, H);
  const p = g.createRadialGradient(W - 80, 40, 10, W - 80, 40, 620); p.addColorStop(0, `${L.ikinci}88`); p.addColorStop(1, `${L.ikinci}00`);
  g.fillStyle = p; g.fillRect(0, 0, W, H);
  g.save(); g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 3;
  for (const [x, y, r] of [[W + 40, H + 40, 520], [W + 40, H + 40, 260], [-120, 120, 300]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
  g.restore();
  const gunler = gunlere(maclar);
  const kw = await ligKart(g, lig, W - 44, 52, 92, { hiza: 'right' });
  baslikCiz(g, { hafta, tur, x: 52, yc: 104, boy: 96, renk: '#fff', enGenis: W - 44 - kw - 52 - 28 });
  const tk = sonuc ? null : tekKanal(maclar);
  if (tk) yaz(g, kanalCumlesi(tk), 56, 176, { boy: 24, font: inter(600), renk: 'rgba(255,255,255,.75)' });
  const alt = bay.length ? 1200 : 1262;
  for (const s of yerlesim(gunler, tk ? 200 : 170, alt, { gunH: 44, ara: 8, enFazla: 118 })) {
    if (s.tur === 'gun') {
      const w = yaz(g, gunYazisi(s.gun).toLocaleUpperCase('tr'), 56, s.y + 26, { boy: 19, font: inter(800), renk: L.acik, aralik: 3 });
      g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(56 + w + 16, s.y + 26, W - 100 - w - 16, 1.5);
      continue;
    }
    const { m, y, h } = s, yc = y + h / 2, k = kazanan(m);
    kutu(g, 44, y + 4, W - 88, h - 8, 16); g.fillStyle = 'rgba(255,255,255,.065)'; g.fill();
    const r = Math.min(30, h * 0.32);
    await diskLogo(g, lig, m.ev, 100, yc, r);
    await diskLogo(g, lig, m.dep, W - 100, yc, r);
    const adStil = taraf => (!k ? { font: inter(700), renk: '#fff' } : k === taraf ? { font: inter(800), renk: '#fff' } : { font: inter(600), renk: 'rgba(255,255,255,.55)' });
    adCiz(g, orta(m.ev), 146, yc + 1, { boy: 24, ...adStil('ev'), enGenis: 290 });
    adCiz(g, orta(m.dep), W - 146, yc + 1, { boy: 24, ...adStil('dep'), hiza: 'right', enGenis: 290 });
    kutu(g, 540 - 84, yc - h * 0.32, 168, h * 0.64, 14); g.fillStyle = 'rgba(255,255,255,.08)'; g.fill();
    if (sonuc && bitti(m)) {
      const sk = taraf => (k === taraf ? '#fff' : 'rgba(255,255,255,.45)');
      yaz(g, String(m.evSkor), 526, yc + 2, { boy: 46, font: barlow(800), renk: sk('ev'), hiza: 'right' });
      yaz(g, '-', 540, yc + 1, { boy: 40, font: barlow(700), renk: 'rgba(255,255,255,.4)', hiza: 'center' });
      yaz(g, String(m.depSkor), 554, yc + 2, { boy: 46, font: barlow(800), renk: sk('dep') });
    } else {
      yaz(g, saatYazisi(m), 540, tk ? yc + 2 : yc - 9, { boy: tk ? 44 : 40, font: barlow(800), renk: '#fff', hiza: 'center' });
      if (!tk) yaz(g, kanal(m.yayin), 540, yc + 21, { boy: 15, font: inter(700), renk: L.acik, hiza: 'center', enGenis: 150, aralik: 0.5 });
    }
  }
  if (bay.length) {
    const yc = 1232;
    kutu(g, 300, yc - 30, 480, 60, 30); g.fillStyle = 'rgba(255,255,255,.08)'; g.fill();
    yaz(g, 'BAY', 348, yc + 1, { boy: 20, font: inter(800), renk: L.acik, hiza: 'center', aralik: 2 });
    await diskLogo(g, lig, bay[0], 412, yc, 22);
    yaz(g, tamAd(bay[0]), 446, yc + 1, { boy: 22, font: inter(700), renk: '#fff', enGenis: 310 });
  }
  await altBilgi(g, W, 1300);
  return blob(c);
}
