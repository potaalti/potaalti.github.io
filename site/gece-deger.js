// En değerli / değersiz +/- görseli, "Gece" tasarımı (kullanıcı 2026-12-21; sonuç, program ve puan durumuyla aynı aile:
// gece-program.js, gece-tablo.js). Eski hali +/- liderlerinin şablonuydu (fantezi/artieksi.js). Mantıksal tuval 1080x1350, çıktı 1.5 kat.
// Satır: sıra, oyuncu fotoğrafı (yoksa takım logosu), ad, takım, sahadayken ve kenardayken takımın farkı, değer (sahada − kenarda).

const YAZI = 'https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@500;600;700;800&family=Inter:wght@500;600;700;800&display=block';
let yaziHazir;
function yazilar() {
  yaziHazir ??= new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = YAZI; l.onload = ok; l.onerror = ok; document.head.append(l); })
    .then(() => Promise.all(['100px Anton', '600 40px "Barlow Condensed"', '700 40px "Barlow Condensed"', '800 40px "Barlow Condensed"',
      '500 40px Inter', '600 40px Inter', '700 40px Inter', '800 40px Inter'].map(f => document.fonts.load(f, 'EN DEĞERLİ İŞĞÜÇÖ ışğüçö 0123+-'))));
  return yaziHazir;
}
const resimler = new Map();
const resim = url => {
  if (!resimler.has(url)) resimler.set(url, new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; }));
  return resimler.get(url);
};

const LIG = {
  tbl: { ana: '#0b2a5b', koyu: '#06142e', ikinci: '#2f8cff', ikinci2: '#1b56c9', acik: '#9fd3ff' },
  bsl: { ana: '#1d2a9c', koyu: '#0a0f4a', ikinci: '#7b5cff', ikinci2: '#4a2fd6', acik: '#c3b4ff' },
};
const isaretli = v => { const r = Math.round(v * 10) / 10; return `${r > 0 ? '+' : ''}${r.toLocaleString('tr-TR')}`; };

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
async function markaCiz(g, cx, cy, r) {
  const l = await resim('marka/logo.webp');
  if (l) g.drawImage(l, cx - r * 1.1, cy - r * 1.1, r * 2.2, r * 2.2);
}
// Dekupe (zemini saydam) mı: üst köşeler saydamsa
function dekupeMi(im) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 20;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0, 20, 20);
    const d = g.getImageData(0, 0, 20, 20).data;
    return d[3] < 20 && d[19 * 4 + 3] < 20;
  } catch { return true; }
}
// Oyuncu: dairede fotoğraf (dekupe, belden yukarı; üst kısmı yüze oturur), yoksa takım logosu; sağ altta küçük takım logosu
async function yuzCiz(g, lig, o, cx, cy, r) {
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
  const z = g.createLinearGradient(cx, cy - r, cx, cy + r); z.addColorStop(0, 'rgba(255,255,255,.22)'); z.addColorStop(1, 'rgba(255,255,255,.06)');
  g.fillStyle = z; g.fill();
  const f = await resim(`data/${lig}/foto-k/${o.id}.webp`);
  if (f) {
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.imageSmoothingQuality = 'high';
    if (dekupeMi(f)) { const w = r * 2.3, h = f.height * w / f.width; g.drawImage(f, cx - w / 2, cy - r * 0.92, w, h); }
    else { const o = Math.max(2 * r / f.width, 2 * r / f.height) * 1.05; g.drawImage(f, cx - f.width * o / 2, cy - f.height * o * 0.45, f.width * o, f.height * o); } // vesikalık: daireyi kaplar
    g.restore();
    g.beginPath(); g.arc(cx + r * 0.72, cy + r * 0.72, r * 0.42, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    await logoCiz(g, lig, o.takim, cx + r * 0.72, cy + r * 0.72, r * 0.62);
  } else {
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    await logoCiz(g, lig, o.takim, cx, cy, r * 1.4);
  }
}
function tuval(w, h, olcek = 1.5) {
  const c = document.createElement('canvas'); c.width = w * olcek; c.height = h * olcek;
  const g = c.getContext('2d'); g.scale(olcek, olcek);
  return { c, g };
}
async function ligKart(g, lig, x, y, h) {
  const l = await resim(`program/lig/${lig}.png`); if (!l) return 0;
  const pad = h * 0.1, lh = h - pad * 2, lw = l.width * lh / l.height, w = lw + pad * 2, x0 = x - w;
  g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 18; g.shadowOffsetY = 4;
  kutu(g, x0, y, w, h, h * 0.18); g.fillStyle = '#fff'; g.fill(); g.restore();
  g.imageSmoothingQuality = 'high'; g.drawImage(l, x0 + pad, y + pad, lw, lh);
  return w;
}

// Ortak liste çizimi. ust: üst satır (lig renginde), baslik: büyük başlık; sutunlar: [[etiket, o => sayı]] (iki sütun);
// kutu: [etiket, o => sayı] (sağdaki renkli kutu); ters: kırmızı (en değersiz); not: alt satır yazısı
async function cizListe({ lig, ust: ustYazi, baslik, satirlar, sutunlar, kutu: [kutuEtiket, kutuDeger], ters = false, not, macYaz }) {
  await yazilar();
  const L = LIG[lig], W = 1080, H = 1350;
  const { c, g } = tuval(W, H);
  const z = g.createLinearGradient(0, 0, W, H); z.addColorStop(0, L.ana); z.addColorStop(0.55, L.koyu); z.addColorStop(1, '#03050c');
  g.fillStyle = z; g.fillRect(0, 0, W, H);
  const p = g.createRadialGradient(W - 80, 40, 10, W - 80, 40, 620); p.addColorStop(0, `${L.ikinci}88`); p.addColorStop(1, `${L.ikinci}00`);
  g.fillStyle = p; g.fillRect(0, 0, W, H);
  g.save(); g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 3;
  for (const [x, y, r] of [[W + 40, H + 40, 520], [W + 40, H + 40, 260], [-120, 120, 300]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
  g.restore();
  await ligKart(g, lig, W - 44, 52, 92);
  yaz(g, ustYazi, 54, 66, { boy: 48, font: anton, renk: L.acik, aralik: 1 });
  yaz(g, baslik, 52, 160, { boy: 92, font: anton, renk: '#fff', aralik: 1, enGenis: 720 });
  const X = { sira: 82, yuz: 148, ad: 200, s1: 716, s2: 826, deger: 958 };
  const ust = 222, alt = 1248, n = Math.max(satirlar.length, 1);
  const bas = ust + 12, h = Math.min(104, (alt - ust - 30) / n);
  const etiket = (t, x) => yaz(g, t, x, bas, { boy: 16, font: inter(700), renk: 'rgba(255,255,255,.5)', hiza: 'center', aralik: 1.5, enGenis: 120 });
  const sx = sutunlar.length === 1 ? [X.s2] : [X.s1, X.s2];
  sutunlar.forEach(([e], j) => etiket(e, sx[j])); etiket(kutuEtiket, X.deger);
  const renkSayi = v => (v > 0 ? '#5ee0a8' : v < 0 ? '#ff8a8a' : '#fff');
  for (let i = 0; i < satirlar.length; i++) {
    const o = satirlar[i], y = ust + 30 + i * h, yc = y + h / 2;
    kutu(g, 44, y + 4, W - 88, h - 8, 16);
    if (o.sira === 1) {
      const lz = g.createLinearGradient(44, 0, W - 44, 0);
      const r = ters ? '239,68,68' : '245,184,0';
      lz.addColorStop(0, `rgba(${r},.3)`); lz.addColorStop(1, `rgba(${r},.06)`); g.fillStyle = lz;
    } else g.fillStyle = 'rgba(255,255,255,.065)';
    g.fill();
    yaz(g, String(o.sira), X.sira, yc + 1, { boy: 34, font: barlow(800), renk: '#fff', hiza: 'center' });
    await yuzCiz(g, lig, o, X.yuz, yc, Math.min(38, h * 0.38));
    const adW = sx[0] - 60 - X.ad;
    yaz(g, o.ad, X.ad, yc - 13, { boy: 27, font: inter(800), renk: '#fff', enGenis: adW });
    yaz(g, `${o.takimAd}${macYaz ? ` · ${o.mac} maç` : ''}`, X.ad, yc + 19, { boy: 19, font: inter(600), renk: 'rgba(255,255,255,.62)', enGenis: adW });
    sutunlar.forEach(([, f], j) => { const v = f(o); yaz(g, isaretli(v), sx[j], yc + 1, { boy: 30, font: barlow(700), renk: renkSayi(v), hiza: 'center', enGenis: 96 }); });
    const kw = 128;
    kutu(g, X.deger - kw / 2, yc - h * 0.3, kw, h * 0.6, 12);
    const lz = g.createLinearGradient(X.deger - kw / 2, 0, X.deger + kw / 2, 0);
    if (ters) { lz.addColorStop(0, '#9f1d1d'); lz.addColorStop(1, '#ef4444'); } else { lz.addColorStop(0, L.ikinci2); lz.addColorStop(1, L.ikinci); }
    g.fillStyle = lz; g.fill();
    yaz(g, isaretli(kutuDeger(o)), X.deger, yc + 1, { boy: 40, font: barlow(800), renk: '#fff', hiza: 'center', enGenis: kw - 14 });
  }
  if (not) yaz(g, not, 48, 1296, { boy: 19, font: inter(600), renk: 'rgba(255,255,255,.62)', enGenis: 640 });
  await markaCiz(g, W - 48 - 24, 1296, 24);
  yaz(g, '@PotaAltıTV', W - 48 - 60, 1297, { boy: 21, font: inter(700), renk: '#fff', hiza: 'right' });
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
const donemYazisi = donem => (donem === 'sezon' ? 'SEZONUN' : `${donem}. HAFTANIN`);

// En değerli / değersiz +/-. satirlar: [{ sira, id, ad, takim (logo anahtarı), takimAd, mac, deger, sahada, kenarda }];
// donem: 'sezon' ya da hafta no; ters: en değersiz
export function gece({ lig, donem, satirlar, ters = false }) {
  const sezon = donem === 'sezon';
  return cizListe({ lig, ust: donemYazisi(donem), baslik: `EN ${ters ? 'DEĞERSİZ' : 'DEĞERLİ'} +/-`, satirlar, ters, macYaz: sezon,
    sutunlar: [['SAHADA', o => o.sahada], ['KENARDA', o => o.kenarda]], kutu: [sezon ? 'MAÇ BAŞI' : 'DEĞER', o => o.deger],
  });
}
// +/- liderleri (kullanıcı 2026-12-22; eskiden fantezi/artieksi.js şablonu; alt açıklama yok, kullanıcı 2026-12-21). satirlar: [{ sira, id, ad, takim, takimAd, mac, pm, fark }]
// Sezonda maç başı +/- ve maç farkı da; haftada yalnız maç farkı
export function artiEksi({ lig, donem, satirlar }) {
  const sezon = donem === 'sezon';
  return cizListe({ lig, ust: donemYazisi(donem), baslik: '+/- LİDERLERİ', satirlar, macYaz: sezon,
    sutunlar: sezon ? [['MAÇ BAŞI', o => (o.mac ? o.pm / o.mac : 0)], ['MAÇ FARKI', o => o.fark]] : [['MAÇ FARKI', o => o.fark]],
    kutu: ['+/-', o => o.pm] });
}
