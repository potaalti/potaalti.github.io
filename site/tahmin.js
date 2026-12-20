// Maç öncesi tahmin (yönetici, #/tahmin/<lig>[/<maçId>]; kullanıcı 2026-12-15). Biten maçların kutu skorlarından
// (tbl_fantezi_lig mac/<id>.json) model tarayıcıda kurulur; veri hattına ek dosya gerekmez.
//
// Model (geriye dönük denendi 2026-12-15; 4. haftadan itibaren her maç yalnız önceki haftalarla tahmin edildi):
//   fark = 0,5 × güç (rakip gücüne göre sayı farkı, ridge) + 0,5 × verim (100 hücumda net, aynı yöntem) × tempo
//        + 0,15 × form (son 5 maç, rakibe göre) + 0,2 × iç saha / deplasman ayrımı − 0,6 × 4. çeyrek gücü
//   ihtimal = Φ(fark / σ)   (σ BSL 12, TBL 13; 2026-12-19'dan beri aşağıdaki "Şans ve şut kalitesi")
// Sonuç: BSL 64 maçta %65,6 (hep ev sahibi %61), TBL 96 maçta %65,6 (%57); olasılıklar kalibre. Gelişmiş istatistiklerden
// (benç, boyalı alan, ikinci şans, hızlı hücum, top kaybından sayı, liderlik süresi, en büyük fark), kadro gücünden,
// dinlenme ve Avrupa yorgunluğundan iki ligde de tutarlı katkı veren yalnız 4. çeyrek düzeltmesi çıktı (son çeyrek
// farkları çöp zaman ve faul oyunuyla yanıltıyor); ötekiler sayfada kıyas olarak durur.
// Tempo: maçın temposu takımların temposundan pek kestirilemiyor, ama tempo bilinince takımların tempo duyarlılığı
// (100 hücumda verimin maç temposuyla değişimi, ridge λ 200) tahmini iyileştiriyor: senaryolar bundan.
// Kadro (2026-12-19, kullanıcı: "sanki ev sahibi deplasman o kadar gibi duruyor"): oyuncuların sezondaki VP/dk'sı ×
// beklenen dakikası (son 5 maçtaki ortalama süre); beklenen kadro = son 3 maçta oynayıp hâlâ lisanslı olanlar (+ ligde
// takım değiştirip gelenler, + yöneticinin işaretlemesi). Kadronun değeri sezon ortalamasından ne kadar sapıyor:
// 0,4 × sapma, ±1,5 VP ölü bölgeyle (küçük oynamalar gürültü). Geriye dönük (lisans yerine "sezonun kalanında yine
// oynadı"): log-kayıp BSL 0,617 → 0,615, TBL 0,629 → 0,601; isabet değişmiyor.
// Zaaf eşleşmesi (2026-12-19, kullanıcı: "kim kimin zaafına oynar"): 10 kalemde (boyalı alan, hızlı hücum, ikinci şans,
// top kaybından sayı, benç, üçlük, ikilik isabeti, serbest atış, hücum ribaundu, top kaybı) takımın sezon gücü z ×
// rakibin sezon zaafı z (ikisi de pozitifse), toplamı iki yönün farkı; 0,25 ×. Geriye dönük: isabet BSL %64,6 → %66,2,
// TBL %65,6 → %68,8; log-kayıp BSL 0,615 → 0,610, TBL değişmiyor. Denenip girmeyenler: son 5 maçın değerleri (TBL'de
// bozuyor), şut bölgesi eşleşmesi (kısa / orta / köşe / üçlük; BSL'de etkisiz, TBL'de bozuyor), istatistik formu (son 3/5/8
// maçta 100 hücumda net). Kartta son 5 ve şut bölgeleri bilgi olarak durur.
// Şans ve şut kalitesi (2026-12-19, kullanıcı: "başka neler olabilir çok çok iyi düşün"): güçler gerçek farktan değil,
// ½ × (üçlük isabetinin yarısı ve serbest atış isabeti takımın sezon ortalamasına çekilmiş skor farkı) + ½ × beklenen sayı
// farkından (her şut, bölgesinin lig isabetiyle: kısa / orta / köşe üçlük / üçlük) kurulur; λ 8 → 4. Bu fark sıkışık olduğu
// için bütün kalemler 1,43 ile sayıya ölçeklenir (iki ligden ayrı ayrı 1,44 / 1,42 çıktı). σ = 6 √(1 + 8 / n), n iki takımın
// oynadığı maç ortalaması (sezon başında geniş, sonra ~7,5), %4 sürpriz payıyla (ihtimal %2–98). Geriye dönük (σ ve ölçek öbür ligde seçilip bu ligde ölçüldü):
// log-kayıp BSL 0,610 → 0,572, TBL 0,601 → 0,567; isabet BSL 43 → 47 / 65, TBL 66 / 96 aynı. Denenip girmeyenler: çöp zamanı
// ayıklama ve fark tavanı (iki ligde de bozdu), yalnız σ ayarı (katkısı küçük).
// Pozisyon eşleşmesi (2026-12-19, kullanıcı: "kısa oyuncu savunma zaafı mı uzun mu… belki daha iyi savunuyordur"): mevkiler
// 30-0 verisinden (data/<lig>/mevki.json, veri/mevki_uret.py); kısa < 2,5 ≤ kanat ≤ 3,5 < uzun. Takımın her pozisyondan
// sayısı ve o pozisyona yediği, rakiplerin normaline göre; A'nın sapması × B'nin savunma sapması, iki yönün farkı.
// TBL: ayar ilk yarıda seçilip ikinci yarıda sınandı, tuttu → isabet 66 → 69 / 96, log-kayıp 0,565 → 0,537. BSL'de
// (mevkiler %99 tamken bile) tutmadı, yalnız kart. Yalnız kısa–uzun ekseni iki ligde de etkisiz.
// Seyirci (2026-12-19, kullanıcı: "taraftar deplasmana gitme… her şeyi hesaba kat"): ev sahibi avantajı, ev sahibinin önceki
// iç saha maçlarındaki ortalama seyirciyle büyür / küçülür: ev × max(0, 1 + 2 z), z = log(ort. seyirci) − takımların
// ortalaması (±1,5; data/<lig>/seyirci.json). BSL'de takım dışarıda bırakılarak, yarı yarıya ve haftadan haftaya ileri
// sınandı; Türk Telekom ile Esenler çıkarılınca da tuttu (veri 4 diyor, yarısı alındı) → log-kayıp 0,573 → 0,526, isabet
// 47 → 49 / 65. TBL'de tutmadı (0). Denenip girmeyenler: derbi (aynı il), deplasman mesafesi, salon doluluğu, dinlenme ve
// Avrupa yorgunluğu, koç değişikliği, hakem üçlüsü, geçen sezon (kalan kadroyla), deplasman takımının taraftar gücü.
// Bütün inceleme (2026-12-19, kullanıcı: "ne eksik ne fazla bi tara"): her parça tek tek çıkarıldı, σ öbür ligde seçildi.
// Form (son 5) ve zaaf eşleşmesi iki ligde de, sezonun iki yarısında da tahmini bozuyordu → 0 (kartlarda bilgi olarak
// durur); σ = 5,4 √(1 + 8 / n). Log-kayıp BSL 0,538 → 0,533, TBL 0,565 → 0,554; isabet aynı (51 / 68, 71 / 101).
// Skor: tempo × verimle bulunan toplam sayı lig ortalamasını yazmaktan bile kötüydü (ort. hata BSL 14,3 / 13,3, TBL 15,3 /
// 14,9). Artık takımın sayısı = lig ortalaması + kendi hücumu + rakibin savunması (maç başı, rakibe göre, λ 12 maç);
// fark modelden → ort. hata 13,4 / 14,4. 10+ farkla kazanma fazla tahmin ediliyordu: fark dağılımı 11,7 / 13,2 → 10,5 / 11.
// Denenip girmeyenler: güçlerde zaman ağırlığı (40–120 gün, BSL'de bozdu), uzatmalı maçı berabere sayma,
// kadro ağırlığını büyütme; iç saha / deplasman kalemi etkisiz ama zararsız, kaldı.
// Dürüst karne (2026-12-19, kullanıcı başka bir yapay zekânın paketi için: "al ama işe yararsa al"): karnenin kadrosu
// "sonra yine oynayanlar"dı, yani maçtan sonrasını biliyordu. Artık son 3 maçta oynayanlardan yalnız sonra bu takımda hiç
// oynamayıp bugün lisansı da bu takımda olmayan çıkar (canlıdaki lisans listesi gibi) → 122 → 120 / 169, log-kayıp aynı
// (eşli Δ −0,0001 ± 0,0089). Filtresiz kadro (paketteki) gönderilen oyuncuyu tutuyordu: 117 / 169, log-kayıp +0,024 bozdu.
// Karnede her maç yalnız o maçtan önce oynanmış maçlarla (ertelenen maç sızmasın; şimdilik etkisi yok); yüklenemeyen kutu
// skoru 5 dakika sonra yeniden denenir; karnede verilen yüzdeye göre isabet; maç öncesi kayıt (veri/tahmin_kayit.mjs →
// data/<lig>/tahmin-kayit.json, maçtan ≤ 3 saat önce bir kez, değişmez) karnede "Maç öncesi kayıt" satırı. Paketin ek
// düzeltmeleri (PA-91) alınmadı: aynı veride log-kayıp farkı anlamsız (−0,012 ± 0,016), 1 Aralık sonrası maçlarda kötü.
import { KAYNAK, esc, sayi, baslik, getir, gunSaat, sureSn } from './ortak.js';

// form ve zaaf 0: bütün incelemede iki ligde de tahmini bozdu (kartlarda bilgi olarak durur)
const AYAR = { lam: 4, guc: 0.5, verim: 0.5, form: 0, saha: 0.2, ceyrek4: -0.6, tempoLam: 200, ilkHafta: 4,
  kadro: 0.4, kadroOlu: 1.5, kadroOnc: 600, yeniSn: 900, zaaf: 0,
  // Skor: maç başı sayı = μ + hücum + rakibin savunması (ridge, λ maç sayısı cinsinden)
  puanLam: 12,
  // Şans + şut kalitesi düzeltmesi: fark = ½ (üçlük isabetinin yarısı ve serbest atış takım ortalamasına çekilmiş skor) + ½ beklenen sayı
  duzelt: { uc: 0.5, sa: 1, sut: 0.5 }, olcek: 1.43,
  // İhtimal: Φ(fark / σ), σ = s √(1 + G / n) (n: iki takımın oynadığı maç ort.); fark aralıkları gerçek fark dağılımıyla (marjSd)
  sigma: { s: 5.4, G: 8 }, marjSd: { bsl: 10.5, tbl: 11 }, surpriz: 0.04, // sürpriz payı: ihtimal %2–98 arası
  // Pozisyon eşleşmesi (sayı başına katsayı; BSL'de tutmadı)
  pozisyon: { tbl: 0.0246, bsl: 0 },
  // Seyirci: ev sahibi avantajı × max(0, 1 + k z), z ev sahibinin iç saha seyircisi (log, takımların ortalamasına göre, ±1,5); TBL'de tutmadı
  seyirci: { bsl: 2, tbl: 0 } };
const olu = (x, z) => (x > z ? x - z : x < -z ? x + z : 0);

// ---------- Yardımcılar ----------
const top = a => a.reduce((x, y) => x + y, 0);
const ort = a => (a.length ? top(a) / a.length : 0);
const yuzde = p => `%${Math.round(p * 100)}`;
const isaret = v => (Math.round(v * 10) / 10 > 0 ? `+${sayi(v)}` : Math.round(v * 10) / 10 < 0 ? `−${sayi(-v)}` : '0');
const yuz1 = v => `%${sayi(v * 100)}`;
// Standart normal dağılım (Abramowitz–Stegun 7.1.26)
function phi(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
}
const anahtar = ad => String(ad).replace(/İ/g, 'I').replace(/ı/g, 'i').toLowerCase().normalize('NFKD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- Veri: biten maçların kutu skorları ----------
// Alınamayan maç (null) 5 dakika sonra yeniden denenir: bir kez kopan bağlantı modeli sayfa yenilenene kadar eksik bırakmasın
const YUK = {}; // lig -> { kutular: {id: kutu|null}, bekleyen: Set, tekrar: {id: zaman} }
function kutulariYukle(lig, ids, ciz) {
  const d = (YUK[lig] ??= { kutular: {}, bekleyen: new Set(), tekrar: {} });
  const simdi = Date.now();
  const eksik = ids.filter(id => !d.bekleyen.has(id) && (!(id in d.kutular) || (d.kutular[id] === null && simdi >= (d.tekrar[id] ?? 0))));
  if (!eksik.length) return d;
  eksik.forEach(id => d.bekleyen.add(id));
  (async () => {
    for (let i = 0; i < eksik.length; i += 16) {
      await Promise.all(eksik.slice(i, i + 16).map(id => getir(`${KAYNAK}/mac/${id}.json`)
        .then(k => { d.kutular[id] = k; }).catch(() => { d.kutular[id] = null; d.tekrar[id] = Date.now() + 300000; })
        .finally(() => d.bekleyen.delete(id))));
      ciz();
    }
  })();
  return d;
}

// Bir takımın maçtaki toplamları: oyuncular + takım ribaundu / takım top kaybı (kutudaki takim)
function yan(s, skor) {
  const o = s?.oyuncular ?? [], t = s?.takim ?? {};
  const t1 = k => top(o.map(p => Number(p[k]) || 0));
  const t2 = (k, i) => top(o.map(p => Number(p[k]?.[i]) || 0));
  const iki = [t2('iki', 0), t2('iki', 1)], uc = [t2('uc', 0), t2('uc', 1)], sa = [t2('sa', 0), t2('sa', 1)];
  return { p: skor, fgm: iki[0] + uc[0], fga: iki[1] + uc[1], tpm: uc[0], tpa: uc[1], ftm: sa[0], fta: sa[1],
    orb: t1('hr') + (t.hr ?? 0), drb: t1('sr') + (t.sr ?? 0), tov: t1('tk') + (t.tk ?? 0), ast: t1('ast'), q: s?.ceyrekler ?? [] };
}
const hucumSayisi = x => x.fga + 0.44 * x.fta - x.orb + x.tov;

export function oyunlariKur(maclar, kutular, ileri, bolge, mevki, seyirci) {
  return maclar.filter(m => m.durum === 'bitti' && kutular[m.id]).map(m => {
    const k = kutular[m.id];
    const es = Number(m.evSkor) || Number(k.ev?.skor) || 0, ds = Number(m.depSkor) || Number(k.dep?.skor) || 0;
    const E = yan(k.ev, es), D = yan(k.dep, ds);
    const pos = (hucumSayisi(E) + hucumSayisi(D)) / 2;
    return { id: m.id, hafta: m.hafta, tarih: m.tarih, zaman: Date.parse(m.tarih), ev: m.ev, dep: m.dep, E, D, mar: es - ds, pos,
      net: (100 * (es - ds)) / pos, q4: E.q.length >= 4 && D.q.length >= 4 ? E.q[3] - D.q[3] : 0,
      ileri: ileri?.[m.id] ?? null, oyE: k.ev?.oyuncular ?? [], oyD: k.dep?.oyuncular ?? [],
      snE: sureHaritasi(k.ev?.oyuncular), snD: sureHaritasi(k.dep?.oyuncular), bz: bolgeOzeti(bolge?.[m.id]),
      poE: pozisyonSayisi(k.ev?.oyuncular, mevki), poD: pozisyonSayisi(k.dep?.oyuncular, mevki), sey: Number(seyirci?.[m.id]) || 0 };
  }).filter(g => g.pos > 40).sort((a, b) => a.zaman - b.zaman);
}
// Şut bölgeleri (veri/uret.py sut_bolge_uret): { ev: { formaNo: { k: [isabet, deneme], o, kc, u } }, dep } → takım toplamı + oyuncular
function bolgeOzeti(b) {
  if (!b?.ev || !b?.dep) return null;
  const topla = o => Object.fromEntries(BOLGE.map(([k]) => [k, [0, 1].map(i => top(Object.values(o).map(x => x[k]?.[i] ?? 0)))]));
  return { ev: topla(b.ev), dep: topla(b.dep), oyE: b.ev, oyD: b.dep };
}
// Pozisyon: kısa (ort. mevki < 2,5), kanat, uzun (> 3,5); mevkisi bilinmeyenin sayısı sayılmaz
const POZ = [['kisa', 'Kısalar (1-2)'], ['kanat', 'Kanatlar (3)'], ['uzun', 'Uzunlar (4-5)']];
const pozSinif = v => (v == null ? null : v < 2.5 ? 'kisa' : v > 3.5 ? 'uzun' : 'kanat');
function pozisyonSayisi(oy, mevki) {
  const c = { kisa: 0, kanat: 0, uzun: 0 };
  for (const p of oy ?? []) { const s = pozSinif(mevki?.[String(p.id)]); if (s) c[s] += Number(p.sayi) || 0; }
  return c;
}
const sureHaritasi = oy => new Map((oy ?? []).map(p => [String(p.id), sureSn(p.sure) || 0]).filter(([, s]) => s > 0));

// ---------- Model ----------
// Rakip gücüne göre puan (ridge): değer(ev bakışı) ≈ r_ev − r_dep + h; h ev sahibi avantajı (küçük örnekte 3'e çekilir)
function srs(oy, takimlar, deger, lam = AYAR.lam, H0 = 3) {
  const v = oy.map(deger), r = {}, liste = {};
  for (const t of takimlar) { r[t] = 0; liste[t] = []; }
  oy.forEach((g, i) => { liste[g.ev]?.push(i); liste[g.dep]?.push(i); });
  let h = H0;
  for (let it = 0; it < 150; it++) {
    for (const t of takimlar) {
      let s = 0;
      for (const i of liste[t]) { const g = oy[i]; s += g.ev === t ? v[i] - h + r[g.dep] : -v[i] + h + r[g.ev]; }
      r[t] = liste[t].length ? s / (liste[t].length + lam) : 0;
    }
    let s = 0;
    oy.forEach((g, i) => { s += v[i] - r[g.ev] + r[g.dep]; });
    h = (s + H0 * 20) / (oy.length + 20);
  }
  return { r, h };
}

// Skor: takımın maç başı sayısı = μ + o_takım + d_rakip (ridge λ); toplam = iki yönün toplamı (ev avantajı farka girer)
function sayiModeli(oy, takimlar, lam = AYAR.puanLam) {
  const g = oy.flatMap(x => [[x.ev, x.dep, x.E.p], [x.dep, x.ev, x.D.p]]), mu = ort(g.map(x => x[2]));
  const o = {}, d = {}, hA = {}, hB = {};
  for (const t of takimlar) { o[t] = 0; d[t] = 0; hA[t] = []; hB[t] = []; }
  g.forEach((x, i) => { hA[x[0]]?.push(i); hB[x[1]]?.push(i); });
  for (let it = 0; it < 100; it++) for (const t of takimlar) {
    o[t] = hA[t].length ? top(hA[t].map(i => g[i][2] - mu - d[g[i][1]])) / (hA[t].length + lam) : 0;
    d[t] = hB[t].length ? top(hB[t].map(i => g[i][2] - mu - o[g[i][0]])) / (hB[t].length + lam) : 0;
  }
  return { mu, o, d };
}

export function modelKur(oy, takimlar) {
  if (oy.length < 8) return null;
  const lg = ort(oy.map(g => g.pos));
  const ta = Object.fromEntries(takimlar.map(t => [t, oy.filter(g => g.ev === t || g.dep === t)]));
  // Şans ve şut kalitesi düzeltilmiş fark (dm): rakibin üçlük / serbest atış isabeti savunmanın elinde değil, şutun nereden
  // atıldığı girip girmemesinden kalıcı. Güçler bundan kurulur, sonra sayıya ölçeklenir (B).
  const T = k => top(oy.map(g => g.E[k] + g.D[k])), tt = (t, k) => top(ta[t].map(g => (g.ev === t ? g.E : g.D)[k]));
  const lg3 = T('tpm') / (T('tpa') || 1), lgSa = T('ftm') / (T('fta') || 1), p3 = {}, pSa = {};
  for (const t of takimlar) { p3[t] = (tt(t, 'tpm') + lg3 * 100) / (tt(t, 'tpa') + 100); pSa[t] = (tt(t, 'ftm') + lgSa * 50) / (tt(t, 'fta') + 50); }
  const bzVar = g => g.bz && ['ev', 'dep'].every(y => Math.abs(top(BOLGE.map(([k]) => g.bz[y][k][1])) - (y === 'ev' ? g.E : g.D).fga) <= 3);
  const bo = Object.fromEntries(BOLGE.map(([k]) => {
    const a = [0, 0];
    for (const g of oy) if (bzVar(g)) for (const y of ['ev', 'dep']) { a[0] += g.bz[y][k][0]; a[1] += g.bz[y][k][1]; }
    return [k, a[1] ? a[0] / a[1] : 0.5];
  }));
  const D_ = AYAR.duzelt, B = AYAR.olcek;
  const sans = g => { const y = (X, t) => X.p - D_.uc * 3 * (X.tpm - X.tpa * p3[t]) - D_.sa * (X.ftm - X.fta * pSa[t]); return y(g.E, g.ev) - y(g.D, g.dep); };
  const sut = g => { const x = (b, X, t) => top(BOLGE.map(([k, v]) => v * b[k][1] * bo[k])) + X.fta * pSa[t]; return bzVar(g) ? x(g.bz.ev, g.E, g.ev) - x(g.bz.dep, g.D, g.dep) : g.mar; };
  const dm = new Map(oy.map(g => [g.id, (1 - D_.sut) * sans(g) + D_.sut * sut(g)]));
  const olc = x => ({ r: Object.fromEntries(Object.entries(x.r).map(([k, v]) => [k, v * B])), h: x.h * B });
  const r = olc(srs(oy, takimlar, g => dm.get(g.id))), rn = olc(srs(oy, takimlar, g => (100 * dm.get(g.id)) / g.pos)), rq = srs(oy, takimlar, g => g.q4);
  // Şans payı: maç başı gerçek fark − düzeltilmiş fark (+: şanslı gidiyor)
  const sansPayi = t => ort(ta[t].map(g => (g.ev === t ? 1 : -1) * (g.mar - dm.get(g.id))));
  const tempo = t => (top(ta[t].map(g => g.pos)) + lg * 3) / (ta[t].length + 3);
  // Takımın maçtaki rakibe göre performansı: ev avantajı ve rakip gücü düşülmüş fark (kendi gücüyle kıyaslanır)
  const duz = (g, t) => (g.ev === t ? B * dm.get(g.id) - r.h + r.r[g.dep] : -B * dm.get(g.id) + r.h + r.r[g.ev]);
  const form = t => { const s = ta[t].slice(-5); return s.length ? ort(s.map(g => duz(g, t))) - r.r[t] : 0; };
  const saha = (t, evde) => { const s = ta[t].filter(g => (evde ? g.ev : g.dep) === t); return s.length ? top(s.map(g => duz(g, t) - r.r[t])) / (s.length + 4) : 0; };
  const egim = t => {
    let xy = 0, xx = 0;
    for (const g of ta[t]) {
      const y = g.ev === t ? g.net - (rn.r[t] - rn.r[g.dep] + rn.h) : -g.net - (rn.r[t] - rn.r[g.ev] - rn.h);
      xy += (g.pos - lg) * y; xx += (g.pos - lg) ** 2;
    }
    return xy / (xx + AYAR.tempoLam);
  };
  const sirali = oy.map(g => g.pos).sort((a, b) => a - b);
  const yuzdelik = q => sirali[Math.min(sirali.length - 1, Math.floor(q * sirali.length))];
  // Hücum / savunma verimi (ham, 100 hücumda)
  const verim = {};
  for (const t of takimlar) {
    const s = ta[t], h = top(s.map(g => g.pos));
    verim[t] = h ? { o: (100 * top(s.map(g => (g.ev === t ? g.E.p : g.D.p)))) / h, d: (100 * top(s.map(g => (g.ev === t ? g.D.p : g.E.p)))) / h } : { o: 0, d: 0 };
  }
  const lgR = (100 * top(oy.map(g => g.E.p + g.D.p))) / (2 * top(oy.map(g => g.pos)));
  // Oyuncu değerleri: takım içinde VP ve süre toplamları (oyuncu başka takımdan geldiyse ligdeki bütün maçları)
  const oyun = {}, oyuncu = {};
  for (const t of takimlar) {
    const x = { deg: {}, sn: {}, n: ta[t].length };
    for (const g of ta[t]) for (const p of g.ev === t ? g.oyE : g.oyD) {
      const s = sureSn(p.sure), id = String(p.id);
      if (!s) continue;
      x.deg[id] = (x.deg[id] ?? 0) + (Number(p.vp) || 0); x.sn[id] = (x.sn[id] ?? 0) + s;
      const o = (oyuncu[id] ??= { ad: p.ad, deg: 0, sn: 0 });
      o.deg += Number(p.vp) || 0; o.sn += s; o.takim = t;
    }
    const ts = top(Object.values(x.sn));
    x.lgo = ts ? top(Object.values(x.deg)) / ts : 0; x.ort = x.n ? ts / x.n : 12000;
    oyun[t] = x;
  }
  const oran = (t, id) => {
    const x = oyun[t], on = AYAR.kadroOnc, o = x.sn[id] ? { deg: x.deg[id], sn: x.sn[id] } : oyuncu[id] ?? { deg: 0, sn: 0 };
    return (o.deg + x.lgo * on * 0.8) / (o.sn + on);
  };
  for (const t of takimlar) { const x = oyun[t]; x.sezon = x.n ? top(Object.keys(x.sn).map(id => oran(t, id) * x.sn[id])) / x.n : 0; }
  const profil = Object.fromEntries(takimlar.filter(t => ta[t].length).map(t => [t, takimProfili(t, ta[t])]));
  // Pozisyon: takımın kısa / kanat / uzunlarından maç başı sayısı ve bu pozisyonlara yediği, rakiplerin normaline göre
  const yanP = (g, t) => (g.ev === t ? [g.poE, g.poD, g.dep] : [g.poD, g.poE, g.ev]);
  const hamO = {}, hamD = {};
  for (const t of takimlar) {
    hamO[t] = {}; hamD[t] = {};
    for (const [s] of POZ) { hamO[t][s] = ort(ta[t].map(g => yanP(g, t)[0][s])); hamD[t][s] = ort(ta[t].map(g => yanP(g, t)[1][s])); }
  }
  const poz = Object.fromEntries(takimlar.map(t => [t, Object.fromEntries(POZ.map(([s]) => [s, {
    o: ort(ta[t].map(g => { const [a, , r] = yanP(g, t); return a[s] - hamD[r][s]; })),
    d: ort(ta[t].map(g => { const [, b, r] = yanP(g, t); return b[s] - hamO[r][s]; })) }]))]));
  // Seyirci: takımın iç saha maçlarındaki ortalama seyirci; z = log(ortalama) − takımların log ortalaması (±1,5)
  const seyOrt = {};
  for (const t of takimlar) { const s = ta[t].filter(g => g.ev === t && g.sey > 0).map(g => g.sey); if (s.length) seyOrt[t] = ort(s); }
  const lgSey = ort(Object.values(seyOrt).map(v => Math.log(v)));
  const seyZ = t => (seyOrt[t] ? Math.max(-1.5, Math.min(1.5, Math.log(seyOrt[t]) - lgSey)) : 0);
  return { oy, takimlar, lg, r, rn, rq, ta, tempo, duz, form, saha, egim, sansPayi, poz, seyOrt, seyZ, verim, lgR, oyun, oyuncu, oran, profil, zaafZ: zaafZ(profil),
    puan: sayiModeli(oy, takimlar),
    p10: yuzdelik(0.1), p50: yuzdelik(0.5), p90: yuzdelik(0.9) };
}

// ---------- Kadro ----------
// Beklenen kadronun değeri (maç başı VP): oyuncunun son 5 takım maçındaki ortalama süresi (oynamadığı maç 0; hiç
// oynamadıysa 15 dk), toplam süre takımın maç başı süresine ölçeklenir
function kadroDegeri(M, t, ids) {
  const x = M.oyun[t], son = M.ta[t].slice(-5), bek = new Map();
  for (const id of ids) {
    const d = son.map(g => (g.ev === t ? g.snE : g.snD).get(id) ?? 0);
    bek.set(id, d.some(v => v > 0) ? top(d) / son.length : AYAR.yeniSn);
  }
  const olc = x.ort / (top([...bek.values()]) || 1);
  let deger = 0;
  for (const [id, s] of bek) deger += M.oran(t, id) * s * olc;
  return { deger, bek, olc };
}
// oto: modelin varsaydığı kadro; son: yöneticinin işaretlemeleriyle (oynamayacak / oynayacak)
function kadroKalemi(M, t, oto, son) {
  const x = M.oyun[t];
  if (!x || x.n < 3 || !oto.size) return { otoEtki: 0, elle: 0, toplam: 0, ham: 0, a: null, b: null };
  const a = kadroDegeri(M, t, oto), ayni = oto.size === son.size && [...oto].every(id => son.has(id));
  const b = ayni ? a : kadroDegeri(M, t, son);
  const otoF = olu(a.deger - x.sezon, AYAR.kadroOlu), elle = b.deger - a.deger;
  return { otoEtki: otoF, elle, toplam: otoF + elle, ham: a.deger - x.sezon, a, b };
}
// Biten maç (geriye dönük deneme): maçtan önceki son 3 takım maçında oynayanlar; içlerinden bu maçtan sonra bu takımda hiç
// oynamayan ve bugün de bu takımda lisansı olmayan (gönderilen / başka takıma geçen) çıkar — canlıda lisans listesinin yaptığı.
// Sakatlıkla bir daha oynamayan ama hâlâ lisanslı oyuncu kadroda kalır (canlıda da öyle; yönetici ✗ ile çıkarır).
// kadroda verilmezse son 3 maçta oynayan herkes.
function pencereKadro(oy, g, t, kadroda = null) {
  const tum = oy.filter(x => x.ev === t || x.dep === t), i = tum.findIndex(x => x.id === g.id);
  const sn = x => (x.ev === t ? x.snE : x.snD), sonra = new Set(tum.slice(i).flatMap(x => [...sn(x).keys()]));
  return new Set(tum.slice(Math.max(0, i - 3), i).flatMap(x => [...sn(x).keys()]).filter(id => sonra.has(id) || !kadroda || kadroda(id, t)));
}
// Oynanacak maç: son 3 maçta oynayıp hâlâ lisanslı ve bu takımda olanlar + ligde başka takımda oynayıp bu takıma geçenler
function varsayilanKadro(M, t, ctx) {
  const ids = new Set();
  for (const g of M.ta[t].slice(-3)) for (const id of (g.ev === t ? g.snE : g.snD).keys()) if (ctx.kadroda(id, t)) ids.add(id);
  for (const id of ctx.gelenler?.(t) ?? []) if (M.oyuncu[id] && M.oyuncu[id].takim !== t) ids.add(String(id));
  return ids;
}
const ELLE = 'potaAltiTahminKadro';
const elleOku = () => { try { return JSON.parse(localStorage.getItem(ELLE)) || {}; } catch { return {}; } };
// Yönetici dokunuşu (app.js data-is="tm-kadro"): "<lig>:<maç>|<oyuncu>|cikar|ekle|sifirla"
export function kadroIsaretle(veri) {
  const [k, id, yon] = String(veri).split('|'), v = elleOku();
  const e = { cikar: new Set(v[k]?.cikar ?? []), ekle: new Set(v[k]?.ekle ?? []) };
  if (yon === 'sifirla') { e.cikar.clear(); e.ekle.clear(); }
  else if (e[yon]) e[yon].has(id) ? e[yon].delete(id) : e[yon].add(id);
  delete v[k];
  if (e.cikar.size + e.ekle.size) v[k] = { cikar: [...e.cikar], ekle: [...e.ekle] };
  const anahtarlar = Object.keys(v);
  for (const a of anahtarlar.slice(0, Math.max(0, anahtarlar.length - 40))) delete v[a];
  try { localStorage.setItem(ELLE, JSON.stringify(v)); } catch { /* gizli pencere */ }
}
export function kadroHazirla(M, oy, m, ctx) {
  const bitti = m.durum === 'bitti', e = bitti ? {} : elleOku()[`${ctx.lig}:${m.id}`] ?? {};
  const cik = new Set(e.cikar ?? []), ekle = new Set(e.ekle ?? []);
  const bir = t => {
    const oto = bitti ? pencereKadro(oy, m, t, ctx.kadroda) : varsayilanKadro(M, t, ctx);
    // Yönetici: işaretlenen oyuncu çıkar; kadroda görünmeyen ama bu takımda oynamış oyuncu eklenebilir
    const son = new Set([...oto, ...[...ekle].filter(id => M.oyun[t]?.sn[id])].filter(id => !cik.has(id)));
    return { oto, son, ...kadroKalemi(M, t, oto, son) };
  };
  return { ev: bir(m.ev), dep: bir(m.dep), elle: cik.size + ekle.size > 0 };
}

export function tahminEt(M, ev, dep, lig, kd = null) {
  const tempo = (M.tempo(ev) + M.tempo(dep)) / 2, B = AYAR.olcek;
  const parca = {
    guc: AYAR.guc * (M.r.r[ev] - M.r.r[dep]),
    verim: (AYAR.verim * (M.rn.r[ev] - M.rn.r[dep]) * tempo) / 100,
    form: AYAR.form * (M.form(ev) - M.form(dep)),
    kadro: kd ? B * AYAR.kadro * (kd.ev.toplam - kd.dep.toplam) : 0,
    zaaf: B * AYAR.zaaf * (zaafPuani(M.zaafZ, ev, dep) - zaafPuani(M.zaafZ, dep, ev)),
    pozisyon: (AYAR.pozisyon[lig] ?? 0) * (pozisyonPuani(M, ev, dep) - pozisyonPuani(M, dep, ev)),
    saha: AYAR.saha * (M.saha(ev, true) - M.saha(dep, false)),
    ceyrek4: B * AYAR.ceyrek4 * (M.rq.r[ev] - M.rq.r[dep]),
    ev: AYAR.guc * M.r.h + (AYAR.verim * M.rn.h * tempo) / 100 + B * AYAR.ceyrek4 * M.rq.h,
  };
  // Seyirci: ev sahibi avantajı ev sahibinin seyircisiyle büyür / küçülür (sıfırın altına inmez)
  parca.seyirci = parca.ev * Math.max(-1, (AYAR.seyirci[lig] ?? 0) * M.seyZ(ev));
  const n = (M.ta[ev].length + M.ta[dep].length) / 2;
  const fark = top(Object.values(parca)), sigma = AYAR.sigma.s * Math.sqrt(1 + AYAR.sigma.G / Math.max(1, n));
  const pay = f => (1 - AYAR.surpriz) * phi(f / sigma) + AYAR.surpriz / 2, ihtimal = pay(fark);
  // Saha olmasa (ev avantajı, seyirci ve iç saha / deplasman ayrımı düşülünce)
  const tarafsiz = pay(fark - parca.ev - parca.seyirci - parca.saha);
  // Kazanma yolları: ev 10+, ev 1-9, dep 1-9, dep 10+ — farkın dağılımı (marjSd, yarım sayı sınırları) kazanma ihtimaline oranlanır
  const F = x => phi((x - fark) / AYAR.marjSd[lig]), f0 = Math.min(Math.max(F(0), 1e-6), 1 - 1e-6);
  const e10 = (ihtimal * (1 - F(9.5))) / (1 - f0), d10 = ((1 - ihtimal) * F(-9.5)) / f0;
  const yollar = [e10, ihtimal - e10, 1 - ihtimal - d10, d10];
  const b = (M.egim(ev) - M.egim(dep)) / 2, n0 = (fark * 100) / tempo;
  // Tempo P'de: 100 hücumdaki fark duyarlılık kadar kayar, fark P/100 ile ölçeklenir, belirsizlik √P ile büyür
  // (beklenen tempoda ana tahminle aynı)
  // Skor: toplam sayı modelinden (tempoyla orantılı), fark modelden
  const pu = M.puan, toplam = 2 * pu.mu + pu.o[ev] + pu.d[dep] + pu.o[dep] + pu.d[ev];
  const senaryo = P => {
    const f = ((n0 + b * (P - tempo)) * P) / 100, T = (toplam * P) / tempo;
    return { P, fark: f, ihtimal: pay(f / Math.sqrt(P / tempo)), skor: [Math.round((T + f) / 2), Math.round((T - f) / 2)] };
  };
  return { ev, dep, tempo, parca, fark, ihtimal, senaryo, skor: senaryo(tempo).skor, tarafsiz, yollar, kd };
}
// A'nın sayılarını hangi pozisyondan aldığı (kendi ortalamasından sapma) × B'nin o pozisyona karşı savunma açığı (sapma):
// + B, A'nın güçlü olduğu yerde zayıf; − B orada iyi savunuyor
function pozisyonPuani(M, A, B) {
  const a = POZ.map(([s]) => M.poz[A]?.[s]?.o ?? 0), b = POZ.map(([s]) => M.poz[B]?.[s]?.d ?? 0);
  const ma = ort(a), mb = ort(b);
  return top(a.map((x, i) => (x - ma) * (b[i] - mb)));
}
const favoriEtiketi = p => { const q = Math.max(p, 1 - p); return q < 0.55 ? 'Başa baş' : q < 0.65 ? 'Hafif favori' : q < 0.8 ? 'Favori' : 'Net favori'; };

// Model önbelleği: aynı veriyle bir kez kurulur
const ONB = new Map();
function onbellek(k, f) { if (!ONB.has(k)) { if (ONB.size > 60) ONB.clear(); ONB.set(k, f()); } return ONB.get(k); }

// ---------- Sezon sonu ----------
// Kalan maçlar modelin ihtimalleriyle 4000 kez oynatılır. Her denemede takımın gücü de belirsiz (σ'nın güç payı, takım
// başına, bütün maçlarında aynı), maç içi şans σ'nın maç payı; sürpriz payı da var. Sıra: galibiyet, eşitlikte averaj.
// Bölgeler app.js BOLGELER / DUSME ile aynı (eksi: sondan).
const SEZON = { bsl: [['Lider', 1, 1], ['Play-off', 1, 8], ['Düşer', -2, -1]], tbl: [['1.', 1, 1], ['Play-off', 2, 7], ['Play-in', 8, 11], ['Düşer', -1, -1]] };
function sezonSonu(lig, M, oy, ctx) {
  const ids = M.takimlar, n = ids.length, durum = Object.fromEntries(ids.map(t => [t, { g: 0, m: 0, av: 0 }]));
  for (const m of ctx.takimlar.maclar) {
    const e = Number(m.evSkor), d = Number(m.depSkor);
    if (m.durum !== 'bitti' || !(e + d) || !durum[m.ev] || !durum[m.dep]) continue;
    durum[m.ev][e > d ? 'g' : 'm']++; durum[m.dep][d > e ? 'g' : 'm']++; durum[m.ev].av += e - d; durum[m.dep].av += d - e;
  }
  const kalan = ctx.takimlar.maclar.filter(m => m.durum !== 'bitti' && durum[m.ev] && durum[m.dep])
    .map(m => ({ ev: m.ev, dep: m.dep, f: tahminEt(M, m.ev, m.dep, lig, kadroHazirla(M, oy, m, ctx)).fark }));
  const s = AYAR.sigma.s, N = 4000, gucSd = Object.fromEntries(ids.map(t => [t, s * Math.sqrt(AYAR.sigma.G / (2 * Math.max(1, M.ta[t].length)))]));
  let x = 2463534242 ^ oy.length; // tohumlu: sayfa her çizildiğinde aynı sonuç
  const rnd = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
  const nrm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const bolge = (SEZON[lig] ?? []).map(([ad, a, b]) => [ad, a < 0 ? n + 1 + a : a, b < 0 ? n + 1 + b : b]);
  const say = Object.fromEntries(ids.map(t => [t, { g: 0, b: bolge.map(() => 0) }]));
  for (let k = 0; k < N; k++) {
    const d = {}, w = {}, av = {};
    for (const t of ids) { d[t] = gucSd[t] * nrm(); w[t] = durum[t].g; av[t] = durum[t].av; }
    for (const g of kalan) {
      let f = g.f + d[g.ev] - d[g.dep] + s * nrm();
      if (rnd() < AYAR.surpriz) f = rnd() < 0.5 ? Math.abs(f) : -Math.abs(f);
      w[f > 0 ? g.ev : g.dep]++; av[g.ev] += f; av[g.dep] -= f;
    }
    [...ids].sort((a, b) => w[b] - w[a] || av[b] - av[a]).forEach((t, i) => {
      say[t].g += w[t]; bolge.forEach(([, a, b], j) => { if (i + 1 >= a && i + 1 <= b) say[t].b[j]++; });
    });
  }
  const mac = t => durum[t].g + durum[t].m + kalan.filter(g => g.ev === t || g.dep === t).length;
  return { bolge, satir: ids.map(t => ({ t, g: durum[t].g, m: durum[t].m, bg: say[t].g / N, mac: mac(t), b: say[t].b.map(v => v / N) })).sort((a, b) => b.bg - a.bg) };
}
function sezonSonuKarti(lig, M, oy, ctx) {
  const S = onbellek(`sezon|${lig}|${oy.length}|${oy.at(-1)?.id}|${JSON.stringify(elleOku())}`, () => sezonSonu(lig, M, oy, ctx));
  if (!S.satir.length) return '';
  const yz = p => (p >= 0.995 ? '>%99' : p >= 0.005 ? yuzde(p) : p > 0 ? '<%1' : '–');
  // Telefonda sıra ve şimdiki G-M gizlenir (bölge sütunları sığsın)
  return `<div class="kart"><h3>Sezon sonu tahmini</h3><div class="tablo-kap"><table class="tm sezon"><thead><tr><th class="dar-gizle"></th><th>Takım</th><th class="sayi dar-gizle">G-M</th>
    <th class="sayi" title="Sezon sonunda beklenen galibiyet-mağlubiyet">Sonu</th>${S.bolge.map(([ad]) => `<th class="sayi">${ad}</th>`).join('')}</tr></thead>
    <tbody>${S.satir.map((x, i) => `<tr><td class="sira dar-gizle">${i + 1}</td><td><a href="#/takim/${lig}/${x.t}">${esc(ctx.kisa(x.t))}</a></td><td class="sayi dar-gizle">${x.g}-${x.m}</td>
      <td class="sayi"><b>${Math.round(x.bg)}-${x.mac - Math.round(x.bg)}</b></td>${x.b.map(p => `<td class="sayi">${yz(p)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="ipucu">Kalan maçlar modelin ihtimalleriyle 4.000 kez oynatıldı</p></div>`;
}

// Geriye dönük deneme: her maç yalnız önceki haftaların, o maçtan önce oynanmış maçlarıyla (ertelenen maç sızmasın);
// kadro pencereKadro (lisans kadroda'dan)
function karne(lig, oy, takimlar, kadroda = null) {
  return onbellek(`karne|${lig}|${oy.length}|${oy.at(-1)?.id}`, () => {
    const sonuc = [];
    for (const w of [...new Set(oy.map(g => g.hafta))].sort((a, b) => a - b)) {
      if (w < AYAR.ilkHafta) continue;
      const modeller = new Map(); // aynı haftada önceki maç kümesi büyüklüğüyle belirli (hafta < w ve maçtan önce)
      for (const g of oy.filter(x => x.hafta === w)) {
        const once = oy.filter(x => x.hafta < w && x.zaman < g.zaman);
        if (!modeller.has(once.length)) modeller.set(once.length, modelKur(once, takimlar));
        const M = modeller.get(once.length);
        if (!M) continue;
        const kd = ['ev', 'dep'].map(y => { const ids = pencereKadro(oy, g, g[y], kadroda); return kadroKalemi(M, g[y], ids, ids); });
        sonuc.push({ g, t: tahminEt(M, g.ev, g.dep, lig, { ev: kd[0], dep: kd[1] }) });
      }
    }
    const n = sonuc.length, dogru = sonuc.filter(x => (x.t.fark > 0) === (x.g.mar > 0)).length;
    return { sonuc, n, dogru, ev: sonuc.filter(x => x.g.mar > 0).length };
  });
}

// ---------- Takım ayrıntıları ----------
function dortFaktor(M, t) {
  const o = { p: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, orb: 0, drb: 0, tov: 0, ast: 0 }, d = { ...o };
  for (const g of M.ta[t]) {
    const [a, b] = g.ev === t ? [g.E, g.D] : [g.D, g.E];
    for (const k in o) { o[k] += a[k]; d[k] += b[k]; }
  }
  const ff = (x, y) => ({ efg: x.fga ? (x.fgm + 0.5 * x.tpm) / x.fga : 0, tov: x.tov / Math.max(1, x.fga + 0.44 * x.fta + x.tov),
    orb: x.orb / Math.max(1, x.orb + y.drb), ftr: x.fga ? x.ftm / x.fga : 0, uc: x.fga ? x.tpa / x.fga : 0, ast: x.fgm ? x.ast / x.fgm : 0 });
  return { h: ff(o, d), s: ff(d, o) };
}
function ayrik(M, t, kosul) {
  const s = M.ta[t].filter(g => kosul(g));
  const biz = g => (g.ev === t ? g.E.p : g.D.p), onlar = g => (g.ev === t ? g.D.p : g.E.p);
  const pos = top(s.map(g => g.pos));
  return { n: s.length, g: s.filter(g => biz(g) > onlar(g)).length, m: s.filter(g => biz(g) < onlar(g)).length,
    at: ort(s.map(biz)), ye: ort(s.map(onlar)), fark: ort(s.map(g => biz(g) - onlar(g))), net: pos ? (100 * top(s.map(g => biz(g) - onlar(g)))) / pos : 0 };
}
function oyuncuListesi(M, t) {
  const gs = M.ta[t], son3 = new Set(gs.slice(-3).map(g => g.id)), son5 = new Set(gs.slice(-5).map(g => g.id)), sonMac = gs.at(-1)?.id;
  const o = {};
  let tKul = 0, tSn = 0;
  for (const g of gs) {
    const evde = g.ev === t, T = evde ? g.E : g.D;
    tKul += T.fga + 0.44 * T.fta + T.tov;
    for (const p of evde ? g.oyE : g.oyD) {
      const sn = sureSn(p.sure);
      if (!sn) continue;
      const x = (o[p.id] ??= { id: p.id, ad: p.ad, mac: 0, sn: 0, sayi: 0, rib: 0, ast: 0, vp: 0, pm: 0, fga: 0, fta: 0, tk: 0, son: [], son5: false, sonMacta: false, ilk: g.zaman });
      x.mac++; x.sn += sn; x.sayi += p.sayi ?? 0; x.rib += p.rib ?? 0; x.ast += p.ast ?? 0; x.vp += p.vp ?? 0; x.pm += Number(p.pm) || 0;
      x.fga += (p.iki?.[1] ?? 0) + (p.uc?.[1] ?? 0); x.fta += p.sa?.[1] ?? 0; x.tk += p.tk ?? 0;
      if (son3.has(g.id)) x.son.push(p.vp ?? 0);
      if (son5.has(g.id)) x.son5 = true;
      if (g.id === sonMac) x.sonMacta = true;
      tSn += sn;
    }
  }
  const liste = Object.values(o).map(x => ({ ...x, dk: x.sn / 60 / x.mac, ts: x.fga + x.fta ? x.sayi / (2 * (x.fga + 0.44 * x.fta)) : null,
    kul: x.sn && tKul ? (100 * (x.fga + 0.44 * x.fta + x.tk) * (tSn / 5)) / (x.sn * tKul) : null }));
  return { liste, macSayisi: gs.length, son3: [...son3] };
}
function ceyrekler(M, t) {
  const q = [0, 1, 2, 3].map(i => ort(M.ta[t].filter(g => g.E.q.length > i && g.D.q.length > i).map(g => (g.ev === t ? 1 : -1) * (g.E.q[i] - g.D.q[i]))));
  return [...q, q[0] + q[1], q[2] + q[3]];
}
const ILERI = [['tks', 'Top kaybından sayı'], ['hh', 'Hızlı hücum sayısı'], ['is', 'İkinci şans sayısı'], ['ba', 'Boyalı alan sayısı'], ['benc', 'Benç sayısı'], ['fark', 'En büyük fark (ort.)']];
function ileriOrt(M, t) {
  const s = M.ta[t].filter(g => g.ileri?.ev && g.ileri?.dep);
  const al = (g, biz, k) => (g.ev === t) === biz ? g.ileri.ev[k] ?? 0 : g.ileri.dep[k] ?? 0;
  const v = Object.fromEntries(ILERI.map(([k]) => [k, [ort(s.map(g => al(g, true, k))), ort(s.map(g => al(g, false, k)))]]));
  v.lider = [ort(s.map(g => al(g, true, 'lider'))) / 2400, ort(s.map(g => al(g, false, 'lider'))) / 2400];
  v.n = s.length;
  return v;
}

// ---------- Zaaf eşleşmeleri ----------
// Takımın kalem kalem profili: [güçlü yanı (kendi), zaafı (rakibine verdiği)]; ikisi de "çok = o yönde fazla"
function takimProfili(t, gs) {
  const n = gs.length || 1, ic = gs.map(g => (g.ev === t ? [g.E, g.D] : [g.D, g.E]));
  const pg = f => [top(ic.map(([a]) => f(a))) / n, top(ic.map(([, b]) => f(b))) / n];
  const oran = (pay, payda) => [top(ic.map(([a, b]) => pay(a, b))) / Math.max(1, top(ic.map(([a, b]) => payda(a, b)))),
    top(ic.map(([a, b]) => pay(b, a))) / Math.max(1, top(ic.map(([a, b]) => payda(b, a))))];
  const il = gs.filter(g => g.ileri?.ev && g.ileri?.dep);
  const ia = (k, biz) => ort(il.map(g => ((g.ev === t) === biz ? g.ileri.ev[k] : g.ileri.dep[k]) ?? 0));
  const bz = gs.filter(g => g.bz);
  const bt = (k, biz, i) => ort(bz.map(g => ((g.ev === t) === biz ? g.bz.ev : g.bz.dep)[k][i]));
  const tv = oran(a => a.tov, a => a.fga + 0.44 * a.fta + a.tov);
  const p = { uc: pg(x => x.tpm), sa: pg(x => x.fta), iki: oran(a => a.fgm - a.tpm, a => a.fga - a.tpa),
    orb: oran((a, b) => a.orb, (a, b) => a.orb + b.drb), tov: [tv[1], tv[0]] };
  for (const k of ['ba', 'hh', 'is', 'tks', 'benc']) p[k] = il.length ? [ia(k, true), ia(k, false)] : null;
  for (const [k, c] of BOLGE) p[k] = bz.length >= 2 ? [c * bt(k, true, 0), c * bt(k, false, 0)] : null;
  // Atışların bölgelere dağılımı (kendi / rakibine izin verdiği), bilgi için
  const pay = biz => { const a = Object.fromEntries(BOLGE.map(([k]) => [k, bt(k, biz, 1)])), s = top(Object.values(a)) || 1; return Object.fromEntries(BOLGE.map(([k]) => [k, a[k] / s])); };
  p.pay = bz.length >= 2 ? [pay(true), pay(false)] : null;
  return p;
}
const BOLGE = [['k', 2], ['o', 2], ['kc', 3], ['u', 3]];
// [anahtar, başlık, güçlü ifade, zaaf ifadesi, biçim, oyuncu ölçüsü]
const ZAAF = [
  ['k', 'Kısa mesafe sayısı', 'kısadan en çok atan', 'kısadan en çok yiyen', sayi, 'k'],
  ['o', 'Orta mesafe sayısı', 'ortadan en çok atan', 'ortadan en çok yiyen', sayi, 'o'],
  ['kc', 'Köşe üçlük sayısı', 'köşeden en çok atan', 'köşeden en çok yiyen', sayi, 'kc'],
  ['u', 'Üçlük (köşe dışı)', 'en çok atan', 'en çok yiyen', sayi, 'u'],
  ['ba', 'Boyalı alan sayısı', 'en çok atan', 'en çok yiyen', sayi, 'iki'],
  ['hh', 'Hızlı hücum sayısı', 'en çok atan', 'en çok yiyen', sayi, 'tc'],
  ['is', 'İkinci şans sayısı', 'en çok bulan', 'en çok veren', sayi, 'hr'],
  ['tks', 'Top kaybından sayı', 'en çok bulan', 'en çok yiyen', sayi, 'tc'],
  ['benc', 'Benç sayısı', 'en çok atan', 'en çok yiyen', sayi, 'yedek'],
  ['uc', 'Üçlük isabeti (maç başı)', 'en çok atan', 'en çok yiyen', sayi, 'uc'],
  ['iki', 'İkilik isabeti', 'en isabetli', 'en çok izin veren', yuz1, 'iki'],
  ['sa', 'Serbest atış denemesi', 'en çok kullanan', 'en çok veren', sayi, 'sa'],
  ['orb', 'Hücum ribaundu', 'en iyi', 'savunma ribaundunda en zayıf', yuz1, 'hr'],
  ['tov', 'Top kaybı', 'rakibe en çok yaptıran', 'en çok yapan', yuz1, 'tc'],
];
// Modele giren kalemler (geriye dönük denemeyle seçildi)
const ZAAF_MODEL = new Set(['ba', 'hh', 'is', 'tks', 'benc', 'uc', 'iki', 'sa', 'orb', 'tov']);
// Lig içinde z puanları: {takım: {kalem: [güç z, zaaf z]}}
function zaafZ(P) {
  const Z = Object.fromEntries(Object.keys(P).map(t => [t, {}]));
  for (const [k] of ZAAF) for (const i of [0, 1]) {
    const ts = Object.keys(P).filter(t => P[t][k]);
    if (ts.length < 4) continue;
    const v = ts.map(t => P[t][k][i]), o = ort(v), s = Math.sqrt(ort(v.map(x => (x - o) ** 2))) || 1;
    for (const t of ts) (Z[t][k] ??= [null, null])[i] = (P[t][k][i] - o) / s;
  }
  return Z;
}
// A'nın güçlü yanlarının B'nin zaaflarına denk gelmesi: Σ max(0, zGüç) × max(0, zZaaf)
const zaafCarpimi = (Z, A, B, k) => { const g = Z[A]?.[k]?.[0], z = Z[B]?.[k]?.[1]; return g == null || z == null ? 0 : Math.max(0, g) * Math.max(0, z); };
const zaafPuani = (Z, A, B) => top([...ZAAF_MODEL].map(k => zaafCarpimi(Z, A, B, k)));
const OLCU_AD = { k: 'kısa sayı', o: 'orta sayı', kc: 'köşe üçlük sayı', u: 'üçlük sayı', iki: 'ikilik', uc: 'üçlük', sa: 'SA', hr: 'h.rib', tc: 'top çalma', yedek: 'sayı (yedek)' };
// Oyuncuların bu takımdaki maç başı değerleri (bölge sayıları FIBA şutlarından, forma numarasıyla eşlenir)
function oyuncuOlculeri(M, t) {
  const o = {};
  for (const g of M.ta[t]) {
    const evde = g.ev === t, bo = g.bz ? (evde ? g.bz.oyE : g.bz.oyD) : null;
    for (const p of evde ? g.oyE : g.oyD) {
      if (!sureSn(p.sure)) continue;
      const x = (o[String(p.id)] ??= { ad: p.ad, mac: 0, bmac: 0, iki: 0, uc: 0, sa: 0, hr: 0, tc: 0, yedekSayi: 0, yedekMac: 0, k: 0, o: 0, kc: 0, u: 0 });
      x.mac++; x.iki += p.iki?.[0] ?? 0; x.uc += p.uc?.[0] ?? 0; x.sa += p.sa?.[1] ?? 0; x.hr += p.hr ?? 0; x.tc += p.tc ?? 0;
      if (!p.ilk5) { x.yedekSayi += p.sayi ?? 0; x.yedekMac++; }
      if (bo) { const b = bo[String(p.no)]; x.bmac++; if (b) for (const [k, c] of BOLGE) x[k] += c * (b[k]?.[0] ?? 0); }
    }
  }
  return o;
}
// Pozisyon eşleşmesi: kısa / kanat / uzunlardan atılan ve yenen sayı (rakiplerin normaline göre), iki yön
function pozisyonKarti(lig, M, m, t, adE, adD) {
  if (!M.oy.some(g => g.poE.kisa + g.poE.kanat + g.poE.uzun > 0)) return '';
  const blok = (A, B, adA, adB) => `<div class="ileri-takimlar sar"><span>${adA} <small class="soluk">hücumda</small></span><span>${adB} <small class="soluk">savunmada</small></span></div>
    ${POZ.map(([s, ad]) => kiyas(ad, M.poz[A][s].o, M.poz[B][s].d, isaret, null)).join('')}`;
  const etki = t.parca.pozisyon;
  const etkiYazi = !AYAR.pozisyon[lig] ? `<b>yok</b> <small class="soluk">(${lig.toUpperCase()}'de geçmiş maçlarda tutmadı)</small>`
    : Math.abs(etki) < 0.05 ? '<b>yok</b>' : `<b class="${etki > 0 ? 'tm-ev-yazi' : 'tm-dep-yazi'}">${etki > 0 ? adE : adD} ${isaret(Math.abs(etki))}</b> sayı`;
  return `<div class="kart ileri-kart"><h3>Pozisyon eşleşmesi</h3><p class="tm-favori" style="margin:0 0 4px">Tahmine etkisi: ${etkiYazi}</p>
    ${blok(m.ev, m.dep, adE, adD)}${blok(m.dep, m.ev, adD, adE)}
    <p class="ipucu" style="text-align:center">Maç başı sayı, rakiplerin normaline göre · savunmada +: fazla yiyor, −: iyi savunuyor</p></div>`;
}

function zaafKarti(M, m, t, kd, adE, adD, ctx) {
  const takimlar = M.takimlar.filter(x => M.ta[x].length);
  const P = M.profil, Z = M.zaafZ;
  const P5 = Object.fromEntries(takimlar.map(x => [x, takimProfili(x, M.ta[x].slice(-5))])), Z5 = zaafZ(P5);
  const sira = (Pp, k, i, v) => takimlar.filter(x => Pp[x]?.[k] && Pp[x][k][i] > v + 1e-9).length + 1;
  const adlar = Object.fromEntries(ctx.takimlar.takimlar.flatMap(x => (x.kadro ?? []).map(o => [String(o.id), o.ad])));
  const kisaAd = (id, ad) => (adlar[id] ?? baslik(ad)).split(' ').filter(x => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(x)).slice(-1)[0] ?? ad;
  const ESI = { ba: 'ic', k: 'ic', iki: 'ic', uc: 'dis', u: 'dis' };
  const yon = (A, B, adA, adB, sinifA, sinifB, kadroA) => {
    const oy = oyuncuOlculeri(M, A);
    const adaylar = ZAAF.map(([k, bas, gIfade, zIfade, f, olcu]) => {
      if (!P[A]?.[k] || !P[B]?.[k]) return null;
      const sezon = zaafCarpimi(Z, A, B, k), son5 = zaafCarpimi(Z5, A, B, k);
      const g = Z[A][k]?.[0] ?? 0, z = Z[B][k]?.[1] ?? 0, g5 = Z5[A]?.[k]?.[0] ?? 0, z5 = Z5[B]?.[k]?.[1] ?? 0;
      if (Math.max(g, g5) < 0.25 || Math.max(z, z5) < 0.25 || Math.max(sezon, son5) < 0.15) return null;
      return { k, bas, gIfade, zIfade, f, olcu, puan: Math.max(sezon, son5),
        gS: [P[A][k][0], sira(P, k, 0, P[A][k][0])], zS: [P[B][k][1], sira(P, k, 1, P[B][k][1])],
        g5: P5[A]?.[k] ? [P5[A][k][0], sira(P5, k, 0, P5[A][k][0])] : null, z5: P5[B]?.[k] ? [P5[B][k][1], sira(P5, k, 1, P5[B][k][1])] : null,
        payA: P[A].pay?.[0][k], payB: P[B].pay?.[1][k] };
    }).filter(Boolean).sort((a, b) => b.puan - a.puan).filter((x, i, l) => !ESI[x.k] || l.findIndex(y => ESI[y.k] === ESI[x.k]) === i).slice(0, 3);
    const kim = olcu => Object.entries(oy).filter(([id, x]) => kadroA.has(id) && (olcu !== 'yedek' || x.yedekMac >= Math.max(2, x.mac / 2)))
      .map(([id, x]) => [kisaAd(id, x.ad), olcu === 'yedek' ? x.yedekSayi / Math.max(1, x.yedekMac) : x[olcu] / Math.max(1, BOLGE.some(([k]) => k === olcu) ? x.bmac : x.mac)])
      .filter(([, v]) => v >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([a, v]) => `${esc(a)} ${sayi(v)}`).join(' · ');
    const iki = (x, d5) => `<b>${x[1]}.</b> <small>(${d5.f(x[0])})</small>`;
    const satir = x => {
      const o = kim(x.olcu);
      const pay = x.payA != null && x.payB != null ? ` · <small>atış payı %${Math.round(x.payA * 100)}</small>` : '';
      return `<div class="tm-zaaf"><div class="bas">${x.bas}</div>
        <div class="ikili"><span><b class="${sinifB}">${adB}</b> ${x.zIfade} ${iki(x.zS, x)}${x.z5 ? ` <small class="soluk">son 5: ${x.z5[1]}.</small>` : ''}</span>
        <span><b class="${sinifA}">${adA}</b> ${x.gIfade} ${iki(x.gS, x)}${x.g5 ? ` <small class="soluk">son 5: ${x.g5[1]}.</small>` : ''}${pay}</span></div>
        ${o ? `<div class="kim">→ ${o} <small>${OLCU_AD[x.olcu]}</small></div>` : ''}</div>`;
    };
    return `<p class="tm-alt-baslik"><span class="${sinifA}">${adA}</span> için fırsatlar</p>${adaylar.map(satir).join('') || '<p class="soluk kucuk" style="margin:4px 0">Belirgin bir fırsat yok.</p>'}`;
  };
  const etki = t.parca.zaaf;
  return `<div class="kart"><h3>Kim kimin zaafına oynar?</h3>
    <p class="tm-favori" style="margin:0 0 4px">Tahmine etkisi: ${!AYAR.zaaf ? '<b>yok</b> <small class="soluk">(geçmiş maçlarda tutmadı)</small>' : Math.abs(etki) < 0.05 ? '<b>yok</b>' : `<b class="${etki > 0 ? 'tm-ev-yazi' : 'tm-dep-yazi'}">${etki > 0 ? adE : adD} ${isaret(Math.abs(etki))}</b> sayı`}</p>
    ${yon(m.ev, m.dep, adE, adD, 'tm-ev-yazi', 'tm-dep-yazi', kd.ev.son)}${yon(m.dep, m.ev, adD, adE, 'tm-dep-yazi', 'tm-ev-yazi', kd.dep.son)}
    <p class="ipucu">Sıra: ${takimlar.length} takım içinde · maç başı · oyuncular beklenen kadrodan · şut bölgeleri (kısa, orta, köşe, üçlük) yalnız bilgi, tahmine girmez</p></div>`;
}

// ---------- Görünüm ----------
const ligSecimi = (lig, ligler, ek = '') => `<div class="secenekler">${Object.entries(ligler).map(([k, v]) =>
  `<a class="secenek ${k === lig ? 'aktif' : ''}" href="#/tahmin/${k}${ek}">${v.kisa}</a>`).join('')}</div>`;
const miniCubuk = p => `<span class="tm-mini"><i style="width:${Math.round(p * 100)}%"></i><i style="width:${100 - Math.round(p * 100)}%"></i></span>`;

export function gorunum(lig, macId, ctx0) {
  const ctx = { ...ctx0, lig }, { takimlar: T } = ctx;
  const bitenler = T.maclar.filter(m => m.durum === 'bitti').map(m => m.id);
  const d = kutulariYukle(lig, bitenler, ctx.ciz);
  const gelen = bitenler.filter(id => id in d.kutular).length;
  if (gelen < bitenler.length) {
    return `<h1>Maç tahmini</h1>${ligSecimi(lig, ctx.ligler)}<div class="kart"><p class="bos">Maç verileri yükleniyor… ${gelen}/${bitenler.length}</p></div>`;
  }
  const takimIds = T.takimlar.map(t => t.id), alinan = bitenler.filter(id => d.kutular[id]).length; // yeniden denenip gelen maç modele girsin
  const oy = onbellek(`oy|${lig}|${bitenler.length}|${alinan}|${Object.keys(ctx.ileri).length}|${Object.keys(ctx.bolge ?? {}).length}|${Object.keys(ctx.mevki ?? {}).length}|${Object.keys(ctx.seyirci ?? {}).length}`,
    () => oyunlariKur(T.maclar, d.kutular, ctx.ileri, ctx.bolge, ctx.mevki, ctx.seyirci));
  const K = karne(lig, oy, takimIds, ctx.kadroda);
  if (macId) {
    const m = T.maclar.find(x => Number(x.id) === macId);
    if (!m) return `<a class="geri" href="#/tahmin/${lig}">‹ Maç tahminleri</a><p class="bos">Maç bulunamadı.</p>`;
    const z = Date.parse(m.tarih);
    const egitim = oy.filter(g => g.zaman < z && g.id !== m.id);
    const M = onbellek(`m|${lig}|${egitim.length}|${egitim.at(-1)?.id}`, () => modelKur(egitim, takimIds));
    if (!M) return `<a class="geri" href="#/tahmin/${lig}">‹ Maç tahminleri</a><p class="bos">Bu maç için yeterli veri yok.</p>`;
    return macSayfasi(lig, m, M, K, oy, ctx);
  }
  const M = onbellek(`m|${lig}|${oy.length}|${oy.at(-1)?.id}`, () => modelKur(oy, takimIds));
  return listeSayfasi(lig, M, K, oy, ctx);
}

// Takım / saha ayrımı: kalemler dört başlıkta toplanır (liste satırındaki gerekçe ve "Neden?" için)
const GRUP = [['güç', p => p.guc + p.verim + p.ceyrek4], ['form', p => p.form], ['kadro', p => p.kadro], ['eşleşme', p => p.zaaf + p.pozisyon], ['saha', p => p.ev + p.seyirci + p.saha]];
const favori = (t, m) => (t.ihtimal >= 0.5 ? m.ev : m.dep);
// Favorinin lehine en büyük iki gerekçe: "güç +7,5 · saha +2,8"
function gerekce(t) {
  const y = t.ihtimal >= 0.5 ? 1 : -1;
  return GRUP.map(([ad, f]) => [ad, y * f(t.parca)]).filter(([, v]) => Math.abs(v) >= 0.5).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2)
    .map(([ad, v]) => `${ad} <span class="${v > 0 ? 'tm-iyi' : 'tm-kotu'}">${isaret(v)}</span>`).join(' · ');
}
const favRenk = (t, m) => (favori(t, m) === m.ev ? 'tm-ev-yazi' : 'tm-dep-yazi');

function listeSayfasi(lig, M, K, oy, ctx) {
  const T = ctx.takimlar;
  if (!M) return `<h1>Maç tahmini</h1>${ligSecimi(lig, ctx.ligler)}<div class="kart"><p class="bos">Henüz yeterli maç yok.</p></div>`;
  const kalan = T.maclar.filter(m => m.durum !== 'bitti');
  const haftalar = [...new Set(kalan.map(m => m.hafta))].sort((a, b) => a - b).slice(0, 2);
  // Haftanın canlı ve biten maçları da listede: tahmin o maçtan önceki maçlarla (maç sayfasıyla aynı), yanında skor / sonuç
  const macModeli = m => {
    if (m.durum === 'oynanmadi') return M;
    const z = Date.parse(m.tarih), e = oy.filter(g => g.zaman < z && g.id !== m.id);
    return onbellek(`m|${lig}|${e.length}|${e.at(-1)?.id}`, () => modelKur(e, M.takimlar)) ?? M;
  };
  const satir = m => {
    const Mm = macModeli(m), kd = kadroHazirla(Mm, oy, m, ctx), t = tahminEt(Mm, m.ev, m.dep, lig, kd), fav = favori(t, m), p = Math.max(t.ihtimal, 1 - t.ihtimal);
    const ad = id => (id === fav ? `<span class="${favRenk(t, m)}">${esc(ctx.kisa(id))}</span>` : esc(ctx.kisa(id)));
    const e = Number(m.evSkor) || 0, d = Number(m.depSkor) || 0, bitti = m.durum === 'bitti', canli = m.durum === 'canli';
    const sag = bitti ? `${e}–${d} ${(t.fark > 0) === (e > d) ? '<span class="yesil-yazi">✓</span>' : '<span class="kirmizi-yazi">✗</span>'}`
      : canli ? `<span class="canli-yazi">${e}–${d}</span>` : p < 0.55 ? 'başa baş' : `${t.skor[0]}–${t.skor[1]}`;
    return `<a class="f-satir" href="#/tahmin/${lig}/${m.id}"><div class="ad"><strong>${ad(m.ev)} – ${ad(m.dep)}</strong>
      <small>${esc(gunSaat(m.tarih))}${canli ? ' · <span class="canli-yazi">canlı</span>' : bitti ? ' · bitti' : ''}${gerekce(t) ? ` · ${gerekce(t)}` : ''}</small></div>
      <div class="f-sayi tm-liste-sag">${miniCubuk(t.ihtimal)}<span class="tm-fav"><b class="${favRenk(t, m)}">${yuzde(p)}</b><small>${sag}</small></span></div></a>`;
  };
  const yaklasan = haftalar.map(h => `<div class="kart"><h3>${h}. hafta</h3>${T.maclar.filter(m => m.hafta === h).sort((a, b) => a.tarih.localeCompare(b.tarih)).map(satir).join('')}</div>`).join('')
    || '<div class="kart"><p class="bos">Oynanacak maç yok.</p></div>';
  // Model karnesi: son biten haftanın tahminleri
  const sonHafta = K.sonuc.at(-1)?.g.hafta;
  const karneSatir = ({ g, t }) => {
    const tuttu = (t.fark > 0) === (g.mar > 0), ad = id => (id === favori(t, g) ? `<span class="${favRenk(t, g)}">${esc(ctx.kisa(id))}</span>` : esc(ctx.kisa(id)));
    return `<tr class="tikla" onclick="location.hash='#/tahmin/${lig}/${g.id}'"><td>${ad(g.ev)} – ${ad(g.dep)}</td>
      <td class="sayi">${yuzde(Math.max(t.ihtimal, 1 - t.ihtimal))}</td><td class="sayi">${g.E.p}–${g.D.p}</td><td class="sayi">${tuttu ? '<span class="yesil-yazi">✓</span>' : '<span class="kirmizi-yazi">✗</span>'}</td></tr>`;
  };
  // Verilen yüzdeye göre isabet: %80 deyip %80 tutuyor mu (yüzdeler gerçekçi mi)
  const bant = [[0.5, 0.55, '%50–54'], [0.55, 0.65, '%55–64'], [0.65, 0.8, '%65–79'], [0.8, 1.01, '%80+']].map(([a, b, ad]) => {
    const s = K.sonuc.filter(({ t }) => Math.max(t.ihtimal, 1 - t.ihtimal) >= a && Math.max(t.ihtimal, 1 - t.ihtimal) < b);
    return s.length ? `<tr><td>${ad}</td><td class="sayi">${s.length}</td><td class="sayi">${yuzde(s.filter(({ g, t }) => (t.fark > 0) === (g.mar > 0)).length / s.length)}</td></tr>` : '';
  }).join('');
  // Maç öncesi kayıt (veri/tahmin_kayit.mjs; maçtan ~3 saat önce yazılır, değişmez): modelin gerçek isabeti
  const kayitli = Object.values(ctx.kayit ?? {}).map(a => [a, T.maclar.find(m => String(m.id) === String(a.id))])
    .filter(([a, m]) => m?.durum === 'bitti' && m.ev === a.ev && m.dep === a.dep && Number(m.evSkor) !== Number(m.depSkor));
  const kTuttu = kayitli.filter(([a, m]) => (a.fav === m.ev) === (Number(m.evSkor) > Number(m.depSkor))).length;
  const karneKart = K.n ? `<div class="kart"><h3>Model karnesi</h3>
    <div class="tm-ozet"><span>Bu sezon <b>${yuzde(K.dogru / K.n)}</b> isabet (${K.dogru}/${K.n})</span><span>Hep ev sahibi: ${yuzde(K.ev / K.n)}</span>${kayitli.length
      ? `<span title="Maçtan önce kaydedilip değişmeyen tahminler">Maç öncesi kayıt: <b>${kTuttu}/${kayitli.length}</b></span>` : ''}</div>
    <div class="tablo-kap"><table class="tm sar"><thead><tr><th>${sonHafta}. hafta</th><th class="sayi">Favori</th><th class="sayi">Skor</th><th></th></tr></thead>
    <tbody>${K.sonuc.filter(x => x.g.hafta === sonHafta).map(karneSatir).join('')}</tbody></table></div>
    <details class="tm-bant"><summary class="kucuk soluk">Verilen yüzdeye göre isabet</summary><div class="tablo-kap"><table class="tm"><thead><tr><th>Favori yüzdesi</th><th class="sayi">Maç</th><th class="sayi">Tuttu</th></tr></thead>
    <tbody>${bant}</tbody></table></div></details></div>` : '';
  // Güç sıralaması
  // Güç: tarafsız sahada ortalama takıma karşı beklenen fark (güç + verim + 4. çeyrek + beklenen kadro)
  const gucDeger = t => { const oto = varsayilanKadro(M, t, ctx), k = kadroKalemi(M, t, oto, oto);
    return AYAR.guc * M.r.r[t] + (AYAR.verim * M.rn.r[t] * M.lg) / 100 + AYAR.olcek * (AYAR.ceyrek4 * M.rq.r[t] + AYAR.kadro * k.toplam); };
  const gd = Object.fromEntries(M.takimlar.map(t => [t, gucDeger(t)]));
  const sira = [...M.takimlar].filter(t => M.ta[t].length).sort((a, b) => gd[b] - gd[a]);
  const fikstur = t => ort(M.ta[t].map(g => M.r.r[g.ev === t ? g.dep : g.ev]));
  const gm = t => { const a = ayrik(M, t, () => true); return `${a.g}-${a.m}`; };
  const renk = v => (v > 0.05 ? 'tm-iyi' : v < -0.05 ? 'tm-kotu' : '');
  const guc = `<div class="kart"><h3>Güç sıralaması</h3><div class="tablo-kap"><table class="tm"><thead><tr><th></th><th>Takım</th><th class="sayi">G-M</th>
    <th class="sayi" title="Tarafsız sahada ortalama takıma karşı beklenen sayı farkı">Güç</th><th class="sayi" title="100 hücumda attığı">Hücum</th><th class="sayi" title="100 hücumda yediği">Savunma</th>
    <th class="sayi" title="Maç başı hücum">Tempo</th><th class="sayi" title="Son 5 maç, rakibe göre, sezon düzeyine kıyasla">Form</th><th class="sayi" title="Rakiplerin ortalama gücü">Fikstür</th></tr></thead>
    <tbody>${sira.map((t, i) => `<tr><td class="sira">${i + 1}</td><td><a href="#/takim/${lig}/${t}">${esc(ctx.kisa(t))}</a></td><td class="sayi">${gm(t)}</td>
      <td class="sayi"><b class="${renk(gd[t])}">${isaret(gd[t])}</b></td><td class="sayi">${sayi(M.verim[t].o)}</td><td class="sayi">${sayi(M.verim[t].d)}</td>
      <td class="sayi">${sayi(M.tempo(t))}</td><td class="sayi"><span class="${renk(M.form(t))}">${isaret(M.form(t))}</span></td><td class="sayi">${isaret(fikstur(t))}</td></tr>`).join('')}</tbody></table></div>
    <p class="ipucu">Güç: tarafsız sahada ortalama bir takıma karşı beklenen fark · rakibe göre, şut şansı düşülmüş, kadro dahil</p></div>`;
  return `<h1>Maç tahmini</h1>${ligSecimi(lig, ctx.ligler)}${yaklasan}${karneKart}${guc}${sezonSonuKarti(lig, M, oy, ctx)}`;
}

// İki takım satırı: a | ad | b; iyi olan vurgulu (buyukIyi null: vurgusuz)
const kiyas = (ad, a, b, f, buyukIyi = true) => {
  const iyiA = buyukIyi !== null && a !== b && (buyukIyi ? a > b : a < b), iyiB = buyukIyi !== null && a !== b && !iyiA;
  return `<div class="ileri-satir"><b class="${iyiA ? 'iyi' : ''}">${f(a)}</b><span>${ad}</span><b class="${iyiB ? 'iyi' : ''}">${f(b)}</b></div>`;
};

function macSayfasi(lig, m, M, K, oy, ctx) {
  const ev = m.ev, dep = m.dep, kd = kadroHazirla(M, oy, m, ctx), t = tahminEt(M, ev, dep, lig, kd);
  const adE = esc(ctx.kisa(ev)), adD = esc(ctx.kisa(dep));
  const bitti = m.durum === 'bitti';
  const sonuc = bitti ? (() => {
    const e = Number(m.evSkor), d = Number(m.depSkor), tuttu = (t.fark > 0) === (e > d);
    return `<span>Sonuç <b>${e}–${d}</b> ${tuttu ? '<span class="yesil-yazi">✓ tuttu</span>' : '<span class="kirmizi-yazi">✗ tutmadı</span>'}</span>`;
  })() : '';
  // Maç öncesi kayıt (veri/tahmin_kayit.mjs): maçtan önce yazılır, sonra değişmez
  const ky = ctx.kayit?.[String(m.id)], kayitYazi = ky && ky.ev === ev && ky.dep === dep
    ? `<span title="Maçtan önce kaydedildi, sonra değişmez">Maç öncesi kayıt <b>${esc(ctx.kisa(ky.fav))} ${yuzde(Math.max(ky.p, 1 - ky.p))}</b></span>` : '';
  // Dinlenme (BSL'de Avrupa maçları dahil)
  const z = Date.parse(m.tarih);
  const avrupa = id => ctx.avrupa.flatMap(k => (k.maclar ?? []).filter(x => x.tarih && Date.parse(x.tarih) < z && ['ev', 'dep'].some(y => {
    const tk = k.takimlar?.[x[y]], s = tk?.turk ? anahtar(tk.ad) : '';
    return s && (s === id || id.startsWith(s) || s.startsWith(id));
  })).map(x => Date.parse(x.tarih)));
  const dinlenme = id => {
    const lig1 = M.ta[id].at(-1)?.zaman ?? 0, av = Math.max(0, ...avrupa(id));
    const son = Math.max(lig1, av);
    return son ? `${Math.floor((z - son) / 864e5)} gün${av > lig1 ? ' (Avrupa)' : ''}` : '–';
  };
  // Favori ve sahasız ihtimal
  const p = Math.max(t.ihtimal, 1 - t.ihtimal), fav = favori(t, m), etiket = favoriEtiketi(t.ihtimal);
  const favYazi = p < 0.55 ? '<b>Başa baş</b> maç' : `<b class="${favRenk(t, m)}">${esc(ctx.ad(fav))}</b> ${etiket.toLowerCase()}`;
  const ts = t.tarafsiz, tsAd = ts >= 0.5 ? adE : adD;
  // Modelin parçaları: ev lehine sola, deplasman lehine sağa; takım kalemleri ile saha kalemleri ayrı
  const TAKIM = [['guc', 'Güç (rakibe göre fark)'], ['verim', 'Verim (100 hücumda)'], ...(AYAR.form ? [['form', 'Form (son 5)']] : []), ['kadro', 'Kadro durumu'],
    ...(AYAR.zaaf ? [['zaaf', 'Zaaf eşleşmesi']] : []),
    ...(AYAR.pozisyon[lig] ? [['pozisyon', 'Pozisyon eşleşmesi']] : []), ['ceyrek4', '4. çeyrek düzeltmesi']];
  const SAHA = [['ev', 'Ev sahibi avantajı'], ...(AYAR.seyirci[lig] ? [['seyirci', 'Seyirci']] : []), ['saha', 'İç saha / deplasman']];
  const toplamT = top(TAKIM.map(([k]) => t.parca[k])), toplamS = top(SAHA.map(([k]) => t.parca[k]));
  const enBuyuk = Math.max(4, Math.abs(toplamT), Math.abs(toplamS), ...[...TAKIM, ...SAHA].map(([k]) => Math.abs(t.parca[k])));
  const cubuk = (v, ad, sinif = '') => {
    const w = Math.round((Math.abs(v) / enBuyuk) * 100);
    return `<div class="tm-parca ${sinif}"><div class="iz sol">${v > 0.05 ? `<b>${isaret(v)}</b><i style="width:${w}%"></i>` : ''}</div><div class="ad">${ad}</div>
      <div class="iz sag">${v < -0.05 ? `<i style="width:${w}%"></i><b>${isaret(-v)}</b>` : ''}</div></div>`;
  };
  const neden = `<div class="kart"><h3>Neden?</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>
    ${cubuk(toplamT, 'Takımlar', 'tm-toplam')}${TAKIM.map(([k, ad]) => cubuk(t.parca[k], ad)).join('')}
    ${cubuk(toplamS, 'Saha', 'tm-toplam')}${SAHA.map(([k, ad]) => cubuk(t.parca[k], ad)).join('')}
    ${cubuk(t.fark, 'Beklenen fark', 'tm-toplam tm-son')}
    <p class="ipucu" style="text-align:center">Sayı: kalemin farka katkısı · model bu sezon ${yuzde(K.dogru / Math.max(1, K.n))} isabetli (${K.n} maç)</p></div>`;
  const ust = `<a class="geri" href="#/tahmin/${lig}">‹ Maç tahminleri</a>
    <div class="kart"><div class="tm-ust"><a href="#/takim/${lig}/${ev}">${esc(ctx.ad(ev))}</a><a href="#/takim/${lig}/${dep}" style="text-align:right">${esc(ctx.ad(dep))}</a></div>
      <div class="tm-ihtimal"><span class="ev" style="width:${Math.round(t.ihtimal * 100)}%">${yuzde(t.ihtimal)}</span><span class="dep" style="width:${100 - Math.round(t.ihtimal * 100)}%">${yuzde(1 - t.ihtimal)}</span></div>
      <p class="tm-favori">${favYazi}</p>
      <div class="tm-ozet"><span>Tahmini skor <b>${t.skor[0]}–${t.skor[1]}</b></span><span>Tempo <b>~${Math.round(t.tempo)}</b> hücum</span>${sonuc}${kayitYazi}</div>
      <div class="tm-ozet" style="margin-top:4px"><span>Tarafsız sahada <b>${tsAd} ${yuzde(Math.max(ts, 1 - ts))}</b></span>
        <span>10+ farkla: ${adE} <b>${yuzde(t.yollar[0])}</b> · ${adD} <b>${yuzde(t.yollar[3])}</b></span></div>
      <div class="tm-ozet" style="margin-top:4px"><span>Dinlenme: ${adE} <b>${dinlenme(ev)}</b> · ${adD} <b>${dinlenme(dep)}</b></span></div>
      <p class="soluk kucuk" style="margin:8px 0 0;text-align:center"><span class="lig-etiket">${ctx.ligler[lig].kisa}</span> ${m.hafta}. hafta · ${esc(gunSaat(m.tarih))} · <a href="#/mac/${lig}/${m.id}">maç sayfası</a></p></div>`;
  return `${ust}${kalemKarti(M, m, t, kd, adE, adD)}${zaafKarti(M, m, t, kd, adE, adD, ctx)}${pozisyonKarti(lig, M, m, t, adE, adD)}${neden}${tempoKarti(lig, M, t, ctx)}${sezonKarti(M, ev, dep, adE, adD)}${sahaKarti(M, ev, dep, adE, adD)}
    ${faktorKarti(M, ev, dep, adE, adD)}${ileriKarti(M, ev, dep, adE, adD)}${ceyrekKarti(M, ev, dep, adE, adD)}${formKarti(lig, M, ev, dep, ctx)}
    ${oyuncuKarti(lig, M, ev, kd.ev, m, ctx)}${oyuncuKarti(lig, M, dep, kd.dep, m, ctx)}${aralarinda(lig, M, m, ctx)}`;
}

// Kalem kalem: hangi takım nerede önde (saha da kalemlerden biri)
function kalemKarti(M, m, t, kd, adE, adD) {
  const ev = m.ev, dep = m.dep, fE = dortFaktor(M, ev), fD = dortFaktor(M, dep), iE = ileriOrt(M, ev), iD = ileriOrt(M, dep);
  const yakin = id => { const a = ayrik(M, id, g => Math.abs(g.mar) <= 5); return a.n ? a.g / a.n : null; };
  const evde = ayrik(M, ev, g => g.ev === ev), dista = ayrik(M, dep, g => g.dep === dep);
  const ara = M.oy.filter(g => (g.ev === ev && g.dep === dep) || (g.ev === dep && g.dep === ev));
  const araG = id => ara.filter(g => (g.ev === id ? g.mar > 0 : g.mar < 0)).length;
  // [ad, ev, dep, biçim, büyük iyi mi]
  const K = [
    ['Güç (rakibe göre)', M.r.r[ev], M.r.r[dep], isaret, true],
    ['Hücum (100 hücumda)', M.verim[ev].o, M.verim[dep].o, sayi, true],
    ['Savunma (100 hücumda)', M.verim[ev].d, M.verim[dep].d, sayi, false],
    ['Form (son 5)', M.form(ev), M.form(dep), isaret, true],
    ['Kadro durumu', kd.ev.ham + kd.ev.elle, kd.dep.ham + kd.dep.elle, isaret, true],
    ['Etkili şut %', fE.h.efg, fD.h.efg, yuz1, true],
    ['Rakibe izin verilen şut %', fE.s.efg, fD.s.efg, yuz1, false],
    ['Top kaybı oranı', fE.h.tov, fD.h.tov, yuz1, false],
    ['Hücum ribaundu %', fE.h.orb, fD.h.orb, yuz1, true],
    ['Savunma ribaundu %', 1 - fE.s.orb, 1 - fD.s.orb, yuz1, true],
    ['Serbest atış oranı', fE.h.ftr, fD.h.ftr, yuz1, true],
    ...(iE.n && iD.n ? [['Benç sayısı', iE.benc[0], iD.benc[0], sayi, true]] : []),
    ...(yakin(ev) !== null && yakin(dep) !== null ? [['Yakın maç galibiyeti', yakin(ev), yakin(dep), yuzde, true]] : []),
    ['Evinde / dışarıda (100 hücumda net)', evde.net, dista.net, isaret, true],
    ...(ara.length ? [['Aralarındaki maçlar', araG(ev), araG(dep), v => `${v} G`, true]] : []),
  ];
  const yuvar = v => Math.round(v * 1000) / 1000;
  let a = 0, b = 0;
  const satirlar = K.map(([ad, x, y, f, iyi]) => {
    const fark = yuvar(x) !== yuvar(y) && f(x) !== f(y);
    if (fark) (iyi ? x > y : x < y) ? a++ : b++;
    return kiyas(ad, x, y, f, fark ? iyi : null);
  }).join('');
  return `<div class="kart ileri-kart"><h3>Kim nerede önde?</h3>
    <div class="tm-uclu"><div><small>${adE}</small><b>${a}</b></div><div><small>kalem</small><b style="color:var(--soluk)">${K.length}</b></div><div><small>${adD}</small><b>${b}</b></div></div>
    <div class="ileri-takimlar" style="margin-top:8px"><span>${adE}</span><span>${adD}</span></div>${satirlar}</div>`;
}

function tempoKarti(lig, M, t, ctx) {
  const pE = M.tempo(t.ev), pD = M.tempo(t.dep), adE = esc(ctx.kisa(t.ev)), adD = esc(ctx.kisa(t.dep));
  const SEN = [['Yavaş maç', M.p10], [`${adE} temposu`, pE], ['Beklenen', t.tempo], [`${adD} temposu`, pD], ['Hızlı maç', M.p90]].sort((a, b) => a[1] - b[1]);
  const tablo = `<div class="tablo-kap"><table class="tm sar"><thead><tr><th>Maç olursa</th><th class="sayi">Hücum</th><th class="sayi">İhtimal</th><th class="sayi">Skor</th></tr></thead><tbody>
    ${SEN.map(([ad, P]) => { const s = t.senaryo(P); return `<tr><td>${ad}</td><td class="sayi">${sayi(P)}</td>
      <td class="sayi"><b class="tm-ev-yazi">${yuzde(s.ihtimal)}</b> <small class="soluk">–</small> <b class="tm-dep-yazi">${yuzde(1 - s.ihtimal)}</b></td><td class="sayi">${s.skor[0]}–${s.skor[1]}</td></tr>`; }).join('')}</tbody></table></div>`;
  // Eğri: ev sahibinin kazanma ihtimali tempoya göre
  const x0 = Math.floor(Math.min(M.p10, pE, pD) - 3), x1 = Math.ceil(Math.max(M.p90, pE, pD) + 3);
  const noktalar = [];
  for (let P = x0; P <= x1 + 1e-9; P += 0.5) noktalar.push([P, t.senaryo(P).ihtimal]);
  const ys = noktalar.map(n => n[1]);
  const y0 = Math.max(0, Math.min(0.4, ...ys) - 0.08), y1 = Math.min(1, Math.max(0.6, ...ys) + 0.08);
  const W = 640, H = 200, L = 40, R = 12, U = 22, A = 26;
  const X = P => L + ((P - x0) / (x1 - x0)) * (W - L - R), Y = p => U + (1 - (p - y0) / (y1 - y0)) * (H - U - A);
  const yol = noktalar.map(([P, p], i) => `${i ? 'L' : 'M'}${X(P).toFixed(1)},${Y(p).toFixed(1)}`).join('');
  const xTik = []; for (let P = Math.ceil(x0 / 2) * 2; P <= x1; P += 2) xTik.push(P);
  const yTik = [0.5, ...[0.2, 0.3, 0.4, 0.6, 0.7, 0.8].filter(p => p > y0 + 0.02 && p < y1 - 0.02 && Math.abs(p - 0.5) > 0.05)];
  const isaretci = (P, sinif, ad, ustte) => `<line x1="${X(P)}" x2="${X(P)}" y1="${U - 6}" y2="${H - A}" class="${sinif}" stroke-dasharray="4 3"/>
    <text x="${X(P)}" y="${ustte ? U - 9 : U + 6}" text-anchor="middle" class="${sinif}-yazi">${ad}</text>`;
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="tm-egri" role="img" aria-label="Tempoya göre kazanma ihtimali">
    ${yTik.map(p => `<line x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}" class="${p === 0.5 ? 'orta' : 'izgara'}"/><text x="${L - 6}" y="${Y(p) + 4}" text-anchor="end">${yuzde(p)}</text>`).join('')}
    ${xTik.map(P => `<text x="${X(P)}" y="${H - 8}" text-anchor="middle">${P}</text>`).join('')}
    ${isaretci(pE, 'tm-ev', adE, true)}${isaretci(pD, 'tm-dep', adD, Math.abs(X(pE) - X(pD)) > 80)}
    <path d="${yol}" class="egri"/><circle cx="${X(t.tempo)}" cy="${Y(t.ihtimal)}" r="5" class="nokta"/></svg>`;
  // Takımların yavaş / hızlı maçlardaki karnesi (lig ortancası)
  const bolum = id => {
    const y = ayrik(M, id, g => g.pos < M.p50), h = ayrik(M, id, g => g.pos >= M.p50);
    const s = a => (a.n ? `${a.g}-${a.m}<small class="tm-alt">net ${isaret(a.net)}</small>` : '–');
    return [s(y), s(h)];
  };
  const [yE, hE] = bolum(t.ev), [yD, hD] = bolum(t.dep);
  const fark = t.senaryo(M.p90).ihtimal - t.senaryo(M.p10).ihtimal;
  const hukum = Math.abs(fark) < 0.03 ? 'Tempo sonucu pek değiştirmiyor.'
    : `Hızlı maç <b>${fark > 0 ? adE : adD}</b>, yavaş maç <b>${fark > 0 ? adD : adE}</b> lehine (${Math.round(Math.abs(fark) * 100)} puanlık ihtimal farkı).`;
  return `<div class="kart"><h3>Tempo</h3>
    <div class="tm-uclu"><div><small>${adE}</small><b>${sayi(pE)}</b></div><div><small>Beklenen</small><b>${sayi(t.tempo)}</b></div><div><small>${adD}</small><b>${sayi(pD)}</b></div></div>
    <p class="ipucu" style="text-align:center">Maç başı hücum · lig ortalaması ${sayi(M.lg)}</p>
    <div class="tm-grafik">${svg}</div><p class="ipucu" style="text-align:center">Eğri: ${adE} kazanma ihtimali, maçın temposuna göre</p>
    <p style="text-align:center;margin:8px 0">${hukum}</p>${tablo}
    <div class="ileri-satir"><b>${yE}</b><span>Yavaş maçlarda (&lt;${Math.round(M.p50)})</span><b>${yD}</b></div>
    <div class="ileri-satir"><b>${hE}</b><span>Hızlı maçlarda</span><b>${hD}</b></div></div>`;
}

function sezonKarti(M, ev, dep, adE, adD) {
  const genel = id => ayrik(M, id, () => true), a = genel(ev), b = genel(dep);
  const yakin = id => ayrik(M, id, g => Math.abs(g.mar) <= 5);
  const ya = yakin(ev), yb = yakin(dep);
  const pisagor = x => { const at = x.at ** 11.5, ye = x.ye ** 11.5; return at + ye ? (x.n * at) / (at + ye) : 0; };
  const fikstur = id => ort(M.ta[id].map(g => M.r.r[g.ev === id ? g.dep : g.ev]));
  return `<div class="kart ileri-kart"><h3>Sezon</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>
    <div class="ileri-satir"><b>${a.g}-${a.m}</b><span>Galibiyet-mağlubiyet</span><b>${b.g}-${b.m}</b></div>
    ${kiyas('Rakibe göre güç (sayı)', M.r.r[ev], M.r.r[dep], isaret)}
    ${kiyas('Rakibe göre net (100 hücum)', M.rn.r[ev], M.rn.r[dep], isaret)}
    ${kiyas('Hücum (100 hücumda sayı)', M.verim[ev].o, M.verim[dep].o, sayi)}
    ${kiyas('Savunma (100 hücumda yenen)', M.verim[ev].d, M.verim[dep].d, sayi, false)}
    ${kiyas('Ortalama skor', a.at, b.at, sayi)}${kiyas('Ortalama yenen', a.ye, b.ye, sayi, false)}
    ${kiyas('Fikstür zorluğu', fikstur(ev), fikstur(dep), isaret, null)}
    ${kiyas('Şans payı (maç başı)', M.sansPayi(ev), M.sansPayi(dep), isaret, null)}
    <div class="ileri-satir"><b>${ya.g}-${ya.m}</b><span>Yakın maçlar (≤5 sayı)</span><b>${yb.g}-${yb.m}</b></div>
    <div class="ileri-satir"><b>${sayi(pisagor(a))}</b><span>Sayılara göre beklenen G</span><b>${sayi(pisagor(b))}</b></div></div>`;
}

function sahaKarti(M, ev, dep, adE, adD) {
  const e = ayrik(M, ev, g => g.ev === ev), d = ayrik(M, dep, g => g.dep === dep);
  const evGenel = ayrik(M, ev, g => g.dep === ev), depGenel = ayrik(M, dep, g => g.ev === dep);
  const lgEv = M.oy.filter(g => g.mar > 0).length / M.oy.length, lgFark = ort(M.oy.map(g => g.mar));
  return `<div class="kart ileri-kart"><h3>İç saha – dış saha</h3><div class="ileri-takimlar sar"><span>${adE} <small class="soluk">evinde</small></span><span>${adD} <small class="soluk">deplasmanda</small></span></div>
    <div class="ileri-satir"><b>${e.g}-${e.m}</b><span>G-M</span><b>${d.g}-${d.m}</b></div>
    ${kiyas('Attığı', e.at, d.at, sayi)}${kiyas('Yediği', e.ye, d.ye, sayi, false)}${kiyas('Fark', e.fark, d.fark, isaret)}${kiyas('100 hücumda net', e.net, d.net, isaret)}
    <div class="ileri-satir"><b>${evGenel.g}-${evGenel.m}<small class="tm-alt">${isaret(evGenel.fark)}</small></b><span>Tersi: ${adE} dışarıda, ${adD} evinde</span><b>${depGenel.g}-${depGenel.m}<small class="tm-alt">${isaret(depGenel.fark)}</small></b></div>
    ${M.seyOrt[ev] || M.seyOrt[dep] ? kiyas('Evindeki seyirci (ort.)', M.seyOrt[ev] ?? 0, M.seyOrt[dep] ?? 0, v => (v ? sayi(Math.round(v)) : '–'), null) : ''}
    <p class="ipucu" style="text-align:center">Ligde ev sahibi ${yuzde(lgEv)} kazanıyor, ortalama ${isaret(lgFark)}</p></div>`;
}

function faktorKarti(M, ev, dep, adE, adD) {
  const hepsi = Object.fromEntries(M.takimlar.filter(t => M.ta[t].length).map(t => [t, dortFaktor(M, t)]));
  const lg = (yon, k) => ort(Object.values(hepsi).map(x => x[yon][k]));
  const sira = (yon, k, v, buyukIyi) => Object.values(hepsi).filter(x => (buyukIyi ? x[yon][k] > v : x[yon][k] < v)).length + 1;
  // [anahtar, ad, hücumda büyük iyi mi (null: yön yok)]
  const FF = [['efg', 'Etkili şut %', true], ['tov', 'Top kaybı oranı', false], ['orb', 'Hücum ribaundu %', true], ['ftr', 'Serbest atış oranı', true], ['uc', '3 sayılık deneme payı', null], ['ast', 'Asistli basket %', null]];
  const eslesme = (h, s, adH, adS) => `<p class="tm-alt-baslik">${adH} hücumu ↔ ${adS} savunması</p><div class="tablo-kap"><table class="tm sar"><thead><tr><th></th><th class="sayi">Hücum</th><th class="sayi">Savunma izni</th><th class="sayi">Lig</th></tr></thead><tbody>
    ${FF.map(([k, ad, iyi]) => {
      const a = hepsi[h].h[k], b = hepsi[s].s[k], l = lg('h', k);
      // Hücum lehine mi: (hücum − lig) + (savunmanın izin verdiği − lig), yönüyle
      const kenar = iyi === null ? 0 : ((a - l) + (b - l)) * (iyi ? 1 : -1);
      const sa = iyi === null ? '' : ` <small class="soluk">${sira('h', k, a, iyi)}.</small>`, sb = iyi === null ? '' : ` <small class="soluk">${sira('s', k, b, !iyi)}.</small>`;
      return `<tr><td>${ad}</td><td class="sayi"><span class="${kenar > 0.004 ? 'tm-iyi' : ''}">${yuz1(a)}</span>${sa}</td><td class="sayi"><span class="${kenar < -0.004 ? 'tm-iyi' : ''}">${yuz1(b)}</span>${sb}</td><td class="sayi soluk">${yuz1(l)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  return `<div class="kart"><h3>Hücum – savunma eşleşmesi</h3>${eslesme(ev, dep, adE, adD)}${eslesme(dep, ev, adD, adE)}
    <p class="ipucu">Yeşil: o kalemde üstün taraf · küçük sayı: ligdeki sırası</p></div>`;
}

function ileriKarti(M, ev, dep, adE, adD) {
  const a = ileriOrt(M, ev), b = ileriOrt(M, dep);
  if (!a.n || !b.n) return '';
  const satir = (ad, x, y, f) => {
    const nx = x[0] - x[1], ny = y[0] - y[1];
    return `<div class="ileri-satir"><b class="${nx > ny ? 'iyi' : ''}">${f(x[0])} <small class="soluk">${f(x[1])}</small></b><span>${ad}</span><b class="${ny > nx ? 'iyi' : ''}">${f(y[0])} <small class="soluk">${f(y[1])}</small></b></div>`;
  };
  return `<div class="kart ileri-kart"><h3>Gelişmiş istatistikler</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>
    ${ILERI.map(([k, ad]) => satir(ad, a[k], b[k], sayi)).join('')}${satir('Önde geçen süre', a.lider, b.lider, yuzde)}
    <p class="ipucu" style="text-align:center">Maç başı · büyük: kendisi, küçük: rakibi</p></div>`;
}

function ceyrekKarti(M, ev, dep, adE, adD) {
  const a = ceyrekler(M, ev), b = ceyrekler(M, dep);
  const AD = ['1. çeyrek', '2. çeyrek', '3. çeyrek', '4. çeyrek', '1. yarı', '2. yarı'];
  return `<div class="kart ileri-kart"><h3>Çeyrek çeyrek</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>
    ${AD.map((ad, i) => kiyas(ad, a[i], b[i], isaret)).join('')}<p class="ipucu" style="text-align:center">Maç başı ortalama fark</p></div>`;
}

function formKarti(lig, M, ev, dep, ctx) {
  const kolon = id => {
    const s = M.ta[id].slice(-5).reverse();
    const satirlar = s.map(g => {
      const evde = g.ev === id, biz = evde ? g.E.p : g.D.p, onlar = evde ? g.D.p : g.E.p, perf = M.duz(g, id) - M.r.r[id];
      return `<tr class="tikla" onclick="location.hash='#/mac/${lig}/${g.id}'"><td class="sira">${g.hafta}.</td><td>${evde ? '' : '@ '}${esc(ctx.kisa(evde ? g.dep : g.ev))}</td>
        <td class="sayi"><span class="${biz > onlar ? 'yesil-yazi' : 'kirmizi-yazi'}">${biz > onlar ? 'G' : 'M'}</span> ${biz}-${onlar}</td><td class="sayi"><span class="${perf > 0 ? 'tm-iyi' : 'tm-kotu'}">${isaret(perf)}</span></td></tr>`;
    }).join('');
    return `<div><h3><a href="#/takim/${lig}/${id}">${esc(ctx.kisa(id))}</a> <small class="soluk">form ${isaret(M.form(id))}</small></h3>
      <div class="tablo-kap"><table class="tm"><tbody>${satirlar || '<tr><td class="bos">—</td></tr>'}</tbody></table></div></div>`;
  };
  return `<div class="kart"><h3>Son 5 maç</h3><div class="iki-sutun">${kolon(ev)}${kolon(dep)}</div>
    <p class="ipucu">Sağdaki sayı: rakip, saha ve şans düşülünce kendi seviyesinin ne kadar üstünde/altında oynadığı</p></div>`;
}

function oyuncuKarti(lig, M, id, kd, m, ctx) {
  const { liste, macSayisi } = oyuncuListesi(M, id);
  const kadroAdi = Object.fromEntries((ctx.takimlar.takimlar.find(t => t.id === id)?.kadro ?? []).map(o => [String(o.id), o.ad]));
  for (const x of liste) x.ad = kadroAdi[String(x.id)] ?? baslik(x.ad);
  const sezonVp = x => x.vp / x.mac, son3 = x => (x.son.length ? ort(x.son) : null);
  const bitti = m.durum === 'bitti', k = `${ctx.lig}:${m.id}`;
  const ayrildi = x => !bitti && !ctx.kadroda(String(x.id), id);
  const goster = liste.filter(x => x.son5 || kd.son.has(String(x.id))).sort((a, b) => b.sn / b.mac - a.sn / a.mac).slice(0, 10);
  const yeni = macSayisi >= 6 ? liste.filter(x => x.mac <= 3 && x.son.length === x.mac) : [];
  const gelen = [...new Set([...kd.oto, ...kd.son])].filter(p => M.oyuncu[p] && !liste.some(x => String(x.id) === p)).map(p => ({ id: p, ad: M.oyuncu[p].ad }));
  // ✓ oynar / ✗ oynamaz: yönetici dokununca tahmin buna göre değişir (biten maçta yalnız gösterilir)
  const durum = x => {
    const pid = String(x.id), var_ = kd.son.has(pid), oto = kd.oto.has(pid);
    if (!x.gelen && ayrildi(x)) return '<span class="tm-durum ayrildi" title="Lisansı düştü / takımdan ayrıldı">ayrıldı</span>';
    if (bitti) return `<span class="tm-durum ${var_ ? 'var' : 'yok'}">${var_ ? '✓' : '✗'}</span>`;
    return `<button class="tm-durum ${var_ ? 'var' : 'yok'}${var_ !== oto ? ' elle' : ''}" data-is="tm-kadro" data-id="${k}|${pid}|${oto ? 'cikar' : 'ekle'}"
      title="${var_ ? 'Oynayacak (dokun: oynamayacak)' : 'Oynamayacak (dokun: oynayacak)'}">${var_ ? '✓' : '✗'}</button>`;
  };
  const satir = x => {
    const s3 = son3(x), fark = s3 === null ? 0 : s3 - sezonVp(x), yok = !kd.son.has(String(x.id));
    return `<tr class="${yok ? 'tm-yok' : ''}"><td>${durum(x)} <a href="#/oyuncu/${lig}/${x.id}" class="oyuncu-link">${esc(x.ad)}</a>${x.sonMacta ? '' : ' <small class="kirmizi-yazi" title="Son maçta oynamadı">●</small>'}</td>
      <td class="sayi">${sayi(x.dk)}</td><td class="sayi">${sayi(x.sayi / x.mac)}</td><td class="sayi">${sayi(x.rib / x.mac)}</td><td class="sayi">${sayi(x.ast / x.mac)}</td>
      <td class="sayi"><b>${sayi(sezonVp(x))}</b></td><td class="sayi">${x.ts === null ? '–' : yuzde(x.ts)}</td><td class="sayi">${x.kul === null ? '–' : `%${Math.round(x.kul)}`}</td>
      <td class="sayi">${isaret(x.pm / x.mac)}</td><td class="sayi">${s3 === null ? '–' : `${sayi(s3)} <small class="${fark > 2 ? 'tm-iyi' : fark < -2 ? 'tm-kotu' : 'soluk'}">${fark > 2 ? '▲' : fark < -2 ? '▼' : '•'}</small>`}</td></tr>`;
  };
  const etki = kd.ham + kd.elle;
  const notlar = [yeni.length ? `Yeni: ${yeni.map(x => `<b>${esc(x.ad)}</b>`).join(', ')}` : '',
    gelen.length ? `Ligde takım değiştirip geldi: ${gelen.map(g => `${durum({ id: g.id, gelen: true })} <b>${esc(baslik(g.ad))}</b>`).join(', ')}` : ''].filter(Boolean);
  const elleVar = !bitti && ([...kd.son].some(p => !kd.oto.has(p)) || [...kd.oto].some(p => !kd.son.has(p)));
  return `<div class="kart"><h3><a href="#/takim/${lig}/${id}">${esc(ctx.ad(id))}</a>
    <small class="soluk" title="Beklenen kadronun sezon ortalamasına göre maç başı VP farkı"> kadro <span class="${etki > 0.5 ? 'tm-iyi' : etki < -0.5 ? 'tm-kotu' : ''}">${isaret(etki)}</span></small></h3>
    <div class="tablo-kap"><table class="tm"><thead><tr><th>Oyuncu</th>
    <th class="sayi">Dk</th><th class="sayi">Sayı</th><th class="sayi">Rib</th><th class="sayi">Ast</th><th class="sayi">VP</th><th class="sayi" title="Gerçek şut yüzdesi">TS</th>
    <th class="sayi" title="Sahadayken hücumları bitirme payı">Kul.</th><th class="sayi">+/-</th><th class="sayi" title="Son 3 maç VP ortalaması">Son 3</th></tr></thead>
    <tbody>${goster.map(satir).join('')}</tbody></table></div>${notlar.map(n => `<p class="kucuk" style="margin:8px 0 0">${n}</p>`).join('')}
    ${bitti ? '' : `<p class="ipucu">✓/✗: maçta oynar mı · dokununca tahmin değişir${elleVar ? ` · <button class="tm-sifirla" data-is="tm-kadro" data-id="${k}||sifirla">sıfırla</button>` : ''}</p>`}</div>`;
}

function aralarinda(lig, M, m, ctx) {
  const s = M.oy.filter(g => (g.ev === m.ev && g.dep === m.dep) || (g.ev === m.dep && g.dep === m.ev));
  if (!s.length) return '';
  return `<div class="kart"><h3>Bu sezonki karşılaşmaları</h3><div class="tablo-kap"><table class="tm"><tbody>${s.map(g => `<tr class="tikla" onclick="location.hash='#/mac/${lig}/${g.id}'">
    <td class="sira">${g.hafta}.</td><td>${esc(ctx.kisa(g.ev))} – ${esc(ctx.kisa(g.dep))}</td><td class="sayi"><b>${g.E.p}–${g.D.p}</b></td></tr>`).join('')}</tbody></table></div></div>`;
}
