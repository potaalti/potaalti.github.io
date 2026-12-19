// Maç öncesi tahmin kaydı (kullanıcı 2026-12-19: "işe yararsa al"; zamanlanmış iş 2026-12-20: "Kur"). Sayfadaki karne
// geriye dönük bir deneme: model bu maçlarla ayarlandı, kadro da tahminle kuruluyor. Modelin gerçek isabetini ancak maçtan
// önce verilip sonradan değişmeyen tahmin gösterir. Başlamasına SAAT saatten az kalan her maçın tahmini (sitedeki modelle,
// yönetici ✗ işareti olmadan; sayfanın listesindeki yüzdeyle aynı) bir kez site/data/<lig>/tahmin-kayit.json'a yazılır, bir
// daha değişmez. Sayfada karnenin "Maç öncesi kayıt" satırı bundan. GitHub'da .github/workflows/tahmin-kayit.yml her gün
// 10:10'da bir kez --saat 14 ile çalıştırır (o günün maçları; kullanıcı: "günde 1 defa yeter").
//
//   node veri/tahmin_kayit.mjs [--tbl <tbl_fantezi_lig site/data klasörü>] [--saat 3] [--kuru] [--say]
//   --tbl  biten maçların kutu skorları ve TBL oyuncu rehberi (varsayılan: ../tbl-fantezi/site/data)
//   --kuru yazmaz, yalnız gösterir · --say yalnız kaydedilecek maç sayısını yazar (iş dosyası buna bakıp devam eder)
// Çıkış kodu: 0 tamam · 3 bir ligde veri eksik, o lig sonraki çalışmaya kaldı (öbürü yazıldı) · başka: hata.
// Maç saatleri saat dilimsiz Türkiye saati: pencere +03:00 ile hesaplanır (makinenin saat diliminden bağımsız).
// Model kodu doğrudan site/tahmin.js (ortak.js'le birlikte; ikisi de üst düzeyde tarayıcıya dokunmuyor).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as TM from '../site/tahmin.js';

const yol = p => fileURLToPath(new URL(p, import.meta.url));
const arg = (k, v) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : v; };
const SITE = yol('../site/'), TBL = arg('--tbl', yol('../../tbl-fantezi/site/data/')).replace(/[\\/]*$/, '/');
const SAAT = Number(arg('--saat', 3)), KURU = process.argv.includes('--kuru'), SAY = process.argv.includes('--say');
const oku = (p, bos) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : bos);
const trZaman = t => Date.parse(/(Z|[+-]\d\d:?\d\d)$/i.test(t) ? t : `${t}+03:00`);
const kod = createHash('sha1').update(readFileSync(`${SITE}tahmin.js`, 'utf8').replace(/\r/g, '')).digest('hex').slice(0, 8);
const simdi = Date.now();
let say = 0, eksik = false;

if (!SAY && !existsSync(`${TBL}mac`)) { console.error(`kutu skoru klasörü yok: ${TBL}mac`); process.exit(1); }
for (const lig of ['bsl', 'tbl']) {
  const T = oku(`${SITE}data/${lig}/takimlar.json`, null);
  if (!T?.maclar) { console.error(`${lig}: takimlar.json okunamadı`); process.exit(1); }
  const dosya = `${SITE}data/${lig}/tahmin-kayit.json`, kayit = oku(dosya, {});
  const yeni = T.maclar.filter(m => m.durum === 'oynanmadi' && m.tarih && !m.tarih.endsWith('T00:00:00') && !kayit[m.id]
    && trZaman(m.tarih) > simdi && trZaman(m.tarih) - simdi <= SAAT * 3600e3);
  if (SAY) { say += yeni.length; continue; }
  if (!yeni.length) { console.log(`${lig.toUpperCase()}: kaydedilecek maç yok`); continue; }

  // Sayfadaki (app.js gorunumTahmin) veriyle aynı. Kutu skoru olmayan biten maç sayfada da modele girmez. Ama maç yeni bittiyse
  // (başlangıçtan 6 saat geçmediyse) veri yolda olabilir: maça 50 dakikadan çok varsa bu sefer kaydetme, sonraki çalışmaya
  // bırak. Çok maç eksikse veri alınamamıştır (sayfa öyle göstermez): kaydetme.
  const biten = T.maclar.filter(m => m.durum === 'bitti'), kutular = {}, yok = [];
  for (const m of biten) {
    const k = oku(`${TBL}mac/${m.id}.json`, null);
    if (k) kutular[m.id] = k; else yok.push(m);
  }
  const yeniBiten = yok.filter(m => simdi - trZaman(m.tarih) <= 6 * 3600e3), acil = yeni.some(m => trZaman(m.tarih) - simdi < 50 * 60e3);
  if (yok.length > Math.max(3, 0.05 * biten.length) || (yeniBiten.length && !acil)) {
    console.error(`${lig}: ${yok.length} biten maçın kutu skoru yok (${yok.slice(0, 8).map(m => m.id).join(', ')}${yok.length > 8 ? '…' : ''}); kayıt sonraki çalışmaya`);
    eksik = true; continue;
  }
  if (yok.length) console.log(`${lig}: ${yok.length} biten maçın kutu skoru yok, modele girmiyor (sayfada da girmez): ${yok.map(m => m.id).join(', ')}`);
  const ileri = oku(`${SITE}data/${lig}/ileri-istatistik.json`, {}), bolge = oku(`${SITE}data/${lig}/sut-bolge.json`, {});
  const mevki = oku(`${SITE}data/${lig}/mevki.json`, {}), seyirci = oku(`${SITE}data/${lig}/seyirci.json`, { maclar: {} }).maclar ?? {};
  // Rehber zorunlu: yoksa kadro lisanssız kurulur, sayfadakinden farklı tahmin yazılırdı
  const rh = lig === 'bsl' ? oku(`${SITE}bsl/data/oyuncular.json`, null) : oku(`${TBL}oyuncular.json`, null);
  if (!rh) { console.error(`${lig}: oyuncu rehberi okunamadı`); process.exit(1); }
  const rehber = new Map((Array.isArray(rh) ? rh : Object.entries(rh ?? {}).map(([id, v]) => ({ id, ...v }))).map(r => [String(r.id), r]));
  const resmiAd = id => T.takimlar.find(t => t.id === id)?.ad;
  const ctx = {
    lig, takimlar: T,
    kadroda: (oid, t) => { const r = rehber.get(String(oid)), ad = resmiAd(t); return !r || (r.aktif !== false && (!r.takim || !ad || r.takim === ad)); },
    gelenler: t => { const ad = resmiAd(t); return ad ? [...rehber.values()].filter(r => r.aktif !== false && r.takim === ad).map(r => String(r.id)) : []; },
  };
  const oy = TM.oyunlariKur(T.maclar, kutular, ileri, bolge, mevki, seyirci);
  const M = TM.modelKur(oy, T.takimlar.map(t => t.id));
  if (!M) { console.log(`${lig.toUpperCase()}: model için yeterli maç yok`); continue; }
  for (const m of yeni) {
    const t = TM.tahminEt(M, m.ev, m.dep, lig, TM.kadroHazirla(M, oy, m, ctx));
    if (!Number.isFinite(t.ihtimal) || !Number.isFinite(t.fark)) { console.error(`${lig} ${m.id}: tahmin hesaplanamadı`); eksik = true; continue; }
    // fav: sayfadaki listenin favorisi (ihtimal ≥ %50 ev sahibi); p ev sahibinin kazanma ihtimali; kod: tahmin.js parmak izi
    const fav = t.ihtimal >= 0.5 ? m.ev : m.dep;
    kayit[m.id] = { id: m.id, hafta: m.hafta, tarih: m.tarih, ev: m.ev, dep: m.dep, fav, p: Math.round(t.ihtimal * 1e4) / 1e4,
      fark: Math.round(t.fark * 100) / 100, skor: t.skor, kayit: new Date(simdi).toISOString(), kod, mac: oy.length };
    const ad = id => T.takimlar.find(x => x.id === id)?.ad ?? id;
    console.log(`${lig.toUpperCase()} ${m.tarih.slice(0, 16)} ${ad(m.ev)} – ${ad(m.dep)}: ${ad(fav)} %${Math.round(100 * Math.max(t.ihtimal, 1 - t.ihtimal))} (${t.skor.join('–')})`);
  }
  if (!KURU) writeFileSync(dosya, `${JSON.stringify(kayit, null, 1)}\n`); // sayısal anahtarlar maç numarası sırasıyla yazılır
}
if (SAY) console.log(say);
process.exitCode = eksik ? 3 : 0;
