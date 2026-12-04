// Fantezi kadro görseli (kullanıcı 2026-12-05: "her takım için ayrı kadro görseli"): 1080x1350 (Instagram 4:5).
// Üstte takım adı ve dizilişi, ortada saha (potaya yakın sırada Ön'ler, arkada Arka'lar), altta yedek kulübesi,
// en altta ilk 5 ve kadronun VP ortalaması toplamı. Oyuncu fotoğrafı dekupe tam boy (data/<lig>/foto): belden yukarısı kullanılır.
import { markaYazilari, logoCiz, sosyalCiz } from '../marka.js';
import { yaziTipleri, yaz, yuvarlak, degrade, buyuk, sayi, GORSEL_LIGLERI } from './puan-gorsel.js';

const G = 1080, Y = 1350;
const SOLUK = 'rgba(255,255,255,0.62)';
const TURUNCU = '#ff9f43', MAVI = '#5aa9ff';

// Oyuncu adları büyük harfle ama Türkçe İ olmadan (kullanıcı 2026-12-05: "oyuncularda büyük İ kullanma"): DARIO SARIC
// Türk oyuncunun adı Türkçe büyük harfle (KENAN SİPAHİ), yabancınınki İ'siz (DARIO SARIC)
const adBuyuk = (s, turk = false) => (turk ? String(s ?? '').toLocaleUpperCase('tr') : String(s ?? '').toUpperCase());
function kisaAdB(ad, turk = false) {
  const k = String(ad ?? '').trim().split(/\s+/);
  if (k.length < 2) return adBuyuk(ad, turk);
  const ek = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(k.at(-1)) && k.length > 2 ? 2 : 1;
  return adBuyuk(`${k[0][0]}. ${k.slice(-ek).join(' ')}`, turk);
}
const resim = src => new Promise(ok => {
  if (!src) return ok(null);
  const i = new Image();
  i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src;
});

// Oyuncu fotoğrafı (kullanıcı 2026-12-05: "fotoların tepeleri hep hiza olsun", "beyaz olmasın çevresini kes"):
// dekupe değilse (köşeler opak) kenardan dolgu ile arka plan rengi silinir; sonra başın tepesi (top) ve baş ortası (cx) ölçülür
async function foto(src) {
  const img = await resim(src);
  if (!img) return null;
  const W = img.width, H = img.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const v = g.getImageData(0, 0, W, H), d = v.data;
  const a = (x, y) => d[(y * W + x) * 4 + 3];
  if (a(0, 0) > 200 && a(W - 1, 0) > 200) {
    // Arka plan rengi: üst köşelerin ortalaması; kenarlardan başlayıp ona yakın pikselleri sil, sınırı yumuşat
    const kose = [[0, 0], [W - 1, 0], [2, 2], [W - 3, 2]].map(([x, y]) => (y * W + x) * 4);
    const bg = [0, 1, 2].map(k => kose.reduce((t, i) => t + d[i + k], 0) / kose.length);
    const fark = i => Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2]);
    const TOL = 38, YUMUSAK = 70;
    const gor = new Uint8Array(W * H), yigin = [];
    const it = (x, y) => { const j = y * W + x; if (!gor[j] && fark(j * 4) < TOL) { gor[j] = 1; yigin.push(j); } };
    for (let x = 0; x < W; x++) { it(x, 0); }
    for (let y = 0; y < H; y++) { it(0, y); it(W - 1, y); }
    while (yigin.length) {
      const j = yigin.pop(), x = j % W, y = (j - x) / W;
      d[j * 4 + 3] = 0;
      if (x > 0) it(x - 1, y); if (x < W - 1) it(x + 1, y); if (y > 0) it(x, y - 1); if (y < H - 1) it(x, y + 1);
    }
    // Silinen alana komşu, arka plana yakın pikseller yarı saydam
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const j = y * W + x;
      if (gor[j] || !(gor[j - 1] || gor[j + 1] || gor[j - W] || gor[j + W])) continue;
      const f = fark(j * 4);
      if (f < YUMUSAK) d[j * 4 + 3] = Math.round(255 * (f - TOL) / (YUMUSAK - TOL)) | 0;
    }
    g.putImageData(v, 0, 0);
  }
  // Başın tepesi: genişliği görselin %3'ünü geçen ilk satır (tek tük saç teli sayılmaz); baş ortası: sonraki %8'lik dilimin ortası
  let top = 0;
  const satir = y => { let l = -1, r = -1; for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 100) { if (l < 0) l = x; r = x; } return [l, r]; };
  for (let y = 0; y < H; y++) { const [l, r] = satir(y); if (l >= 0 && r - l > W * 0.03) { top = y; break; } }
  let ts = 0, n = 0;
  for (let y = top; y < Math.min(H, top + W * 0.25); y += 2) { const [l, r] = satir(y); if (l >= 0) { ts += (l + r) / 2; n++; } }
  // Ölçek: boyun genişliği (başın altındaki en dar satır, omuzlardan önce) bütün fotoğraflarda aynı olsun; saçtan etkilenmez.
  // Fotoğrafların çoğunda boyun genişliğin ~%22'si; yakın çekimlerde daha geniş, onlar küçültülür
  let basMax = 0, boyun = 0;
  for (let y = top; y < Math.min(H, top + W * 0.8); y++) {
    const [l, r] = satir(y), w = l < 0 ? 0 : r - l;
    if (y < top + W * 0.12) { basMax = Math.max(basMax, w); continue; }
    if (w > basMax * 1.5) break;
    if (!boyun || w < boyun) boyun = w;
  }
  c.top = top; c.cx = n ? ts / n : W / 2;
  c.carpan = boyun ? Math.min(2.2, Math.max(0.8, boyun / W / 0.22)) : 1;
  return c;
}
// Fotoğrafı (x, y, w, h) kutusuna çizer: başın tepesi kutunun üstünden ust px aşağıda, baş yatayda ortada, ölçek
// görsel genişliğinin olcek'i kadarı kutu genişliğine sığar (bütün fotoğraflarda aynı oran; tepeler hizalı)
function basCiz(g, img, x, y, w, h, { olcek = 0.78, ust = 8 } = {}) {
  const kesW = img.width * olcek * (img.carpan ?? 1), k = kesW / w;
  const sx = img.cx - kesW / 2, sy = img.top - ust * k;
  g.drawImage(img, sx, sy, kesW, h * k, x, y, w, h);
}
function govde(g, img, x, y, w, h) { basCiz(g, img, x, y, w, h, { olcek: 0.62, ust: 6 }); }

function mevkiCipi(g, mevki, x, y) {
  const on = mevki === 'on';
  const metin = on ? 'ÖN' : 'ARKA';
  g.font = '700 20px Oswald';
  const w = g.measureText(metin).width + 22;
  yuvarlak(g, x, y, w, 30, 15); g.fillStyle = on ? 'rgba(255,159,67,0.18)' : 'rgba(90,169,255,0.18)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = on ? TURUNCU : MAVI; g.stroke();
  yaz(g, metin, x + w / 2, y + 16, { font: '700 20px Oswald', renk: on ? TURUNCU : MAVI, hiza: 'center' });
  return w;
}
function trCipi(g, x, y) {
  yuvarlak(g, x, y, 44, 30, 8); g.fillStyle = '#e30a17'; g.fill();
  yaz(g, 'TR', x + 22, y + 16, { font: '700 19px Oswald', hiza: 'center' });
}

// Sahadaki As kartı
function asKarti(g, L, o, x, y, w, h) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 26; g.shadowOffsetY = 10;
  yuvarlak(g, x, y, w, h, 24); g.fillStyle = degrade(g, x, y, x, y + h, ['#1f1240', '#120a26']); g.fill();
  g.restore();
  const fh = 188;
  g.save(); yuvarlak(g, x, y, w, h, 24); g.clip();
  // Fotoğrafın arkasında lig renginde ışık
  const isik = g.createRadialGradient(x + w / 2, y + fh * 0.62, 10, x + w / 2, y + fh * 0.62, w * 0.75);
  isik.addColorStop(0, `${L.vurgu}66`); isik.addColorStop(1, `${L.vurgu}00`);
  g.fillStyle = isik; g.fillRect(x, y, w, fh);
  if (o.img) govde(g, o.img, x + 18, y + 10, w - 36, fh - 10);
  else yaz(g, (o.ad ?? '?').split(/\s+/).map(s => s[0]).join('').slice(0, 2), x + w / 2, y + fh / 2, { font: '80px Anton', renk: 'rgba(255,255,255,0.35)', hiza: 'center' });
  // Fotoğrafın altı karta yumuşakça geçer
  g.fillStyle = degrade(g, x, y + fh - 70, x, y + fh, ['rgba(18,10,38,0)', '#170d31']); g.fillRect(x, y + fh - 70, w, 70);
  g.restore();
  g.save(); yuvarlak(g, x + 1, y + 1, w - 2, h - 2, 23); g.lineWidth = 2; g.strokeStyle = `${L.vurgu}55`; g.stroke(); g.restore();
  if (o.no) yaz(g, `#${o.no}`, x + w - 16, y + fh - 22, { font: '700 26px Oswald', renk: 'rgba(255,255,255,0.85)', hiza: 'right' });
  yaz(g, adBuyuk(o.ad).length > 17 ? kisaAdB(o.ad, o.turk) : adBuyuk(o.ad, o.turk), x + w / 2, y + fh + 24, { font: '700 29px Oswald', hiza: 'center', gen: w - 24 });
  // Kulüp: logo + kısaltma
  const ky = y + fh + 58;
  g.font = '600 21px Montserrat';
  const kod = o.kod || '';
  const tw = g.measureText(kod).width, lw = o.logo ? 30 : 0;
  const bx = x + w / 2 - (lw + (lw ? 8 : 0) + tw) / 2;
  if (o.logo) g.drawImage(o.logo, bx, ky - 15, 30, 30);
  yaz(g, kod, bx + lw + (lw ? 8 : 0), ky + 1, { font: '600 21px Montserrat', renk: SOLUK });
  // VP ortalaması
  const vy = y + h - 30;
  g.font = '42px Anton';
  const vp = sayi(o.vp), vw = g.measureText(vp).width;
  g.font = '600 19px Montserrat';
  const ew = g.measureText(' VP ort.').width;
  const vx = x + w / 2 - (vw + ew) / 2;
  yaz(g, vp, vx, vy, { font: '42px Anton', renk: L.vurgu });
  yaz(g, ' VP ort.', vx + vw, vy + 6, { font: '600 19px Montserrat', renk: SOLUK });
}

// Kulübedeki yedek kartı (yatay: solda fotoğraf, sağda bilgiler)
function yedekKarti(g, L, o, x, y, w, h) {
  yuvarlak(g, x, y, w, h, 20); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.12)'; g.stroke();
  const fw = 112;
  g.save(); yuvarlak(g, x, y, w, h, 20); g.clip();
  const isik = g.createRadialGradient(x + fw / 2 + 8, y + h * 0.6, 4, x + fw / 2 + 8, y + h * 0.6, fw);
  isik.addColorStop(0, `${L.vurgu}55`); isik.addColorStop(1, `${L.vurgu}00`);
  g.fillStyle = isik; g.fillRect(x, y, fw + 30, h);
  if (o.img) govde(g, o.img, x + 6, y + 8, fw, h - 8);
  g.restore();
  const tx = x + fw + 18, gen = w - fw - 30;
  yaz(g, kisaAdB(o.ad, o.turk), tx, y + 34, { font: '700 25px Oswald', gen });
  let cx = tx;
  if (o.logo) { g.drawImage(o.logo, cx, y + 56, 24, 24); cx += 30; }
  yaz(g, o.kod || '', cx, y + 69, { font: '600 18px Montserrat', renk: SOLUK });
  g.font = '38px Anton';
  const vp = sayi(o.vp), vw = g.measureText(vp).width;
  yaz(g, vp, tx, y + h - 34, { font: '38px Anton', renk: L.vurgu });
  yaz(g, ' VP ort.', tx + vw, y + h - 29, { font: '600 17px Montserrat', renk: SOLUK });
}
function mevkiCipiKucuk(g, mevki, x, y) {
  const on = mevki === 'on';
  const metin = on ? 'ÖN' : 'ARKA';
  g.font = '700 16px Oswald';
  const w = g.measureText(metin).width + 16;
  yuvarlak(g, x, y, w, 26, 13); g.lineWidth = 2; g.strokeStyle = on ? TURUNCU : MAVI; g.stroke();
  yaz(g, metin, x + w / 2, y + 14, { font: '700 16px Oswald', renk: on ? TURUNCU : MAVI, hiza: 'center' });
  return w;
}

// Saha çizgileri: pota üstte (Ön'ler potaya yakın sırada)
function sahaCiz(g, L, x, y, w, h) {
  g.save();
  yuvarlak(g, x, y, w, h, 30);
  g.fillStyle = degrade(g, x, y, x, y + h, ['rgba(164,108,255,0.16)', 'rgba(164,108,255,0.05)']); g.fill();
  g.clip();
  // Parke izleri
  g.strokeStyle = 'rgba(255,255,255,0.025)'; g.lineWidth = 2;
  for (let i = x + 40; i < x + w; i += 56) { g.beginPath(); g.moveTo(i, y); g.lineTo(i, y + h); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 3;
  const cx = x + w / 2;
  // Boyalı alan, serbest atış yayı, üçlük çizgisi, pota
  g.strokeRect(cx - 120, y - 4, 240, 250);
  g.beginPath(); g.arc(cx, y + 246, 90, 0, Math.PI); g.stroke();
  g.beginPath(); g.moveTo(x + 70, y - 4); g.lineTo(x + 70, y + 120); g.stroke();
  g.beginPath(); g.moveTo(x + w - 70, y - 4); g.lineTo(x + w - 70, y + 120); g.stroke();
  g.beginPath(); g.ellipse(cx, y + 120, w / 2 - 70, 330, 0, 0, Math.PI); g.stroke();
  g.beginPath(); g.arc(cx, y + 40, 18, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(cx - 45, y + 18); g.lineTo(cx + 45, y + 18); g.stroke();
  g.restore();
  g.save(); yuvarlak(g, x + 1, y + 1, w - 2, h - 2, 29); g.lineWidth = 2; g.strokeStyle = `${L.vurgu}44`; g.stroke(); g.restore();
}

// takim: { ad, as: [o], yedek: [o] }; o: { ad, kod, vp, mevki: 'on'|'arka', turk, no, foto (adres), logo (adres) }
export async function kadroGorseli({ lig = 'bsl', takim, altYazi = '', duzen = 'secim' }) {
  if (duzen === 'secim') return secimGorseli({ lig, takim, altYazi });
  const L = GORSEL_LIGLERI[lig] ?? GORSEL_LIGLERI.bsl;
  await Promise.all([yaziTipleri(), markaYazilari()]);
  const hepsi = [...takim.as, ...takim.yedek];
  await Promise.all(hepsi.map(async o => { [o.img, o.logo] = await Promise.all([foto(o.foto), resim(o.logoAdresi)]); }));
  const c = document.createElement('canvas'); c.width = G; c.height = Y;
  const g = c.getContext('2d');

  // ---- Zemin
  g.fillStyle = degrade(g, 0, 0, G * 0.4, Y, [L.zemin2, L.zemin1, L.zemin1]); g.fillRect(0, 0, G, Y);
  const isik = g.createRadialGradient(G * 0.5, 520, 0, G * 0.5, 520, 700);
  isik.addColorStop(0, `${L.vurgu}26`); isik.addColorStop(1, `${L.vurgu}00`);
  g.fillStyle = isik; g.fillRect(0, 0, G, Y);
  g.strokeStyle = 'rgba(255,255,255,0.03)'; g.lineWidth = 2;
  for (let i = -Y; i < G; i += 46) { g.beginPath(); g.moveTo(i, Y); g.lineTo(i + Y, 0); g.stroke(); }

  // ---- Başlık
  logoCiz(g, 92, 92, 56);
  const ox = G / 2 + 40;
  yaz(g, L.ad, ox, 44, { font: '700 26px Oswald', renk: L.vurgu, hiza: 'center' });
  yaz(g, buyuk(takim.ad), ox, 126, { font: '80px Anton', hiza: 'center', gen: 820, golge: true });
  const on = takim.as.filter(o => o.mevki === 'on').length;
  const serit = altYazi || `KADRO · ${on} ÖN + ${takim.as.length - on} ARKA`;
  g.font = '700 25px Oswald';
  const ew = Math.min(820, g.measureText(serit).width + 60);
  yuvarlak(g, ox - ew / 2, 178, ew, 46, 23); g.fillStyle = L.vurgu; g.fill();
  yaz(g, serit, ox, 202, { font: '700 25px Oswald', renk: L.zemin1, hiza: 'center', gen: ew - 40 });

  // ---- Saha: üst sıra Ön'ler, alt sıra Arka'lar
  const sx = 40, sy = 252, sw = G - 80, sh = 720;
  sahaCiz(g, L, sx, sy, sw, sh);
  const onlar = takim.as.filter(o => o.mevki === 'on'), arkalar = takim.as.filter(o => o.mevki !== 'on');
  const kw = 300, kh = 328, ara = 24;
  const sira = (liste, yy) => {
    const top = liste.length * kw + (liste.length - 1) * ara;
    liste.forEach((o, i) => asKarti(g, L, o, G / 2 - top / 2 + i * (kw + ara), yy, kw, kh));
  };
  sira(onlar, sy + 22);
  sira(arkalar, sy + 22 + kh + 26);

  // ---- Yedek kulübesi
  const by = sy + sh + 20, bh = 226;
  yuvarlak(g, sx, by, sw, bh, 26); g.fillStyle = 'rgba(0,0,0,0.28)'; g.fill();
  g.save(); g.translate(sx + 34, by + bh / 2); g.rotate(-Math.PI / 2);
  yaz(g, 'YEDEK', 0, 0, { font: '700 24px Oswald', renk: SOLUK, hiza: 'center' }); g.restore();
  const yw = (sw - 70 - 20 * 2 - 24) / Math.max(1, takim.yedek.length);
  takim.yedek.forEach((o, i) => yedekKarti(g, L, o, sx + 64 + i * (yw + 20), by + 22, yw, bh - 44));

  // ---- Alt: VP toplamları ve sosyal medya
  sosyalCiz(g, G / 2, Y - 52, 30);

  return new Promise(ok => c.toBlob(ok, 'image/png'));
}

// Seçim sırası düzeni (kullanıcı 2026-12-05: "1. seçim 2. seçim … yukarıdan aşağı"): takim.secimler = [o] seçim sırasıyla
async function secimGorseli({ lig, takim, altYazi }) {
  const L = GORSEL_LIGLERI[lig] ?? GORSEL_LIGLERI.bsl;
  await Promise.all([yaziTipleri(), markaYazilari()]);
  const liste = takim.secimler;
  await Promise.all(liste.map(async o => { [o.img, o.logo] = await Promise.all([foto(o.foto), resim(o.logoAdresi)]); }));
  const c = document.createElement('canvas'); c.width = G; c.height = Y;
  const g = c.getContext('2d');
  zemin(g, L);
  baslik(g, L, takim.ad, altYazi || 'DRAFT KADROSU');

  const x0 = 40, w = G - 80, y0 = 248, sat = (Y - 104 - y0) / liste.length, h = sat - 12;
  liste.forEach((o, i) => {
    const y = y0 + i * sat;
    g.save();
    yuvarlak(g, x0, y, w, h, 20);
    g.fillStyle = degrade(g, x0, y, x0 + w, y, ['rgba(164,108,255,0.20)', 'rgba(255,255,255,0.05)', 'rgba(255,255,255,0.03)']); g.fill();
    g.clip();
    // Sıra numarası
    yaz(g, String(i + 1), x0 + 62, y + h / 2 - 8, { font: '64px Anton', renk: L.vurgu, hiza: 'center' });
    yaz(g, 'SEÇİM', x0 + 62, y + h - 16, { font: '700 17px Oswald', renk: SOLUK, hiza: 'center' });
    // Fotoğraf (baş ve omuzlar), arkasında ışık
    const fx = x0 + 128, fw = 132;
    const isik = g.createRadialGradient(fx + fw / 2, y + h, 4, fx + fw / 2, y + h, fw);
    isik.addColorStop(0, `${L.vurgu}88`); isik.addColorStop(1, `${L.vurgu}00`);
    g.fillStyle = isik; g.fillRect(fx + fw / 2 - fw, y, fw * 2, h);
    if (o.img) {
      basCiz(g, o.img, fx, y, fw, h, { olcek: 0.78, ust: 10 });
    } else {
      const bas = String(o.ad ?? '?').split(/\s+/).filter(Boolean).map(s => s[0]).slice(0, 2).join('');
      yaz(g, adBuyuk(bas), fx + fw / 2, y + h / 2, { font: '52px Anton', renk: 'rgba(255,255,255,0.4)', hiza: 'center' });
    }
    g.restore();
    g.save(); yuvarlak(g, x0 + 1, y + 1, w - 2, h - 2, 19); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.10)'; g.stroke(); g.restore();
    // Ad, kulüp
    const tx = fx + fw + 26, gen = w - (tx - x0) - 190;
    yaz(g, adBuyuk(o.ad, o.turk), tx, y + h / 2 - 18, { font: '700 40px Oswald', gen });
    let kx = tx;
    if (o.logo) { g.drawImage(o.logo, kx, y + h / 2 + 8, 32, 32); kx += 42; }
    yaz(g, o.kulup || o.kod || '', kx, y + h / 2 + 25, { font: '600 22px Montserrat', renk: SOLUK, gen: gen - (kx - tx) });
    // VP ortalaması
    yaz(g, sayi(o.vp), x0 + w - 30, y + h / 2 - 8, { font: '56px Anton', renk: '#ffffff', hiza: 'right' });
    yaz(g, 'VP ORT.', x0 + w - 30, y + h - 18, { font: '700 17px Oswald', renk: SOLUK, hiza: 'right' });
  });
  sosyalCiz(g, G / 2, Y - 52, 30);
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
function zemin(g, L) {
  g.fillStyle = degrade(g, 0, 0, G * 0.4, Y, [L.zemin2, L.zemin1, L.zemin1]); g.fillRect(0, 0, G, Y);
  const isik = g.createRadialGradient(G * 0.5, 520, 0, G * 0.5, 520, 700);
  isik.addColorStop(0, `${L.vurgu}26`); isik.addColorStop(1, `${L.vurgu}00`);
  g.fillStyle = isik; g.fillRect(0, 0, G, Y);
  g.strokeStyle = 'rgba(255,255,255,0.03)'; g.lineWidth = 2;
  for (let i = -Y; i < G; i += 46) { g.beginPath(); g.moveTo(i, Y); g.lineTo(i + Y, 0); g.stroke(); }
}
function baslik(g, L, ad, serit) {
  logoCiz(g, 92, 92, 56);
  const ox = G / 2 + 40;
  yaz(g, L.ad, ox, 44, { font: '700 26px Oswald', renk: L.vurgu, hiza: 'center' });
  yaz(g, buyuk(ad), ox, 126, { font: '80px Anton', hiza: 'center', gen: 820, golge: true });
  g.font = '700 25px Oswald';
  const ew = Math.min(820, g.measureText(serit).width + 60);
  yuvarlak(g, ox - ew / 2, 178, ew, 46, 23); g.fillStyle = L.vurgu; g.fill();
  yaz(g, serit, ox, 202, { font: '700 25px Oswald', renk: L.zemin1, hiza: 'center', gen: ew - 40 });
}

// ---- Alternatif düzenler (kullanıcı 2026-12-05: "alternatif önerin var mı")
const bosFoto = (g, o, x, y, w, h, boy = 60) => {
  const bas = String(o.ad ?? '?').split(/\s+/).filter(Boolean).map(s => s[0]).slice(0, 2).join('');
  yaz(g, adBuyuk(bas), x + w / 2, y + h / 2, { font: `${boy}px Anton`, renk: 'rgba(255,255,255,0.4)', hiza: 'center' });
};
async function hazirla(lig, takim) {
  const L = GORSEL_LIGLERI[lig] ?? GORSEL_LIGLERI.bsl;
  await Promise.all([yaziTipleri(), markaYazilari()]);
  await Promise.all(takim.secimler.map(async o => { [o.img, o.logo] = await Promise.all([foto(o.foto), resim(o.logoAdresi)]); }));
  const c = document.createElement('canvas'); c.width = G; c.height = Y;
  return { L, c, g: c.getContext('2d') };
}
const pngYap = c => new Promise(ok => c.toBlob(ok, 'image/png'));

// 1) Kart ızgarası: 2 sütun x 4 sıra; büyük fotoğraf, köşede seçim numarası
export async function izgaraGorseli({ lig = 'bsl', takim, altYazi = '' }) {
  const { L, c, g } = await hazirla(lig, takim);
  zemin(g, L); baslik(g, L, takim.ad, altYazi || 'DRAFT KADROSU');
  const x0 = 40, y0 = 248, ara = 18, w = (G - 80 - ara) / 2, h = (Y - 104 - y0 - ara * 3) / 4;
  takim.secimler.forEach((o, i) => {
    const x = x0 + (i % 2) * (w + ara), y = y0 + Math.floor(i / 2) * (h + ara);
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 20; g.shadowOffsetY = 8;
    yuvarlak(g, x, y, w, h, 22); g.fillStyle = degrade(g, x, y, x + w, y + h, ['#2a1656', '#120a26']); g.fill();
    g.restore();
    g.save(); yuvarlak(g, x, y, w, h, 22); g.clip();
    // Fotoğraf sağda, arkasında ışık; yazılar solda
    const fw = w * 0.46, fx = x + w - fw - 4;
    const isik = g.createRadialGradient(fx + fw / 2, y + h, 6, fx + fw / 2, y + h, fw * 0.95);
    isik.addColorStop(0, `${L.vurgu}99`); isik.addColorStop(1, `${L.vurgu}00`);
    g.fillStyle = isik; g.fillRect(x, y, w, h);
    if (o.img) {
      basCiz(g, o.img, fx, y, fw, h, { olcek: 0.92, ust: 14 });
    } else bosFoto(g, o, fx, y, fw, h);
    // Büyük silik seçim numarası arkada
    yaz(g, String(i + 1), x + 22, y + h / 2 + 6, { font: '150px Anton', renk: 'rgba(255,255,255,0.07)' });
    g.restore();
    g.save(); yuvarlak(g, x + 1, y + 1, w - 2, h - 2, 21); g.lineWidth = 2; g.strokeStyle = `${L.vurgu}55`; g.stroke(); g.restore();
    // Seçim rozeti
    yuvarlak(g, x + 18, y + 18, 108, 36, 18); g.fillStyle = L.vurgu; g.fill();
    yaz(g, `${i + 1}. SEÇİM`, x + 72, y + 37, { font: '700 21px Oswald', renk: L.zemin1, hiza: 'center' });
    const tx = x + 22, gen = w - fw - 30;
    const ad = String(o.ad ?? '').trim().split(/\s+/);
    const ilk = ad.length > 1 ? ad.slice(0, -1).join(' ') : '', son = ad.at(-1);
    const sonEk = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(son) && ad.length > 2;
    yaz(g, adBuyuk(sonEk ? ad.slice(0, -2).join(' ') : ilk, o.turk), tx, y + 76, { font: '600 22px Oswald', renk: SOLUK, gen });
    yaz(g, adBuyuk(sonEk ? ad.slice(-2).join(' ') : son, o.turk), tx, y + 124, { font: '46px Anton', gen });
    let kx = tx;
    if (o.logo) { g.drawImage(o.logo, kx, y + h - 92, 30, 30); kx += 38; }
    yaz(g, o.kod || '', kx, y + h - 76, { font: '600 21px Montserrat', renk: SOLUK });
    g.font = '40px Anton';
    const vw = g.measureText(sayi(o.vp)).width;
    yaz(g, sayi(o.vp), tx, y + h - 22, { font: '40px Anton', renk: L.vurgu });
    yaz(g, ' VP ort.', tx + vw, y + h - 17, { font: '600 17px Montserrat', renk: SOLUK });
  });
  sosyalCiz(g, G / 2, Y - 52, 30);
  return pngYap(c);
}

// 2) Yıldız + liste: 1. seçim solda boydan, kalan seçimler sağda liste
export async function yildizGorseli({ lig = 'bsl', takim, altYazi = '' }) {
  const { L, c, g } = await hazirla(lig, takim);
  zemin(g, L); baslik(g, L, takim.ad, altYazi || 'DRAFT KADROSU');
  const [ilk, ...kalan] = takim.secimler;
  // Sol: 1. seçim
  const sx = 40, sy = 248, sw = 430, sh = Y - 104 - sy;
  g.save(); yuvarlak(g, sx, sy, sw, sh, 28); g.fillStyle = degrade(g, sx, sy, sx, sy + sh, ['#2d1860', '#120a26']); g.fill(); g.clip();
  const isik = g.createRadialGradient(sx + sw / 2, sy + sh * 0.55, 10, sx + sw / 2, sy + sh * 0.55, sw * 0.9);
  isik.addColorStop(0, `${L.vurgu}aa`); isik.addColorStop(1, `${L.vurgu}00`);
  g.fillStyle = isik; g.fillRect(sx, sy, sw, sh);
  yaz(g, '1', sx + sw / 2, sy + 250, { font: '420px Anton', renk: 'rgba(255,255,255,0.07)', hiza: 'center' });
  if (ilk.img) {
    basCiz(g, ilk.img, sx, sy + 70, sw, sh - 150, { olcek: 438 / 380, ust: 6 });
  } else bosFoto(g, ilk, sx, sy, sw, sh - 150, 120);
  g.fillStyle = degrade(g, sx, sy + sh - 260, sx, sy + sh, ['rgba(18,10,38,0)', 'rgba(18,10,38,0.95)', '#120a26']); g.fillRect(sx, sy + sh - 260, sw, 260);
  g.restore();
  g.save(); yuvarlak(g, sx + 1, sy + 1, sw - 2, sh - 2, 27); g.lineWidth = 2; g.strokeStyle = `${L.vurgu}66`; g.stroke(); g.restore();
  yuvarlak(g, sx + 22, sy + 22, 124, 40, 20); g.fillStyle = L.vurgu; g.fill();
  yaz(g, '1. SEÇİM', sx + 84, sy + 43, { font: '700 23px Oswald', renk: L.zemin1, hiza: 'center' });
  yaz(g, adBuyuk(ilk.ad, ilk.turk), sx + sw / 2, sy + sh - 136, { font: '54px Anton', hiza: 'center', gen: sw - 40, golge: true });
  let kx = sx + sw / 2;
  g.font = '600 22px Montserrat';
  const ktw = g.measureText(ilk.kulup || ilk.kod || '').width + (ilk.logo ? 40 : 0);
  kx -= Math.min(ktw, sw - 40) / 2;
  if (ilk.logo) { g.drawImage(ilk.logo, kx, sy + sh - 104, 30, 30); kx += 40; }
  yaz(g, ilk.kulup || ilk.kod || '', kx, sy + sh - 88, { font: '600 22px Montserrat', renk: SOLUK, gen: sw - 80 });
  g.font = '50px Anton';
  const vw = g.measureText(sayi(ilk.vp)).width; g.font = '600 19px Montserrat'; const ew = g.measureText(' VP ort.').width;
  yaz(g, sayi(ilk.vp), sx + sw / 2 - (vw + ew) / 2, sy + sh - 30, { font: '50px Anton', renk: L.vurgu });
  yaz(g, ' VP ort.', sx + sw / 2 - (vw + ew) / 2 + vw, sy + sh - 24, { font: '600 19px Montserrat', renk: SOLUK });
  // Sağ: 2.–8. seçim
  const lx = sx + sw + 18, lw = G - 40 - lx, ara = 12, lh = (sh - ara * (kalan.length - 1)) / kalan.length;
  kalan.forEach((o, i) => {
    const y = sy + i * (lh + ara);
    g.save(); yuvarlak(g, lx, y, lw, lh, 18); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fill(); g.clip();
    const fw = 104, fx = lx + 62;
    const isik2 = g.createRadialGradient(fx + fw / 2, y + lh, 4, fx + fw / 2, y + lh, fw);
    isik2.addColorStop(0, `${L.vurgu}88`); isik2.addColorStop(1, `${L.vurgu}00`);
    g.fillStyle = isik2; g.fillRect(fx + fw / 2 - fw, y, fw * 2, lh);
    if (o.img) {
      basCiz(g, o.img, fx, y, fw, lh, { olcek: 0.8, ust: 8 });
    } else bosFoto(g, o, fx, y, fw, lh, 40);
    g.restore();
    yaz(g, String(i + 2), lx + 32, y + lh / 2 + 2, { font: '46px Anton', renk: L.vurgu, hiza: 'center' });
    const tx = fx + fw + 16, gen = lw - (tx - lx) - 90;
    yaz(g, kisaAdB(o.ad, o.turk), tx, y + lh / 2 - 14, { font: '700 28px Oswald', gen });
    let cx = tx;
    if (o.logo) { g.drawImage(o.logo, cx, y + lh / 2 + 6, 24, 24); cx += 30; }
    yaz(g, o.kod || '', cx, y + lh / 2 + 19, { font: '600 18px Montserrat', renk: SOLUK });
    yaz(g, sayi(o.vp), lx + lw - 18, y + lh / 2 - 6, { font: '38px Anton', hiza: 'right' });
    yaz(g, 'VP ORT.', lx + lw - 18, y + lh / 2 + 26, { font: '700 14px Oswald', renk: SOLUK, hiza: 'right' });
  });
  sosyalCiz(g, G / 2, Y - 52, 30);
  return pngYap(c);
}

// Kapak (kullanıcı 2026-12-05: "Pota Altı BSL Fantezi draftı" kapak fotosu): büyük başlık, takım ve seçim sayısı,
// altta takımların 1. tur seçimleri (draft sırasıyla, iki sıra). ilkSecimler: [{ ad, foto, takim }]
export async function kapakGorseli({ lig = 'bsl', ilkSecimler, takimSayisi, secimSayisi, ustYazi = 'POTA ALTI', baslikYazisi = 'DRAFT' }) {
  const L = GORSEL_LIGLERI[lig] ?? GORSEL_LIGLERI.bsl;
  await Promise.all([yaziTipleri(), markaYazilari()]);
  await Promise.all(ilkSecimler.map(async o => { o.img = await foto(o.foto); }));
  const c = document.createElement('canvas'); c.width = G; c.height = Y;
  const g = c.getContext('2d');
  zemin(g, L);
  const isik = g.createRadialGradient(G / 2, 380, 0, G / 2, 380, 560);
  isik.addColorStop(0, `${L.vurgu}55`); isik.addColorStop(1, `${L.vurgu}00`);
  g.fillStyle = isik; g.fillRect(0, 0, G, Y);

  logoCiz(g, G / 2, 100, 66);
  yaz(g, `${ustYazi} · ${L.ad}`, G / 2, 204, { font: '700 32px Oswald', renk: L.vurgu, hiza: 'center' });
  yaz(g, baslikYazisi, G / 2, 372, { font: '224px Anton', hiza: 'center', gen: 980, golge: true });
  yaz(g, 'KADROLARI', G / 2, 540, { font: '96px Anton', renk: L.vurgu, hiza: 'center', golge: true });
  const serit = `${takimSayisi} TAKIM · ${secimSayisi} SEÇİM`;
  g.font = '700 30px Oswald';
  const ew = g.measureText(serit).width + 70;
  yuvarlak(g, G / 2 - ew / 2, 608, ew, 54, 27); g.fillStyle = '#ffffff'; g.fill();
  yaz(g, serit, G / 2, 636, { font: '700 30px Oswald', renk: L.zemin1, hiza: 'center' });

  // 1. tur seçimleri: iki sıra, fotoğraflar yan yana, altta takım adı
  yaz(g, '1. TUR SEÇİMLERİ', G / 2, 718, { font: '700 24px Oswald', renk: SOLUK, hiza: 'center' });
  const n = ilkSecimler.length, satir = Math.ceil(n / 2);
  const fw = Math.min(150, (G - 60) / satir), fh = 236;
  [ilkSecimler.slice(0, satir), ilkSecimler.slice(satir)].forEach((liste, r) => {
    const y = 748 + r * (fh + 22);
    const x0 = G / 2 - (liste.length * fw) / 2;
    g.save(); yuvarlak(g, 30, y, G - 60, fh, 22); g.fillStyle = 'rgba(255,255,255,0.05)'; g.fill(); g.clip();
    liste.forEach((o, i) => {
      const x = x0 + i * fw;
      const p = g.createRadialGradient(x + fw / 2, y + fh - 40, 4, x + fw / 2, y + fh - 40, fw * 0.8);
      p.addColorStop(0, `${L.vurgu}77`); p.addColorStop(1, `${L.vurgu}00`);
      g.fillStyle = p; g.fillRect(x - fw / 2, y, fw * 2, fh);
      if (o.img) {
        const w = fw + 34;
        basCiz(g, o.img, x + fw / 2 - w / 2, y, w, fh - 52, { olcek: 0.95, ust: 10 });
      } else bosFoto(g, o, x, y, fw, fh - 60, 44);
    });
    g.fillStyle = degrade(g, 0, y + fh - 90, 0, y + fh, ['rgba(12,7,26,0)', 'rgba(12,7,26,0.92)', '#0c071a']); g.fillRect(30, y + fh - 90, G - 60, 90);
    liste.forEach((o, i) => {
      const x = x0 + i * fw;
      yaz(g, kisaAdB(o.ad, o.turk), x + fw / 2, y + fh - 40, { font: '700 19px Oswald', hiza: 'center', gen: fw - 10 });
      yaz(g, buyuk(o.takim), x + fw / 2, y + fh - 16, { font: '600 14px Montserrat', renk: L.vurgu, hiza: 'center', gen: fw - 10 });
    });
    g.restore();
  });
  sosyalCiz(g, G / 2, Y - 52, 30);
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
