// Pota Altı Kupası görselleri (yönetici, Kupa sayfasındaki 📤 / ⬇; kullanıcı 2026-12-05 "güzel bi tasarım"): 1080 genişlik, en az
// 1350 yükseklik (Instagram 4:5). Puan görselleriyle (puan-gorsel.js) aynı dil: koyu zemin, ligin rengi, Anton / Oswald.
// tur 'kupa': haftanın eşleşmeleri (kazanan parlak, kaybeden soluk; skor kategori sayısı). tur 'kupatablo': puan durumu
// (puan, G-B-M, son maçlar), play-off çizgisi.
import { yaziTipleri, yaz, yuvarlak, degrade, buyuk, GORSEL_LIGLERI } from './puan-gorsel.js';
import { markaYazilari, logoCiz, sosyalCiz } from '../marka.js';

const G = 1080, YMIN = 1350;
const ALTIN = ['#ffd75e', '#c99512'];
const MADALYA = [ALTIN, ['#e9eef3', '#9aa5b1'], ['#f0a66a', '#a55a24']];
const YESIL = '#3ddc84', KIRMIZI = '#ff6b6b', GRI = '#9aa5b1', SOLUK = 'rgba(255,255,255,0.55)';

function zemin(g, L, Y) {
  g.fillStyle = degrade(g, 0, 0, G * 0.4, Y, [L.zemin2, L.zemin1, L.zemin1]); g.fillRect(0, 0, G, Y);
  let isik = g.createRadialGradient(G * 0.5, 160, 0, G * 0.5, 160, 640);
  isik.addColorStop(0, `${L.vurgu}33`); isik.addColorStop(1, `${L.vurgu}00`);
  g.fillStyle = isik; g.fillRect(0, 0, G, Y);
  isik = g.createRadialGradient(G * 0.5, 120, 0, G * 0.5, 120, 340);
  isik.addColorStop(0, 'rgba(255,215,94,0.18)'); isik.addColorStop(1, 'rgba(255,215,94,0)');
  g.fillStyle = isik; g.fillRect(0, 0, G, Y);
  g.strokeStyle = 'rgba(255,255,255,0.03)'; g.lineWidth = 2;
  for (let i = -Y; i < G; i += 46) { g.beginPath(); g.moveTo(i, Y); g.lineTo(i + Y, 0); g.stroke(); }
}

// Başlık: logo, "POTA ALTI KUPASI · BSL FANTEZİ", büyük başlık, isteğe bağlı şerit. Döndürdüğü: içeriğin başladığı y
function baslikCiz(g, L, { ust, baslik, serit }) {
  logoCiz(g, 92, 92, 56);
  const ox = G / 2; // başlık alttaki kartlarla (VS / skor) aynı eksende (kullanıcı 2026-12-07)
  // Kupa simgesi + üst yazı
  g.font = '700 26px Oswald';
  const uw = g.measureText(ust).width;
  kupaSimgesi(g, ox - uw / 2 - 26, 54, 30);
  yaz(g, ust, ox + 8, 56, { font: '700 26px Oswald', renk: ALTIN[0], hiza: 'center' });
  yaz(g, buyuk(baslik), ox, 132, { font: '96px Anton', hiza: 'center', gen: 700, golge: true });
  if (!serit) return 212;
  g.font = '700 24px Oswald';
  const ew = Math.min(700, g.measureText(serit).width + 60);
  yuvarlak(g, ox - ew / 2, 194, ew, 44, 22); g.fillStyle = L.vurgu; g.fill();
  yaz(g, serit, ox, 217, { font: '700 24px Oswald', renk: L.zemin1, hiza: 'center', gen: ew - 40 });
  return 262;
}

// Basit kupa çizimi (altın)
function kupaSimgesi(g, cx, cy, h) {
  const w = h * 0.9;
  g.save();
  g.fillStyle = degrade(g, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, ALTIN);
  g.strokeStyle = ALTIN[0]; g.lineWidth = h * 0.09;
  // kulplar
  g.beginPath(); g.arc(cx - w * 0.36, cy - h * 0.18, h * 0.17, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
  g.beginPath(); g.arc(cx + w * 0.36, cy - h * 0.18, h * 0.17, -Math.PI * 0.5, Math.PI * 0.5); g.stroke();
  // gövde
  g.beginPath(); g.moveTo(cx - w * 0.36, cy - h * 0.48); g.lineTo(cx + w * 0.36, cy - h * 0.48);
  g.quadraticCurveTo(cx + w * 0.34, cy + h * 0.1, cx, cy + h * 0.14); g.quadraticCurveTo(cx - w * 0.34, cy + h * 0.1, cx - w * 0.36, cy - h * 0.48); g.fill();
  // ayak ve taban
  g.fillRect(cx - h * 0.05, cy + h * 0.12, h * 0.1, h * 0.18);
  yuvarlak(g, cx - w * 0.26, cy + h * 0.3, w * 0.52, h * 0.16, h * 0.04); g.fill();
  g.restore();
}

const tuval = Y => { const c = document.createElement('canvas'); c.width = G; c.height = Y; return c; };
const blob = c => new Promise(ok => c.toBlob(ok, 'image/png'));

// Haftanın eşleşmeleri. maclar: [{ ev: { ad, menajer }, dep: { ad, menajer } | null (haftanın ortalaması), a, b, berabere }]
export async function kupaHaftaGorseli({ lig = 'bsl', baslik, ust, serit, not, maclar }) {
  const L = GORSEL_LIGLERI[lig] ?? GORSEL_LIGLERI.bsl;
  await Promise.all([yaziTipleri(), markaYazilari()]);
  const altBosluk = not ? 120 : 92;
  const basY = serit ? 262 : 212;
  const kartH = Math.max(108, Math.min(128, (YMIN - basY - altBosluk - 24) / Math.max(1, maclar.length) - 14));
  const Y = Math.max(YMIN, Math.ceil(basY + 24 + maclar.length * (kartH + 14) + altBosluk));
  const c = tuval(Y), g = c.getContext('2d');
  zemin(g, L, Y);
  let y = baslikCiz(g, L, { ust, baslik, serit }) + 24;
  const x = 50, w = G - 100, skorW = 250, cx = G / 2;
  for (const m of maclar) {
    const fikstur = m.a == null; // oynanmamış hafta: skor yerine VS
    const evK = !fikstur && m.a > m.b, depK = !fikstur && m.b > m.a;
    g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 22; g.shadowOffsetY = 8;
    yuvarlak(g, x, y, w, kartH, 22); g.fillStyle = degrade(g, x, y, x, y + kartH, ['rgba(255,255,255,0.11)', 'rgba(255,255,255,0.04)']); g.fill();
    g.restore();
    // Kazanan tarafta ince altın şerit
    g.save(); yuvarlak(g, x, y, w, kartH, 22); g.clip();
    if (evK || depK) {
      const sx = evK ? x : x + w - 8;
      g.fillStyle = degrade(g, 0, y, 0, y + kartH, [ALTIN[0], ALTIN[1]]); g.fillRect(sx, y, 8, kartH);
      const p = g.createRadialGradient(evK ? x : x + w, y + kartH / 2, 0, evK ? x : x + w, y + kartH / 2, 380);
      p.addColorStop(0, 'rgba(255,215,94,0.14)'); p.addColorStop(1, 'rgba(255,215,94,0)');
      g.fillStyle = p; g.fillRect(x, y, w, kartH);
    }
    g.restore();
    g.save(); yuvarlak(g, x + 1, y + 1, w - 2, kartH - 2, 21); g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,0.10)'; g.stroke(); g.restore();
    const orta = y + kartH / 2;
    const adGen = (w - skorW) / 2 - 56;
    const takim = (t, sag, kazandi, kaybetti) => {
      const tx = sag ? x + w - 34 : x + 34, hiza = sag ? 'right' : 'left';
      const renk = kaybetti ? 'rgba(255,255,255,0.55)' : '#ffffff';
      if (!t) { yaz(g, 'HAFTANIN ORTALAMASI', tx, orta, { font: 'italic 600 26px Oswald', renk: SOLUK, hiza, gen: adGen }); return; }
      yaz(g, buyuk(t.ad), tx, orta - (t.menajer ? 12 : 0), { font: `${kazandi ? 38 : 34}px Anton`, renk, hiza, gen: adGen, golge: kazandi });
      if (t.menajer) yaz(g, t.menajer, tx, orta + 26, { font: '500 18px Montserrat', renk: 'rgba(255,255,255,0.45)', hiza, gen: adGen });
    };
    takim(m.ev, false, evK, depK);
    takim(m.dep, true, depK, evK);
    // Skor kapsülü
    const sy = orta - (m.berabere ? 10 : 0);
    g.save(); yuvarlak(g, cx - skorW / 2 + 30, sy - 38, skorW - 60, 76, 38); g.fillStyle = 'rgba(0,0,0,0.32)'; g.fill(); g.restore();
    const renk = k => (k ? ALTIN[0] : 'rgba(255,255,255,0.7)');
    if (fikstur) yaz(g, 'VS', cx, sy + 3, { font: '48px Anton', renk: 'rgba(255,255,255,0.7)', hiza: 'center' });
    else {
      yaz(g, String(m.a), cx - 26, sy + 3, { font: '58px Anton', renk: renk(evK), hiza: 'right' });
      yaz(g, '–', cx, sy + 1, { font: '44px Anton', renk: 'rgba(255,255,255,0.45)', hiza: 'center' });
      yaz(g, String(m.b), cx + 26, sy + 3, { font: '58px Anton', renk: renk(depK), hiza: 'left' });
    }
    if (m.berabere) yaz(g, `${m.berabere} BERABERE`, cx, sy + 52, { font: '600 16px Oswald', renk: 'rgba(255,255,255,0.5)', hiza: 'center' });
    y += kartH + 14;
  }
  if (not) yaz(g, not, G / 2, Y - 96, { font: '500 18px Montserrat', renk: 'rgba(255,255,255,0.5)', hiza: 'center', gen: G - 120 });
  sosyalCiz(g, G / 2, Y - 42, 32);
  return blob(c);
}

// Puan durumu. satirlar: [{ sira, ad, menajer, g, b, m (kategori), mg (kazanılan maç), son: maç maç ['G','B','M'…] }]; playoff: ilk kaç takım (çizgi)
export async function kupaTabloGorseli({ lig = 'bsl', baslik, ust, serit, satirlar, playoff = 8, not }) {
  const L = GORSEL_LIGLERI[lig] ?? GORSEL_LIGLERI.bsl;
  await Promise.all([yaziTipleri(), markaYazilari()]);
  const basY = serit ? 262 : 212, altBosluk = not ? 120 : 92;
  const satirH = Math.max(46, Math.min(66, (YMIN - basY - 70 - altBosluk - 60) / Math.max(1, satirlar.length)));
  const ara = satirlar.length > playoff ? 30 : 0; // play-off çizgisi ve etiketi için boşluk
  const Y = Math.max(YMIN, Math.ceil(basY + 70 + satirlar.length * satirH + ara + 30 + altBosluk));
  const c = tuval(Y), g = c.getContext('2d');
  zemin(g, L, Y);
  let y = baslikCiz(g, L, { ust, baslik, serit }) + 22;
  const x = 50, w = G - 100;
  const sut = { ad: x + 100, son: 560, g: 790, b: 855, m: 915, mg: 984 };
  const bas = (m, xx, hiza = 'center') => yaz(g, m, xx, y + 14, { font: '600 17px Oswald', renk: 'rgba(255,255,255,0.45)', hiza });
  bas('TAKIM', sut.ad, 'left'); bas('SON MAÇLAR', sut.son, 'left'); bas('G', sut.g); bas('B', sut.b); bas('M', sut.m); bas('GALİBİYET', sut.mg);
  y += 40;
  satirlar.forEach((s, k) => {
    const orta = y + satirH / 2;
    const ilk = s.sira <= 3;
    g.save(); yuvarlak(g, x, y + 3, w, satirH - 6, 14);
    g.fillStyle = ilk ? degrade(g, x, 0, x + w, 0, [`${MADALYA[s.sira - 1][0]}2a`, 'rgba(255,255,255,0.05)'])
      : k % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.085)';
    g.fill(); g.restore();
    // Sıra: ilk üç madalya rengi daire
    if (ilk) {
      const [acik, koyu] = MADALYA[s.sira - 1], r = satirH * 0.32;
      g.beginPath(); g.arc(x + 44, orta, r, 0, Math.PI * 2); g.fillStyle = degrade(g, 0, orta - r, 0, orta + r, [acik, koyu]); g.fill();
      yaz(g, String(s.sira), x + 44, orta + 2, { font: `${Math.round(r * 1.15)}px Anton`, renk: '#1a1206', hiza: 'center' });
    } else {
      yaz(g, String(s.sira), x + 44, orta + 1, { font: `${Math.round(satirH * 0.5)}px Anton`, renk: s.sira <= playoff ? '#ffffff' : 'rgba(255,255,255,0.55)', hiza: 'center' });
    }
    const aw = yaz(g, buyuk(s.ad), sut.ad, orta + 1, { font: `700 ${Math.round(satirH * 0.44)}px Oswald`, gen: sut.son - sut.ad - 30 });
    if (s.menajer && sut.ad + aw + 14 < sut.son - 70) {
      yaz(g, s.menajer, sut.ad + aw + 14, orta + 2, { font: '500 16px Montserrat', renk: 'rgba(255,255,255,0.45)', gen: sut.son - 30 - (sut.ad + aw + 14) });
    }
    // Son maçlar: G yeşil, B gri, M kırmızı (en fazla 5, en yenisi sağda)
    const son = (s.son ?? []).slice(-5), r = Math.min(13, satirH * 0.22);
    son.forEach((h, i) => {
      const px = sut.son + r + i * (r * 2 + 8);
      g.beginPath(); g.arc(px, orta, r, 0, Math.PI * 2); g.fillStyle = h === 'G' ? YESIL : h === 'M' ? KIRMIZI : GRI; g.fill();
      yaz(g, h, px, orta + 1, { font: `700 ${Math.round(r * 1.1)}px Oswald`, renk: '#0b0618', hiza: 'center' });
    });
    yaz(g, String(s.g), sut.g, orta + 2, { font: `${Math.round(satirH * 0.56)}px Anton`, renk: ilk ? MADALYA[s.sira - 1][0] : L.vurgu, hiza: 'center' });
    for (const a of ['b', 'm', 'mg']) yaz(g, String(s[a]), sut[a], orta + 1, { font: `600 ${Math.round(satirH * 0.4)}px Oswald`, renk: 'rgba(255,255,255,0.8)', hiza: 'center' });
    y += satirH;
    // Play-off çizgisi
    if (s.sira === playoff && k < satirlar.length - 1) {
      g.save(); g.setLineDash([10, 8]); g.strokeStyle = ALTIN[0]; g.globalAlpha = 0.7; g.lineWidth = 2;
      const cy = y + ara / 2;
      g.beginPath(); g.moveTo(x + 10, cy); g.lineTo(G / 2 - 90, cy); g.moveTo(G / 2 + 90, cy); g.lineTo(x + w - 10, cy); g.stroke(); g.restore();
      yaz(g, `▲ PLAY-OFF · İLK ${playoff}`, G / 2, cy + 1, { font: '700 17px Oswald', renk: ALTIN[0], hiza: 'center' });
      y += ara;
    }
  });
  if (not) yaz(g, not, G / 2, Y - 96, { font: '500 18px Montserrat', renk: 'rgba(255,255,255,0.5)', hiza: 'center', gen: G - 120 });
  sosyalCiz(g, G / 2, Y - 42, 32);
  return blob(c);
}

// Tek kupa maçı (kullanıcı 2026-12-07: herkes maçını paylaşabilsin): skor, 9 kategori (kazanan altın), iki takımın box score'u.
// ev/dep: { ad, menajer } (dep null: haftanın ortalaması); kategoriler: [{ ad, ev, dep, kazanan: 1 | -1 | 0 }] (ev/dep yazı);
// kutular: [{ ad, durum, oyuncular: [{ ad, yedek, sayildi, durum, d: [DK, SY, RB, AS, TÇ, BL, TK, 3S, SH, SA, VP] }], toplam: [...] }]
// parca (Instagram 4:5 kaydırmalı gönderi, kullanıcı 2026-12-13): 'ust' yalnız skor ve kategoriler, 'kutu' yalnız box score'lar; ikisi de 1080×1350
export async function kupaMacGorseli({ lig = 'bsl', baslik, ust, serit, not, ev, dep, a, b, berabere, kategoriler, kutular, parca }) {
  const L = GORSEL_LIGLERI[lig] ?? GORSEL_LIGLERI.bsl;
  await Promise.all([yaziTipleri(), markaYazilari()]);
  const ustVar = parca !== 'kutu', kutuVar = parca !== 'ust';
  if (!kutuVar) kutular = [];
  const basY = serit ? 262 : 212, katH = parca === 'ust' ? 78 : 46, buyut = parca === 'ust' ? 1.3 : 1;
  const altBosluk = not ? 120 : 92;
  const ustYuk = ustVar ? 150 + kategoriler.length * katH + 10 + 18 : 0;
  // 4:5'te box score'lar sığmazsa satırlar sıkışır
  const satirSayisi = kutular.reduce((t, k) => t + k.oyuncular.length + 1, 0);
  const satirH = parca === 'kutu' ? Math.min(42, Math.floor((YMIN - basY - 24 - altBosluk - kutular.length * (64 + 34 + 20 + 18)) / Math.max(1, satirSayisi))) : 38;
  const kutuH = k => 64 + 34 + (k.oyuncular.length + 1) * satirH + 20;
  const icerik = ustYuk + kutular.reduce((t, k) => t + kutuH(k) + 18, 0);
  const Y = parca ? YMIN : Math.max(YMIN, Math.ceil(basY + 24 + icerik + 12 + altBosluk));
  const c = tuval(Y), g = c.getContext('2d');
  zemin(g, L, Y);
  let y = baslikCiz(g, L, { ust, baslik, serit }) + 24;
  if (parca) y += Math.max(0, Math.floor((Y - altBosluk - y - icerik) / 2));
  const x = 50, w = G - 100, cx = G / 2;
  const kart = (yy, hh) => {
    g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 22; g.shadowOffsetY = 8;
    yuvarlak(g, x, yy, w, hh, 22); g.fillStyle = degrade(g, x, yy, x, yy + hh, ['rgba(255,255,255,0.11)', 'rgba(255,255,255,0.04)']); g.fill(); g.restore();
    g.save(); yuvarlak(g, x + 1, yy + 1, w - 2, hh - 2, 21); g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,0.10)'; g.stroke(); g.restore();
  };
  // Skor ve kategoriler tek kartta
  const ustH = 150 + kategoriler.length * katH + 10;
  if (ustVar) {
  kart(y, ustH);
  const evK = a > b, depK = b > a, adGen = 330;
  const takim = (t, sag, kazandi, kaybetti) => {
    const tx = sag ? x + w - 34 : x + 34, hiza = sag ? 'right' : 'left', orta = y + 62;
    const renk = kaybetti ? 'rgba(255,255,255,0.55)' : '#ffffff';
    if (!t) { yaz(g, 'HAFTANIN ORTALAMASI', tx, orta, { font: 'italic 600 26px Oswald', renk: SOLUK, hiza, gen: adGen }); return; }
    yaz(g, buyuk(t.ad), tx, orta - (t.menajer ? 12 : 0), { font: `${kazandi ? 40 : 36}px Anton`, renk, hiza, gen: adGen, golge: kazandi });
    if (t.menajer) yaz(g, t.menajer, tx, orta + 28, { font: '500 18px Montserrat', renk: 'rgba(255,255,255,0.45)', hiza, gen: adGen });
  };
  takim(ev, false, evK, depK); takim(dep, true, depK, evK);
  const sy = y + 62, renk = k => (k ? ALTIN[0] : 'rgba(255,255,255,0.7)');
  g.save(); yuvarlak(g, cx - 95, sy - 40, 190, 80, 40); g.fillStyle = 'rgba(0,0,0,0.32)'; g.fill(); g.restore();
  yaz(g, String(a), cx - 26, sy + 3, { font: '62px Anton', renk: renk(evK), hiza: 'right' });
  yaz(g, '–', cx, sy + 1, { font: '46px Anton', renk: 'rgba(255,255,255,0.45)', hiza: 'center' });
  yaz(g, String(b), cx + 26, sy + 3, { font: '62px Anton', renk: renk(depK), hiza: 'left' });
  if (berabere) yaz(g, `${berabere} KATEGORİ BERABERE`, cx, sy + 62, { font: '600 16px Oswald', renk: 'rgba(255,255,255,0.5)', hiza: 'center' });
  let ky = y + 150;
  kategoriler.forEach((k, i) => {
    const orta = ky + katH / 2;
    if (i % 2 === 0) { g.save(); yuvarlak(g, x + 24, ky + 3, w - 48, katH - 6, 12); g.fillStyle = 'rgba(255,255,255,0.045)'; g.fill(); g.restore(); }
    const deger = (v, xx, hiza, kazandi) => yaz(g, v, xx, orta + 1, { font: kazandi ? `700 ${Math.round(26 * buyut)}px Oswald` : `600 ${Math.round(24 * buyut)}px Oswald`, renk: kazandi ? ALTIN[0] : 'rgba(255,255,255,0.75)', hiza });
    deger(k.ev, cx - 150 * buyut, 'right', k.kazanan > 0);
    yaz(g, k.ad.toLocaleUpperCase('tr'), cx, orta + 1, { font: `600 ${Math.round(18 * buyut)}px Oswald`, renk: 'rgba(255,255,255,0.5)', hiza: 'center' });
    deger(k.dep, cx + 150 * buyut, 'left', k.kazanan < 0);
    if (k.kazanan) { g.beginPath(); g.arc(k.kazanan > 0 ? cx - 112 * buyut : cx + 112 * buyut, orta, 5 * buyut, 0, Math.PI * 2); g.fillStyle = ALTIN[0]; g.fill(); }
    ky += katH;
  });
  y += ustH + 18;
  }
  // Box score'lar
  const BAS = ['DK', 'SY', 'RB', 'AS', 'TÇ', 'BL', 'TK', '3S', 'SH', 'SA', 'VP'];
  const adX = x + 28, ilkSut = x + 330, sutW = (x + w - 28 - ilkSut) / BAS.length;
  const sutX = j => ilkSut + sutW * (j + 0.5);
  for (const k of kutular) {
    const hh = kutuH(k);
    kart(y, hh);
    yaz(g, buyuk(k.ad), adX, y + 36, { font: '32px Anton', gen: 560 });
    if (k.durum) yaz(g, k.durum, x + w - 28, y + 38, { font: '500 18px Montserrat', renk: 'rgba(255,255,255,0.5)', hiza: 'right' });
    let yy = y + 64;
    yaz(g, 'OYUNCU', adX, yy + 17, { font: '600 16px Oswald', renk: 'rgba(255,255,255,0.45)' });
    BAS.forEach((t, j) => yaz(g, t, sutX(j), yy + 17, { font: '600 16px Oswald', renk: 'rgba(255,255,255,0.45)', hiza: 'center' }));
    yy += 34;
    for (const o of k.oyuncular) {
      const r = o.sayildi ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.35)';
      const aw = yaz(g, o.ad, adX, yy + satirH / 2 + 1, { font: '600 21px Oswald', renk: r, gen: 250 });
      const ek = o.yedek ? 'Y' : '';
      if (ek) {
        const ex = adX + aw + 10;
        g.save(); g.beginPath(); g.arc(ex + 10, yy + satirH / 2, 10, 0, Math.PI * 2); g.fillStyle = o.sayildi ? `${L.vurgu}` : 'rgba(255,255,255,0.18)'; g.fill(); g.restore();
        yaz(g, ek, ex + 10, yy + satirH / 2 + 1, { font: '700 13px Oswald', renk: L.zemin1, hiza: 'center' });
      }
      if (o.durum) yaz(g, o.durum, adX + aw + (ek ? 36 : 10), yy + satirH / 2 + 1, { font: '500 15px Montserrat', renk: o.durum === '● canlı' ? KIRMIZI : 'rgba(255,255,255,0.4)' });
      o.d.forEach((v, j) => yaz(g, String(v), sutX(j), yy + satirH / 2 + 1, { font: j === BAS.length - 1 ? '700 22px Oswald' : '600 20px Oswald', renk: j === BAS.length - 1 && o.sayildi ? L.vurgu : r, hiza: 'center' }));
      yy += satirH;
    }
    // Sayılanların toplamı
    g.save(); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(adX, yy + 2); g.lineTo(x + w - 28, yy + 2); g.stroke(); g.restore();
    yaz(g, k.toplamAd ?? 'SAYILAN', adX, yy + satirH / 2 + 3, { font: '700 20px Oswald', renk: ALTIN[0] });
    (k.toplam ?? []).forEach((v, j) => v !== '' && yaz(g, String(v), sutX(j), yy + satirH / 2 + 3, { font: '700 20px Oswald', renk: ALTIN[0], hiza: 'center' }));
    y += hh + 18;
  }
  if (not) yaz(g, not, G / 2, Y - 96, { font: '500 18px Montserrat', renk: 'rgba(255,255,255,0.5)', hiza: 'center', gen: G - 120 });
  sosyalCiz(g, G / 2, Y - 42, 32);
  return blob(c);
}
