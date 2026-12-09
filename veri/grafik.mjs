// Analiz grafikleri (yayın / sosyal medya, 1080x1350 @2x PNG): site/data/<lig> kutu skorlarından hesaplar, veri/grafik_ciz.js ile çizer.
//   node veri/grafik.mjs [bsl|tbl] [yuk-verim|organizator|hucum-savunma|hepsi] [cikti klasörü]
// Kutu skor toplamları resmi skorla birebir tutar (BSL 10. hafta: 160 takım-maçta fark yok). Takım top kaybı = oyuncuların
// top kayıpları + takım top kaybı (takim-istatistik.json).
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { join, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const SITE = fileURLToPath(new URL('../site/', import.meta.url));
const CIZ = fileURLToPath(new URL('./grafik_ciz.js', import.meta.url));
const CHROME = process.env.CHROME ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
const [LIG = 'bsl', NE = 'hepsi', CIKTI = 'C:/Users/serka/Documents/pota-alti-arastirma/grafik'] = process.argv.slice(2);
const oku = f => JSON.parse(readFileSync(join(SITE, 'data', LIG, f), 'utf8'));

// ---------- Veri ----------
const T = oku('takimlar.json');
const ekstra = existsSync(join(SITE, 'data', LIG, 'takim-istatistik.json')) ? oku('takim-istatistik.json') : {};
const bitenMac = new Map(T.maclar.filter(m => m.durum === 'bitti').map(m => [m.id, m]));
const takimAd = Object.fromEntries(T.takimlar.map(t => [t.id, t.ad]));
const hafta = Math.max(...[...bitenMac.values()].map(m => m.hafta));
const ilkYil = new Date([...bitenMac.values()][0].tarih).getFullYear();
const SEZON = `${ilkYil}-${String(ilkYil + 1).slice(2)}`;

const bos = () => ({ sn: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, or: 0, dr: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 });
const ekle = (a, m) => {
  a.sn += m.sn; a.pts += m.sayi; a.fgm += m.iki[0] + m.uc[0]; a.fga += m.iki[1] + m.uc[1]; a.tpm += m.uc[0]; a.tpa += m.uc[1];
  a.ftm += m.sa[0]; a.fta += m.sa[1]; a.or += m.hr; a.dr += m.sr; a.ast += m.ast; a.stl += m.tc; a.blk += m.blk; a.tov += m.tk; a.pf += m.faul;
};
const takimMac = new Map();  // `${mac}|${takim}` -> toplam
const oyuncular = [];
for (const f of readdirSync(join(SITE, 'data', LIG, 'oyuncu'))) {
  const d = JSON.parse(readFileSync(join(SITE, 'data', LIG, 'oyuncu', f), 'utf8'));
  const maclar = d.maclar.filter(m => bitenMac.has(m.mac));
  for (const m of maclar) { const k = `${m.mac}|${m.takim}`; if (!takimMac.has(k)) takimMac.set(k, bos()); ekle(takimMac.get(k), m); }
  oyuncular.push({ id: d.ozet.id, ad: d.ozet.ad, takim: d.ozet.takim, maclar });
}
for (const [id, m] of bitenMac) for (const yan of ['ev', 'dep']) {
  const t = takimMac.get(`${id}|${m[yan]}`), e = ekstra[id]?.[yan];
  if (t && e) t.tov += e.tk ?? 0;
}
const toplam = bos(); for (const t of takimMac.values()) for (const k in t) toplam[k] += t[k];

// Ligde lisansı olmayanlar (ayrılanlar) haritaya girmez (kullanıcı 2026-12-09); takım toplamlarında katkıları kalır
function lisanslilar() {
  try {
    if (LIG === 'bsl') return new Set(JSON.parse(readFileSync(join(SITE, 'bsl', 'data', 'oyuncular.json'), 'utf8')).filter(o => o.aktif).map(o => String(o.id)));
    // TBL lisans listesi tbl-fantezi deposunda (veri/uret.py lisansli_oyuncular ile aynı kaynak)
    const r = JSON.parse(readFileSync(process.env.TBL_OYUNCULAR ?? join(SITE, '..', '..', 'tbl-fantezi', 'site', 'data', 'oyuncular.json'), 'utf8'));
    return new Set(Object.entries(r).filter(([, o]) => o.aktif).map(([id]) => String(id)));
  } catch { console.log('lisans listesi okunamadı, herkes alınır'); return null; }
}
const LISANS = lisanslilar();

// ---------- Oyuncu ölçüleri ----------
const MIN_MAC = 5, MIN_DK = 15;
const oyuncuOlcu = oyuncular.map(o => {
  const s = bos(), tm = bos(); let mac = 0;
  for (const m of o.maclar) { if (!m.sn) continue; mac++; ekle(s, m); const t = takimMac.get(`${m.mac}|${m.takim}`); for (const k in t) tm[k] += t[k]; }
  if (!mac) return null;
  const dk = s.sn / 60 / mac;
  const usg = 100 * (s.fga + 0.44 * s.fta + s.tov) * (tm.sn / 5) / (s.sn * (tm.fga + 0.44 * tm.fta + tm.tov));
  const ts = 100 * s.pts / (2 * (s.fga + 0.44 * s.fta));
  // Asist %: sahadayken takım arkadaşlarının isabetlerinden asistle gelenlerin payı; top kaybı %: bitirdiği hücumlarda top kaybı payı
  const ast = 100 * s.ast / ((s.sn / (tm.sn / 5)) * tm.fgm - s.fgm);
  const tov = 100 * s.tov / (s.fga + 0.44 * s.fta + s.tov);
  return { ...o, mac, dk, s, tm, usg, ts, ast, tov, pay: 100 * s.pts / tm.pts };
}).filter(o => o && o.mac >= MIN_MAC && o.dk >= MIN_DK && o.s.fga + o.s.fta > 0 && (!LISANS || LISANS.has(String(o.id))));
const ligTS = 100 * toplam.pts / (2 * (toplam.fga + 0.44 * toplam.fta));

const logo = id => `/data/${LIG}/logo-k/${id}.webp`;
const tr = s => /[çğıöşüİ]/i.test(s) ? s.toLocaleUpperCase('tr') : s.toUpperCase();
function kisa(ad) {
  const k = String(ad).trim().split(/\s+/);
  if (k.length < 2) return tr(ad);
  const ek = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(k.at(-1)) && k.length > 2 ? 2 : 1;
  return tr(`${k[0][0]}. ${k.slice(-ek).join(' ')}`);
}
const yuzde = v => `%${v.toFixed(1)}`;
const damga = n => [`${hafta}. HAFTA SONU`, `${bitenMac.size} maç · ${n} · ${T.takimlar.length} takım`];
const ligAdi = LIG.toUpperCase();

// ---------- Grafikler ----------
function yukVerim() {
  const P = oyuncuOlcu;
  // Etiket: yükü yüksek olanların hepsi + yükü düşükken en verimliler + yükü ortadayken en verimsizler
  const yuk = P.filter(p => p.usg >= 25);
  const sec = new Set([
    ...[...P].sort((a, b) => b.usg - a.usg).slice(0, 7),                    // en çok yük
    ...yuk.filter(p => p.ts >= ligTS + 4).sort((a, b) => b.ts - a.ts).slice(0, 3),  // yükü yüksek, en verimli
    ...yuk.sort((a, b) => a.ts - b.ts).slice(0, 3),                          // yükü yüksek, en verimsiz
    ...P.filter(p => p.usg < 20).sort((a, b) => b.ts - a.ts).slice(0, 3),   // az ama öz
    ...P.filter(p => p.usg >= 18 && p.usg < 25).sort((a, b) => a.ts - b.ts).slice(0, 2),
  ]);
  const xs = P.map(p => p.usg), ys = P.map(p => p.ts);
  const xmin = Math.floor(Math.min(...xs) / 5) * 5, xmax = Math.ceil((Math.max(...xs) + 1) / 5) * 5;
  const ymin = Math.floor((Math.min(...ys) - 5) / 5) * 5, ymax = Math.ceil((Math.max(...ys) + 5) / 5) * 5;  // köşe yazılarına yer
  return {
    dosya: `${LIG}-${hafta}-yuk-verim`,
    lig: LIG, ust: `${ligAdi} ${SEZON} · POTA ALTI ANALİZ`, baslik: 'YÜK–VERİM HARİTASI', damga: damga(`${P.length} oyuncu`),
    aciklama: `Her nokta bir oyuncu (en az ${MIN_MAC} maç, maç başı ${MIN_DK}+ dk, ayrılanlar hariç) · sağ üst: topu çok alıp verimli bitirenler`,
    x: { ad: 'KULLANIM (USAGE) · sahadayken bitirdiği hücum yüzdesi', min: xmin, max: xmax, adim: 5, bicim: v => `%${v}` },
    y: { ad: 'TS% · şut verimi (serbest atış dahil)', min: ymin, max: ymax, adim: 5, bicim: v => `%${v}` },
    cizgiler: [
      { eksen: 'x', deger: 25, ana: true, etiket: 'YÜKSEK YÜK %25' },
      { eksen: 'x', deger: 20, etiket: 'LİG ORT. %20' },
      { eksen: 'y', deger: ligTS, ana: true, etiket: `LİG ORT. TS ${yuzde(ligTS)}` },
    ],
    vurguKose: 'sagust',
    bolgeler: [
      { konum: 'sagust', ad: 'YÜK DE VERİM DE', alt: 'topu çok alıyor, verimli bitiriyor', vurgu: true },
      { konum: 'sagalt', ad: 'VERİMSİZ YÜK', alt: 'topu çok alıyor, isabet düşük' },
      { konum: 'solust', ad: 'AZ AMA ÖZ', alt: 'az hücum, yüksek verim' },
      { konum: 'solalt', ad: 'ZORLANANLAR', alt: 'az hücum, düşük verim' },
    ],
    noktalar: P.map(p => ({
      x: p.usg, y: p.ts, logo: logo(p.takim), etiket: sec.has(p) ? kisa(p.ad) : null, alt: `${yuzde(p.usg)} · TS ${yuzde(p.ts)}`,
      oncelik: Math.abs(p.usg - 20) + Math.abs(p.ts - ligTS),
      renk: p.usg >= 25 ? (p.ts >= ligTS ? '#3ddc84' : '#ff6b6b') : p.ts >= ligTS ? '#ffd75e' : '#9aa5b1',
    })),
    dipnot: [
      'Kullanım = 100 × (FGA + 0.44·FTA + TK) × (Takım dk / 5) ÷ [Oyuncu dk × (Takım FGA + 0.44·Takım FTA + Takım TK)]   ·   TS% = Sayı ÷ [2 × (FGA + 0.44·FTA)]',
      `Kaynak: TBF resmi kutu skorları · ${ligAdi} ${SEZON}, ${hafta}. hafta sonu · hesap: Pota Altı`,
    ],
  };
}

function organizator() {
  const P = oyuncuOlcu;
  const ligTov = 100 * toplam.tov / (toplam.fga + 0.44 * toplam.fta + toplam.tov);
  const org = P.filter(p => p.ast >= 20);
  const sec = new Set([
    ...[...P].sort((a, b) => b.ast - a.ast).slice(0, 8),                            // en çok dağıtan
    ...org.sort((a, b) => a.tov - b.tov).slice(0, 3),                               // dağıtıp az kaybeden
    ...org.sort((a, b) => b.tov - a.tov).slice(0, 3),                               // dağıtıp çok kaybeden
    ...P.filter(p => p.ast < 12 && p.usg >= 15).sort((a, b) => b.tov - a.tov).slice(0, 3),  // dağıtmadan kaybeden (topu az tutan sayılmaz)
  ]);
  const xs = P.map(p => p.ast), ys = P.map(p => p.tov);
  const xmax = Math.ceil((Math.max(...xs) + 3) / 5) * 5;
  const ymin = Math.max(0, Math.floor((Math.min(...ys) - 3) / 5) * 5), ymax = Math.ceil((Math.max(...ys) + 2) / 5) * 5;
  return {
    dosya: `${LIG}-${hafta}-organizator`,
    lig: LIG, ust: `${ligAdi} ${SEZON} · POTA ALTI ANALİZ`, baslik: 'ORGANİZATÖR HARİTASI', damga: damga(`${P.length} oyuncu`),
    aciklama: `Her nokta bir oyuncu (en az ${MIN_MAC} maç, maç başı ${MIN_DK}+ dk, ayrılanlar hariç) · sağ üst: çok dağıtıp topu az kaybedenler`,
    x: { ad: 'ASİST % · sahadayken takımın isabetlerinden asistle gelen pay', min: 0, max: xmax, adim: 5, bicim: v => `%${v}` },
    y: { ad: 'TOP KAYBI % · bitirdiği hücumlarda top kaybı (yukarısı iyi)', min: ymin, max: ymax, adim: 5, ters: true, bicim: v => `%${v}` },
    cizgiler: [
      { eksen: 'x', deger: 20, ana: true, etiket: 'ORGANİZATÖR %20' },
      { eksen: 'y', deger: ligTov, ana: true, etiket: `LİG ORT. TK ${yuzde(ligTov)}` },
    ],
    vurguKose: 'sagust',
    bolgeler: [
      { konum: 'sagust', ad: 'GÜVENLİ ELLER', alt: 'çok dağıtıyor, az kaybediyor', vurgu: true },
      { konum: 'sagalt', ad: 'RİSKLİ ORGANİZATÖR', alt: 'çok dağıtıyor, çok kaybediyor' },
      { konum: 'solust', ad: 'TOPU KORUYAN', alt: 'az dağıtıyor, az kaybediyor' },
      { konum: 'solalt', ad: 'TOP KAYBI SORUNU', alt: 'az dağıtıyor, çok kaybediyor' },
    ],
    noktalar: P.map(p => ({
      x: p.ast, y: p.tov, logo: logo(p.takim), etiket: sec.has(p) ? kisa(p.ad) : null, alt: `AST ${yuzde(p.ast)} · TK ${yuzde(p.tov)}`,
      oncelik: p.ast + Math.abs(p.tov - ligTov),
      renk: p.ast >= 20 ? (p.tov <= ligTov ? '#3ddc84' : '#ff6b6b') : p.tov <= ligTov ? '#ffd75e' : '#9aa5b1',
    })),
    dipnot: [
      'Asist % = 100 × AST ÷ [(Oyuncu dk ÷ (Takım dk / 5)) × Takım FGM − FGM]   ·   Top kaybı % = 100 × TK ÷ (FGA + 0.44·FTA + TK)',
      `Kaynak: TBF resmi kutu skorları · ${ligAdi} ${SEZON}, ${hafta}. hafta sonu · hesap: Pota Altı`,
    ],
  };
}

function hucumSavunma() {
  const t = new Map(T.takimlar.map(x => [x.id, { id: x.id, pts: 0, opp: 0, pos: 0, dk: 0, g: 0, m: 0 }]));
  const hucum = a => a.fga - a.or + a.tov + 0.44 * a.fta;
  for (const [id, m] of bitenMac) {
    const a = takimMac.get(`${id}|${m.ev}`), b = takimMac.get(`${id}|${m.dep}`);
    if (!a || !b) continue;
    const pos = (hucum(a) + hucum(b)) / 2;
    for (const [x, y, ben] of [[a, b, m.ev], [b, a, m.dep]]) {
      const r = t.get(ben); r.pts += x.pts; r.opp += y.pts; r.pos += pos; r.dk += x.sn / 60 / 5;
      if (x.pts > y.pts) r.g++; else r.m++;
    }
  }
  const R = [...t.values()].filter(r => r.pos).map(r => ({ ...r, ortg: 100 * r.pts / r.pos, drtg: 100 * r.opp / r.pos, tempo: 40 * r.pos / r.dk }));
  const lig = 100 * R.reduce((s, r) => s + r.pts, 0) / R.reduce((s, r) => s + r.pos, 0);
  const aralik = v => [Math.floor(Math.min(...v) - 2.5), Math.ceil(Math.max(...v) + 2.5)];
  const [xmin, xmax] = aralik(R.map(r => r.ortg)), [ymin, ymax] = aralik(R.map(r => r.drtg));
  const tempo = R.reduce((s, r) => s + r.tempo, 0) / R.length;
  return {
    dosya: `${LIG}-${hafta}-hucum-savunma`,
    lig: LIG, ust: `${ligAdi} ${SEZON} · POTA ALTI ANALİZ`, baslik: 'HÜCUM–SAVUNMA HARİTASI', damga: damga(`${Math.round(tempo * 10) / 10} tempo`),
    aciklama: '100 hücumda atılan ve yenilen sayı · sağ üst: iki yönde de lig ortalamasının üstünde · çapraz çizgiler: net fark',
    x: { ad: 'HÜCUM VERİMİ · 100 hücumda attığı sayı', min: xmin, max: xmax, adim: 5, bicim: v => `${v}` },
    y: { ad: 'SAVUNMA VERİMİ · 100 hücumda yediği sayı (yukarısı iyi)', min: ymin, max: ymax, adim: 5, ters: true, bicim: v => `${v}` },
    cizgiler: [
      { eksen: 'x', deger: lig, ana: true, etiket: `LİG ORT. ${lig.toFixed(1)}` },
      { eksen: 'y', deger: lig, ana: true },
    ],
    caprazlar: [-15, -10, -5, 0, 5, 10, 15].map(d => ({ deger: d, konum: 0.62, etiket: d ? `${d > 0 ? '+' : ''}${d} net` : 'net 0' })),
    vurguKose: 'sagust',
    bolgeler: [
      { konum: 'sagust', ad: 'İKİ YÖNDE GÜÇLÜ', alt: 'hem atıyor hem durduruyor', vurgu: true },
      { konum: 'sagalt', ad: 'HÜCUMLA YAŞAYAN', alt: 'atıyor ama çok yiyor' },
      { konum: 'solust', ad: 'SAVUNMAYLA KAZANAN', alt: 'az yiyor, zor atıyor' },
      { konum: 'solalt', ad: 'İKİ YÖNDE SORUN', alt: 'az atıyor, çok yiyor' },
    ],
    logoNokta: true,
    noktalar: R.map(r => ({ x: r.ortg, y: r.drtg, logo: logo(r.id), alt: `${r.g}-${r.m}` })),
    dipnot: [
      'Hücum = FGA − Hücum rib. + TK + 0.44·FTA (iki takımın ortalaması) · Hücum verimi = 100 × Sayı ÷ Hücum · Savunma verimi = 100 × Yenilen ÷ Hücum',
      `Kaynak: TBF resmi kutu skorları · ${ligAdi} ${SEZON}, ${hafta}. hafta sonu · hesap: Pota Altı · logonun altında galibiyet-mağlubiyet`,
    ],
    tablo: R.sort((a, b) => (b.ortg - b.drtg) - (a.ortg - a.drtg)).map(r => `${takimAd[r.id]}: O ${r.ortg.toFixed(1)} D ${r.drtg.toFixed(1)} net ${(r.ortg - r.drtg).toFixed(1)} tempo ${r.tempo.toFixed(1)}`),
  };
}

const GRAFIK = { 'yuk-verim': yukVerim, 'organizator': organizator, 'hucum-savunma': hucumSavunma };

// ---------- Çizim ----------
const TUR = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const srv = createServer((ist, yan) => {
  const url = ist.url.split('?')[0];
  if (url === '/__ciz.js') { yan.writeHead(200, { 'Content-Type': 'text/javascript' }); yan.end(readFileSync(CIZ)); return; }
  if (url === '/__bos.html') { yan.writeHead(200, { 'Content-Type': 'text/html' }); yan.end('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'); return; }
  const dosya = join(SITE, normalize(decodeURIComponent(url)).replace(/^[\\/]+/, ''));
  if (!dosya.startsWith(SITE) || !existsSync(dosya)) { yan.writeHead(404); yan.end(); return; }
  yan.writeHead(200, { 'Content-Type': TUR[extname(dosya).toLowerCase()] ?? 'application/octet-stream' });
  createReadStream(dosya).pipe(yan);
});
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const KLASOR = join(CIKTI, `${LIG.toUpperCase()} ${hafta}. hafta`);  // her lig/hafta kendi klasöründe
mkdirSync(KLASOR, { recursive: true });
const tarayici = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  const sayfa = await tarayici.newPage();
  const hatalar = []; sayfa.on('pageerror', e => hatalar.push(e.message));
  await sayfa.goto(`http://127.0.0.1:${srv.address().port}/__bos.html`);
  for (const ad of NE === 'hepsi' ? Object.keys(GRAFIK) : [NE]) {
    const o = GRAFIK[ad]();
    const veri = { ...o, x: { ...o.x, bicim: String(o.x.bicim) }, y: { ...o.y, bicim: String(o.y.bicim) } };
    const png = await sayfa.evaluate(async v => {
      const { dortluHarita } = await import('/__ciz.js');
      v.x.bicim = eval(v.x.bicim); v.y.bicim = eval(v.y.bicim);
      return dortluHarita(v);
    }, veri);
    const yol = join(KLASOR, `${o.dosya}.png`);
    writeFileSync(yol, Buffer.from(png.split(',')[1], 'base64'));
    console.log(yol);
    if (o.tablo) console.log(o.tablo.join('\n'));
  }
  console.log('sayfa hataları:', hatalar.join(' | ') || 'yok');
} finally { await tarayici.close(); srv.close(); }
