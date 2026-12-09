// Analiz grafikleri (yayın / sosyal medya, 1080x1350 @2x PNG): site/data/<lig> kutu skorlarından hesaplar, veri/grafik_ciz.js ile çizer.
//   node veri/grafik.mjs [bsl|tbl] [<grafik adı>|hepsi] [cikti klasörü]   (adlar: GRAFIK nesnesinde)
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
  const s = bos(), tm = bos(), rk = bos(); let mac = 0;
  for (const m of o.maclar) {
    if (!m.sn) continue; mac++; ekle(s, m);
    const t = takimMac.get(`${m.mac}|${m.takim}`); for (const k in t) tm[k] += t[k];
    const bm = bitenMac.get(m.mac), r = takimMac.get(`${m.mac}|${bm.ev === m.takim ? bm.dep : bm.ev}`); if (r) for (const k in r) rk[k] += r[k];
  }
  if (!mac) return null;
  const dk = s.sn / 60 / mac;
  const usg = 100 * (s.fga + 0.44 * s.fta + s.tov) * (tm.sn / 5) / (s.sn * (tm.fga + 0.44 * tm.fta + tm.tov));
  const ts = 100 * s.pts / (2 * (s.fga + 0.44 * s.fta));
  // Asist %: sahadayken takım arkadaşlarının isabetlerinden asistle gelenlerin payı; top kaybı %: bitirdiği hücumlarda top kaybı payı
  const ast = 100 * s.ast / ((s.sn / (tm.sn / 5)) * tm.fgm - s.fgm);
  const tov = 100 * s.tov / (s.fga + 0.44 * s.fta + s.tov);
  const k40 = 40 / (s.sn / 60);  // 40 dakikaya
  const orb = 100 * s.or * (tm.sn / 5) / (s.sn * (tm.or + rk.dr)), drb = 100 * s.dr * (tm.sn / 5) / (s.sn * (tm.dr + rk.or));
  return { ...o, mac, dk, s, tm, rk, usg, ts, ast, tov, orb, drb, k40, pay: 100 * s.pts / tm.pts };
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


// ---------- Ortak harita kurucuları ----------
// Eksen aralığı: veriye göre, köşe yazılarına yer kalsın diye pay bırakılır
function aralik(v, adim, pay = 0.1, altSinir = -Infinity, ustSinir = Infinity) {
  const a = Math.min(...v), b = Math.max(...v), p = (b - a) * pay || adim;
  return [Math.max(altSinir, Math.floor((a - p) / adim) * adim), Math.min(ustSinir, Math.ceil((b + p) / adim) * adim)];
}
const UST = () => `${ligAdi} ${SEZON} · POTA ALTI ANALİZ`;
const KAYNAK = () => `Kaynak: TBF resmi kutu skorları · ${ligAdi} ${SEZON}, ${hafta}. hafta sonu · hesap: Pota Altı`;
const FILTRE = `en az ${MIN_MAC} maç, maç başı ${MIN_DK}+ dk, ayrılanlar hariç`;
const RENK = { su: '#3ddc84', sa: '#ff6b6b', ou: '#ffd75e', oa: '#9aa5b1' };  // sağ üst / sağ alt / sol üst / sol alt

// Oyuncu haritası: o = { ad, baslik, aciklama, P, x: {f, ad, adim, bicim, altSinir}, y: {...ters}, ex, ey (eşikler {deger, etiket}),
//   bolgeler [su, sa, ou, oa] ({ad, alt}), sec(P) -> oyuncular, alt(p), formul }
function oyuncuHaritasi(o) {
  const P = o.P, X = p => o.x.f(p), Yv = p => o.y.f(p);
  const [xmin, xmax] = aralik(P.map(X), o.x.adim, 0.06, o.x.altSinir, o.x.ustSinir), [ymin, ymax] = aralik(P.map(Yv), o.y.adim, 0.16, o.y.altSinir, o.y.ustSinir);
  const iyiY = p => (o.y.ters ? Yv(p) <= o.ey.deger : Yv(p) >= o.ey.deger);
  const sec = new Set(o.sec(P));
  const k = ['sagust', 'sagalt', 'solust', 'solalt'];
  return {
    dosya: `${LIG}-${hafta}-${o.ad}`, lig: LIG, ust: UST(), baslik: o.baslik, damga: damga(`${P.length} oyuncu`),
    aciklama: `Her nokta bir oyuncu (${o.filtre ?? FILTRE}) · ${o.aciklama}`,
    x: { ad: o.x.ad, min: xmin, max: xmax, adim: o.x.adim, bicim: o.x.bicim },
    y: { ad: o.y.ad, min: ymin, max: ymax, adim: o.y.adim, ters: o.y.ters, bicim: o.y.bicim },
    cizgiler: [{ eksen: 'x', ana: true, ...o.ex }, { eksen: 'y', ana: true, ...o.ey }],
    vurguKose: 'sagust',
    bolgeler: o.bolgeler.map((b, i) => ({ konum: k[i], ...b, vurgu: i === 0 })),
    noktalar: P.map(p => {
      const sag = X(p) >= o.ex.deger, ust = iyiY(p);
      return { x: X(p), y: Yv(p), logo: logo(p.takim), etiket: sec.has(p) ? kisa(p.ad) : null, alt: o.alt(p),
        oncelik: Math.abs(X(p) - o.ex.deger) / (xmax - xmin) + Math.abs(Yv(p) - o.ey.deger) / (ymax - ymin),
        renk: sag ? (ust ? RENK.su : RENK.sa) : ust ? RENK.ou : RENK.oa };
    }),
    dipnot: [o.formul, KAYNAK()],
  };
}
const ilk = (P, f, n) => [...P].sort((a, b) => f(b) - f(a)).slice(0, n);
const son = (P, f, n) => [...P].sort((a, b) => f(a) - f(b)).slice(0, n);
const medyan = v => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

function sutor() {
  const P = oyuncuOlcu.filter(p => p.s.tpa >= Math.max(15, 1.5 * p.mac));
  const lig3 = 100 * toplam.tpm / toplam.tpa, dene = p => p.s.tpa / p.mac, yz = p => 100 * p.s.tpm / p.s.tpa;
  return oyuncuHaritasi({
    ad: 'sutor', baslik: 'ŞUTÖR HARİTASI', P, filtre: `maç başı 1,5+ üçlük denemesi, ${FILTRE}`,
    aciklama: 'sağ üst: hem çok atıyor hem sokuyor',
    x: { f: dene, ad: 'MAÇ BAŞI ÜÇLÜK DENEMESİ · hacim', adim: 1, bicim: v => `${v}`, altSinir: 0 },
    y: { f: yz, ad: 'ÜÇLÜK İSABETİ %', adim: 5, bicim: v => `%${v}` },
    ex: { deger: 5, etiket: 'MAÇ BAŞI 5 DENEME' }, ey: { deger: lig3, etiket: `LİG ORT. ${yuzde(lig3)}` },
    bolgeler: [{ ad: 'KESKİN NİŞANCI', alt: 'çok atıyor, sokuyor' }, { ad: 'ÇOK ATIP AZ SOKAN', alt: 'hacim var, isabet yok' },
      { ad: 'SEÇİCİ ŞUTÖR', alt: 'az atıyor, sokuyor' }, { ad: 'SOĞUK EL', alt: 'az atıyor, sokamıyor' }],
    sec: P => [...ilk(P, dene, 6), ...ilk(P.filter(p => dene(p) >= 3.5), yz, 4), ...son(P.filter(p => dene(p) >= 3.5), yz, 3), ...ilk(P.filter(p => dene(p) < 3.5), yz, 2)],
    alt: p => `${(p.s.tpa / p.mac).toFixed(1)} deneme · ${yuzde(yz(p))}`,
    formul: `Maç başı 1,5 ve üstü üçlük deneyen oyuncular · isabet = sokulan ÷ denenen üçlük · ${p0(lig3)}`,
  });
}
const p0 = v => `lig ortalaması ${yuzde(v)}`;

function faulMiknatisi() {
  const P = oyuncuOlcu.filter(p => p.s.fta >= 15);
  const ligSa = 100 * toplam.ftm / toplam.fta, f40 = p => p.s.fta * p.k40, yz = p => 100 * p.s.ftm / p.s.fta;
  const m = medyan(P.map(f40));
  return oyuncuHaritasi({
    ad: 'faul-miknatisi', baslik: 'FAUL MIKNATISLARI', P, filtre: `en az 15 serbest atış, ${FILTRE}`,
    aciklama: 'sağ üst: çok faul alıp çizgide affetmeyenler',
    x: { f: f40, ad: '40 DAKİKADA SERBEST ATIŞ DENEMESİ · faul alma', adim: 2, bicim: v => `${v}`, altSinir: 0 },
    y: { f: yz, ad: 'SERBEST ATIŞ İSABETİ %', adim: 10, bicim: v => `%${v}`, ustSinir: 105 },
    ex: { deger: m, etiket: `LİG MEDYANI ${m.toFixed(1)}` }, ey: { deger: ligSa, etiket: `LİG ORT. ${yuzde(ligSa)}` },
    bolgeler: [{ ad: 'ÇİZGİDE ÖLDÜRÜCÜ', alt: 'faul alıyor, sokuyor' }, { ad: 'FAUL YAP, KAÇIRSIN', alt: 'faul alıyor, çizgide zorlanıyor' },
      { ad: 'AZ GİDER, ÇOK SOKAR', alt: 'az faul alıyor, sokuyor' }, { ad: 'ÇİZGİDEN UZAK', alt: 'az faul alıyor, sokamıyor' }],
    sec: P => [...ilk(P, f40, 7), ...son(P.filter(p => f40(p) >= m), yz, 4), ...ilk(P.filter(p => f40(p) >= m), yz, 3)],
    alt: p => `${f40(p).toFixed(1)}/40 dk · ${yuzde(yz(p))}`,
    formul: `40 dakikada serbest atış = SA denemesi × 40 ÷ dakika · en az 15 serbest atış deneyenler · ${p0(ligSa)}`,
  });
}

function ribaund() {
  const P = oyuncuOlcu;
  return oyuncuHaritasi({
    ad: 'ribaund', baslik: 'RİBAUND HARİTASI', P,
    aciklama: 'sahadayken alınabilecek ribaundların ne kadarını alıyor',
    x: { f: p => p.drb, ad: 'SAVUNMA RİBAUNDU % · kendi potasında', adim: 5, bicim: v => `%${v}`, altSinir: 0 },
    y: { f: p => p.orb, ad: 'HÜCUM RİBAUNDU % · rakip potada', adim: 5, bicim: v => `%${v}`, altSinir: 0 },
    ex: { deger: 20, etiket: 'SAVUNMA RİB. %20' }, ey: { deger: 10, etiket: 'HÜCUM RİB. %10' },
    bolgeler: [{ ad: 'İKİ POTANIN SAHİBİ', alt: 'iki tarafta da toplar onun' }, { ad: 'SAVUNMA DUVARI', alt: 'kendi potasını temizliyor' },
      { ad: 'İKİNCİ ŞANS AVCISI', alt: 'hücum ribaundunda tehlikeli' }, { ad: 'ÇEVRE OYUNCUSU', alt: 'ribaund işi başkasında' }],
    sec: P => [...ilk(P, p => p.drb + p.orb, 8), ...ilk(P, p => p.orb - p.drb / 2, 3), ...ilk(P.filter(p => p.orb < 10), p => p.drb, 2)],
    alt: p => `HR ${yuzde(p.orb)} · SR ${yuzde(p.drb)}`,
    formul: 'Hücum rib. % = 100 × HR × (Takım dk/5) ÷ [dk × (Takım HR + Rakip SR)] · Savunma rib. % = 100 × SR × (Takım dk/5) ÷ [dk × (Takım SR + Rakip HR)]',
  });
}

function savunmaAktivitesi() {
  const P = oyuncuOlcu;
  const akt = p => (p.s.stl + p.s.blk) * p.k40, fl = p => p.s.pf * p.k40;
  const ma = medyan(P.map(akt)), mf = medyan(P.map(fl));
  return oyuncuHaritasi({
    ad: 'savunma-aktivitesi', baslik: 'SAVUNMA AKTİVİTESİ', P,
    aciklama: 'sağ üst: çok top çalıp blok yapan ama faule az giden',
    x: { f: akt, ad: '40 DAKİKADA TOP ÇALMA + BLOK', adim: 1, bicim: v => `${v}`, altSinir: 0 },
    y: { f: fl, ad: '40 DAKİKADA FAUL (yukarısı az faul)', adim: 1, ters: true, bicim: v => `${v}`, altSinir: 0 },
    ex: { deger: ma, etiket: `LİG MEDYANI ${ma.toFixed(1)}` }, ey: { deger: mf, etiket: `LİG MEDYANI ${mf.toFixed(1)} FAUL` },
    bolgeler: [{ ad: 'TEMİZ SAVUNMA', alt: 'top kazanıyor, faule gitmiyor' }, { ad: 'AGRESİF', alt: 'top kazanıyor ama faul yapıyor' },
      { ad: 'SAKİN', alt: 'az risk, az aktivite' }, { ad: 'FAUL BELASI', alt: 'az aktivite, çok faul' }],
    sec: P => [...ilk(P, akt, 7), ...son(P.filter(p => akt(p) >= ma), fl, 3), ...ilk(P, fl, 4)],
    alt: p => `${akt(p).toFixed(1)} TÇ+B · ${fl(p).toFixed(1)} faul`,
    formul: '40 dakikaya çevrilmiş: (top çalma + blok) × 40 ÷ dakika · faul × 40 ÷ dakika · çizgiler lig medyanı',
  });
}

// ---------- Takım ölçüleri ----------
const ileri = existsSync(join(SITE, 'data', LIG, 'ileri-istatistik.json')) ? oku('ileri-istatistik.json') : {};
function takimOlcu() {
  const t = new Map(T.takimlar.map(x => [x.id, { id: x.id, pts: 0, opp: 0, pos: 0, dk: 0, g: 0, m: 0, mac: 0, sn: 0, hh: 0, ba: 0, is: 0, tks: 0, benc: 0, lider: 0, degisim: 0 }]));
  const hucum = a => a.fga - a.or + a.tov + 0.44 * a.fta;
  for (const [id, m] of bitenMac) {
    const a = takimMac.get(`${id}|${m.ev}`), b = takimMac.get(`${id}|${m.dep}`);
    if (!a || !b) continue;
    const pos = (hucum(a) + hucum(b)) / 2;
    for (const [x, y, ben, yan] of [[a, b, m.ev, 'ev'], [b, a, m.dep, 'dep']]) {
      const r = t.get(ben); r.pts += x.pts; r.opp += y.pts; r.pos += pos; r.dk += x.sn / 60 / 5; r.mac++; r.sn += x.sn / 5;
      if (x.pts > y.pts) r.g++; else r.m++;
      const e = ileri[id]?.[yan]; if (e) for (const k of ['hh', 'ba', 'is', 'tks', 'benc', 'lider', 'degisim']) r[k] += e[k] ?? 0;
    }
  }
  return [...t.values()].filter(r => r.mac).map(r => ({ ...r, ortg: 100 * r.pts / r.pos, drtg: 100 * r.opp / r.pos, net: 100 * (r.pts - r.opp) / r.pos, tempo: 40 * r.pos / r.dk,
    gy: 100 * r.g / r.mac, onde: 100 * r.lider / r.sn, bench: 100 * r.benc / r.pts }));
}
// Takım haritası: her nokta logo, altında kısa değer
function takimHaritasi(o) {
  const R = o.R, [xmin, xmax] = aralik(R.map(o.x.f), o.x.adim, 0.1, o.x.altSinir), [ymin, ymax] = aralik(R.map(o.y.f), o.y.adim, 0.14, o.y.altSinir);
  const k = ['sagust', 'sagalt', 'solust', 'solalt'];
  return {
    dosya: `${LIG}-${hafta}-${o.ad}`, lig: LIG, ust: UST(), baslik: o.baslik, damga: [`${hafta}. HAFTA SONU`, `${bitenMac.size} maç · ${R.length} takım`],
    aciklama: o.aciklama,
    x: { ad: o.x.ad, min: o.x.min ?? xmin, max: o.x.max ?? xmax, adim: o.x.adim, bicim: o.x.bicim },
    y: { ad: o.y.ad, min: o.y.min ?? ymin, max: o.y.max ?? ymax, adim: o.y.adim, ters: o.y.ters, bicim: o.y.bicim },
    cizgiler: o.cizgiler, caprazlar: o.caprazlar, vurguKose: o.vurguKose === undefined ? 'sagust' : o.vurguKose,
    bolgeler: o.bolgeler.map((b, i) => (b.konum ? b : { konum: k[i], ...b, vurgu: i === 0 })),
    logoNokta: true,
    noktalar: R.map(r => ({ x: o.x.f(r), y: o.y.f(r), logo: logo(r.id), alt: o.alt(r) })),
    dipnot: [o.formul, KAYNAK()],
  };
}
const isaret = v => (Math.abs(v) < 0.05 ? "0.0" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`);

function sans() {
  const K = 11.2;  // Pisagor üssü: EuroLeague 2016-20 tahmini 11.19 (Michailidis vd. 2025); BSL'ye özel tahmin yok
  const R = takimOlcu().map(r => ({ ...r, bek: 100 * r.pts ** K / (r.pts ** K + r.opp ** K) }));
  const lo = Math.max(0, Math.floor(Math.min(...R.flatMap(r => [r.gy, r.bek])) / 10) * 10 - 5), hi = Math.min(105, Math.ceil(Math.max(...R.flatMap(r => [r.gy, r.bek])) / 10) * 10 + 5);
  return takimHaritasi({
    ad: 'sans', baslik: 'ŞANS HARİTASI', R,
    aciklama: 'Sayı averajına göre beklenen galibiyet ile gerçek galibiyet · çapraz çizginin üstü şanslı, altı şanssız',
    x: { f: r => r.bek, ad: 'BEKLENEN GALİBİYET % · atılan ve yenilen sayıya göre', adim: 10, bicim: v => `%${v}`, min: lo, max: hi },
    y: { f: r => r.gy, ad: 'GERÇEK GALİBİYET %', adim: 10, bicim: v => `%${v}`, min: lo, max: hi },
    cizgiler: [{ eksen: 'x', deger: 50, ana: true }, { eksen: 'y', deger: 50, ana: true }],
    caprazlar: [{ deger: 0, etiket: 'beklenen = gerçek' }], vurguKose: null,
    bolgeler: [{ konum: 'solust', ad: 'ŞANSLI', alt: 'sayı averajından fazla kazanıyor', vurgu: true }, { konum: 'sagalt', ad: 'ŞANSSIZ', alt: 'averajı iyi, galibiyeti az' }],
    alt: r => `${r.g}-${r.m} · ${isaret((r.gy - r.bek) * r.mac / 100)}`,
    formul: `Beklenen = Atılan^${K} ÷ (Atılan^${K} + Yenilen^${K}) (Pisagor, EuroLeague üssü) · logonun altında: G-M · gerçek − beklenen galibiyet`,
  });
}

function tempoHaritasi() {
  const R = takimOlcu(), lt = R.reduce((s, r) => s + r.tempo, 0) / R.length;
  return takimHaritasi({
    ad: 'tempo', baslik: 'TEMPO HARİTASI', R,
    aciklama: '40 dakikada kaç hücum oynuyor ve 100 hücumda net farkı · sağ üst: hızlı oynayıp kazananlar',
    x: { f: r => r.tempo, ad: 'TEMPO · 40 dakikada hücum sayısı', adim: 1, bicim: v => `${v}` },
    y: { f: r => r.net, ad: 'NET VERİM · 100 hücumda sayı farkı', adim: 5, bicim: v => `${v > 0 ? '+' : ''}${v}` },
    cizgiler: [{ eksen: 'x', deger: lt, ana: true, etiket: `LİG ORT. ${lt.toFixed(1)}` }, { eksen: 'y', deger: 0, ana: true }],
    bolgeler: [{ ad: 'HIZLI VE GÜÇLÜ', alt: 'koşuyor ve kazanıyor' }, { ad: 'HIZLI AMA SAVRUK', alt: 'koşuyor, fark yiyor' },
      { ad: 'YAVAŞ VE GÜÇLÜ', alt: 'maçı yavaşlatıp kazanıyor' }, { ad: 'YAVAŞ VE ZORDA', alt: 'tempo düşük, fark eksi' }],
    alt: r => `${r.tempo.toFixed(1)} · ${isaret(r.net)}`,
    formul: 'Hücum = FGA − Hücum rib. + TK + 0.44·FTA (iki takımın ortalaması) · Tempo = 40 × Hücum ÷ (Takım dk / 5) · Net = 100 × (Atılan − Yenilen) ÷ Hücum',
  });
}

function oyunStili() {
  const R = takimOlcu().map(r => ({ ...r, hhm: r.hh / r.mac, bam: r.ba / r.mac }));
  const mh = R.reduce((s, r) => s + r.hhm, 0) / R.length, mb = R.reduce((s, r) => s + r.bam, 0) / R.length;
  return takimHaritasi({
    ad: 'oyun-stili', baslik: 'OYUN STİLİ HARİTASI', R,
    aciklama: 'Sayılar nereden geliyor: hızlı hücum ve boyalı alan · logonun altında maç başı ikinci şans sayısı',
    x: { f: r => r.hhm, ad: 'MAÇ BAŞI HIZLI HÜCUM SAYISI', adim: 2, bicim: v => `${v}`, altSinir: 0 },
    y: { f: r => r.bam, ad: 'MAÇ BAŞI BOYALI ALAN SAYISI', adim: 4, bicim: v => `${v}`, altSinir: 0 },
    cizgiler: [{ eksen: 'x', deger: mh, ana: true, etiket: `LİG ORT. ${mh.toFixed(1)}` }, { eksen: 'y', deger: mb, ana: true, etiket: `LİG ORT. ${mb.toFixed(1)}` }],
    bolgeler: [{ ad: 'KOŞ VE GİR', alt: 'geçişte de içeride de güçlü' }, { ad: 'GEÇİŞ TAKIMI', alt: 'koşuyor, içeriyi az kullanıyor' },
      { ad: 'İÇERİDEN YAVAŞ', alt: 'yarı sahada boyalı alan' }, { ad: 'DIŞARIDAN OYNAYAN', alt: 'ne koşuyor ne içeri giriyor' }],
    alt: r => `İŞ ${(r.is / r.mac).toFixed(1)}`,
    formul: 'Hızlı hücum, boyalı alan ve ikinci şans sayıları TBF maç istatistiklerinden, maç başı ortalama',
  });
}

function kontrol() {
  const R = takimOlcu();
  return takimHaritasi({
    ad: 'kontrol', baslik: 'KONTROL HARİTASI', R,
    aciklama: 'Maçların ne kadarında önde gidiyor ve ne kadarını kazanıyor · logonun altında maç başı liderlik değişimi',
    x: { f: r => r.onde, ad: 'ÖNDE GEÇEN SÜRE % · bütün maç süresinin', adim: 10, bicim: v => `%${v}`, altSinir: 0 },
    y: { f: r => r.gy, ad: 'GALİBİYET %', adim: 10, bicim: v => `%${v}`, altSinir: 0, min: 0, max: 100 },
    cizgiler: [{ eksen: 'x', deger: 50, ana: true, etiket: 'SÜRENİN YARISI' }, { eksen: 'y', deger: 50, ana: true }],
    bolgeler: [{ ad: 'MAÇI YÖNETEN', alt: 'önde gidiyor, kazanıyor' }, { ad: 'ÖNDE GİDİP KAYBEDEN', alt: 'skoru tutamıyor' },
      { ad: 'SONDA KAZANAN', alt: 'geriden gelip bitiriyor' }, { ad: 'PEŞİNDEN KOŞAN', alt: 'hep geride, az kazanıyor' }],
    alt: r => `${r.g}-${r.m} · ${(r.degisim / r.mac).toFixed(1)}`,
    formul: 'Önde geçen süre ve liderlik değişimi TBF oyun akışından · beraberlik anları iki takıma da sayılmaz',
  });
}

function benchHaritasi() {
  const R = takimOlcu(), mb = R.reduce((s, r) => s + r.bench, 0) / R.length;
  return takimHaritasi({
    ad: 'bench', baslik: 'BENCH HARİTASI', R,
    aciklama: 'Sayıların ne kadarı yedeklerden geliyor ve takım ne kadar kazanıyor · sağ üst: derin ve güçlü kadro',
    x: { f: r => r.bench, ad: 'BENCH SAYI PAYI % · yedeklerin attığı', adim: 5, bicim: v => `%${v}`, altSinir: 0 },
    y: { f: r => r.net, ad: 'NET VERİM · 100 hücumda sayı farkı', adim: 5, bicim: v => `${v > 0 ? '+' : ''}${v}` },
    cizgiler: [{ eksen: 'x', deger: mb, ana: true, etiket: `LİG ORT. ${yuzde(mb)}` }, { eksen: 'y', deger: 0, ana: true }],
    bolgeler: [{ ad: 'DERİN VE GÜÇLÜ', alt: 'yedekler de üretiyor' }, { ad: 'KALABALIK ROTASYON', alt: 'yük dağılıyor, sonuç yok' },
      { ad: 'İLK BEŞ TAŞIYOR', alt: 'kazanıyor, yük ilk beşte' }, { ad: 'KISA KADRO', alt: 'yedek yok, sonuç yok' }],
    alt: r => `${(r.benc / r.mac).toFixed(1)} sayı/maç`,
    formul: 'Bench sayısı: ilk beşte başlamayan oyuncuların sayısı (TBF) · Net = 100 × (Atılan − Yenilen) ÷ Hücum',
  });
}

const GRAFIK = { 'yuk-verim': yukVerim, 'organizator': organizator, 'sutor': sutor, 'faul-miknatisi': faulMiknatisi, 'ribaund': ribaund,
  'savunma-aktivitesi': savunmaAktivitesi, 'hucum-savunma': hucumSavunma, 'sans': sans, 'tempo': tempoHaritasi, 'oyun-stili': oyunStili,
  'kontrol': kontrol, 'bench': benchHaritasi };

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
    try { writeFileSync(yol, Buffer.from(png.split(',')[1], 'base64')); console.log(yol); }
    catch (e) { console.log(`YAZILAMADI (dosya açık olabilir): ${yol} · ${e.code}`); }  // görüntüleyicide açık dosya kilitli olabilir
    if (o.tablo) console.log(o.tablo.join('\n'));
  }
  console.log('sayfa hataları:', hatalar.join(' | ') || 'yok');
} finally { await tarayici.close(); srv.close(); }
