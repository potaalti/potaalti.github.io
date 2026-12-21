// Oyuncu sayfası için küçük fotoğraflar: site/data/<lig>/foto/<id>.* (TBF) ve site/odul/foto/ (yöneticinin elle verdiği,
// öncelikli) -> site/data/<lig>/foto-k/<id>.webp, ayrıca site/data/<lig>/foto-k/liste.json { id: 1 dekupe | 0 vesikalık }.
// Dekupe (arka planı silinmiş, dizden yukarı forma fotoğrafı) belden yukarı kırpılır; vesikalık 4:5 kırpılır. Sadece yeni ya da
// kaynağı değişen fotoğraflar işlenir. Fotoğrafın küçüğü yoksa sayfa büyük aslını kullanır (veri/uret.py).
//   node veri/foto_kucult.mjs [tbl|bsl ...]     (gerekenler odul_yayinla.mjs ile aynı: puppeteer-core ve Chrome)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const CHROME = process.env.CHROME ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
const TUR = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif' };
// avrupa: temsilcilerimizin oyuncularının kupa fotoğrafları (site/data/avrupa/foto/<kupa>-<id>, veri/avrupa.py indirir)
const ligler = process.argv.slice(2).length ? process.argv.slice(2) : ['tbl', 'bsl', 'avrupa'];

// Küçük logoların üretim biçimi; değişince bütün logo-k yeniden üretilir (logo-k/surum.txt)
// 2: beyaz zemin kenardan silinir (koyu temada beyaz kare kalmasın), logonun kendi beyazları korunur (2026-12-21)
// 3: boş kenarlar kırpılır (logolar satırdaki yeri eşit doldurur), UST_KIRP logolarında yalnız arma; Avrupa logolarının da küçüğü (avrupa/logo-k)
const LOGO_SURUM = '3';
// Armanın altında uzun sponsor yazısı olan logolar: küçük logoda yalnız üst kısım (arma) kalır, 22 px'te 1905 gibi ayrıntılar seçilsin
// (kullanıcı 2026-12-21: Galatasaray'ın ortası boş görünüyor). Değer: tutulacak yükseklik oranı.
const UST_KIRP = { 'galatasaray-mct-technic': 0.6 };
// Ortası beyaz kalmasın (kullanıcı 2026-12-21, koyu temada beyaz leke): logonun içindeki beyaz da saydam olur, renksiz koyu yazı
// (1905) verilen renge boyanır ki koyu zeminde kaybolmasın. Değer: [r, g, b] ya da null (yazıya dokunma).
const IC_BOSALT = { 'galatasaray-mct-technic': [246, 182, 30] };

function icBosalt(g, W, H, renk) {
  const im = g.getImageData(0, 0, W, H), v = im.data, N = W * H, delik = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const r = v[4 * p], gg = v[4 * p + 1], b = v[4 * p + 2], mn = Math.min(r, gg, b), mx = Math.max(r, gg, b);
    if (v[4 * p + 3] > 20 && mn >= 215 && mx - mn <= 30) { delik[p] = 1; v[4 * p + 3] = 0; }
  }
  // Deliğe 2 px yakın açık pikseller beyazla karışım: beyazı saydamlığa çevir (kenarda açık hale kalmasın)
  const yakin = p => { const x = p % W, y = (p / W) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && delik[Y * W + X]) return true; } return false; };
  for (let p = 0; p < N; p++) {
    if (delik[p] || v[4 * p + 3] < 20) continue;
    const c = [v[4 * p], v[4 * p + 1], v[4 * p + 2]];
    if (Math.min(...c) < 120 || !yakin(p)) continue;
    const a = Math.max(...c.map(k => (255 - k) / 255));
    if (a <= 0.02) { v[4 * p + 3] = 0; continue; }
    for (let i = 0; i < 3; i++) v[4 * p + i] = Math.round(255 - (255 - c[i]) / a);
    v[4 * p + 3] = Math.round(v[4 * p + 3] * a);
  }
  if (renk) for (let p = 0; p < N; p++) {
    if (v[4 * p + 3] < 10) continue;
    const mn = Math.min(v[4 * p], v[4 * p + 1], v[4 * p + 2]), mx = Math.max(v[4 * p], v[4 * p + 1], v[4 * p + 2]);
    if (mx - mn <= 45) { v[4 * p] = renk[0]; v[4 * p + 1] = renk[1]; v[4 * p + 2] = renk[2]; }
  }
  g.putImageData(im, 0, 0);
}

// Logonun beyaz zeminini kenardan siler; logonun kendi beyazlarını (çember/oval/kalkan içi) korur.
// Kenarın çoğu opak beyaz değilse (zaten saydam) dokunmaz. Harf/çizgi aralıklarından içeri sızmasın diye ön plan önce
// r piksel büyütülür (kapatma), zemin buna göre doldurulur, sonra beyaz üstünden r adım geri genişletilir; kenar şeridinde
// beyaz karışımı (açık piksellerde) saydamlığa çevrilir; açık hale kalmaz, koyu ince yazılar incelmez.
function zeminSil(g, W, H) {
  const im = g.getImageData(0, 0, W, H), v = im.data, N = W * H;
  const beyaz = new Uint8Array(N), on = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const r = v[4 * p], gg = v[4 * p + 1], b = v[4 * p + 2], a = v[4 * p + 3];
    const mn = Math.min(r, gg, b), mx = Math.max(r, gg, b);
    if (a < 20) continue;
    if (mn >= 226 && mx - mn <= 28) beyaz[p] = 1; else on[p] = 1;
  }
  let kb = 0, kn = 0;
  const kenar = p => { kn++; if (beyaz[p]) kb++; };
  for (let x = 0; x < W; x++) { kenar(x); kenar((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { kenar(y * W); kenar(y * W + W - 1); }
  if (kb / kn < 0.6) return false;
  // Ön plana uzaklık (chamfer 3-4)
  const R = Math.max(3, Math.round(Math.max(W, H) * 0.02)), BUYUK = 1e9, d = new Float64Array(N);
  for (let p = 0; p < N; p++) d[p] = on[p] ? 0 : BUYUK;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; let m = d[p];
    if (x > 0) m = Math.min(m, d[p - 1] + 3);
    if (y > 0) { m = Math.min(m, d[p - W] + 3); if (x > 0) m = Math.min(m, d[p - W - 1] + 4); if (x < W - 1) m = Math.min(m, d[p - W + 1] + 4); }
    d[p] = m;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const p = y * W + x; let m = d[p];
    if (x < W - 1) m = Math.min(m, d[p + 1] + 3);
    if (y < H - 1) { m = Math.min(m, d[p + W] + 3); if (x < W - 1) m = Math.min(m, d[p + W + 1] + 4); if (x > 0) m = Math.min(m, d[p + W - 1] + 4); }
    d[p] = m;
  }
  const gecer = p => !on[p];  // beyaz ya da saydam
  const zemin = new Uint8Array(N), kuyruk = new Int32Array(N);
  let bas = 0, son = 0;
  const ekle = p => { if (!zemin[p] && gecer(p) && d[p] > 3 * R) { zemin[p] = 1; kuyruk[son++] = p; } };
  for (let x = 0; x < W; x++) { ekle(x); ekle((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { ekle(y * W); ekle(y * W + W - 1); }
  const komsu = (p, f) => { const x = p % W; if (x > 0) f(p - 1); if (x < W - 1) f(p + 1); if (p >= W) f(p - W); if (p < N - W) f(p + W); };
  while (bas < son) komsu(kuyruk[bas++], ekle);
  // Kapatma payını geri al: zeminden beyaz/saydam üstünden en çok R adım
  const adim = new Int32Array(N).fill(-1);
  bas = 0; const ilk = son;
  for (let i = 0; i < ilk; i++) adim[kuyruk[i]] = 0;
  while (bas < son) {
    const p = kuyruk[bas++];
    if (adim[p] >= R) continue;
    komsu(p, q => { if (!zemin[q] && gecer(q)) { zemin[q] = 1; adim[q] = adim[p] + 1; kuyruk[son++] = q; } });
  }
  // Kapatmanın korduğu ama dış zemine beyaz üstünden bağlı küçük parçalar (harf arası lekeler) da zemin; büyük parça
  // (Orman'ın ince çizgili ovalinin içi gibi) ve hiç bağlı olmayan iç beyazlar (Gaziantep'in çemberi) kalır
  const parca = new Int32Array(N).fill(-1), liste = [];
  for (let p0 = 0; p0 < N; p0++) {
    if (zemin[p0] || !gecer(p0) || parca[p0] >= 0) continue;
    const id = liste.length, uyeler = [p0]; let degiyor = false;
    parca[p0] = id;
    for (let j = 0; j < uyeler.length; j++) komsu(uyeler[j], q => {
      if (zemin[q]) degiyor = true;
      else if (gecer(q) && parca[q] < 0) { parca[q] = id; uyeler.push(q); }
    });
    if (degiyor && uyeler.length < 0.02 * N) for (const q of uyeler) zemin[q] = 1;
    liste.push(id);
  }
  // Zemin saydam; zemine 2 piksel yakın ön plan şeridinde beyaz karışımı saydamlığa
  const yakin = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (zemin[p]) komsu(p, q => { if (!zemin[q]) yakin[q] = 1; });
  for (let p = 0; p < N; p++) if (yakin[p] === 1) komsu(p, q => { if (!zemin[q] && !yakin[q]) yakin[q] = 2; });
  for (let p = 0; p < N; p++) {
    const i = 4 * p;
    if (zemin[p]) { v[i + 3] = 0; continue; }
    if (!yakin[p] || Math.min(v[i], v[i + 1], v[i + 2]) < 140) continue;  // koyu ince yazı/çizgi olduğu gibi kalır
    const al = Math.max(255 - v[i], 255 - v[i + 1], 255 - v[i + 2]) / 255;
    if (al >= 1 || al <= 0) { if (al <= 0) v[i + 3] = 0; continue; }
    for (let k = 0; k < 3; k++) v[i + k] = Math.max(0, Math.min(255, Math.round((v[i + k] - 255 * (1 - al)) / al)));
    v[i + 3] = Math.round(v[i + 3] * al);
  }
  g.putImageData(im, 0, 0);
  return true;
}

const elle = JSON.parse(fs.readFileSync(path.join(KOK, 'odul/foto/liste.json'), 'utf8'));
const tarayici = await puppeteer.launch({ executablePath: CHROME, headless: true });
const sayfa = await tarayici.newPage();

// Tarayıcıda: resmi aç, dekupe mi bak, kırp, küçült, webp döndür
async function kucult(veriUrl) {
  return sayfa.evaluate(async src => {
    const im = new Image();
    im.src = src;
    await im.decode();
    const W = im.naturalWidth, H = im.naturalHeight;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, W, H).data;
    const a = (x, y) => d[(y * W + x) * 4 + 3];
    const dekupe = a(0, 0) < 20 && a(W - 1, 0) < 20;
    let x0 = 0, y0 = 0, w = W, h = H;
    if (dekupe) {
      // İçeriğin kutusu (saydam olmayan pikseller)
      let sol = W, sag = -1, ust = H, alt = -1;
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (a(x, y) > 40) {
        if (x < sol) sol = x; if (x > sag) sag = x; if (y < ust) ust = y; if (y > alt) alt = y;
      }
      if (sag < 0) return null;
      const kw = sag - sol, kh = alt - ust;
      // Belden yukarı: boy en çok enin 1,3 katı (boydan fotoğrafta baş-bel, belden yukarı fotoğrafta hemen hepsi)
      const yb = Math.min(kh, kw * 1.3);
      const pay = Math.round(kw * 0.04);
      x0 = Math.max(0, sol - pay); y0 = Math.max(0, ust - pay);
      w = Math.min(W, sag + pay) - x0; h = Math.min(H, Math.round(ust + yb)) - y0;
    } else {
      // Vesikalık: ortadan 4:5, üstten hizalı
      if (W / H > 0.8) { w = Math.round(H * 0.8); x0 = Math.round((W - w) / 2); } else { h = Math.round(W / 0.8); }
    }
    const hedefY = dekupe ? 440 : 400;
    const o = Math.min(1, hedefY / h);
    const k = document.createElement('canvas'); k.width = Math.round(w * o); k.height = Math.round(h * o);
    const kg = k.getContext('2d'); kg.imageSmoothingQuality = 'high';
    kg.drawImage(c, x0, y0, w, h, 0, 0, k.width, k.height);
    return { dekupe, veri: k.toDataURL('image/webp', 0.82) };
  }, veriUrl);
}

for (const lig of ligler) {
  const kaynakKlasor = path.join(KOK, 'data', lig, 'foto');
  if (!fs.existsSync(kaynakKlasor)) continue;
  const hedefKlasor = path.join(KOK, 'data', lig, 'foto-k');
  fs.mkdirSync(hedefKlasor, { recursive: true });
  const listeYolu = path.join(hedefKlasor, 'liste.json');
  const liste = fs.existsSync(listeYolu) ? JSON.parse(fs.readFileSync(listeYolu, 'utf8')) : {};
  const kaynaklar = new Map(fs.readdirSync(kaynakKlasor).filter(f => TUR[path.extname(f).toLowerCase()])
    .map(f => [path.basename(f, path.extname(f)), path.join(kaynakKlasor, f)]));
  // Haftanın ödüllerinde elle verilen fotoğraflar öncelikli (TBF'de fotoğrafı olmayan oyuncu da bu ligdeyse alınır)
  if (lig !== 'avrupa') {
    const ligde = new Set(JSON.parse(fs.readFileSync(path.join(KOK, 'data', lig, 'oyuncular.json'), 'utf8')).map(o => String(o.id)));
    for (const [id, dosya] of Object.entries(elle)) if (kaynaklar.has(id) || ligde.has(id)) kaynaklar.set(id, path.join(KOK, 'odul/foto', dosya));
  }
  let yeni = 0;
  for (const [id, kaynak] of kaynaklar) {
    const hedef = path.join(hedefKlasor, `${id}.webp`);
    if (fs.existsSync(hedef) && id in liste && fs.statSync(hedef).mtimeMs >= fs.statSync(kaynak).mtimeMs) continue;
    try {
      const veri = fs.readFileSync(kaynak);
      const s = await kucult(`data:${TUR[path.extname(kaynak).toLowerCase()]};base64,${veri.toString('base64')}`);
      if (!s) continue;
      fs.writeFileSync(hedef, Buffer.from(s.veri.split(',')[1], 'base64'));
      liste[id] = s.dekupe ? 1 : 0;
      yeni++;
    } catch (e) {
      console.log(`${lig} ${id}: işlenemedi (${e.message})`);
    }
  }
  for (const id of Object.keys(liste)) if (!kaynaklar.has(id)) { delete liste[id]; fs.rmSync(path.join(hedefKlasor, `${id}.webp`), { force: true }); }
  fs.writeFileSync(listeYolu, JSON.stringify(Object.fromEntries(Object.entries(liste).sort()), null, 0) + '\n');
  console.log(`${lig}: ${yeni} yeni küçük fotoğraf, toplam ${Object.keys(liste).length}`);

  // Takım logoları: logo/<takım>.* -> logo-k/<takım>.webp, uzun kenar 128 px (oyuncu sayfasında 28 px gösterilir; TBF'nin
  // asılları 500 KB'a kadar çıkıyor). Saydamlık korunur; beyaz zemin silinir (zeminSil).
  const logoKlasor = path.join(KOK, 'data', lig, 'logo');
  const logoHedef = path.join(KOK, 'data', lig, 'logo-k');
  fs.mkdirSync(logoHedef, { recursive: true });
  const logolar = fs.readdirSync(logoKlasor).filter(f => TUR[path.extname(f).toLowerCase()]);
  let yeniLogo = 0;
  const surumYolu = path.join(logoHedef, 'surum.txt');
  const hepsi = (fs.existsSync(surumYolu) ? fs.readFileSync(surumYolu, 'utf8').trim() : '') !== LOGO_SURUM;
  for (const f of logolar) {
    const kaynak = path.join(logoKlasor, f);
    const hedef = path.join(logoHedef, `${path.basename(f, path.extname(f))}.webp`);
    if (!hepsi && fs.existsSync(hedef) && fs.statSync(hedef).mtimeMs >= fs.statSync(kaynak).mtimeMs) continue;
    const veri = await sayfa.evaluate(async (src, zeminKodu, ust, icKodu, icRenk) => {
      const zeminSil = new Function(`${zeminKodu}; return zeminSil;`)();
      const im = new Image(); im.src = src; await im.decode();
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = Math.round(im.naturalHeight * ust);
      const g0 = c.getContext('2d', { willReadFrequently: true }); g0.drawImage(im, 0, 0);
      zeminSil(g0, c.width, c.height);
      if (icKodu) new Function(`${icKodu}; return icBosalt;`)()(g0, c.width, c.height, icRenk);
      // Boş (saydam) kenarları kırp, %3 pay bırak
      const v = g0.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (v[4 * (y * c.width + x) + 3] > 12) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (x1 < 0) { x0 = 0; y0 = 0; x1 = c.width - 1; y1 = c.height - 1; }
      const pay = Math.round(0.03 * Math.max(x1 - x0 + 1, y1 - y0 + 1));
      x0 = Math.max(0, x0 - pay); y0 = Math.max(0, y0 - pay); x1 = Math.min(c.width - 1, x1 + pay); y1 = Math.min(c.height - 1, y1 + pay);
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      const o = Math.min(1, 128 / Math.max(w, h));
      const k = document.createElement('canvas'); k.width = Math.round(w * o); k.height = Math.round(h * o);
      const g = k.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, x0, y0, w, h, 0, 0, k.width, k.height);
      return k.toDataURL('image/webp', 0.9);
    }, `data:${TUR[path.extname(f).toLowerCase()]};base64,${fs.readFileSync(kaynak).toString('base64')}`, zeminSil.toString(), UST_KIRP[path.basename(f, path.extname(f))] ?? 1,
      IC_BOSALT[path.basename(f, path.extname(f))] !== undefined ? icBosalt.toString() : null, IC_BOSALT[path.basename(f, path.extname(f))] ?? null);
    fs.writeFileSync(hedef, Buffer.from(veri.split(',')[1], 'base64'));
    yeniLogo++;
  }
  const kalan = new Set(logolar.map(f => path.basename(f, path.extname(f))));
  for (const f of fs.readdirSync(logoHedef)) if (f.endsWith('.webp') && !kalan.has(path.basename(f, '.webp'))) fs.rmSync(path.join(logoHedef, f));
  fs.writeFileSync(surumYolu, `${LOGO_SURUM}\n`);
  console.log(`${lig}: ${yeniLogo} yeni küçük logo, toplam ${logolar.length}`);
}
await tarayici.close();
