// Pota Altı App: TBL ve BSL için canlı skor, kutu skor, puan tablosu, istatistik liderleri, takım ve oyuncu sayfaları.
// Canlı veriler (maç listeleri, kutu skorlar) TBL Fantezi Ligi sitesinin yayınladığı dosyalardan okunur; puan tablosu,
// liderler ve sezon istatistikleri veri/uret.py'nin ürettiği site/data dosyalarındandır.

import {
  KAYNAK, kaynakSec, esc, sayi, isaretli, aramaNorm, baslik, gunBasligi, gunSaat, saatYazisi, tarihSaat, sureSn, getir, canliYazisi, devsirmeMi,
} from './ortak.js';
import * as Yayin from './yayin.js';
import * as Oynatici from './oynatici.js';
import * as SY from './seyirci.js';
import * as OD from './odul.js';
import * as ME from './mac-ek.js';
import * as AG from './avrupa-gorsel.js';
import * as RG from './rekor-gorsel.js';
import * as LG from './lider-gorsel.js';
import * as GP from './gece-program.js';
import * as GT from './gece-tablo.js';
import * as GD from './gece-deger.js';
import * as TM from './tahmin.js';

const YEREL = ['localhost', '127.0.0.1'].includes(location.hostname);
// Sıra önemli: BSL üst lig olduğu için her yerde (menü, fikstür, seçiciler) önce gelir ve varsayılan ligdir
const LIGLER = { bsl: { kisa: 'BSL', ad: 'Basketbol Süper Ligi' }, tbl: { kisa: 'TBL', ad: 'Türkiye Basketbol Ligi' } };

const S = {
  meta: null, index: null, hata: null,
  tablo: {}, liderler: {}, rehber: {}, takimRenk: {}, takimIst: {}, ileriIst: {}, oyuncuIleri: {}, dizilis: {}, sutBolge: {}, mevki: {}, oyuncular: {}, takimlar: {}, oyuncu: {}, artieksi: {}, kariyer: {}, seyirci: {}, tahminKayit: {}, odul: {}, avrupa: {}, tb2l: {}, durum: {}, rekorlar: {}, rekorlar50: {}, rekorlaryerli: {}, istatistik: {}, // lig -> veri (oyuncu: lig -> id -> detay)
  maclar: {}, // `${lig}-${hafta}` -> maç listesi
  kutular: {}, // maç id -> kutu skor (null: yok)
  farklar: {}, // maç id -> skor farkı grafiği verisi (biten maçlar, null: yok)
  ui: { ara: '', oyuncuSirala: 'vp', seyirciSirala: { k: 'ort', yon: 1 }, seyirciHaftaSirala: { k: 'seyirci', yon: 1 }, tabloSirala: null, kadroSirala: null, liderKategori: {}, liderYerli: {}, liderTur: 'oyuncu', rekorTur: 'oyuncu', anaLig: anaLigOku(), istDonem: 'hafta' },
};
// Telefon ve bilgisayar ayrı düzen: telefonda ana sayfa tek lig gösterir (BSL | TBL seçici), bilgisayarda yan menü ve iki sütun
const TELEFON = matchMedia('(max-width: 759px)');
function anaLigOku() {
  try { const l = localStorage.getItem('anaLig'); return ['tbl', 'avrupa'].includes(l) ? l : 'bsl'; } catch { return 'bsl'; }
}
const yukleniyor = new Set();

// ---------- Yardımcılar ----------
const $ = s => document.querySelector(s);
const yuzde = ([b, d]) => (d ? `%${Math.round((b / d) * 100)}` : '–');
const kazananSinifi = (m, taraf) => {
  if (m.durum !== 'bitti') return '';
  const ev = Number(m.evSkor);
  const dep = Number(m.depSkor);
  return (taraf === 'ev' ? ev > dep : dep > ev) ? 'kazanan' : '';
};
// Takım adı -> kimlik (veri/uret.py'deki anahtar() ile aynı)
const takimAnahtari = ad => String(ad).replace(/İ/g, 'I').replace(/ı/g, 'i').toLowerCase().normalize('NFKD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const takimAdi = (lig, id) => baslik(S.tablo[lig]?.find(t => t.id === id)?.ad ?? id);
// Liderler ve rekorlar listelerinde kısa ad (kullanıcı 2026-11-27): Konya BŞB, Keçiören Bld. Bağlum, Bursaspor
const kisaAd = ad => String(ad ?? '').replace(/Büyükşehir Belediye(si)?( Spor)?/u, 'BŞB').replace(/Belediyesi/u, 'Bld.')
  .replace(/ (Basketbol|Basket)$/u, '').trim().replace(/^Cedi Osman$/u, 'CO Basket');
const takimKisa = (lig, id) => kisaAd(takimAdi(lig, id));
// Telefonda (mobil.css) kısa ad + küçük logo; maç satırı iki satırlı
const MOBIL = matchMedia('(max-width: 759px)');
const tLogo = (lig, t) => `<img class="tl" src="data/${lig}/logo-k/${takimAnahtari(t)}.webp" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">`;
const mAd = ad => (MOBIL.matches ? kisaAd(baslik(ad)) : baslik(ad));
// Avrupa maçlarında logo: temsilcimizde BSL'nin küçük logosu (yoksa kupanınki), rakipte kupanınki
// Avrupa logosu: Türk takımı BSL'deki logosuyla, ötekiler kupanın logosunun küçüğüyle (avrupa/logo-k, veri/foto_kucult.mjs); yoksa asıl
const avLogo = (d, id) => {
  const t = d?.takimlar?.[id], kupa = t?.logo ? `data/avrupa/${t.logo}` : '';
  const kucuk = kupa && kupa.replace('/logo/', '/logo-k/').replace(/\.\w+$/, '.webp');
  const src = t?.turk ? `data/bsl/logo-k/${takimAnahtari(t.ad)}.webp` : kucuk;
  const gizle = "this.style.visibility='hidden'";
  return src ? `<img class="tl" src="${src}" alt="" loading="lazy" decoding="async" onerror="${kupa ? `this.onerror=function(){${gizle}};this.src='${kupa}'` : gizle}">` : '<span class="tl"></span>';
};
const takimLinki = (lig, ad) => `<a href="#/takim/${lig}/${takimAnahtari(ad)}">${esc(baslik(ad))}</a>`;


// Kaynakta saati belli olmayan ileri tarihli maçlar skorsuz "canli" gelebiliyor: oynanmadı sayılır
const durumDuzelt = m => (m.durum === 'canli' && m.evSkor == null && new Date(m.tarih).getTime() > Date.now() + 6 * 3600000 ? { ...m, durum: 'oynanmadi' } : m);
const listeDuzelt = v => (v?.maclar ? { ...v, maclar: v.maclar.map(durumDuzelt) } : v);

// Bir kez yüklenen veri: hedef[anahtar] doldurulur, bitince sayfa yeniden çizilir
function yukle(hedef, anahtar, url, { bosDeger = null, donustur = v => v } = {}) {
  const k = `${url}`;
  if (hedef[anahtar] !== undefined || yukleniyor.has(k)) return;
  yukleniyor.add(k);
  getir(url).then(v => { hedef[anahtar] = donustur(v); }).catch(() => { hedef[anahtar] = bosDeger; })
    .finally(() => { yukleniyor.delete(k); ciz(); });
}
const takimIstatistigi = (lig, id) => { yukle(S.takimIst, lig, `data/${lig}/takim-istatistik.json`, { bosDeger: {} }); return S.takimIst[lig]?.[id]; };
// Biten maçların gelişmiş takım istatistikleri (FIBA, veri/uret.py); canlı maçta kutu skorun içinde gelir (takım.ileri)
const ileriIstatistigi = (lig, id) => { yukle(S.ileriIst, lig, `data/${lig}/ileri-istatistik.json`, { bosDeger: {} }); return S.ileriIst[lig]?.[id]; };
const ligVerisi = (lig, ad) => { yukle(S[ad], lig, `data/${lig}/${ad}.json`); return S[ad][lig]; };
const macListesi = (lig, h) => { yukle(S.maclar, `${lig}-${h}`, `${KAYNAK}/maclar/${lig}-${h}.json`, { donustur: listeDuzelt }); return S.maclar[`${lig}-${h}`]?.maclar; };

// Ligin gösterilecek haftası: güncel hafta bittiyse sıradaki haftanın ilk maçına 2 gün kala sıradaki hafta, yoksa güncel hafta
function varsayilanHafta(lig) {
  const b = S.index?.maclar?.[lig];
  if (!b) return S.meta?.ligler?.[lig]?.guncel ?? 1;
  if (!b.siradaki || !b.guncelBitti) return b.guncel;
  const ilk = (S.index.macSaatleri ?? []).filter(m => m.lig === lig && !m.bitti).map(m => new Date(m.tarih).getTime()).sort((x, y) => x - y)[0];
  const gecis = ilk ? ilk - 2 * 86400000 : new Date(b.siradaki.gosterim).getTime();
  return Date.now() >= gecis ? b.siradaki.hafta : b.guncel;
}

// ---------- Menü ----------
const MENU = [['', 'Ana Sayfa', '🏠'], ['maclar', 'Maçlar', '📅'], ['lig/bsl', 'BSL', '🏆'], ['lig/tbl', 'TBL', '🏀'], ['fantezi', 'Fantezi', '⭐'], ['yayin', 'Yayın', '▶️']];
function rota() {
  return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}
function aktifMenu() {
  const [s, lig] = rota();
  if (!s) return '';
  if (s === 'maclar' || s === 'mac') return 'maclar';
  if (s === 'izle') return 'yayin';
  if (['lig', 'takim', 'oyuncu'].includes(s)) return `lig/${lig}`;
  return s;
}
// Avrupa 2026-11-12'den beri herkese açık (önce yalnızca yöneticiye görünen ön çalışmaydı)
// TB2L (kullanıcı 2026-12-30): TBL ile Avrupa arasında; maç verisi geldiyse (meta.tb2l, veri/tb2l.py) görünür
const menuListesi = () => [...MENU.slice(0, 4), ...(S.meta?.tb2l ? [['tb2l', 'TB2L', '🏅']] : []), ['avrupa', 'Avrupa', '🌍'], ...MENU.slice(4)];
function menuCiz() {
  const aktif = aktifMenu();
  const bag = ([y, ad, ikon]) => `<a href="${y === 'fantezi' ? fanteziAdresi() : `#/${y}`}" class="${y === aktif ? 'aktif' : ''}"><span class="ikon">${ikon}</span><span>${ad}</span></a>`;
  $('#menu').innerHTML = [...menuListesi(), ...(yoneticiMi() ? [['durum', 'Durum', '🛠️'], ['istatistik', 'İstatistik', '📊'], ['tahmin', 'Maç tahmini', '🔮'], ['dogum', 'Doğum günleri', '🎂'], ['uyeler', 'Üyeler', '🔑'], ['takip', 'Üye takibi', '📈']] : [])].map(bag).join('');
  // Telefonun alt menüsü 5 düğme (kullanıcı 2026-12-04): Avrupa ve Yayın ana sayfadan ve yan menüden açılır
  $('#alt-menu').innerHTML = MENU.filter(([y]) => y !== 'yayin').map(bag).join('');
}
// Fantezi düğmesi her zaman lig seçimine (BSL / TBL) gider (kullanıcı 2026-12-05)
function fanteziAdresi() {
  return '#/fantezi';
}

// ---------- Çizim ----------
function ciz() {
  menuCiz();
  const odak = document.activeElement?.id;
  const secim = odak && document.activeElement.selectionStart;
  // Yana kaydırılan tablolar ve seçenek şeritleri yeniden çizimde başa dönmesin (aynı sayfada, aynı sırada olanlar)
  const kaydir = [...document.querySelectorAll('#icerik .tablo-kap, #icerik .secenekler')].map(e => e.scrollLeft);
  const sayfa = location.hash;
  $('#icerik').innerHTML = gorunum();
  secenekOklari(sayfa);
  if (sayfa === ciz.sonSayfa) {
    document.querySelectorAll('#icerik .tablo-kap, #icerik .secenekler').forEach((e, i) => { if (kaydir[i]) e.scrollLeft = kaydir[i]; });
  }
  ciz.sonSayfa = sayfa;
  // Sekme başlığı: sayfanın başlığı (yoksa menüdeki bölüm adı) · Pota Altı
  const h1 = $('#icerik h1')?.textContent.trim().replace(/^★\s*/, '');
  const bolum = rota()[0] && (menuListesi().find(([y]) => y === aktifMenu())?.[1]);
  const ad = rota()[0] ? (h1 || bolum) : '';
  if (document.title !== (ad ? `${ad} · Pota Altı` : 'Pota Altı')) document.title = ad ? `${ad} · Pota Altı` : 'Pota Altı';
  if (odak && document.getElementById(odak)) {
    const el = document.getElementById(odak);
    el.focus();
    try { el.setSelectionRange(secim, secim); } catch { /* arama dışı */ }
  }
}

// Yana taşan seçenek şeritlerine ‹ › (kullanıcı 2026-12-13: bilgisayarda hafta şeridi kaydırılamıyordu; dokunmatikte gizli).
// Yeni sayfada seçili seçenek ortaya kaydırılır
function secenekOklari(sayfa) {
  if (secenekOklari.sayfa !== sayfa) { secenekOklari.sayfa = sayfa; secenekOklari.ortalanan = new Set(); }
  [...document.querySelectorAll('#icerik .secenekler')].forEach((s, i) => {
    // Şerit sayfada ilk kez görününce (veri sonradan gelse de) seçili seçenek ortaya
    const ortala = () => {
      const a = !secenekOklari.ortalanan.has(i) && s.querySelector('.aktif');
      if (a) { secenekOklari.ortalanan.add(i); const r = s.getBoundingClientRect(), ar = a.getBoundingClientRect(); s.scrollLeft += ar.left + ar.width / 2 - (r.left + r.width / 2); }
    };
    if (s.scrollWidth <= s.clientWidth + 4) { ortala(); return; }
    const kap = document.createElement('div');
    kap.className = 'secenek-kap';
    s.before(kap);
    const ok = (yon, isaret) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'secenek-ok'; b.textContent = isaret; b.setAttribute('aria-label', yon < 0 ? 'Sola kaydır' : 'Sağa kaydır');
      b.onclick = () => s.scrollBy({ left: yon * s.clientWidth * 0.7, behavior: 'smooth' });
      return b;
    };
    const sol = ok(-1, '‹'), sag = ok(1, '›');
    kap.append(sol, s, sag);
    const guncelle = () => { sol.disabled = s.scrollLeft <= 2; sag.disabled = s.scrollLeft + s.clientWidth >= s.scrollWidth - 2; };
    s.addEventListener('scroll', guncelle, { passive: true });
    ortala(); // taşındıktan sonra (taşımak kaydırmayı sıfırlar)
    guncelle();
  });
}

// TBF verisiyle çizilen sayfaların altında kaynak (kullanıcı 2026-12-14: "veriler TBF'den alınmıştır gibi yazı")
const TBF_SAYFA = new Set(['takim', 'oyuncu', 'mac', 'maclar']); // lig sayfası ve ana sayfada altBilgi() yazıyor
function gorunum() {
  const html = gorunumIc();
  const [s, a] = rota();
  const tbf = S.meta && TBF_SAYFA.has(s) && (s !== 'maclar' || LIGLER[a]);
  return tbf ? `${html}<p class="kaynak-not">Veriler TBF'den alınmıştır.</p>` : html;
}
function gorunumIc() {
  if (S.hata) return `<div class="kart"><p class="bos">${esc(S.hata)}</p></div>`;
  if (!S.meta) return '<p class="bos">Yükleniyor…</p>';
  const [s, a, b] = rota();
  if (s !== 'istatistik') S.ui.istAnim = null; // istatistik sayfasına dönünce çubuklar yine büyüyerek gelsin
  const lig = LIGLER[a] ? a : 'bsl';
  switch (s) {
    case undefined: return gorunumAna();
    case 'maclar': return `<div class="dar">${gorunumMaclar(LIGLER[a] || a === 'avrupa' || a === 'bugun' ? a : null, b ?? null)}</div>`;
    case 'mac': return `<div class="dar">${gorunumMac(lig, Number(b))}</div>`;
    case 'lig': return gorunumLig(lig, b ?? 'tablo', rota()[3]);
    case 'takim': return `<div class="dar">${gorunumTakim(lig, b)}</div>`;
    case 'oyuncu': return `<div class="dar">${rota()[3] ? gorunumKariyerSezon(lig, b, rota()[3]) : gorunumOyuncu(lig, b)}</div>`;
    case 'yayin': return `<div class="dar">${Yayin.gorunum(a)}</div>`;
    case 'izle': return `<div class="dar">${gorunumIzle(a)}</div>`;
    case 'durum': return `<div class="dar">${gorunumDurum()}</div>`;
    case 'istatistik': return `<div class="dar">${gorunumIstatistik()}</div>`;
    case 'uyeler': return `<div class="dar">${gorunumUyeler()}</div>`;
    case 'takip': return `<div class="dar">${gorunumTakipSecim()}</div>`;
    case 'dogum': return `<div class="dar">${gorunumDogum()}</div>`;
    case 'tahmin': return `<div class="dar">${gorunumTahmin(a, b)}</div>`;
    case 'avrupa': return `<div class="dar">${gorunumAvrupa(a, b, rota()[3])}</div>`;
    case 'tb2l': return `<div class="dar">${gorunumTb2l(a)}</div>`;
    case 'fantezi':
      if (a === 'tbl') { location.replace('tbl/'); return ''; } // eski adres: TBL Fantezi artık kendi sayfasında
      return `<div class="dar">${gorunumFantezi()}</div>`;
    default: return gorunumAna();
  }
}

// ---------- Maçlar ----------

// Canlı maçta hücumdaki takımın skoruna * (kullanıcı 2026-12-05: 45*-35); çeyrek arası, devre arası ve maç sonunda yok.
// Hücum telefonun canlı betiğinin (fetch_tbf.py fiba_hucum) son güncellemesinden gelir
const hucumIsareti = (m, taraf) => (m.durum === 'canli' && m.canliDurum?.hucum === taraf && m.canliDurum.saat && m.canliDurum.saat !== '00:00' ? '*' : '');
const skorYazisi = (m, ayrac = ' - ') => `${m.evSkor ?? 0}${hucumIsareti(m, 'ev')}${ayrac}${m.depSkor ?? 0}${hucumIsareti(m, 'dep')}`;

function macSatiri(lig, m, etiket = false) {
  const et = etiket ? `<span class="lig-etiket">${LIGLER[lig].kisa}</span> ` : '';
  if (MOBIL.matches) {
    const sk = t => (m.durum === 'oynanmadi' ? '' : `<b class="sk">${(t === 'ev' ? m.evSkor : m.depSkor) ?? 0}${hucumIsareti(m, t)}</b>`);
    const kay = t => (m.durum === 'bitti' && !kazananSinifi(m, t) ? 'kaybeden' : '');
    const satir = t => `<span class="m2-t ${kazananSinifi(m, t)} ${kay(t)}">${tLogo(lig, m[t])}<span class="ad">${esc(kisaAd(baslik(m[t])))}</span>${sk(t)}</span>`;
    const durum = m.durum === 'oynanmadi' ? `<b>${saatYazisi(m.tarih)}</b>${m.yayin ? `<small>${esc(m.yayin)}</small>` : ''}`
      : m.durum === 'canli' ? `<span class="canli-yazi">${canliYazisi(m)}</span>` : '<small>MS</small>';
    return `<a class="mac m2" href="#/mac/${lig}/${m.id}"><span class="m2-takimlar">${satir('ev')}${satir('dep')}</span><span class="m2-d">${et}${durum}</span></a>`;
  }
  const orta = m.durum === 'oynanmadi'
    ? `<strong>${saatYazisi(m.tarih)}</strong>${m.yayin || et ? `<small>${et}${esc(m.yayin ?? '')}</small>` : ''}`
    : `<strong>${skorYazisi(m)}</strong><small>${et}${m.durum === 'canli' ? `<span class="canli-yazi">${canliYazisi(m)}</span>` : 'MS'}</small>`;
  const kay = t => (m.durum === 'bitti' && !kazananSinifi(m, t) ? 'kaybeden' : '');
  return `<a class="mac sb" href="#/mac/${lig}/${m.id}">
    <span class="sb-t ${kazananSinifi(m, 'ev')} ${kay('ev')}"><span class="ad">${esc(kisaAd(baslik(m.ev)))}</span>${tLogo(lig, m.ev)}</span><span class="skor">${orta}</span>
    <span class="sb-t dep ${kazananSinifi(m, 'dep')} ${kay('dep')}">${tLogo(lig, m.dep)}<span class="ad">${esc(kisaAd(baslik(m.dep)))}</span></span></a>`;
}

function gunlereGore(lig, maclar) {
  const gunler = new Map();
  for (const m of [...maclar].sort((x, y) => x.tarih.localeCompare(y.tarih))) {
    const g = m.tarih.slice(0, 10);
    gunler.set(g, [...(gunler.get(g) ?? []), m]);
  }
  return [...gunler.values()].map(g => `<section class="kart mac-gun"><h3>${gunBasligi(g[0].tarih)}</h3>${g.map(m => macSatiri(lig, m)).join('')}</section>`).join('');
}

function haftaDurumu(maclar) {
  const bitti = maclar.filter(m => m.durum === 'bitti').length;
  if (!maclar.length) return 'Fikstür belli değil';
  if (bitti === maclar.length) return 'Tamamlandı';
  return `${bitti}/${maclar.length} maç bitti${maclar.some(m => m.durum === 'canli') ? ' · canlı maç var' : ''}`;
}

// Bugün sekmesi (kullanıcı 2026-12-05): BSL, TBL ve Avrupa'daki temsilcilerimizin günün bütün maçları tek listede, saat sırasıyla.
// Maç günü Maçlar sayfası bununla açılır; bugün maç yoksa sıradaki maç günü gösterilir
const bugunIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const bugunMacVar = () => (S.index?.macSaatleri ?? []).some(m => m.tarih.slice(0, 10) === bugunIso());
function gorunumMaclar(istenenLig, istenenHafta) {
  const lig = istenenLig ?? (bugunMacVar() ? 'bugun' : S.ui.sonLig || 'bsl');
  S.ui.sonLig = lig;
  const ligSec = `<div class="secenekler">${[['bugun', 'Bugün'], ...Object.entries(LIGLER).map(([l, b]) => [l, b.kisa]), ...(S.meta?.tb2l ? [['tb2l', 'TB2L']] : []), ['avrupa', 'Avrupa']]
    .map(([l, ad]) => `<a class="secenek ${l === lig ? 'aktif' : ''}" href="#/${l === 'tb2l' ? l : `maclar/${l}`}">${ad}</a>`).join('')}</div>`;
  const icerik = lig === 'bugun' ? gununMaclari() : lig === 'avrupa' ? avrupaFiksturu(istenenHafta) : haftaFiksturu(lig, Number(istenenHafta) || null, `#/maclar/${lig}`);
  return `${ligSec}${icerik}`;
}
function gununMaclari() {
  const bugun = bugunIso();
  const saatler = S.index?.macSaatleri ?? [];
  // Gösterilecek gün: bugün maç varsa bugün, yoksa sıradaki maç günü (BSL / TBL)
  const gun = saatler.some(m => m.tarih.slice(0, 10) === bugun) ? bugun
    : saatler.map(m => m.tarih.slice(0, 10)).filter(g => g > bugun).sort()[0] ?? bugun;
  const liste = [];
  let yukleniyor = false;
  for (const lig of Object.keys(LIGLER)) {
    const b = S.index?.maclar?.[lig];
    const haftalar = [...new Set([b?.guncel, b?.siradaki?.hafta, varsayilanHafta(lig)].filter(Boolean))];
    for (const h of haftalar) {
      const ml = macListesi(lig, h);
      if (!ml) { yukleniyor = true; continue; }
      for (const m of ml) if (m.tarih.slice(0, 10) === gun && !liste.some(x => x.m.id === m.id)) liste.push({ tarih: m.tarih, html: () => macSatiri(lig, m, true), m });
    }
  }
  // Avrupa: yüklüyse o günün maçları
  const idx = av('index');
  for (const k of idx?.kupalar ?? []) {
    const d = av(k.kod);
    for (const m of d?.maclar ?? []) if (m.tarih?.slice(0, 10) === gun) liste.push({ tarih: m.tarih, html: () => avMacSatiri(k.kod, d, m, k.kisa), m });
  }
  liste.sort((x, y) => x.tarih.localeCompare(y.tarih));
  const canli = liste.filter(x => x.m.durum === 'canli').length, bitti = liste.filter(x => x.m.durum === 'bitti').length;
  const ozet = liste.length ? `${liste.length} maç · ${bitti} bitti${canli ? ` · ${canli} canlı` : ''}` : '';
  return `<div class="hafta-secici"><span style="visibility:hidden"></span><div class="baslik"><strong>${gun === bugun ? 'Bugün' : 'Sıradaki maç günü'} · ${esc(gunBasligi(`${gun}T12:00:00`))}</strong><small>${ozet || (yukleniyor ? 'Yükleniyor…' : 'Maç yok')}</small></div><span style="visibility:hidden"></span></div>
    ${liste.length ? `<section class="kart mac-gun">${liste.map(x => x.html()).join('')}</section>` : yukleniyor ? '<p class="bos">Yükleniyor…</p>' : '<p class="bos">Bu gün maç yok.</p>'}`;
}
// Ligin hafta hafta fikstürü (Maçlar sayfası ve lig sayfasındaki Fikstür sekmesi): taban, okların gittiği adres
function haftaFiksturu(lig, istenenHafta, taban) {
  const haftalar = S.index?.maclar?.[lig]?.haftalar ?? S.meta.ligler[lig].haftalar;
  const n = haftalar.includes(istenenHafta) ? istenenHafta : varsayilanHafta(lig);
  const i = haftalar.indexOf(n);
  const ok = (h, isaret) => (h === undefined ? `<span>${isaret}</span>` : `<a href="${taban}/${h}" aria-label="${h}. hafta">${isaret}</a>`);
  const maclar = macListesi(lig, n);
  return `<div class="hafta-secici">${ok(haftalar[i - 1], '‹')}
      <div class="baslik"><strong>${LIGLER[lig].kisa} ${n}. Hafta</strong><small>${maclar ? haftaDurumu(maclar) : 'Yükleniyor…'}</small></div>${ok(haftalar[i + 1], '›')}</div>
    ${yoneticiMi() && maclar?.length ? programDugmeleri(lig, n, maclar) : ''}
    ${!maclar ? '<p class="bos">Yükleniyor…</p>' : maclar.length ? gunlereGore(lig, maclar) : '<p class="bos">Bu haftanın maçları henüz belli değil.</p>'}
    ${maclar?.length ? bayYazisi(lig, maclar) : ''}
    <p class="soluk kucuk">Maça dokununca kutu skor açılır (oynanmamış maçta maç önü). Maç saatlerinde skorlar yarım dakikada bir yenilenir.</p>`;
}
// Avrupa fikstürü: haftalar Pazartesi–Pazar; dört kupada temsilcilerimizin maçları gün gün
function avrupaFiksturu(istenen) {
  const idx = av('index');
  if (!idx || idx.kupalar.some(k => av(k.kod) === undefined)) return '<p class="bos">Yükleniyor…</p>';
  const gun = d => d.toISOString().slice(0, 10);
  const pazartesi = iso => { const g = new Date(`${iso}T12:00:00Z`); return gun(new Date(g.getTime() - ((g.getUTCDay() + 6) % 7) * 864e5)); };
  const bas = /^\d{4}-\d\d-\d\d$/.test(String(istenen ?? '')) ? pazartesi(istenen) : pazartesi(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }));
  const kaydir = n => gun(new Date(Date.parse(`${bas}T12:00:00Z`) + n * 7 * 864e5));
  const son = gun(new Date(Date.parse(`${bas}T12:00:00Z`) + 6 * 864e5));
  const hepsi = idx.kupalar.flatMap(k => (S.avrupa[k.kod]?.maclar ?? []).filter(m => m.tarih).map(m => ({ k, d: S.avrupa[k.kod], m })));
  const hafta = hepsi.filter(x => x.m.tarih.slice(0, 10) >= bas && x.m.tarih.slice(0, 10) <= son).sort((a, b) => a.m.tarih.localeCompare(b.m.tarih));
  const ilk = hepsi.map(x => x.m.tarih.slice(0, 10)).sort()[0], sonGun = hepsi.map(x => x.m.tarih.slice(0, 10)).sort().at(-1);
  const ok = (n, isaret) => { const h = kaydir(n), sinir = n < 0 ? h >= pazartesi(ilk) : h <= sonGun; return sinir ? `<a href="#/maclar/avrupa/${h}">${isaret}</a>` : `<span>${isaret}</span>`; };
  const ay = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const gunler = new Map();
  for (const x of hafta) { const g = x.m.tarih.slice(0, 10); if (!gunler.has(g)) gunler.set(g, []); gunler.get(g).push(x); }
  const bloklar = [...gunler.entries()].map(([g, liste]) => `<section class="kart mac-gun"><h3>${esc(gunBasligi(`${g}T12:00:00`))}</h3>
    ${liste.map(({ k, d, m }) => avMacSatiri(k.kod, d, m, k.kisa)).join('')}</section>`).join('');
  return `<div class="hafta-secici">${ok(-1, '‹')}<div class="baslik"><strong>Avrupa · ${ay(bas)} – ${ay(son)}</strong><small>${hafta.length} maç</small></div>${ok(1, '›')}</div>
    ${bloklar || '<p class="bos">Bu hafta temsilcilerimizin maçı yok.</p>'}
    <p class="soluk kucuk">EuroLeague, EuroCup, Şampiyonlar Ligi ve FIBA Europe Cup'ta temsilcilerimizin maçları. Maça dokununca maç sayfası açılır (oynanmamış maçta maç önü).</p>`;
}

// Haftanın maçında olmayan takım(lar): ligin puan tablosundaki takımlardan
function bayYazisi(lig, maclar) {
  const tablo = ligVerisi(lig, 'tablo');
  if (!tablo) return '';
  const oynayan = new Set(maclar.flatMap(m => [m.ev, m.dep]));
  const bay = tablo.filter(s => !oynayan.has(s.ad)).map(s => esc(baslik(s.ad)));
  return bay.length ? `<p class="bay-yazisi">Bay: ${bay.join(', ')}</p>` : '';
}

// ---------- Maç sayfası (kutu skor) ----------
// Kutu skor, çeyrekler, grafik ve gelişmiş istatistikler ortak site/mac-ek.js'te (Fantezi Lig arayüzüyle aynı olsun diye)
// Fantezi ligine giriş yapılmışsa (bu tarayıcıda) benim takımımın oyuncuları: { ad, oyuncular: Set }
function takimim(lig) {
  try {
    const t = JSON.parse(localStorage.getItem(`potaAltiTakimim-${lig}`) ?? 'null');
    return t && { ad: t.ad, oyuncular: new Set(t.oyuncular.map(String)) };
  } catch { return null; }
}

function macBul(lig, id) {
  for (const [k, v] of Object.entries(S.maclar)) {
    if (!k.startsWith(`${lig}-`)) continue;
    const m = v?.maclar?.find(x => x.id === id);
    if (m) return m;
  }
  return null;
}

function gorunumMac(lig, id) {
  // Oynanmadığı bilinen maçın kutu skoru yoktur: istenmez (404 olmasın); maç başlayınca liste 'canli' olur ve istenir
  const oynanmadi = (macBul(lig, id) ?? S.takimlar[lig]?.maclar?.find(x => x.id === id))?.durum === 'oynanmadi' && S.kutular[id] === undefined;
  if (!oynanmadi) yukle(S.kutular, id, `${KAYNAK}/mac/${id}.json`);
  const kutu = oynanmadi ? null : S.kutular[id];
  // Sayfa doğrudan maçta açıldıysa (yenileme) haftanın listesi henüz yüklenmemiştir: kutu skordaki haftadan yüklenir;
  // canlı maçın çeyreği/kalan süresi ve dakikalık yenileme bu listeden gelir
  // Kutu skoru olmayan (oynanmamış) maçın haftası sezonun maç listesinden (takimlar.json) bulunur
  const t = kutu?.hafta ? null : ligVerisi(lig, 'takimlar');
  const haftaNo = kutu?.hafta ?? t?.maclar?.find(x => x.id === id)?.hafta;
  const liste = macBul(lig, id) ?? (haftaNo ? macListesi(lig, haftaNo)?.find(x => x.id === id) ?? null : null);
  if (!liste && (kutu === undefined || (!kutu && (!t || (haftaNo && !macListesi(lig, haftaNo)))))) return '<p class="bos">Yükleniyor…</p>';
  if (!liste && !kutu) return '<p class="bos">Maç bulunamadı.</p>';
  // Maç listesi (dakikada bir yenilenir) canlıyken kutu skordan daha güncel olabilir
  const m0 = liste ?? { id, hafta: kutu.hafta, tarih: kutu.tarih, durum: kutu.durum, ev: kutu.ev.ad, dep: kutu.dep.ad, evSkor: kutu.evSkor, depSkor: kutu.depSkor, salon: kutu.salon, yayin: kutu.yayin };
  // Canlıda liste ile kutu skor farklı anlarda yenilenir: üstteki skor ikisinden ilerde olanı (skor yalnız artar)
  const m = m0.durum === 'canli' && kutu ? { ...m0, evSkor: String(Math.max(Number(m0.evSkor) || 0, Number(kutu.ev?.skor) || 0)),
    depSkor: String(Math.max(Number(m0.depSkor) || 0, Number(kutu.dep?.skor) || 0)) } : m0;
  const hafta = m.hafta ?? kutu?.hafta;
  const durum = m.durum === 'canli' ? `<span class="canli-yazi">${canliYazisi(m)}</span>` : m.durum === 'bitti' ? 'Maç sonu' : saatYazisi(m.tarih);
  const bilgi = [gunSaat(m.tarih), m.salon, m.yayin].filter(Boolean).map(esc).join(' · ');
  const ust = `<a class="geri" href="#/maclar/${lig}/${hafta}">‹ ${LIGLER[lig].kisa} ${hafta}. hafta maçları</a>
    <div class="kart mac-baslik"><div class="mac-takimlar">
      <a class="${kazananSinifi(m, 'ev')}" href="#/takim/${lig}/${takimAnahtari(m.ev)}">${tLogo(lig, m.ev)}<span>${esc(mAd(m.ev))}</span></a>
      <div class="mac-skor"><strong>${m.durum === 'oynanmadi' ? '–' : skorYazisi(m)}</strong><small>${durum}</small></div>
      <a class="${kazananSinifi(m, 'dep')}" href="#/takim/${lig}/${takimAnahtari(m.dep)}">${tLogo(lig, m.dep)}<span>${esc(mAd(m.dep))}</span></a></div>
      <p class="soluk kucuk" style="margin:10px 0 0;text-align:center"><span class="lig-etiket">${LIGLER[lig].kisa}</span> ${hafta}. hafta · ${bilgi}</p></div>`;
  const yayin = macYayini(lig, m);
  if (!kutu && m.durum === 'oynanmadi') return `${ust}${yayin}${tahminBagi(lig, m)}${macOnu(lig, m)}`;
  if (!kutu) return `${ust}${yayin}${tahminBagi(lig, m)}<p class="bos">${kutu === null ? 'Kutu skor henüz gelmedi.' : 'Yükleniyor…'}</p>`;
  // Maç bitince (TBF kesinleştirmeden önceki "Maç sonu · kesinleşiyor" dahil) sahada işareti kalkar
  const canli = m.durum === 'canli' && !canliYazisi(m).startsWith('Maç sonu');
  // Takım satırı canlıda kutu skorun içinden, biten maçta TBF'nin takım istatistiğinden; grafik canlıda kutudan, biten maçta
  // ayrı dosyadan (FARK_ILK_HAFTA'dan itibaren). Gövde Fantezi Lig arayüzüyle ortak (mac-ek.js).
  if (!kutu.fark && ME.farkVarMi(lig, kutu.hafta ?? hafta)) yukle(S.farklar, id, `data/${lig}/fark/${id}.json`);
  const benim = takimim(lig);
  return `${ust}${tahminBagi(lig, m)}${ME.macGovdesi(kutu, {
    yayin: macYayinVerisi(lig, m),
    canli, canliSkor: m.durum === 'canli' ? { ev: m.evSkor, dep: m.depSkor, periyot: m.canliDurum?.periyot } : null,
    sirala: S.ui.kutuSirala, donem: S.ui.kutuDonem, takimIst: takimIstatistigi(lig, kutu.id), tempoOrt: ME.ligTempoOrtalamasi(ligVerisi(lig, 'takimlar')?.takimlar), takimlar: ligVerisi(lig, 'takimlar')?.takimlar,
    ileriDosya: kutu.ev.ileri ? null : ileriIstatistigi(lig, kutu.id), fark: S.farklar[id],
    takimBasligi: t => takimLinki(lig, t.ad),
    oyuncuAdi: o => (String(o.id).startsWith('fiba-') ? esc(o.ad) : `<a href="#/oyuncu/${lig}/${o.id}" class="oyuncu-link">${esc(o.ad)}</a>`),
    benimMi: pid => !!benim?.oyuncular.has(pid),
  })}`;
}

// Yönetici: maç sayfasından tahmine bağlantı. Canlı ve biten maçta da (maç öncesi kayıt varsa favori ve yüzdesiyle)
function tahminBagi(lig, m) {
  if (!yoneticiMi()) return '';
  if (m.durum === 'oynanmadi') return `<a class="kart tm-bag" href="#/tahmin/${lig}/${m.id}">🔮 Maç tahmini <small class="soluk">kazanma ihtimali, tempo, eşleşmeler</small></a>`;
  yukle(S.tahminKayit, lig, `data/${lig}/tahmin-kayit.json`, { bosDeger: {} });
  ligVerisi(lig, 'tablo'); // takım adları (takimKisa)
  const k = S.tahminKayit[lig]?.[String(m.id)], e = Number(m.evSkor), d = Number(m.depSkor);
  const ozet = k ? `${esc(takimKisa(lig, k.fav))} %${Math.round(100 * Math.max(k.p, 1 - k.p))}${m.durum === 'bitti' && e !== d
    ? ((k.fav === k.ev) === (e > d) ? ' <span class="yesil-yazi">✓</span>' : ' <span class="kirmizi-yazi">✗</span>') : ''}` : 'kazanma ihtimali, tempo, eşleşmeler';
  return `<a class="kart tm-bag" href="#/tahmin/${lig}/${m.id}">🔮 Maç öncesi tahmin <small class="soluk">${ozet}</small></a>`;
}

// ---------- Lig: puan tablosu, liderler, takımlar, oyuncular ----------
const SEKMELER = [['tablo', 'Puan Tablosu'], ['fikstur', 'Fikstür'], ['liderler', 'Liderler'], ['takimlar', 'Takımlar'], ['oyuncular', 'Oyuncular']];
// +/-, Seyirci ve Ödüller sekmeleri herkese açık (kullanıcı kararı 2026-11-08); yönetici sadece ödül üreticisi (?uret) için gerekir
const yoneticiMi = () => { try { return localStorage.getItem('potaAltiYonetici') === '1'; } catch { return false; } };

// Fantezi uygulaması o anahtarı yazar; yazılmamışsa (fantezi bu tarayıcıda yeni sürümle henüz açılmadı) Firebase'in
// bu tarayıcıda sakladığı Google oturumundan bakılır: uyeler/{uid} 'admin' ya da yönetici takımı ise anahtar yazılır.
// Oturumu olmayan ziyaretçide hiçbir istek yapılmaz; sonuç oturum boyunca bir kez aranır.
// Liderler sayfasındaki girişte BSL projesi ikinci uygulama adıyla ('pota-bsl') açılır; fantezi sayfaları [DEFAULT] kullanır
async function fanteziOturumu(apiKey) {
  if (indexedDB.databases && !(await indexedDB.databases()).some(d => d.name === 'firebaseLocalStorageDb')) return null;
  const db = await new Promise((ok, hata) => {
    const r = indexedDB.open('firebaseLocalStorageDb');
    r.onupgradeneeded = () => r.transaction.abort(); // yoksa boş veritabanı oluşturma
    r.onsuccess = () => ok(r.result);
    r.onerror = () => hata(r.error);
  });
  try {
    const kayit = await new Promise((ok, hata) => {
      const depo = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage');
      const oku = ad => new Promise((tamam, h) => { const r = depo.get(`firebase:authUser:${apiKey}:${ad}`); r.onsuccess = () => tamam(r.result?.value); r.onerror = () => h(r.error); });
      oku('[DEFAULT]').then(v => (v && !v.isAnonymous ? v : oku('pota-bsl'))).then(ok, hata);
    });
    return kayit && !kayit.isAnonymous ? kayit : null;
  } finally { db.close(); }
}
async function oturumJetonu(u, fb) {
  const jeton = u.stsTokenManager?.accessToken;
  if (jeton && (u.stsTokenManager.expirationTime ?? 0) >= Date.now() + 60e3) return jeton;
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${fb.apiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: u.stsTokenManager.refreshToken }),
  });
  return (await r.json()).id_token;
}
async function yoneticiyiTani() {
  try {
    if (yoneticiMi() || sessionStorage.getItem('potaAltiYoneticiBakildi')) return;
    sessionStorage.setItem('potaAltiYoneticiBakildi', '1');
    const { firebaseConfig: fb } = await import('./tbl/config.js');
    const u = await fanteziOturumu(fb.apiKey);
    if (!u) return;
    const jeton = await oturumJetonu(u, fb);
    const belge = (yol, yetki) => fetch(`https://firestore.googleapis.com/v1/projects/${fb.projectId}/databases/(default)/documents/${yol}`,
      yetki ? { headers: { Authorization: `Bearer ${jeton}` } } : {}).then(r => r.json());
    const takim = (await belge(`uyeler/${u.uid}`, true)).fields?.takim?.stringValue;
    if (!takim) return;
    const yoneticiTakimlar = (await belge('lig/ayar')).fields?.yoneticiTakimlar?.arrayValue?.values?.map(v => v.stringValue) ?? [];
    if (takim !== 'admin' && !yoneticiTakimlar.includes(takim)) return;
    localStorage.setItem('potaAltiYonetici', '1');
    ciz();
  } catch { /* gizli pencere ya da bağlantı yok: sekme görünmez */ }
}

// ---------- Google girişi (kullanıcı 2026-12-02): liderlerde arama ve Gelişmiş; fantezi ligindekilere ve yöneticinin
// eklediği maillere (Üyeler sayfası; Firestore izinliler/{mail}, herkese açık dosyada durmaz) ----------
// Oturum fantezi ile ortaktır (aynı site, aynı Firebase projesi): fantezide giren burada da girmiş sayılır, buradan giren orada da.
// Yalnız görünümü açar/kapatır; istatistik dosyaları herkese açık.
const GIRIS_ANAHTARI = 'potaAltiGiris';
const girisliMi = () => { try { return yoneticiMi() || localStorage.getItem(GIRIS_ANAHTARI) === '1'; } catch { return false; } };
const girisDugmesi = ne => {
  girisHazirla().catch(() => {});
  return `<button class="ld-sec" data-is="giris">🔒 ${S.bslIleGir ? 'BSL Fantezi hesabınla gir' : S.oturum ? 'Bu hesap üye değil · başka hesapla gir' : `${ne} için giriş yap`}</button>`;
};
const firestoreAdresi = (fb, yol) => `https://firestore.googleapis.com/v1/projects/${fb.projectId}/databases/(default)/documents/${yol}`;
async function girisAyarlari() {
  return (await Promise.all([import('./tbl/config.js'), import('./bsl/config.js')]))
    .map(m => m.firebaseConfig).filter(fb => !String(fb.apiKey).startsWith('BURAYA'));
}
// true: fantezi üyesi ya da maili listede; false: değil; null: bakılamadı (bağlantı yok)
async function izinliMi(u, fb) {
  try {
    const basliklar = { headers: { Authorization: `Bearer ${await oturumJetonu(u, fb)}` } };
    const uye = await fetch(firestoreAdresi(fb, `uyeler/${u.uid}`), basliklar);
    if (uye.ok) return true;
    const eposta = String(u.email ?? '').trim().toLowerCase();
    const izin = eposta ? await fetch(firestoreAdresi(fb, `izinliler/${encodeURIComponent(eposta)}`), basliklar) : null;
    if (izin?.ok) return true;
    return [uye, izin].some(r => r && (r.status >= 500 || r.status === 429 || r.status === 401)) ? null : false;
  } catch { return null; }
}
async function girisiTani() {
  try {
    const once = `${girisliMi()}|${!!S.oturum}`;
    const oturumlar = (await Promise.all((await girisAyarlari()).map(async fb => [await fanteziOturumu(fb.apiKey), fb]))).filter(([u]) => u);
    S.oturum = oturumlar.length > 0;
    const izinler = await Promise.all(oturumlar.map(([u, fb]) => izinliMi(u, fb)));
    if (izinler.includes(true)) localStorage.setItem(GIRIS_ANAHTARI, '1');
    else if (!izinler.includes(null)) localStorage.removeItem(GIRIS_ANAHTARI); // bağlantı yoksa son bilinen durum kalır
    if (once !== `${girisliMi()}|${!!S.oturum}`) ciz();
  } catch { /* gizli pencere */ }
}
// Firebase yalnız giriş düğmesi görününce yüklenir; tıklamada hazır olmazsa tarayıcı açılır pencereyi engelleyebilir
let girisModulu = null;
function girisHazirla() {
  girisModulu ??= (async () => {
    const [{ initializeApp }, A, { firebaseConfig }, { firebaseConfig: bslConfig }] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js'), import('./tbl/config.js'), import('./bsl/config.js')]);
    // BSL Fantezi üyeleri de girebilsin (kullanıcı 2026-12-05): BSL projesi ayrı uygulama adıyla
    return { A, auth: A.getAuth(initializeApp(firebaseConfig)), authB: A.getAuth(initializeApp(bslConfig, 'pota-bsl')) };
  })().catch(e => { girisModulu = null; throw e; }); // bağlantı yoksa sonraki denemede yeniden
  return girisModulu;
}
async function girisYap() {
  try {
    const { A, auth, authB } = await girisHazirla();
    const saglayici = new A.GoogleAuthProvider();
    saglayici.setCustomParameters({ prompt: 'select_account' });
    if (S.bslIleGir) await A.signInWithPopup(authB, saglayici); // ilk giriş üye çıkmadıysa ikinci tıklama BSL Fantezi hesabıyla
    else {
      const sonuc = await A.signInWithPopup(auth, saglayici);
      // Aynı Google hesabıyla BSL projesine de sessizce girilir (BSL Fantezi üyesi ise orada tanınır)
      try {
        const k = A.GoogleAuthProvider.credentialFromResult(sonuc);
        if (k?.accessToken) await A.signInWithCredential(authB, A.GoogleAuthProvider.credential(null, k.accessToken));
      } catch { /* olmazsa ikinci tıklamada BSL penceresi açılır */ }
    }
    await girisiTani();
    S.bslIleGir = !girisliMi() && !S.bslIleGir;
    ciz();
  } catch (e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e?.code)) return;
    alert(e?.code === 'auth/popup-blocked' ? 'Tarayıcı giriş penceresini engelledi. Açılır pencerelere izin verip tekrar dene.' : 'Giriş yapılamadı. İnternetini kontrol edip tekrar dene.');
  }
}
async function cikisYap() {
  if (!confirm('Çıkış yapılsın mı? Fantezi oturumun da kapanır.')) return;
  try {
    const { A, auth, authB } = await girisHazirla();
    for (const a of [auth, authB]) {
      await a.authStateReady();
      if (a.currentUser && !a.currentUser.isAnonymous) await A.signOut(a);
    }
    S.bslIleGir = false;
    for (const k of [GIRIS_ANAHTARI, 'potaAltiYonetici', 'potaAltiTakimim-tbl']) localStorage.removeItem(k);
    S.oturum = false;
    S.uyeler = null;
    ciz();
  } catch { alert('Çıkış yapılamadı. İnternetini kontrol edip tekrar dene.'); }
}

// ---------- Üyeler (yönetici): arama ve Gelişmiş'i görecek mailler ----------
async function uyeIstegi(yol, secenek = {}) {
  const { firebaseConfig: fb } = await import('./tbl/config.js');
  const u = await fanteziOturumu(fb.apiKey);
  if (!u) throw new Error('Önce TBL Fantezi\'de yönetici hesabınla giriş yap.');
  const r = await fetch(firestoreAdresi(fb, yol), { ...secenek, headers: { Authorization: `Bearer ${await oturumJetonu(u, fb)}`, 'Content-Type': 'application/json' } });
  if (r.status === 403) throw new Error('İzin verilmedi: Firebase kuralı henüz yayınlanmamış olabilir.');
  if (!r.ok) throw new Error(`Sunucu hatası (${r.status}).`);
  return r.json();
}
async function uyeleriYukle() {
  S.uyeYukleniyor = true;
  try {
    const liste = [];
    let devam = '';
    do {
      const d = await uyeIstegi(`izinliler?pageSize=300${devam ? `&pageToken=${encodeURIComponent(devam)}` : ''}`);
      liste.push(...(d.documents ?? []).map(b => b.name.split('/').pop()));
      devam = d.nextPageToken ?? '';
    } while (devam);
    S.uyeler = liste.sort((x, y) => x.localeCompare(y));
    S.uyeHata = null;
  } catch (e) { S.uyeHata = e.message; S.uyeler ??= []; }
  S.uyeYukleniyor = false;
  ciz();
}
async function uyeIsle(islem, epostalar) {
  if (S.uyeYukleniyor) return;
  S.uyeYukleniyor = true;
  try {
    for (const e of epostalar) {
      const yol = `izinliler/${encodeURIComponent(e)}`;
      if (islem === 'sil') await uyeIstegi(yol, { method: 'DELETE' });
      else await uyeIstegi(yol, { method: 'PATCH', body: JSON.stringify({ fields: { eklenme: { timestampValue: new Date().toISOString() } } }) });
    }
    if (islem === 'ekle') S.ui.uyeEkle = '';
  } catch (e) { alert(e.message); }
  await uyeleriYukle();
}
const EPOSTA = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;
// Üye takibi fantezi uygulamalarında (her ligin verisi kendi Firebase projesinde): buradan ikisine geçilir
function gorunumTakipSecim() {
  if (!yoneticiMi()) return '<p class="bos">Bu sayfa yöneticiye özel.</p>';
  return `<div class="sayfa-baslik"><h1>📈 Üye takibi</h1></div>
    ${[['bsl', 'BSL Fantezi'], ['tbl', 'TBL Fantezi']].map(([l, ad]) => `<a class="kart" href="${l}/#/takip" style="display:block;text-decoration:none;color:inherit"><h3 style="margin:0">${ad} ›</h3></a>`).join('')}`;
}
function gorunumUyeler() {
  if (!yoneticiMi()) return '<p class="bos">Bu sayfa yöneticiye özel.</p>';
  if (!S.uyeler && !S.uyeYukleniyor) uyeleriYukle();
  return `<div class="sayfa-baslik"><h1>🔑 Üyeler</h1><p class="soluk kucuk" style="margin:0 0 12px">Fantezi ligindekiler otomatik görür; buraya diğerlerini ekle.</p></div>
    <div class="kart"><textarea id="uye-ekle" data-ui="uyeEkle" rows="3" placeholder="Mailler (virgülle ya da alt alta)" style="width:100%;box-sizing:border-box;margin-bottom:8px;font:inherit;padding:8px">${esc(S.ui.uyeEkle ?? '')}</textarea>
    <button class="secenek aktif" data-is="uye-ekle">Ekle</button></div>
    <div class="kart">${S.uyeHata ? `<p class="bos">${esc(S.uyeHata)}</p>` : !S.uyeler ? '<p class="bos">Yükleniyor…</p>'
    : !S.uyeler.length ? '<p class="bos">Henüz mail eklenmedi.</p>'
    : `<h3>${S.uyeler.length} mail</h3><ol class="lider-listesi">${S.uyeler.map(e => `<li><span class="ad" style="overflow-wrap:anywhere">${esc(e)}</span><button class="ld-sec" data-is="uye-sil" data-id="${esc(e)}">Sil</button></li>`).join('')}</ol>`}</div>`;
}

function gorunumLig(lig, sekme, donem) {
  const sekmeListesi = [...SEKMELER, ['rekor', 'Rekorlar'], ['artieksi', '+/-'], ['seyirci', 'Seyirci'], ['odul', 'Ödüller']];
  const sekmeler = `<div class="secenekler">${sekmeListesi.map(([s, ad]) => `<a class="secenek ${s === sekme ? 'aktif' : ''}" href="#/lig/${lig}/${s}">${ad}</a>`).join('')}</div>`;
  const baslikHtml = `<div class="sayfa-baslik"><h1>${LIGLER[lig].ad}</h1><p class="soluk kucuk" style="margin:0 0 12px">2026-27 sezonu · ${LIGLER[lig].kisa}</p></div>`;
  let icerik;
  switch (sekme) {
    case 'liderler': icerik = liderlerKarti(lig); break;
    case 'takimlar': icerik = takimlarKarti(lig); break;
    case 'oyuncular': icerik = oyuncularKarti(lig); break;
    case 'artieksi': icerik = artieksiKarti(lig, donem); break;
    case 'seyirci': icerik = seyirciKarti(lig, donem); break;
    case 'rekor': icerik = rekorKarti(lig); break;
    case 'fikstur': icerik = haftaFiksturu(lig, Number(donem) || null, `#/lig/${lig}/fikstur`); break;
    // Ödül üreticisi (görselleri hazırlama aracı) yalnızca yöneticiye
    case 'odul': icerik = new URLSearchParams(location.search).has('uret') && yoneticiMi() ? odulUretici(lig, donem) : odulKarti(lig, donem); break;
    default: icerik = tabloKarti(lig);
  }
  return `<div class="dar lig-sayfa">${baslikHtml}${sekmeler}${icerik}${altBilgi()}</div>`;
}

// +/- liderleri (herkese açık): haftalık ya da sezon boyu +/- toplamı, ilk 10 (10. ile aynı +/- yapanlar da girer).
// Eşit +/-'de takımının skor farkı daha kötü olan üstte. Paylaş/İndir yayın şablonundaki görseli verir.
function artieksiListesi(d, donem) {
  const tum = (donem === 'sezon' ? d?.sezon : d?.haftalar?.[donem]) ?? [];
  const onuncu = tum[9];
  return (onuncu ? tum.filter((k, i) => i < 10 || k.pm === onuncu.pm) : tum).map((k, i) => ({ ...k, sira: i + 1 }));
}
function artieksiKarti(lig, istenen) {
  yukle(S.artieksi, lig, `${KAYNAK}/artieksi/${lig}.json`);
  const d = S.artieksi[lig];
  if (!d) return '<p class="bos">Yükleniyor…</p>';
  const haftalar = Object.keys(d.haftalar ?? {}).map(Number).sort((a, b) => a - b);
  const donem = istenen === 'sezon' ? 'sezon' : haftalar.includes(Number(istenen)) ? Number(istenen) : haftalar.at(-1) ?? 'sezon';
  const cipler = `<div class="secenekler">${['sezon', ...haftalar].map(k =>
    `<a class="secenek ${k === donem ? 'aktif' : ''}" href="#/lig/${lig}/artieksi/${k}">${k === 'sezon' ? 'Sezon' : `${k}. hafta`}</a>`).join('')}</div>`;
  const sekmeSec = `<div class="ld-tur kucuk-tur"><span class="ld-dugmeler">${[['pm', '+/-'], ['deger', 'Değerli +/-'], ['degersiz', 'Değersiz +/-']].map(([k, ad]) => `<button class="ld-sec${(S.ui.aeTur ?? 'pm') === k ? ' aktif' : ''}" data-is="ae-tur" data-id="${k}">${ad}</button>`).join('')}</span></div>`;
  if (S.ui.aeTur === 'deger' || S.ui.aeTur === 'degersiz') return `${cipler}<div class="kart">${sekmeSec}${degerliKarti(lig, donem, S.ui.aeTur === 'degersiz')}</div>`;
  const liste = artieksiListesi(d, donem);
  const satirlar = liste.map(k => `<a class="f-satir" href="#/oyuncu/${lig}/${k.id}">
      <span class="f-sira ${k.sira <= 3 ? `s${k.sira}` : ''}">${k.sira}</span>
      <div class="ad"><strong>${esc(k.ad)}</strong><small>${esc(baslik(k.takim))}${donem === 'sezon' ? ` · ${k.mac} maç` : ''}</small></div>
      <div class="f-sayi"><strong>${isaretli(k.pm)}</strong><small>+/-</small></div></a>`).join('');
  const anahtar = `${lig}-${donem}`;
  return `${cipler}<div class="kart">${sekmeSec}<div class="baslik-satir"><h2>${donem === 'sezon' ? 'Sezon' : `${donem}. hafta`} · +/- ilk 10</h2>
    ${liste.length && yoneticiMi() ? `<span class="satir"><button class="secenek" data-is="ae-paylas" data-id="${anahtar}">📤 Paylaş</button><button class="secenek" data-is="ae-indir" data-id="${anahtar}">⬇ İndir</button></span>` : ''}</div>
    ${satirlar || '<p class="bos">Henüz veri yok.</p>'}
    <p class="soluk kucuk" style="margin-bottom:0">Eşit +/-'de takımının skor farkı daha kötü olan üstte.</p></div>`;
}
const isaretliSayi = v => `${v > 0 ? '+' : ''}${sayi(v)}`;
// ters: en değersiz +/- (kullanıcı 2026-12-16): aynı hesap ve eşikler, en düşük değer üstte
function degerliKarti(lig, donem, ters = false) {
  const liste = degerliListesi(lig, donem, ters);
  if (!liste) return '<p class="bos">Yükleniyor…</p>';
  const sezon = donem === 'sezon';
  // Sağda büyük değer; altında haplar: sahadayken ve kenardayken takımın farkı, toplamı (takımın maç farkı; sezonda maç başı)
  const hap = (ad, v) => `<span class="dg-hap ${v > 0 ? 'arti' : v < 0 ? 'eksi' : ''}">${ad} ${isaretliSayi(v)}</span>`;
  const satirlar = liste.map(k => `<a class="f-satir dg-satir" href="#/oyuncu/${lig}/${k.id}">
      <span class="f-sira ${k.sira <= 3 && !ters ? `s${k.sira}` : ''}">${k.sira}</span>
      <div class="ad"><strong>${esc(k.ad)}</strong><small>${esc(takimKisa(lig, k.takim))}${sezon ? ` · ${k.mac} maç` : ''}</small>
        <span class="dg-haplar">${hap('Sahada', k.sahada)}${hap('Kenarda', k.kenarda)}<span class="dg-hap toplam">${sezon ? 'Maç farkı (ort.)' : 'Maç farkı'} ${isaretliSayi((Math.round(k.sahada * 10) + Math.round(k.kenarda * 10)) / 10)}</span></span></div>
      <div class="f-sayi"><strong class="dg-deger">${isaretliSayi(k.deger)}</strong><small>${sezon ? 'maç başı' : 'etki'}</small></div></a>`).join('');
  return `<div class="baslik-satir"><h2>${sezon ? 'Sezonun' : `${donem}. haftanın`} en ${ters ? 'değersiz' : 'değerli'} +/-</h2>
    ${liste.length && yoneticiMi() ? `<button class="secenek" data-is="dg-indir" data-id="${lig}-${donem}-${ters ? 'degersiz' : 'deger'}">⬇ İndir</button>` : ''}</div>
    ${satirlar || '<p class="bos">Henüz veri yok.</p>'}
    <p class="soluk kucuk" style="margin-bottom:0">Sahadayken takımın farkı − kenardayken farkı.</p>`;
}
// En değerli / değersiz +/- görseli (kullanıcı 2026-12-16; 2026-12-21'den beri gece-deger.js, "Gece" tasarımı): yalnız indirilir
async function degerliGorseliIndir(anahtar) {
  const [lig, donem, tur] = anahtar.split('-');
  const ters = tur === 'degersiz', d = donem === 'sezon' ? 'sezon' : Number(donem);
  const satirlar = (degerliListesi(lig, d, ters) ?? []).map(k => ({ ...k, takimAd: takimKisa(lig, k.takim) }));
  const blob = await GD.gece({ lig, donem: d, satirlar, ters });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pota-alti-${ters ? 'degersiz' : 'degerli'}-arti-eksi-${lig}-${donem}.png`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
async function artieksiGorseliniPaylas(anahtar, indir) {
  const [lig, donem] = anahtar.split('-');
  // Gece tasarımı (gece-deger.js, kullanıcı 2026-12-22); takım adı TBF'nin büyük harfli adından logo anahtarına ve kısa ada çevrilir
  const d = donem === 'sezon' ? 'sezon' : Number(donem);
  const satirlar = artieksiListesi(S.artieksi[lig], d).map(k => ({ ...k, takim: dosyaAnahtari(k.takim), takimAd: kisaAd(baslik(k.takim)) }));
  const blob = await GD.artiEksi({ lig, donem: d, satirlar });
  const dosya = new File([blob], `pota-alti-arti-eksi-${anahtar}.png`, { type: 'image/png' });
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(dosya);
  a.download = dosya.name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// Seyirci sayıları (herkese açık): TBF'nin işlediği sayılar (veri/uret.py Cumartesi–Pazartesi çeker). Her hafta ayrı, en sonda
// iç saha ortalamaları; sayısı girilmemiş (0) maçlar ortalamaya katılmaz. Paylaş/İndir yayın şablonundaki görseli verir.
// Salon doluluğu: seyirci / salon kapasitesi (data/salonlar.json, elle; kapasitesi bilinmeyen salonda yüzde yok, kapasiteyi
// geçen sayı %100). Ortalama doluluk: takımın kapasitesi bilinen iç saha maçlarının yüzdelerinin ortalaması.
function seyirciVerisi(lig) {
  yukle(S.seyirci, lig, `data/${lig}/seyirci.json`, { bosDeger: { maclar: {} } });
  yukle(S, 'salonlar', 'data/salonlar.json', { bosDeger: { kapasite: {} } });
  const t = ligVerisi(lig, 'takimlar');
  const d = S.seyirci[lig];
  if (!t || !d || !S.salonlar) return null;
  const ad = new Map(t.takimlar.map(x => [x.id, x.ad]));
  const maclar = t.maclar.filter(m => m.durum === 'bitti' && String(m.id) in d.maclar)
    .map(m => {
      const seyirci = d.maclar[m.id] || 0, kapasite = S.salonlar.kapasite[m.salon] || null;
      return { ...m, evAd: ad.get(m.ev) ?? m.ev, depAd: ad.get(m.dep) ?? m.dep, seyirci, kapasite,
        doluluk: seyirci && kapasite ? Math.min(1, seyirci / kapasite) : null };
    });
  const haftalar = [...new Set(maclar.map(m => m.hafta))].sort((a, b) => a - b);
  return { maclar, haftalar, ad };
}
const seyirciHaftasi = (v, h) => v.maclar.filter(m => m.hafta === h).sort((a, b) => b.seyirci - a.seyirci);
function seyirciOrtalamasi(v) {
  const t = new Map();
  for (const m of v.maclar) {
    if (!m.seyirci) continue;
    const k = t.get(m.ev) ?? { id: m.ev, ad: m.evAd, mac: 0, toplam: 0, dolu: [] };
    k.mac++; k.toplam += m.seyirci;
    if (m.doluluk !== null) k.dolu.push(m.doluluk);
    t.set(m.ev, k);
  }
  return [...t.values()].map(({ dolu, ...k }) => ({ ...k, ort: Math.round(k.toplam / k.mac * 10) / 10,
    doluluk: dolu.length ? dolu.reduce((a, b) => a + b, 0) / dolu.length : null })).sort((a, b) => b.ort - a.ort || b.toplam - a.toplam);
}
// Seçili sütuna göre sıralı listeler: ekrandaki sıra ile Paylaş/İndir görselinin sırası aynıdır. İlk dokunuş çoktan aza,
// ikincisi azdan çoka; değeri olmayan (kapasitesi bilinmeyen salon) hep en altta.
const sutunaGore = (k, yon, ikinci) => (a, b) => (a[k] === null) - (b[k] === null) || yon * ((b[k] ?? 0) - (a[k] ?? 0)) || ikinci(a, b);
const seyirciOrtSirali = v => seyirciOrtalamasi(v).sort(sutunaGore(S.ui.seyirciSirala.k, S.ui.seyirciSirala.yon, (a, b) => b.ort - a.ort));
const seyirciHaftaSirali = (v, h) => seyirciHaftasi(v, h).sort(sutunaGore(S.ui.seyirciHaftaSirala.k, S.ui.seyirciHaftaSirala.yon, (a, b) => b.seyirci - a.seyirci));
const binlik = n => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
const dolulukYazisi = d => (d === null || d === undefined ? '–' : `%${Math.round(d * 100)}`);
function seyirciKarti(lig, istenen) {
  const v = seyirciVerisi(lig);
  if (!v) return '<p class="bos">Yükleniyor…</p>';
  if (!v.haftalar.length) return '<p class="bos">Henüz seyirci sayısı yok.</p>';
  const donem = istenen === 'ortalama' ? 'ortalama' : v.haftalar.includes(Number(istenen)) ? Number(istenen) : v.haftalar.at(-1);
  const cipler = `<div class="secenekler">${[...v.haftalar, 'ortalama'].map(k =>
    `<a class="secenek ${k === donem ? 'aktif' : ''}" href="#/lig/${lig}/seyirci/${k}">${k === 'ortalama' ? 'Ortalama' : `${k}. hafta`}</a>`).join('')}</div>`;
  // Paylaş / İndir yalnızca yöneticiye (kullanıcı kararı 2026-11-09)
  const dugmeler = !yoneticiMi() ? '' : `<span class="satir"><button class="secenek" data-is="sy-paylas" data-id="${lig}-${donem}">📤 Paylaş</button><button class="secenek" data-is="sy-indir" data-id="${lig}-${donem}">⬇ İndir</button></span>`;
  if (donem === 'ortalama') {
    const { k: sk, yon } = S.ui.seyirciSirala;
    const liste = seyirciOrtSirali(v);
    const th = (k, ad, ek = '') => `<th class="sayi sirala ${ek} ${k === sk ? 'aktif' : ''}" data-is="sy-sirala" data-id="${k}">${ad}${k === sk ? (yon > 0 ? ' ▼' : ' ▲') : ''}</th>`;
    const satirlar = liste.map((k, i) => `<tr class="tikla" onclick="location.hash='#/takim/${lig}/${k.id}'"><td class="sayi"><span class="f-sira ${i < 3 ? `s${i + 1}` : ''}">${i + 1}</span></td><td><b>${esc(baslik(k.ad))}</b></td>
      <td class="sayi">${k.mac}</td><td class="sayi">${sk === 'toplam' ? `<b>${binlik(k.toplam)}</b>` : binlik(k.toplam)}</td><td class="sayi">${sk === 'ort' ? `<b>${binlik(k.ort)}</b>` : binlik(k.ort)}</td><td class="sayi">${sk === 'doluluk' ? `<b>${dolulukYazisi(k.doluluk)}</b>` : dolulukYazisi(k.doluluk)}</td></tr>`).join('');
    return `${cipler}<div class="kart"><div class="baslik-satir"><h2>İlk ${v.haftalar.at(-1)} hafta · seyirci ortalamaları</h2>${dugmeler}</div>
      <div class="tablo-kap"><table class="seyirci-ort"><thead><tr><th class="sayi">#</th><th>Takım</th>${th('mac', 'Maç')}${th('toplam', 'Toplam')}${th('ort', 'Ortalama')}${th('doluluk', 'Doluluk')}</tr></thead>
      <tbody>${satirlar}</tbody></table></div>
      <p class="soluk kucuk" style="margin-bottom:0">Maç: seyirci sayısı girilmiş maç sayısı; sayısı girilmemiş maçlar ortalamaya katılmaz. Doluluk: seyircinin salon kapasitesine oranı (iç saha maçlarının ortalaması; kapasitesi bilinmeyen salonda –). Sıralamak için sütun başlığına dokun; ikinci dokunuş tersine çevirir. İndirilen görsel de bu sırayla çıkar.</p></div>`;
  }
  const { k: hk, yon: hy } = S.ui.seyirciHaftaSirala;
  const liste = seyirciHaftaSirali(v, donem);
  const dolu = liste.filter(m => m.seyirci);
  const toplam = dolu.reduce((t, m) => t + m.seyirci, 0);
  const yuzdeli = dolu.filter(m => m.doluluk !== null);
  const ortDoluluk = yuzdeli.length ? yuzdeli.reduce((t, m) => t + m.doluluk, 0) / yuzdeli.length : null;
  const bas = (k, ad) => `<span class="sirala ${k === hk ? 'aktif' : ''}" data-is="syh-sirala" data-id="${k}">${ad}${k === hk ? (hy > 0 ? ' ▼' : ' ▲') : ''}</span>`;
  const satirlar = liste.map(m => `<a class="f-satir sy-satir" href="#/mac/${lig}/${m.id}">
      <div class="ad"><strong>${esc(baslik(m.evAd))} <span class="soluk">${m.evSkor ?? ''}-${m.depSkor ?? ''}</span> ${esc(baslik(m.depAd))}</strong><small>${[gunBasligi(m.tarih), m.salon && `${esc(m.salon)}${m.kapasite ? ` (${binlik(m.kapasite)})` : ''}`].filter(Boolean).join(' · ')}</small></div>
      <div class="sy-sayi ${hk === 'seyirci' ? 'aktif' : ''}">${m.seyirci ? binlik(m.seyirci) : '–'}</div><div class="sy-sayi ${hk === 'doluluk' ? 'aktif' : ''}">${dolulukYazisi(m.doluluk)}</div></a>`).join('');
  return `${cipler}<div class="kart"><div class="baslik-satir"><h2>${donem}. hafta · seyirci sayıları</h2>${dugmeler}</div>
    <div class="sy-baslik"><span>Maç</span>${bas('seyirci', 'Seyirci')}${bas('doluluk', 'Doluluk')}</div>${satirlar}
    <p class="soluk kucuk" style="margin-bottom:0">Toplam ${binlik(toplam)} · maç başı ${dolu.length ? binlik(Math.round(toplam / dolu.length)) : '–'}${ortDoluluk !== null ? ` · salonlar ortalama ${dolulukYazisi(ortDoluluk)} dolu` : ''}.
    Sıralamak için Seyirci ya da Doluluk yazısına dokun; indirilen görsel de bu sırayla çıkar.
    Sayılar TBF'nin sitesinden; federasyon maçtan sonraki gün işliyor, Cumartesi–Salı öğlen ve gece güncellenir.</p></div>`;
}
async function seyirciGorseliniPaylas(anahtar, indir) {
  const [lig, donem] = anahtar.split('-');
  const v = seyirciVerisi(lig);
  const blob = donem === 'ortalama'
    ? await SY.ortalamaGorseli({ lig, hafta: v.haftalar.at(-1), takimlar: seyirciOrtSirali(v) })
    : await SY.haftaGorseli({ lig, hafta: Number(donem), maclar: seyirciHaftaSirali(v, Number(donem)).map(m => ({ ...m, ev: m.evAd, dep: m.depAd })) });
  const dosya = new File([blob], `pota-alti-seyirci-${anahtar}.png`, { type: 'image/png' });
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(dosya);
  a.download = dosya.name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// Haftanın ödülleri (yönetici, TBL ve BSL): yönetici ödül listesini yapıştırır, oyuncular haftanın kutu skorlarından bulunur ve
// Pota Altı şablonlarında görseller hazırlanır (odul.js). Liste biçimi:
//   MVP: ÖMER YASİR 25-3-9-4          (YERLİ MVP, YABANCI MVP, KAYBEDEN YERLİ MVP, KAYBEDEN YABANCI MVP de olur)
//   -----                              (çizgiyle ayrılan 5'li gruplar sırasıyla; TBL: Yerli 5, Yabancı 5, Mansiyon I, Mansiyon II,
//                                       BSL: Altın 5, Gümüş 5, Bronz 5, Mansiyon 5)
//   Ömer Yasir Küçük 33
// BSL'de liste gelmez: oyuncular kurallara göre seçilir (bslListesi), liste aynı biçimde yazılır.
const TEKLI = { 'mvp': 'mvp', 'yerli mvp': 'yerli', 'kazanan yerli mvp': 'yerli', 'yabanci mvp': 'yabanci', 'kaybeden yerli mvp': 'kaybedenYerli', 'kaybeden yabanci mvp': 'kaybedenYabanci' };
const TEKLI_AD = { mvp: 'MVP', yerli: 'Yerli MVP', yabanci: 'Yabancı MVP', kaybedenYerli: 'Kaybeden Yerli MVP', kaybedenYabanci: 'Kaybeden Yabancı MVP' };
// BSL 5. beşli (2026-11-16, kullanıcı): Haftanın Kaybedenler Kulübü, kaybeden takımlardan en yüksek VP'li 5 oyuncu (listeyi kullanıcı yazar)
const BESLI = { tbl: ['yerli', 'yabanci', 'mansiyon1', 'mansiyon2'], bsl: ['altin', 'gumus', 'bronz', 'mansiyon', 'kaybeden'] };
const BESLI_AD = { yerli: 'Yerli 5', yabanci: 'Yabancı 5', mansiyon1: "Mansiyon 5'i – I", mansiyon2: "Mansiyon 5'i – II",
  altin: 'Altın 5', gumus: 'Gümüş 5', bronz: 'Bronz 5', mansiyon: 'Mansiyon 5', kaybeden: 'Kaybedenler Kulübü' };
// Ödüller sayfasının ligi (sayfa adresinden) ve yayınlanan görsellerin klasörü
const OL = () => (rota()[1] === 'bsl' ? 'bsl' : 'tbl');
// BSL'de yerli MVP'nin takımı kazanmış olmalı ("Kazanan Yerli MVP"), MVP'nin de
const tekliAd = tur => (OL() === 'bsl' && tur === 'yerli' ? 'Kazanan Yerli MVP' : TEKLI_AD[tur]);
const tekliSart = tur => (OL() !== 'bsl' ? SART[tur] : tur === 'yerli' ? o => o.yerli && o.kazandi : tur === 'mvp' ? o => o.kazandi : SART[tur]);
const odulKok = () => (OL() === 'bsl' ? 'odul/gorsel/bsl' : 'odul/gorsel');
const kelimeler = s => aramaNorm(s).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean);
const dosyaAnahtari = ad => aramaNorm(String(ad).replace(/İ/g, 'I')).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const uzanti = url => (String(url).split('?')[0].match(/\.\w+$/)?.[0] ?? '.png').toLowerCase();

function odulListesiCoz(metin) {
  const tekli = [], gruplar = [[]];
  for (const ham of String(metin).split(/\r?\n/)) {
    const satir = ham.trim();
    if (!satir) continue;
    if (/^[-–—_ ]+$/.test(satir)) { if (gruplar.at(-1).length) gruplar.push([]); continue; }
    const iki = satir.indexOf(':');
    if (iki > 0) {
      const tur = TEKLI[kelimeler(satir.slice(0, iki)).join(' ')];
      if (tur) { tekli.push({ tur, sorgu: satir.slice(iki + 1).trim() }); continue; }
    }
    gruplar.at(-1).push(satir);
  }
  return { tekli, gruplar: gruplar.filter(g => g.length).slice(0, Math.max(...Object.values(BESLI).map(b => b.length))) }; // BSL'de 5 beşli
}
// Haftanın oyuncuları: biten maçların kutu skorlarından, hafta toplamı (iki maç oynadıysa toplanır)
async function odulHaftasi(h) {
  const lig = OL(), k = `${lig}-hafta-${h}`;
  if (S.odul[k]) return S.odul[k];
  const [liste, ham, gorsel, elle, mevkiler] = await Promise.all([getir(`${KAYNAK}/maclar/${lig}-${h}.json`),
    getir(lig === 'bsl' ? 'bsl/data/oyuncular.json' : `${KAYNAK}/oyuncular.json`),
    getir(`data/${lig}/gorsel.json`).catch(() => ({ foto: {}, logo: {} })), getir('odul/foto/liste.json').catch(() => ({})),
    lig === 'bsl' ? getir('bsl/data/mevkiler.json').catch(() => ({})) : {}]);
  // Rehber: { id: { ad, takim, ulke, aktif } } (BSL'ninki liste)
  const rehber = Array.isArray(ham) ? Object.fromEntries(ham.map(o => [o.id, o])) : ham;
  // TBF fotoğrafı uygun olmayan oyuncular için yöneticinin gönderdiği fotoğraflar (odul/foto/, liste.json: { id: dosya })
  const foto = id => elle[id] ? `odul/foto/${elle[id]}` : gorsel.foto[id] ? `data/${lig}/foto/${id}${uzanti(gorsel.foto[id])}` : null;
  // Biten maçlar: TBF'nin kesinleştirdikleri ve son düdüğü çalmış ama TBF'nin henüz kesinleştirmediği ("Maç sonu · kesinleşiyor":
  // 4. çeyrek ya da uzatma 00:00, skor eşit değil) maçlar; kullanıcı 2026-11-09 kesinleşmeyi beklemeden hazırlanmasını istedi
  const bitti = m => m.durum === 'bitti' || (m.durum === 'canli' && (m.canliDurum?.periyot >= 4 || m.canliDurum?.uzatma)
    && m.canliDurum?.saat === '00:00' && Number(m.evSkor) !== Number(m.depSkor));
  const kutular = await Promise.all(liste.maclar.filter(bitti).map(m => getir(`${KAYNAK}/mac/${m.id}.json`)));
  const oy = new Map();
  for (const kutu of kutular) for (const [t, r] of [['ev', 'dep'], ['dep', 'ev']]) {
    const T = kutu[t], kazandi = Number(T.skor) > Number(kutu[r].skor);
    for (const o of T.oyuncular ?? []) {
      if (!sureSn(o.sure)) continue;
      const r = rehber[o.id];
      // Ön/Arka (BSL): yöneticinin mevki listesi (BSL Fantezi'deki), listede yoksa istatistik tahmini
      const e = oy.get(o.id) ?? { id: o.id, ad: r?.ad ?? o.ad, kutuAd: o.ad, takim: T.ad, kazandi, rehberde: !!r,
        yerli: typeof r?.turk === 'boolean' ? r.turk : ['TÜRKİYE', 'KKTC'].includes(r?.ulke), mevki: mevkiler[o.id] ?? r?.mevkiTahmini ?? null,
        astOrt: r?.astOrt ?? 0, ribOrt: r?.ribOrt ?? 0,
        sayi: 0, rib: 0, ast: 0, tc: 0, blk: 0, tk: 0, vp: 0, iki: [0, 0], uc: [0, 0], sa: [0, 0] };
      for (const a of ['sayi', 'rib', 'ast', 'tc', 'blk', 'tk', 'vp']) e[a] += Number(o[a]) || 0;
      for (const a of ['iki', 'uc', 'sa']) e[a] = [e[a][0] + (o[a]?.[0] ?? 0), e[a][1] + (o[a]?.[1] ?? 0)];
      e.foto = foto(o.id);
      e.elleFoto = !!elle[o.id];
      e.logo = gorsel.logo[T.ad] ? `data/${lig}/logo/${dosyaAnahtari(T.ad)}${uzanti(gorsel.logo[T.ad])}` : null;
      oy.set(o.id, e);
    }
  }
  // Takım arkadaşlarının fotoğrafları (forma rengi karşılaştırması için)
  const kadro = new Map();
  for (const [id, r] of Object.entries(rehber)) if (r.aktif !== false && foto(id)) kadro.set(r.takim, [...(kadro.get(r.takim) ?? []), { id, foto: foto(id) }]);
  const bitmeyen = liste.maclar.filter(m => !bitti(m)).length;
  return (S.odul[k] = { oyuncular: [...oy.values()], kadro, bitmeyen });
}
// BSL ödül seçimi (kullanıcının kuralları; sıralama VP, eşitlikte sayı; tekli ödülde VP eşitse ödül ikisine de):
//   MVP: takımı kazanan en yüksek VP · Kazanan Yerli MVP: takımı kazanan en iyi yerli · Kaybeden Yerli / Yabancı MVP: takımı kaybeden
//   en iyi yerli / yabancı (bir oyuncu tek bir tekli ödül alır; tekli ödül alan 5'lere de girebilir)
//   Altın, Gümüş 5: takımı kazananlardan en iyi 3 Arka + 2 Ön · Bronz 5: kalanlardan (kazanan-kaybeden karma) en iyi 3 Arka + 2 Ön
//   Mansiyon 5: kalanlardan (karma) en iyi 5, hepsi aynı mevkiden olamaz
//   Bir 5'te aynı takımdan en fazla 2 oyuncu (sıradaki uygun oyuncu girer); dört 5'in toplamındaki takım sınırı (3) 2026-11-13'te kalktı
//   Görselde gerçek beşteki gibi dizilir: üst sırada Arkalar (1-2-3 numara: sezon asist ortalaması yüksekten düşüğe),
//   alt sırada Önler (4-5 numara: sezon ribaund ortalaması düşükten yükseğe); Mansiyon'da da önce Arkalar, sonra Önler
function bslListesi(oyuncular) {
  const sira = [...oyuncular].sort((a, b) => b.vp - a.vp || b.sayi - a.sayi);
  const notlar = [], verilen = new Set(), satirlar = [];
  for (const [etiket, sart] of [['MVP', o => o.kazandi], ['KAZANAN YERLİ MVP', o => o.yerli && o.kazandi],
    ['KAYBEDEN YERLİ MVP', o => o.yerli && !o.kazandi], ['KAYBEDEN YABANCI MVP', o => !o.yerli && !o.kazandi]]) {
    const o = sira.find(x => sart(x) && !verilen.has(x.id));
    if (!o) { notlar.push(`${etiket}: uygun oyuncu yok`); continue; }
    // Kullanıcı kuralı (2026-11-09): tekli ödülde VP'si eşit iki (ya da daha çok) oyuncu varsa ödül hepsine verilir, her birine
    // ayrı görsel hazırlanır (görselde "MVP 1 / MVP 2" yazmaz); sayı eşitliği bozmaz
    for (const x of sira.filter(y => sart(y) && !verilen.has(y.id) && y.vp === o.vp)) {
      verilen.add(x.id);
      satirlar.push(`${etiket}: ${x.ad} ${x.vp}`);
    }
  }
  const kalan = sira.filter(o => o.vp > 0);
  const al = o => kalan.splice(kalan.indexOf(o), 1)[0];
  const mevkisi = o => o.mevki ?? 'arka';
  const dizilis = g => [...g.filter(o => mevkisi(o) === 'arka').sort((a, b) => b.astOrt - a.astOrt),
    ...g.filter(o => mevkisi(o) !== 'arka').sort((a, b) => a.ribOrt - b.ribOrt)];
  const takimDolu = (secilen, o) => secilen.filter(x => x.takim === o.takim).length >= 2;
  const gruplar = [];
  for (let i = 0; i < 3; i++) {
    const secilen = [], kota = { arka: 3, on: 2 };
    for (const o of kalan) {
      if (secilen.length === 5) break;
      if (i < 2 && !o.kazandi) continue; // Altın ve Gümüş 5: yalnızca takımı kazananlar
      if (kota[mevkisi(o)] > 0 && !takimDolu(secilen, o)) { secilen.push(o); kota[mevkisi(o)]--; }
    }
    if (secilen.length < 5) notlar.push(`${['Altın', 'Gümüş', 'Bronz'][i]} 5: yalnızca ${secilen.length} uygun oyuncu bulundu`);
    gruplar.push(dizilis(secilen.map(al)));
  }
  const mansiyon = [];
  for (const o of kalan) if (mansiyon.length < 5 && !takimDolu(mansiyon, o)) mansiyon.push(o);
  if (mansiyon.length === 5 && new Set(mansiyon.map(mevkisi)).size === 1) {
    const son = mansiyon.pop();
    const diger = kalan.find(o => mevkisi(o) !== mevkisi(son) && !takimDolu(mansiyon, o));
    mansiyon.push(diger ?? son);
  }
  gruplar.push(dizilis(mansiyon));
  for (const o of oyuncular) {
    const secildi = gruplar.flat().includes(o) || verilen.has(o.id);
    if (secildi && !o.rehberde) notlar.push(`${o.ad} (${baslik(o.takim)}): oyuncu listesinde yok, yerli/yabancı ve mevki bilinmiyor`);
    else if (secildi && !o.mevki && gruplar.flat().includes(o)) notlar.push(`${o.ad}: mevkisi bilinmiyor, Arka sayıldı`);
  }
  const metin = [...satirlar, '-----', gruplar.map(g => g.map(o => `${o.ad} ${o.vp}`).join('\n')).join('\n-\n')].join('\n');
  return { metin, notlar };
}
// Yazılan adı haftanın oyuncularında bulur: kelimeler adın kelimelerinin başı olmalı ("M. Baki Görür", "WATKINS");
// birden çok aday kalırsa ödülün şartı (yerli/yabancı, kaybeden) ve satırdaki verimlilik puanı ayırır.
function oyuncuBul(oyuncular, sorgu, sart) {
  const sayilar = (sorgu.match(/\d+/g) ?? []).map(Number);
  const q = kelimeler(sorgu.replace(/[\d-]+/g, ' '));
  if (!q.length) return { hata: 'ad yok' };
  const puanla = o => {
    const ad = [...new Set([...kelimeler(o.ad), ...kelimeler(o.kutuAd)])];
    const tutan = q.filter(k => ad.some(a => a.startsWith(k))).length;
    return q.filter(k => k.length > 2).some(k => ad.some(a => a.startsWith(k))) ? tutan / q.length : 0;
  };
  let adaylar = oyuncular.map(o => ({ o, p: puanla(o) })).filter(x => x.p > 0);
  const enIyi = Math.max(0, ...adaylar.map(x => x.p));
  adaylar = adaylar.filter(x => x.p === enIyi).map(x => x.o);
  const daralt = f => { if (adaylar.length > 1 && adaylar.some(f)) adaylar = adaylar.filter(f); };
  if (sart) daralt(sart);
  if (sayilar.length) daralt(o => o.vp === sayilar.at(-1) || o.sayi === sayilar[0]);
  if (!adaylar.length) return { hata: 'bulunamadı' };
  if (adaylar.length > 1) return { hata: `birden çok oyuncuya uyuyor: ${adaylar.map(o => o.ad).join(', ')}` };
  return { o: adaylar[0] };
}
const SART = { yerli: o => o.yerli, yabanci: o => !o.yerli, kaybedenYerli: o => o.yerli && !o.kazandi, kaybedenYabanci: o => !o.yerli && !o.kazandi };

// Görselleri üreten eski sayfa: sadece ?uret ile açılır (Claude'un yayın betiği kullanır)
function odulUretici(lig, istenen) {
  const t = ligVerisi(lig, 'takimlar');
  if (!t) return '<p class="bos">Yükleniyor…</p>';
  const haftalar = [...new Set(t.maclar.filter(m => m.durum === 'bitti').map(m => m.hafta))].sort((a, b) => a - b);
  const h = haftalar.includes(Number(istenen)) ? Number(istenen) : haftalar.at(-1);
  const cipler = `<div class="secenekler">${haftalar.slice(-6).map(k => `<a class="secenek ${k === h ? 'aktif' : ''}" href="#/lig/${lig}/odul/${k}">${k}. hafta</a>`).join('')}</div>`;
  // Haftanın listesi odul/liste/<hafta>.txt'de (Claude ekler); varsa sayfa açılınca görseller kendiliğinden hazırlanır
  if (!(`${OL()}-liste-${h}` in S.odul)) {
    S.odul[`${OL()}-liste-${h}`] = undefined;
    fetch(`odul/liste/${OL() === 'bsl' ? 'bsl-' : ''}${h}.txt?t=${Date.now()}`, { cache: 'no-store' }).then(r => (r.ok ? r.text() : null)).catch(() => null)
      .then(async m => {
        if (!m && OL() === 'bsl') {
          const { oyuncular, bitmeyen } = await odulHaftasi(h);
          const b = bslListesi(oyuncular);
          m = b.metin;
          S.odul[`${OL()}-secimNotlari-${h}`] = [...(bitmeyen ? [`${bitmeyen} maç henüz bitmedi; seçim biten maçlardan yapıldı`] : []), ...b.notlar];
        }
        S.odul[`${OL()}-liste-${h}`] = m; if (m && !S.odul[`${OL()}-sonuc-${h}`]) odulHazirla(h, m); else ciz();
      });
  }
  const yayinda = S.odul[`${OL()}-liste-${h}`];
  let kayitli = yayinda ?? '';
  try { kayitli = localStorage.getItem(`odulListesi-${OL()}-${h}`) ?? kayitli; } catch { /* gizli pencere */ }
  const sonuc = S.odul[`${OL()}-sonuc-${h}`];
  return `${cipler}<div class="kart"><h2 style="margin-top:0">${h}. hafta · haftanın ödülleri</h2>
    ${yayinda === undefined ? '<p class="soluk">Liste aranıyor…</p>' : yayinda ? '' : '<p class="soluk">Bu haftanın ödül listesi henüz eklenmedi.</p>'}
    <details ${yayinda ? '' : 'open'}><summary class="kucuk soluk">Listeyi kendin gir / değiştir</summary>
    <p class="soluk kucuk">Ödül listesini yapıştır: önce <b>MVP:</b>, <b>YERLİ MVP:</b>, <b>YABANCI MVP:</b>, <b>KAYBEDEN YERLİ MVP:</b>, <b>KAYBEDEN YABANCI MVP:</b> satırları,
      sonra çizgiyle (<b>-</b>) ayrılmış 5'li gruplar sırasıyla: ${BESLI[lig].map(b => BESLI_AD[b]).join(', ')}. Soyadı ya da adın başı yeterli.</p>
    <textarea id="odul-liste" data-hafta="${h}" rows="14" style="width:100%;font:inherit;padding:8px;box-sizing:border-box">${esc(kayitli)}</textarea>
    <p style="margin:10px 0 0"><button class="secenek" data-is="odul-hazirla" data-id="${h}">🖼️ Görselleri hazırla</button>
      </p></details>
    ${sonuc?.gorseller?.length ? `<p style="margin:10px 0 0"><button class="secenek" data-is="odul-hepsi" data-id="${h}">⬇ Hepsini indir</button></p>` : ''}
    ${sonuc?.durum ? `<p class="soluk kucuk">${esc(sonuc.durum)}</p>` : ''}
    ${sonuc?.hatalar?.length ? `<div class="hata-kutu kucuk" style="margin-top:10px">${sonuc.hatalar.map(esc).join('<br>')}</div>` : ''}
    ${S.odul[`${OL()}-secimNotlari-${h}`]?.length ? `<div class="hata-kutu kucuk" style="margin-top:10px">${S.odul[`${OL()}-secimNotlari-${h}`].map(esc).join('<br>')}</div>` : ''}
    ${sonuc?.uyarilar?.length ? `<div class="odul-uyari kucuk" style="margin-top:10px"><b>📷 Fotoğrafı kontrol et</b><br>${sonuc.uyarilar.map(esc).join('<br>')}
      <br><span class="soluk">Uygun fotoğraflarını Claude'a gönder; eklenince görseller onlarla hazırlanır.</span></div>` : ''}</div>
    ${sonuc?.gorseller?.length ? `<div class="odul-izgara">${sonuc.gorseller.map((g, i) => `<div class="kart" style="padding:10px">
      <img src="${g.url}" alt="${esc(g.ad)}" data-bilgi="${esc(JSON.stringify(g.bilgi ?? {}))}" style="width:100%;display:block;border-radius:8px">
      <div class="satir" style="justify-content:space-between;margin-top:8px"><b class="kucuk">${esc(g.ad)}</b>
        <span><button class="secenek" data-is="odul-paylas" data-id="${h}-${i}">📤</button><button class="secenek" data-is="odul-indir" data-id="${h}-${i}">⬇</button></span></div></div>`).join('')}</div>` : ''}`;
}
async function odulHazirla(h, yayinListesi = null) {
  const metin = yayinListesi ?? document.getElementById('odul-liste')?.value ?? '';
  if (yayinListesi === null) try { localStorage.setItem(`odulListesi-${OL()}-${h}`, metin); } catch { /* gizli pencere */ }
  const sonuc = S.odul[`${OL()}-sonuc-${h}`] = { durum: 'Hazırlanıyor…', hatalar: [], gorseller: [] };
  ciz();
  const { oyuncular, kadro } = await odulHaftasi(h);
  const secilenler = new Map();
  const liste = odulListesiCoz(metin);
  const isler = [{ ad: 'Kapak', bilgi: { tur: 'kapak', baslik: `${h}. Haftanın Panoraması` }, yap: () => OD.kapak({ lig: OL(), hafta: h }) }];
  for (const { tur, sorgu } of liste.tekli) {
    const sart = tekliSart(tur);
    const b = oyuncuBul(oyuncular, sorgu, sart);
    if (b.hata) { sonuc.hatalar.push(`${tekliAd(tur)}: "${sorgu}" ${b.hata}`); continue; }
    if (sart && !sart(b.o)) sonuc.hatalar.push(`${tekliAd(tur)}: ${b.o.ad} şarta uymuyor (${b.o.yerli ? 'yerli' : 'yabancı'}, takımı ${b.o.kazandi ? 'kazandı' : 'kaybetti'}); yine de hazırlandı`);
    secilenler.set(b.o.id, b.o);
    // Görselde yazılan ad (TBF'deki göbek adları yazılmasın: "Jaquan Scott", "Jaquan Elijah Scott" değil); yazılan ad soyadla
    // bitmiyorsa ("ÖMER YASİR") resmi tam ad kalır. Takma ad ve ek de yazıldığı gibi (2026-11-25): "QJ Peterson" (TBF: Quentin
    // Peterson), "Fabian White" (TBF: Fabian White Jr.): soyad (Jr./Sr./II/III/IV eki sayılmadan) ve ilk harf aynıysa yeter.
    const yazilan = sorgu.split(/\s+\d/)[0].trim();
    const EK = new Set(['jr', 'sr', 'ii', 'iii', 'iv']);
    const yk = kelimeler(yazilan).filter(k => !EK.has(k)), rk = kelimeler(b.o.ad).filter(k => !EK.has(k));
    if (yk.length > 1 && yk.at(-1) === rk.at(-1) && (yk.every(k => rk.includes(k)) || yk[0][0] === rk[0]?.[0])) b.o = { ...b.o, ad: yazilan };
    isler.push({ ad: `${tekliAd(tur)} · ${b.o.ad}`, bilgi: { tur, baslik: tekliAd(tur), oyuncu: b.o.ad, takim: b.o.takim, vp: b.o.vp }, yap: () => OD.tekli({ lig: OL(), tur, hafta: h, o: b.o, foto: b.o.foto, logo: b.o.logo }) });
  }
  liste.gruplar.forEach((grup, i) => {
    const tur = BESLI[OL()][i];
    const secilen = grup.map(satir => {
      const b = oyuncuBul(oyuncular, satir);
      if (b.hata) { sonuc.hatalar.push(`${BESLI_AD[tur]}: "${satir}" ${b.hata}`); return null; }
      // Görselde yazılan ad kullanılır (yazanın kısaltması korunur); tek kelimeyse resmi ad
      secilenler.set(b.o.id, b.o);
      const ad = satir.replace(/[\d\s-]+$/, '').trim();
      return { ...b.o, ad: ad.split(/\s+/).length > 1 ? ad : b.o.ad };
    }).filter(Boolean);
    if (secilen.length) isler.push({ ad: BESLI_AD[tur], bilgi: { tur: 'besli', baslik: BESLI_AD[tur], oyuncular: secilen.map(o => o.ad) }, yap: () => OD.besli({ lig: OL(), tur, hafta: h, oyuncular: secilen }) });
  });
  for (const is of isler) {
    sonuc.durum = `Hazırlanıyor: ${is.ad}…`;
    ciz();
    try {
      const blob = await is.yap();
      sonuc.gorseller.push({ ad: is.ad, blob, url: URL.createObjectURL(blob), bilgi: is.bilgi });
    } catch (e) { sonuc.hatalar.push(`${is.ad}: ${e.message}`); }
  }
  sonuc.durum = 'Fotoğraflar kontrol ediliyor…';
  ciz();
  sonuc.uyarilar = await fotoUyarilari([...secilenler.values()], kadro);
  sonuc.durum = `${sonuc.gorseller.length} görsel hazır.`;
  ciz();
}
// Seçilen oyuncuların fotoğrafları: TBF'de formalı (dekupe) fotoğraf yoksa ya da forması takım arkadaşlarınınkinden belirgin
// farklıysa (fotoğraf eski takımından olabilir) uyarı. Arkadaşların forma rengi: en çok 8 dekupe fotoğrafın ortancası.
async function fotoUyarilari(secilenler, kadro) {
  const uyarilar = [];
  for (const o of secilenler) {
    if (o.elleFoto) continue;
    const ad = `${o.ad} (${baslik(o.takim)})`;
    if (!o.foto) { uyarilar.push(`${ad}: TBF'de fotoğrafı yok`); continue; }
    const b = await OD.fotoBilgisi(o.foto);
    if (!b?.dekupe) { uyarilar.push(`${ad}: formalı fotoğrafı yok, TBF'de vesikalık var`); continue; }
    const arkadaslar = (kadro.get(o.takim) ?? []).filter(x => x.id !== o.id).slice(0, 8);
    const imzalar = (await Promise.all(arkadaslar.map(x => OD.fotoBilgisi(x.foto)))).filter(x => x?.dekupe && x.imza).map(x => x.imza);
    if (imzalar.length < 3 || !b.imza) continue;
    const orta = [0, 1, 2].map(c => imzalar.map(x => x[c]).sort((p, q) => p - q)[imzalar.length >> 1]);
    // Takımın kendi içinde de iki farklı forma olabilir: en yakın arkadaşa göre de bakılır
    const enYakin = Math.min(...imzalar.map(x => OD.renkFarki(x, b.imza)));
    if (OD.renkFarki(orta, b.imza) > 85 && enYakin > 60) uyarilar.push(`${ad}: forması takım arkadaşlarınınkinden farklı görünüyor (fotoğraf eski takımından olabilir)`);
  }
  return uyarilar;
}
// Yazılan liste sayfa yeniden çizilince kaybolmasın
document.addEventListener('input', e => {
  if (e.target.id !== 'odul-liste') return;
  try { localStorage.setItem(`odulListesi-${OL()}-${e.target.dataset.hafta}`, e.target.value); } catch { /* gizli pencere */ }
});
async function odulUreticiGorseli(anahtar, indir) {
  const [h, i] = anahtar.split('-').map(Number);
  const g = S.odul[`${OL()}-sonuc-${h}`]?.gorseller?.[i];
  if (!g) return;
  const dosya = new File([g.blob], `pota-alti-${h}-hafta-${String(i + 1).padStart(2, '0')}-${dosyaAnahtari(g.ad.split(' · ')[0])}.png`, { type: 'image/png' });
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(dosya);
  a.download = dosya.name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// Haftanın ödülleri galerisi (herkese açık, TBL/BSL → Ödüller): Claude'un hazırlayıp yayınladığı görseller (odul/gorsel/<hafta>/,
// liste odul/gorsel/<hafta>.json; yayınlanan haftalar odul/gorsel/index.json). Görsele dokununca büyük görünüm açılır.
const TUR_ROZET = { kapak: 'Kapak', mvp: 'MVP', yerli: 'Yerli MVP', yabanci: 'Yabancı MVP', kaybedenYerli: 'Kaybeden Yerli MVP',
  kaybedenYabanci: 'Kaybeden Yabancı MVP', besli: '5\'li' };
function odulVerisi(h) {
  yukle(S.odul, `${OL()}-index`, `${odulKok()}/index.json`, { bosDeger: { haftalar: [] } });
  if (h != null) yukle(S.odul, `${OL()}-galeri-${h}`, `${odulKok()}/${h}.json`, { bosDeger: { gorseller: [] } });
}
const galeriAdresi = (h, g) => `${odulKok()}/${h}/${g.dosya}`;
function odulKarti(lig, istenen) {
  odulVerisi(null);
  const idx = S.odul[`${OL()}-index`];
  if (!idx) return '<p class="bos">Yükleniyor…</p>';
  const haftalar = [...idx.haftalar].sort((a, b) => a - b);
  if (!haftalar.length) return '<div class="kart"><p class="bos" style="margin:0">Henüz yayınlanmış ödül görseli yok.</p></div>';
  const h = haftalar.includes(Number(istenen)) ? Number(istenen) : haftalar.at(-1);
  odulVerisi(h);
  const v = S.odul[`${OL()}-galeri-${h}`];
  const cipler = haftalar.length > 1 ? `<div class="secenekler">${haftalar.map(k => `<a class="secenek ${k === h ? 'aktif' : ''}" href="#/lig/${lig}/odul/${k}">${k}. hafta</a>`).join('')}</div>` : '';
  if (!v) return `${cipler}<p class="bos">Yükleniyor…</p>`;
  const g = v.gorseller;
  // Paylaş / İndir yalnızca yöneticiye (kullanıcı kararı 2026-11-09)
  const yon = yoneticiMi();
  const paylasVar = yon && !!navigator.canShare;
  const satirlar = g.map((x, i) => `<div class="f-satir odul-satir">
      <button class="odul-onizleme" data-is="odul-ac" data-id="${i}" aria-label="${esc(x.baslik)} büyük göster"><img src="${galeriAdresi(h, x)}" alt="" loading="lazy"></button>
      <div class="ad" data-is="odul-ac" data-id="${i}"><strong>${esc(x.baslik)}</strong>
        <small>${esc(x.tur === 'besli' ? (x.oyuncular ?? []).join(', ') : x.tur === 'kapak' ? 'Kapak' : `${x.oyuncu} · ${baslik(x.takim ?? '')}`)}</small></div>
      ${x.vp != null ? `<div class="f-sayi"><strong>${x.vp}</strong><small>VP</small></div>` : ''}
      ${yon ? `<span class="satir odul-dugmeler">${paylasVar ? `<button class="secenek" data-is="odul-paylas" data-id="${h}-${i}" aria-label="Paylaş">📤</button>` : ''}<button class="secenek" data-is="odul-indir" data-id="${h}-${i}" aria-label="İndir">⬇</button></span>` : ''}</div>`).join('');
  const acik = S.ui.odulAcik;
  const buyuk = acik != null && g[acik] ? odulBuyuk(h, g, acik) : '';
  return `${cipler}<div class="kart"><div class="baslik-satir"><h2>${h}. hafta · haftanın ödülleri</h2>
    ${yon ? `<span class="satir">${paylasVar ? `<button class="secenek" data-is="odul-hepsi-paylas" data-id="${h}">📤 Hepsini paylaş</button>` : ''}<button class="secenek" data-is="odul-hepsi-indir" data-id="${h}">⬇ Hepsini indir</button></span>` : ''}</div>
    ${satirlar}
    <p class="soluk kucuk" style="margin-bottom:0">Satıra dokununca görsel büyük açılır.</p></div>${buyuk}`;
}
function odulBuyuk(h, g, i) {
  const x = g[i];
  return `<div class="odul-perde" data-is="odul-kapat" data-id="perde">
    <div class="odul-buyuk" role="dialog" aria-label="${esc(x.baslik)}">
      <img src="${galeriAdresi(h, x)}" alt="${esc(x.baslik)}">
      <button class="odul-ok sol" data-is="odul-ac" data-id="${(i - 1 + g.length) % g.length}" aria-label="Önceki">‹</button>
      <button class="odul-ok sag" data-is="odul-ac" data-id="${(i + 1) % g.length}" aria-label="Sonraki">›</button>
      <div class="odul-buyuk-alt"><div><b>${esc(x.oyuncu ? `${x.baslik} · ${x.oyuncu}` : x.baslik)}</b><small>${i + 1} / ${g.length}</small></div>
        <span>${yoneticiMi() ? `${navigator.canShare ? `<button class="btn" data-is="odul-paylas" data-id="${h}-${i}">📤 Paylaş</button>` : ''}
        <button class="btn ana" data-is="odul-indir" data-id="${h}-${i}">⬇ İndir</button>` : ''}
        <button class="btn" data-is="odul-kapat" data-id="x" aria-label="Kapat">✕</button></span></div>
    </div></div>`;
}
async function odulDosyasi(h, i) {
  const x = S.odul[`${OL()}-galeri-${h}`].gorseller[i];
  const blob = await (await fetch(galeriAdresi(h, x))).blob();
  return new File([blob], `pota-alti-${h}-hafta-${x.dosya}`, { type: blob.type || 'image/jpeg' });
}
// Haftanın programı ve sonuçları görselleri (gece-program.js, "Gece" tasarımı; eski şablonlu hali program.js): Maçlar sayfasında yalnızca
// yöneticiye indir / paylaş. Her basışta o anki maç listesinden (saat değişikliği, yeni biten maç dahil) yeniden hazırlanır.
// Sonuçlar, haftada biten maç varsa çıkar (bitmemiş maçlarda saat yazar).
function programDugmeleri(lig, n, maclar) {
  // +/- gibi her görselde Paylaş ve İndir (paylaşım desteklenmiyorsa Paylaş da indirir): sadece o haftanın programı ve
  // (biten maç varsa) sonuçları; sıradaki haftanınki o haftanın sayfasında (kullanıcı kararı 2026-11-12)
  const satir = (h, tur, ad) => `<div class="f-satir"><div class="ad"><strong>${ad}</strong></div><span class="satir">
    <button class="secenek" data-is="pr-paylas" data-id="${lig}-${h}-${tur}">📤 Paylaş</button><button class="secenek" data-is="pr-indir" data-id="${lig}-${h}-${tur}">⬇ İndir</button></span></div>`;
  return `<div class="kart gorsel-kart">${satir(n, 'program', `${n}. hafta programı`)}
    ${maclar.some(m => m.durum === 'bitti') ? satir(n, 'sonuc', `${n}. hafta sonuçları`) : ''}</div>`;
}
async function programDosyasi(lig, h, tur = 'program') {
  const [liste, tablo] = await Promise.all([getir(`${KAYNAK}/maclar/${lig}-${h}.json`), getir(`data/${lig}/tablo.json`)]);
  const maclar = liste.maclar ?? [];
  const oynayan = new Set(maclar.flatMap(m => [m.ev, m.dep]));
  const bay = lig === 'tbl' ? tablo.map(t => t.ad).filter(a => !oynayan.has(a)) : [];
  const blob = await GP.gece({ lig, hafta: h, maclar, bay, tur });
  return new File([blob], `pota-alti-${lig}-${h}-hafta-${tur === 'sonuc' ? 'sonuclari' : 'programi'}.png`, { type: 'image/png' });
}
async function programPaylas(k, indir) {
  const [lig, h, tur] = k.split('-');
  const dosya = await programDosyasi(lig, Number(h), tur);
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  dosyaIndir(dosya);
}
function dosyaIndir(dosya) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(dosya);
  a.download = dosya.name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
async function odulGorseliniVer(anahtar, indir) {
  const [h, i] = anahtar.split('-').map(Number);
  const dosya = await odulDosyasi(h, i);
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  dosyaIndir(dosya);
}
async function odulHepsi(h, paylas) {
  const n = S.odul[`${OL()}-galeri-${h}`]?.gorseller?.length ?? 0;
  const dosyalar = await Promise.all([...Array(n).keys()].map(i => odulDosyasi(h, i)));
  if (paylas && navigator.canShare?.({ files: dosyalar })) {
    try { await navigator.share({ files: dosyalar }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  dosyalar.forEach((d, i) => setTimeout(() => dosyaIndir(d), i * 400));
}
// Büyük görünüm: klavyede ← → Esc, telefonda sağa-sola kaydırma
document.addEventListener('keydown', e => {
  if (S.ui.odulAcik == null) return;
  const n = document.querySelectorAll('.odul-satir').length;
  if (e.key === 'Escape') { S.ui.odulAcik = null; }
  else if (e.key === 'ArrowLeft') S.ui.odulAcik = (S.ui.odulAcik - 1 + n) % n;
  else if (e.key === 'ArrowRight') S.ui.odulAcik = (S.ui.odulAcik + 1) % n;
  else return;
  ciz();
});
let odulDokunma = null;
document.addEventListener('touchstart', e => { if (e.target.closest('.odul-buyuk')) odulDokunma = e.touches[0].clientX; }, { passive: true });
document.addEventListener('touchend', e => {
  if (odulDokunma == null || S.ui.odulAcik == null) return;
  const fark = e.changedTouches[0].clientX - odulDokunma;
  odulDokunma = null;
  if (Math.abs(fark) < 50) return;
  const n = document.querySelectorAll('.odul-satir').length;
  S.ui.odulAcik = (S.ui.odulAcik + (fark < 0 ? 1 : -1) + n) % n;
  ciz();
});

// Puan tablosu canlı: veri/uret.py tabloyu saatte bir üretir; ondan sonra biten maçlar (bu ve sıradaki haftanın listesi, maç
// saatlerinde dakikada bir yenilenir) burada eklenir ve sıra yeniden hesaplanır. Maçı süren takım "canlı" işaretlenir.
function canliTablo(lig, tablo) {
  if (!tablo?.length || !tablo[0].sayilan) return tablo;
  const b = S.index?.maclar?.[lig];
  const maclar = [...new Set([b?.guncel, varsayilanHafta(lig)].filter(Boolean))].flatMap(h => macListesi(lig, h) ?? []);
  const satir = new Map(tablo.map(s => [s.ad, { ...s, son5: [...s.son5], sayilan: new Set(s.sayilan), canli: false }]));
  for (const m of [...maclar].sort((x, y) => x.tarih.localeCompare(y.tarih))) {
    const ev = satir.get(m.ev);
    const dep = satir.get(m.dep);
    if (!ev || !dep) continue;
    if (m.durum === 'canli') { ev.canli = dep.canli = true; continue; }
    if (m.durum !== 'bitti' || ev.sayilan.has(m.id) || m.evSkor == null) continue;
    for (const [t, a, y] of [[ev, Number(m.evSkor), Number(m.depSkor)], [dep, Number(m.depSkor), Number(m.evSkor)]]) {
      t.o += 1;
      t.atilan += a;
      t.yenilen += y;
      t[a > y ? 'g' : 'm'] += 1;
      t.averaj = t.atilan - t.yenilen;
      t.son5 = [...t.son5, a > y ? 'G' : 'M'].slice(-5);
      t.sayilan.add(m.id);
    }
  }
  // Sıralama her zaman burada da yapılır (kural değişince veri dosyası yeniden üretilmeden de doğru sıra görünsün)
  const sirali = [...satir.values()].sort(siralamaKarsilastir(lig));
  // Sezonun maçları (takimlar.json) yalnız eşit takım varsa gerekir
  const ana = x => (lig === 'tbl' ? galibiyetYuzdesi(x) : x.g * 1000 - x.m);
  const t = sirali.some((x, i) => i && ana(x) === ana(sirali[i - 1])) ? ligVerisi(lig, 'takimlar') : S.takimlar?.[lig];
  const kimlik = new Map(tablo.map(s => [s.ad, s.id]));
  const biten = [...new Map([...(t?.maclar ?? []), ...maclar.map(m => ({ ...m, ev: kimlik.get(m.ev) ?? m.ev, dep: kimlik.get(m.dep) ?? m.dep }))]
    .filter(m => m.durum === 'bitti' && m.evSkor != null).map(m => [m.id, m])).values()];
  const liste = ikiliSirala(lig, sirali, biten);
  liste.forEach((s, i) => { s.sira = i + 1; });
  return liste;
}

// Puan tablosu sıralaması (veri/uret.py ile aynı): TBL galibiyet yüzdesine göre (bay yüzünden maç sayıları farklı), eşitlikte genel
// averaj; BSL galibiyet sayısına göre
const galibiyetYuzdesi = s => (s.o ? s.g / s.o : 0);
// Telefonda tam sayı (%82): Son 5 ile birlikte tablo ekrana sığsın
const yuzdeYazisi = s => (TELEFON.matches ? `%${Math.round(galibiyetYuzdesi(s) * 100)}`
  : `%${(Math.round(galibiyetYuzdesi(s) * 10000) / 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}`);
const siralamaKarsilastir = lig => (lig === 'tbl'
  ? (x, y) => galibiyetYuzdesi(y) - galibiyetYuzdesi(x) || y.averaj - x.averaj || y.atilan - x.atilan
  : (x, y) => y.g - x.g || x.m - y.m || y.averaj - x.averaj || y.atilan - x.atilan);
// Eşitlik (kullanıcı 2026-12-04, veri/uret.py ikili_sirala ile aynı): eşit takımlar kendi aralarındaki iki maçı da oynadıysa
// aralarındaki galibiyet, sonra aralarındaki averaj ve atılan; oynamadıysa genel averaj
function ikiliSirala(lig, liste, biten) {
  const ana = x => (lig === 'tbl' ? `${galibiyetYuzdesi(x)}` : `${x.g}-${x.m}`);
  const sonuc = [];
  for (let i = 0; i < liste.length;) {
    let j = i;
    while (j < liste.length && ana(liste[j]) === ana(liste[i])) j++;
    let grup = liste.slice(i, j);
    if (grup.length > 1) {
      const ids = new Set(grup.map(x => x.id));
      const ara = biten.filter(m => ids.has(m.ev) && ids.has(m.dep));
      const cift = (a, b) => ara.filter(m => (m.ev === a && m.dep === b) || (m.ev === b && m.dep === a)).length;
      if (grup.every((a, k) => grup.slice(k + 1).every(b => cift(a.id, b.id) >= 2))) {
        const ic = new Map(grup.map(x => [x.id, [0, 0, 0]]));
        for (const m of ara) {
          const es = Number(m.evSkor), ds = Number(m.depSkor);
          ic.get(es > ds ? m.ev : m.dep)[0] += 1;
          ic.get(m.ev)[1] += es - ds; ic.get(m.dep)[1] += ds - es;
          ic.get(m.ev)[2] += es; ic.get(m.dep)[2] += ds;
        }
        const d = x => ic.get(x.id);
        grup = grup.sort((x, y) => d(y)[0] - d(x)[0] || d(y)[1] - d(x)[1] || d(y)[2] - d(x)[2] || y.averaj - x.averaj || y.atilan - x.atilan);
      }
    }
    sonuc.push(...grup);
    i = j;
  }
  return sonuc;
}

// İç puan ve iç averaj (BSL puan durumu görseli): puanı eşit takımların kendi aralarında oynadığı biten maçlardan
function icDegerler(tablo, maclar) {
  const puan = t => t.g * 2 + t.m, gruplar = new Map(), sonuc = new Map();
  for (const t of tablo) gruplar.set(puan(t), [...(gruplar.get(puan(t)) ?? []), t]);
  for (const grup of gruplar.values()) {
    if (grup.length < 2) continue;
    const ids = new Set(grup.map(t => t.id));
    for (const t of grup) sonuc.set(t.id, { icPuan: 0, icAveraj: 0 });
    for (const m of maclar ?? []) {
      if (m.durum !== 'bitti' || !ids.has(m.ev) || !ids.has(m.dep) || m.evSkor == null) continue;
      const e = Number(m.evSkor), d = Number(m.depSkor), a = sonuc.get(m.ev), b = sonuc.get(m.dep);
      a.icPuan += e > d ? 2 : 1; b.icPuan += d > e ? 2 : 1; a.icAveraj += e - d; b.icAveraj += d - e;
    }
  }
  return tablo.map(t => ({ ...t, ...(sonuc.get(t.id) ?? { icPuan: 0, icAveraj: 0 }) }));
}
// Puan durumu görseli (gece-tablo.js, "Gece" tasarımı; eski şablonlu hali program.js tabloGorseli): Puan Tablosu sekmesinde yöneticiye Paylaş / İndir
async function tabloPaylas(lig, indir) {
  const [tablo, takimlar] = await Promise.all([getir(`data/${lig}/tablo.json`), getir(`data/${lig}/takimlar.json`)]);
  const satirlar = icDegerler(canliTablo(lig, tablo), takimlar.maclar);
  const blob = await GT.gece({ lig, tablo: satirlar });
  const dosya = new File([blob], `pota-alti-${lig}-puan-durumu.png`, { type: 'image/png' });
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  dosyaIndir(dosya);
}

// Puan durumu bölgeleri (resmi sıraya göre): [son sıra, sınıf, açıklama]. TBL: 1. üst lige çıkar, 2–7 play-off, 8–11 play-in;
// BSL: ilk 8 play-off (lider yine sarı)
const BOLGELER = {
  tbl: [[1, 'ust', 'Üst lige çıkar'], [7, 'po', 'Play-off (2–7)'], [11, 'pi', 'Play-in (8–11)']],
  bsl: [[1, 'ust', 'Lider', false], [8, 'po', 'Play-off (ilk 8)']], // 4. alan false: altına kesik çizgi yok (lider de play-off'ta)
};
// Küme düşme: tablonun sonundan kaç takım (kullanıcı 2026-11-27: BSL'de son 2, TBL'de son takım düşer). n: takım sayısı
const DUSME = { bsl: 2, tbl: 1 };
const dusuyor = (lig, sira, n) => !!DUSME[lig] && n > DUSME[lig] && sira > n - DUSME[lig];
const bolgeSinifi = (lig, sira, n) => (dusuyor(lig, sira, n) ? 'dus' : (BOLGELER[lig] ?? []).find(([son]) => sira <= son)?.[1] ?? '');
const bolgeSiniri = (lig, sira, n) => (BOLGELER[lig] ?? []).some(([son, , , cizgi]) => son === sira && cizgi !== false)
  || (!!DUSME[lig] && sira === n - DUSME[lig]);
const bolgeLejanti = (lig, dusme = true) => (BOLGELER[lig] ? `<p class="bolge-lejant">${[...BOLGELER[lig].map(([, s, ad]) => [s, ad]),
  ...(dusme && DUSME[lig] ? [['dus', DUSME[lig] > 1 ? `Küme düşer (son ${DUSME[lig]})` : 'Küme düşer (son takım)']] : [])]
  .map(([s, ad]) => `<span><i class="bolge-${s}"></i>${ad}</span>`).join('')}</p>` : '');

// İç saha / deplasman tablosu (kullanıcı 2026-12-03): biten maçlardan; takimlar.json + sonradan biten bu haftanın maçları
function yerTablosu(lig, tablo, yer) {
  const t = ligVerisi(lig, 'takimlar');
  if (!t) return null;
  const kimlik = new Map(tablo.map(s => [s.ad, s.id]));
  const b = S.index?.maclar?.[lig];
  const hafta = [...new Set([b?.guncel, varsayilanHafta(lig)].filter(Boolean))].flatMap(h => macListesi(lig, h) ?? [])
    .map(m => ({ ...m, ev: kimlik.get(m.ev) ?? m.ev, dep: kimlik.get(m.dep) ?? m.dep }));
  const maclar = [...new Map([...t.maclar, ...hafta].filter(m => m.durum === 'bitti' && m.evSkor != null).map(m => [m.id, m])).values()]
    .sort((x, y) => x.tarih.localeCompare(y.tarih));
  const satir = new Map(tablo.map(s => [s.id, { ...s, o: 0, g: 0, m: 0, atilan: 0, yenilen: 0, averaj: 0, son5: [] }]));
  for (const m of maclar) {
    const s = satir.get(yer === 'ic' ? m.ev : m.dep);
    if (!s) continue;
    const [a, y] = yer === 'ic' ? [Number(m.evSkor), Number(m.depSkor)] : [Number(m.depSkor), Number(m.evSkor)];
    s.o += 1; s.atilan += a; s.yenilen += y; s[a > y ? 'g' : 'm'] += 1; s.averaj = s.atilan - s.yenilen;
    s.son5 = [...s.son5, a > y ? 'G' : 'M'].slice(-5);
  }
  const liste = [...satir.values()].sort((x, y) => galibiyetYuzdesi(y) - galibiyetYuzdesi(x) || y.g - x.g || y.averaj - x.averaj || y.atilan - x.atilan);
  liste.forEach((s, i) => { s.sira = i + 1; });
  return liste;
}
function tabloKarti(lig, ilk = null) {
  const genel = canliTablo(lig, ligVerisi(lig, 'tablo'));
  const yer = ilk || !['ic', 'dep'].includes(S.ui.tabloYer) ? null : S.ui.tabloYer;
  const t0 = yer && genel ? yerTablosu(lig, genel, yer) : genel;
  if (!t0) return '<p class="bos">Yükleniyor…</p>';
  // Tam tabloda A, Y ve Av. başlıklarına dokununca o sütuna göre sıralanır (# sütunu resmi sırayı göstermeye devam eder);
  // üçüncü dokunuş resmi sıraya döner. Paylaş/İndir görseli her zaman resmi sırayla.
  const ps = ilk ? null : S.ui.tabloSirala;
  const t = ps ? [...t0].sort((a, b) => ps.yon * (b[ps.k] - a[ps.k]) || a.sira - b.sira) : t0;
  const th = (k, ad, ek = '') => ilk ? `<th class="sayi ${ek}">${ad}</th>`
    : `<th class="sayi sirala ${ek} ${ps?.k === k ? 'aktif' : ''}" data-is="pt-sirala" data-id="${k}">${ad}${ps?.k === k ? (ps.yon > 0 ? ' ▼' : ' ▲') : ''}</th>`;
  const n = t0.length;
  const satirlar = (ilk ? t.slice(0, ilk) : t).map((s, i, liste) => `<tr class="tikla${!yer && !ps && i < liste.length - 1 && bolgeSiniri(lig, s.sira, n) ? ' bolge-sinir' : ''}${!yer && dusuyor(lig, s.sira, n) ? ' bolge-dus-satir' : ''}" onclick="location.hash='#/takim/${lig}/${s.id}'">
      <td class="sira"><span class="madalya ${!yer && bolgeSinifi(lig, s.sira, n) ? `bolge-${bolgeSinifi(lig, s.sira, n)}` : ''}">${s.sira}</span></td><td class="takim-ad">${tLogo(lig, s.id)}${esc(ilk || MOBIL.matches ? kisaAd(baslik(s.ad)) : baslik(s.ad))}${s.canli ? ' <span class="canli-yazi kucuk">canlı</span>' : ''}</td>
      <td class="sayi">${s.o}</td><td class="sayi"><b>${s.g}</b></td><td class="sayi">${s.m}</td>${lig === 'tbl' ? `<td class="sayi">${yuzdeYazisi(s)}</td>` : ''}
      <td class="sayi dar-gizle">${s.atilan}</td><td class="sayi dar-gizle">${s.yenilen}</td><td class="sayi">${isaretli(s.averaj)}</td>
      ${ilk ? '' : `<td><span class="form">${s.son5.map(x => `<i class="${x}">${x}</i>`).join('')}</span></td>`}</tr>`).join('');
  return `<div class="kart">${ilk ? `<div class="baslik-satir"><h2>${LIGLER[lig].kisa} puan tablosu</h2><a href="#/lig/${lig}/tablo">Tümü ›</a></div>`
    : `<div class="baslik-satir tl-ust" style="margin-bottom:8px"><span class="ld-dugmeler">${[['', 'Genel'], ['ic', 'İç saha'], ['dep', 'Deplasman']].map(([k, ad]) => `<button class="ld-sec${(yer ?? '') === k ? ' aktif' : ''}" data-is="pt-yer" data-id="${k}">${ad}</button>`).join('')}</span>${yoneticiMi() && !yer ? `<span class="satir"><button class="secenek" data-is="pt-paylas" data-id="${lig}">📤 Paylaş</button><button class="secenek" data-is="pt-indir" data-id="${lig}">⬇ İndir</button></span>` : ''}</div>`}
    <div class="tablo-kap"><table class="puan-tablosu">
    <thead><tr><th>#</th><th>Takım</th><th class="sayi">O</th><th class="sayi">G</th><th class="sayi">M</th>${lig === 'tbl' ? '<th class="sayi">G%</th>' : ''}
      ${th('atilan', 'A', 'dar-gizle')}${th('yenilen', 'Y', 'dar-gizle')}${th('averaj', 'Av.')}${ilk ? '' : '<th>Son 5</th>'}</tr></thead>
    <tbody>${satirlar}</tbody></table></div>
    ${yer ? '' : bolgeLejanti(lig, !ilk)}
    ${ilk ? '' : '<p class="soluk kucuk" style="margin:8px 0 0">Başlığa dokununca o sütuna göre sıralanır.</p>'}</div>`;
}

// Yerli liderler: bütün oyuncuların ortalamalarından (en az eşik kadar maç), oyuncu rehberinde Türk olanlar; rehber
// TBL'de { id: { ulke } }, BSL'de [{ id, turk }]
// Rehberden (BSL: liste, TBL: { id: kayıt }) oyuncu Türk mü
function turkBulucu(rehberHam) {
  const rehber = new Map((Array.isArray(rehberHam) ? rehberHam : Object.entries(rehberHam ?? {}).map(([id, v]) => ({ id, ...v }))).map(r => [String(r.id), r]));
  return id => { const r = rehber.get(String(id)); return typeof r?.turk === 'boolean' ? r.turk : ['TÜRKİYE', 'KKTC'].includes(r?.ulke); };
}
// Lisansı düşen oyuncular (rehberde aktif: false) liderlerde yok; rehberde hiç olmayan bilinmez, gösterilir
// Bu ligde lisansı olan (rehberde aktif) oyuncu; rehberde hiç olmayan da lisanssız sayılır (kullanıcı 2026-12-23: "Mike Smith gibi")
function lisansBulucu(rehberHam) {
  const rehber = new Map((Array.isArray(rehberHam) ? rehberHam : Object.entries(rehberHam ?? {}).map(([id, v]) => ({ id, ...v }))).map(r => [String(r.id), r]));
  return id => rehber.get(String(id))?.aktif === true;
}
// Bireysel listelere girme şartı (kullanıcı 2026-12-23: "bütün listelere girmek için şart: bütün dakikaların belirli yüzdesi ve bütün
// maçların belirli yüzdesinde forma giymek"): takımının maçlarının en az %40'ında oynamış, takımının maç × 40 dakikasının en az %40'ı
// kadar süre almış ve ligde lisanslı. Takım değiştirenin iki takımdaki maçı ve süresi birlikte sayılır; takım maçı güncel takımının.
const UYGUN_MAC = 0.4, UYGUN_DK = 0.4; // kullanıcı 2026-12-23: maçların %40'ı, dakikaların %40'ı (yüzdelerde absürt değer çıkmasın)
function bireyselUygunBulucu(lig) {
  const oy = ligVerisi(lig, 'oyuncular'), tablo = ligVerisi(lig, 'tablo');
  yukle(S.rehber, lig, rehberAdresi(lig));
  if (!oy || !tablo || !S.rehber[lig]) return null;
  const lisans = lisansBulucu(S.rehber[lig]);
  const enCok = Math.max(1, ...tablo.map(t => (t.g ?? 0) + (t.m ?? 0)));
  const takimMac = new Map(tablo.map(t => [t.id, (t.g ?? 0) + (t.m ?? 0) || enCok]));
  const uygun = new Set();
  for (const o of oy) {
    const T = takimMac.get(o.takim) ?? enCok, dk = o.top?.sn != null ? o.top.sn / 60 : (o.dk ?? 0) * (o.mac ?? 0);
    if (lisans(o.id) && o.mac >= Math.ceil(UYGUN_MAC * T) && dk >= UYGUN_DK * T * 40) uygun.add(String(o.id));
  }
  return id => uygun.has(String(id));
}
const UYGUN_YAZI = 'Takımının maçlarının en az %40\'ında oynayan, dakikalarının en az %40\'ını alan lisanslı oyuncular';
function aktifBulucu(rehberHam) {
  const rehber = new Map((Array.isArray(rehberHam) ? rehberHam : Object.entries(rehberHam ?? {}).map(([id, v]) => ({ id, ...v }))).map(r => [String(r.id), r]));
  return id => rehber.get(String(id))?.aktif !== false;
}
// Listelerde eşitlik (kullanıcı 2026-12-30): eşit = ekranda aynı görünen değer. Ortalamada çok maç oynayan, üçlük isabetinde yüzdesi iyi
// olan, yüzdelerde çok deneyen, sezon toplamında az maçta yapan, +/-'de takımının farkı kötü olan (+/- sayfasıyla aynı) üstte.
// x.es: eşitliği bozan değerler (sırayla, büyük olan üstte); hâlâ eşitse yuvarlanmamış değer, sonra ad
const yuvarla = (v, hane = 1) => Math.round(v * 10 ** hane) / 10 ** hane;
const esitlikli = (hane = 1, yon = 1) => (a, b) => {
  const d = yon * (yuvarla(b.deger, hane) - yuvarla(a.deger, hane));
  if (d) return d;
  for (let i = 0; i < (a.es?.length ?? 0); i++) if (a.es[i] !== b.es[i]) return b.es[i] - a.es[i];
  return yon * (b.deger - a.deger) || String(a.ad).localeCompare(String(b.ad), 'tr');
};
const atisOrani = ([i, d]) => (d ? i / d : 0);
// Oyuncunun (oyuncular.json) temel istatistikte eşitlik değerleri
function oyuncuEsitlik(kod, o, toplamMi) {
  if (kod === 'uc') return [atisOrani(o.uc), o.mac];
  if (kod === 'pm') { const fark = o.top?.etki ? o.top.etki[0] + o.top.etki[1] : 0; return [-(toplamMi ? fark : fark / o.mac), -o.mac]; }
  return toplamMi ? [-o.mac] : [o.mac, oyuncuToplamDegeri(o, kod)];
}
const rehberAdresi = lig => (lig === 'bsl' ? 'bsl/data/oyuncular.json' : `${KAYNAK}/oyuncular.json`);

// Toplam olan liderlerde (3 sayılık isabet, +/-) maç başı değeri de (kullanıcı 2026-11-27): "2,8" / "+5,1"
function macBasiLider(kod, x) {
  if (!x.mac) return '';
  const v = Math.round(((kod === 'uc' ? x.atis?.[0] ?? x.deger : x.deger) / x.mac) * 10) / 10;
  return kod === 'pm' ? `${v > 0 ? '+' : ''}${sayi(v)}` : sayi(v);
}
// Virgülle iki arama ("efes, fener"): ad listesi için 1 = ilk yazılan, 2 = virgülden sonraki, 0 = aranmayan (en az 2 harf)
const KIYAS_SINIF = ['', 'bulunan', 'bulunan ikinci'];
function kiyasArama(metin) {
  const aranan = String(metin ?? '').split(',').slice(0, 2).map(a => aramaNorm(a).trim());
  // Kelime kelime de bakılır: "isaiah washington" -> Isaiah Dandre Washington, "sam sessoms" -> Samuel Lee Sessoms
  const uyar = (ad, a) => ad.includes(a) || a.split(/\s+/).every(k => ad.split(/\s+/).some(p => p.startsWith(k)));
  return adlar => aranan.findIndex(a => a.length >= 2 && adlar.some(ad => uyar(aramaNorm(ad), a))) + 1;
}
// Temel kartlar (sayı, ribaund…) bütün oyunculardan: maçı ve lisansı yetenler; yerli: yalnız Türkler (devşirmeler yerli listesinde
// yok, Tümü'nde normal sırada; kullanıcı 2026-11-27). az: maçı yetmeyenler; adı yazılınca sırasız ("–") çıkarlar
function tumLiderler(kod, esik, oyuncular, rehberHam, yalnizYerli) {
  const aktif = aktifBulucu(rehberHam), turkMu = turkBulucu(rehberHam);
  const sirali = uygun => oyuncular.filter(o => o.mac > 0 && aktif(o.id) && uygun(o) && (!yalnizYerli || (turkMu(o.id) && !devsirmeMi(o.id, o.ad))))
    .map(o => ({ id: o.id, ad: o.ad, takim: o.takim, mac: o.mac, deger: liderDegeri(kod, o), atis: kod === 'uc' ? o.uc : null, es: oyuncuEsitlik(kod, o, toplamVarsayilan(kod)) }))
    .sort(esitlikli());
  return { liste: sirali(o => o.mac >= esik), az: sirali(o => o.mac < esik) };
}
// ---------- Oyuncu liderleri, Gelişmiş (kullanıcı 2026-12-03) ----------
// Listeye girmek için: liderler.json'daki maç eşiği, maç başı 15 dakika ve kartın kendi sınırı (maç başı deneme / asist)
const OYUNCU_GELISMIS_DK = 15;
const OYUNCU_GELISMIS = [
  ['g-ts', 'Gerçek isabet (TS%)', 'Serbest atışlar da hesaba katılır'], ['g-efg', 'Etkili isabet (eFG%)', 'Üçlükler 1,5 sayılık atış sayılır'],
  ['g-iki', '2 sayı %'], ['g-uc', '3 sayı %'], ['g-sa', 'Serbest atış %'], ['g-astk', 'Asist / top kaybı'],
  ['g-usg', 'Hücum payı (USG%)', 'Sahadayken takım hücumlarının ne kadarını o bitiriyor (tahmin)'],
  // kullanıcı 2026-12-14
  ['g-yedek', 'En skorer yedek', 'Yedekten girdiği maçlarda maç başı sayı'],
  ['g-pay', 'Takımın sayı payı', 'Oynadığı maçlarda takımının sayılarının yüzde kaçını attı'],
];
const oyuncuToplami = o => {
  const atis = o.iki[1] + o.uc[1];
  const t = o.top ?? { sn: o.dk * o.mac * 60, rib: o.rib * o.mac, ast: o.ast * o.mac, tk: o.tk * o.mac };
  return { ...t, dk: t.sn / 60, atis, sayi: 2 * o.iki[0] + 3 * o.uc[0] + o.sa[0], bitiris: atis + 0.44 * o.sa[1] + t.tk };
};
// { liste, az }: az = sınırı tutmayanlar (adı aranınca sırasız çıkarlar)
function gelismisLiderler(kod, esik, oyuncular, rehberHam, yalnizYerli, lig) {
  const aktif = aktifBulucu(rehberHam), turkMu = turkBulucu(rehberHam);
  const oynayan = oyuncular.filter(o => o.mac > 0).map(o => ({ o, t: oyuncuToplami(o) }));
  const takim = {}; // takımın bütün bitirişleri ve dakikaları (hücum payı için)
  for (const { o, t } of oynayan) { const x = takim[o.takim] ??= { bitiris: 0, dk: 0 }; x.bitiris += t.bitiris; x.dk += t.dk; }
  // [değer, sıralamada dikkate alınır mı, alt yazı, eşitlikte büyük olan üstte (deneme, asist, yedekten maç; yoksa maç)]
  const hesap = ({ o, t }) => {
    const mb = v => v / o.mac, yuzde = ([i, d], enAz) => [d ? (100 * i) / d : null, mb(d) >= enAz, `${i}/${d}`, d];
    switch (kod) {
      case 'g-ts': { const p = 2 * (t.atis + 0.44 * o.sa[1]); return [p ? (100 * t.sayi) / p : null, mb(t.atis) >= 5, undefined, p]; }
      case 'g-efg': return [t.atis ? (100 * (o.iki[0] + 1.5 * o.uc[0])) / t.atis : null, mb(t.atis) >= 5, undefined, t.atis];
      case 'g-iki': return yuzde(o.iki, 3);
      case 'g-uc': return yuzde(o.uc, 2.5);
      case 'g-sa': return yuzde(o.sa, 2);
      case 'g-astk': return [t.tk ? t.ast / t.tk : null, mb(t.ast) >= 2.5, `${t.ast}/${t.tk}`, t.ast];
      // Yedekten en az eşik kadar maç (liderlerdeki maç eşiği)
      case 'g-yedek': { const y = o.top?.yedek; return y?.[0] ? [y[1] / y[0], y[0] >= esik, `yedekten ${y[0]} maç`, y[0]] : [null, false]; }
      case 'g-pay': return [o.top?.takimSayi ? (100 * t.sayi) / o.top.takimSayi : null, true];
      case 'g-usg': { const x = takim[o.takim]; return [t.dk && x.bitiris ? (100 * t.bitiris * (x.dk / 5)) / (t.dk * x.bitiris) : null, true]; }
      default: { const v = { 'g-s30': t.sayi, 'g-r30': t.rib, 'g-a30': t.ast }[kod]; return [t.dk ? (30 * v) / t.dk : null, true]; }
    }
  };
  const liste = [], az = [];
  for (const x of oynayan) {
    const { o, t } = x;
    if (!aktif(o.id) || (yalnizYerli && (!turkMu(o.id) || devsirmeMi(o.id, o.ad)))) continue;
    const [deger, yeter, alt, esit] = hesap(x);
    if (deger == null) continue;
    (yeter && o.mac >= esik && t.dk / o.mac >= OYUNCU_GELISMIS_DK ? liste : az).push({ id: o.id, ad: o.ad, takim: o.takim, mac: o.mac, deger, alt, atis: null, es: [esit ?? o.mac, o.mac] });
  }
  const sirala = esitlikli(kod === 'g-astk' ? 2 : 1);
  return { liste: liste.sort(sirala), az: az.sort(sirala) };
}
// ---------- Oyuncu liderleri, FIBA (kullanıcı 2026-12-23: basket faul, boyalı alan…): veri/uret.py oyuncu_ileri_uret ----------
// [ad, alan (oyuncu-ileri.json), toplam mı (değilse maç başı), açıklama]
const OYUNCU_FIBA = {
  'f-ba': ['Boyalı alandan sayı', 'ba', 0], 'f-hh': ['Hızlı hücum sayısı', 'hh', 0], 'f-is': ['İkinci şans sayısı', 'is', 0],
  'f-tks': ['Top kaybından sayı', 'tks', 0, 'Rakibin top kaybından sonra attığı sayı'],
  'f-and1': ['Basket faul', 'and1', 1, 'İsabetli şutta faul alıp tek serbest atış kazandığı (and-one), sezon toplamı'],
  'f-and1v': ['Basket faul veren', 'and1v', 1, 'Rakibe basket + faul verdiği, sezon toplamı'],
  'f-smac': ['Smaç', 'smac', 1, 'Sezon toplamı'], 'f-fy': ['Faul yaptırma', 'fy', 0, 'Rakiplerin ona yaptığı faul'],
  'f-bly': ['Blok yeme', 'bly', 1, 'Şutunun bloklandığı, sezon toplamı'],
  // kullanıcı 2026-12-23 ("hepsini ekle")
  'f-cs': ['Clutch sayı', 'cs', 1, 'Son 5 dakikada (4. çeyrek ve uzatma), fark 5 ve altıyken attığı sayı'],
  'f-c4': ['4. çeyrek sayısı', 'c4', 0, '4. çeyrekte attığı sayı (uzatma hariç)'],
  'f-ch': ['Hücum faulü aldırma', 'ch', 1, 'Rakibe yaptırdığı hücum faulü (charge dahil), sezon toplamı'],
  'f-tf': ['Teknik faul', 'tf', 1, 'Sezon toplamı'],
};
// Oranlar (Toplam düğmesi yok): [ad, açıklama, hesap(o: oyuncular.json, f: oyuncu-ileri satırı {alan: değer}, b: şut bölgeleri) -> [i, d],
// maç başı en az deneme]. Kod "o-…", eşik liderlerdeki maç sayısı.
const OYUNCU_ORAN = {
  'o-csy': ['Clutch isabet', 'Son 5 dakikada, fark 5 ve altıyken 2 ve 3 sayılık isabeti', (o, f) => f && [f.csi, f.csd], 0.6],
  'o-asz': ['Kendi yarattığı basket', 'İsabetli şutlarının asistsiz olanları', (o, f) => f && [f.asz, f.asl + f.asz], 3],
  'o-k': ['Pota altı %', 'Potaya 2,5 metre içinden, turnike ve smaçlar', (o, f, b) => b?.k, 2],
  'o-o': ['Orta mesafe %', 'Boyalı alan dışından 2 sayılık', (o, f, b) => b?.o, 1.2],
  'o-kc': ['Köşe üçlük %', 'Köşeden 3 sayılık', (o, f, b) => b?.kc, 0.6],
};
function oranLiderler(lig, kod, esik, oyuncular, rehberHam, yalnizYerli) {
  const d = S.oyuncuIleri[lig] ?? {}, [, , hesap, enAz] = OYUNCU_ORAN[kod];
  if (!Object.keys(d.oyuncular ?? {}).length) return { liste: [], az: [], bos: true };
  const aktif = aktifBulucu(rehberHam), turkMu = turkBulucu(rehberHam), liste = [], az = [];
  for (const o of oyuncular) {
    if (!o.mac || !aktif(o.id) || (yalnizYerli && (!turkMu(o.id) || devsirmeMi(o.id, o.ad)))) continue;
    const v = d.oyuncular?.[o.id], f = v && Object.fromEntries(d.alanlar.map((a, i) => [a, v[i]]));
    const [i, n] = hesap(o, f, d.bolge?.[o.id]) ?? [0, 0];
    if (!n) continue;
    const mac = kod === 'o-csy' || kod === 'o-asz' ? (f?.mac ?? 0) : o.mac; // FIBA akışından olanlarda FIBA'daki maç sayısı
    (mac >= esik && n / mac >= enAz ? liste : az).push({ id: o.id, ad: o.ad, takim: o.takim, mac, deger: (100 * i) / n, alt: `${i}/${n}`, atis: null, es: [n, mac] });
  }
  const sirala = esitlikli();
  return { liste: liste.sort(sirala), az: az.sort(sirala) };
}
// Asist ikilileri (oyuncu-ileri.json ikili: [asist yapan, atan, takım, asist]): kimin kime kaç asist yaptığı; Yerli: ikisi de yerli
function ikiliKarti(lig, kac, yerli) {
  const d = S.oyuncuIleri[lig], oyuncular = ligVerisi(lig, 'oyuncular'), rh = S.rehber[lig];
  if (!d || !oyuncular || !rh) return '<p class="bos">Yükleniyor…</p>';
  if (!d.ikili?.length) return '<p class="bos">Henüz veri yok</p>';
  const ad = new Map(oyuncular.map(o => [String(o.id), o.ad])), mac = new Map(oyuncular.map(o => [String(o.id), o.mac])), turkMu = turkBulucu(rh), aktif = lisansBulucu(rh);
  const uygun = id => aktif(id) && (!yerli || (turkMu(id) && !devsirmeMi(id, ad.get(id))));
  const liste = d.ikili.filter(([a, b]) => ad.has(a) && ad.has(b) && uygun(a) && uygun(b))
    .map(x => ({ x, deger: x[3], ad: ad.get(x[0]), es: [-Math.min(mac.get(x[0]), mac.get(x[1]))] })).sort(esitlikli()).slice(0, kac).map(k => k.x);
  return `<ol class="lider-listesi">${liste.map(([a, b, t, n], i) => `<li><span class="no">${i + 1}</span>
    <span class="ad"><a href="#/oyuncu/${lig}/${a}" class="oyuncu-link"><b>${esc(ad.get(a))}</b></a><span class="ikili-atan"><span class="soluk">→ </span><a href="#/oyuncu/${lig}/${b}" class="oyuncu-link"><b>${esc(ad.get(b))}</b></a></span><small><a href="#/takim/${lig}/${t}">${esc(takimKisa(lig, t))}</a></small></span>
    <span class="deger">${n}<small class="mb-deger">asist</small></span></li>`).join('')}</ol>`;
}
function fibaLiderler(lig, kod, esik, oyuncular, rehberHam, yalnizYerli, toplamMi) {
  const d = S.oyuncuIleri[lig];
  if (!d?.oyuncular || !Object.keys(d.oyuncular).length) return { liste: [], az: [], bos: true };
  const [, alan] = OYUNCU_FIBA[kod], i = d.alanlar.indexOf(alan), toplam = toplamMi;
  const aktif = aktifBulucu(rehberHam), turkMu = turkBulucu(rehberHam), bilgi = new Map(oyuncular.map(o => [String(o.id), o]));
  const liste = [], az = [];
  for (const [id, v] of Object.entries(d.oyuncular)) {
    const o = bilgi.get(id), n = v[0];
    if (!o || !n || !aktif(id) || (yalnizYerli && (!turkMu(id) || devsirmeMi(id, o.ad)))) continue;
    const top = v[i];
    if (!top) continue; // hiç yapmayan listeye girmez
    (n >= esik ? liste : az).push({ id, ad: o.ad, takim: o.takim, mac: n, deger: toplam ? top : top / n, tam: toplam, alt: toplam ? `${sayi(top / n)} / maç` : `toplam ${top}`, atis: null, es: [toplam ? -n : n] });
  }
  const sirala = esitlikli();
  return { liste: liste.sort(sirala), az: az.sort(sirala) };
}
// Maç başı / Toplam düğmesi (kullanıcı 2026-12-23: "bütün lider değerleri için bir toplam tuşu"). Toplamda da maç eşiği var (kullanıcı 2026-12-23: liderlere girmek için en az şu kadar maç).
// Varsayılan: +/-, 3 sayılık ve OYUNCU_FIBA'da toplam olanlar toplam, diğerleri maç başı. Oranlarda (g-…) düğme yok.
// [ad, açıklama, Toplam varsayılan mı]. Serbest atış kazanma (kullanıcı 2026-12-23 "maç başı yok burda niye"): oran yerine maç başı
// kazandığı serbest atış (deneme), Toplam düğmeli
const EK_TOPLAM = { y20: ['20+ sayılık maç', 'Sezonda 20 ve üstü sayı attığı maç', 1], dd: ['Double-double', 'Sayı, ribaund, asist, top çalma, bloktan ikisinde 10+', 1],
  sad: ['Serbest atış kazanma', 'Kazandığı serbest atış (deneme sayısı)', 0] };
const toplamVarsayilan = kod => kod === 'pm' || kod === 'uc' || !!EK_TOPLAM[kod]?.[2] || !!OYUNCU_FIBA[kod]?.[2];
const toplamDugmeli = kod => !/^[go]-/.test(kod) && kod !== 'ikili';
const liderToplamMi = (lig, kod) => S.ui.liderToplam?.[`${lig}|${kod}`] ?? toplamVarsayilan(kod);
function oyuncuToplamDegeri(o, kod) {
  const t = o.top ?? {}, n = o.mac, yaklasik = k => t[k] ?? Math.round((o[k] ?? 0) * n); // eski oyuncular.json'da yalnız ort
  switch (kod) {
    case 'sayi': return 2 * o.iki[0] + 3 * o.uc[0] + o.sa[0];
    case 'uc': return o.uc[0];
    case 'pm': return o.pm;
    case 'dk': return Math.round((t.sn ?? o.dk * n * 60) / 60);
    case 'tcblk': return yaklasik('tc') + yaklasik('blk');
    case 'y20': case 'dd': return t[kod] ?? 0;
    case 'sad': return o.sa[1];
    default: return yaklasik(kod);
  }
}
function degerLiderleri(kod, esik, oyuncular, rehberHam, yalnizYerli, toplamMi) {
  const aktif = aktifBulucu(rehberHam), turkMu = turkBulucu(rehberHam), liste = [], az = [];
  const yaz = v => (kod === 'pm' ? `${v > 0 ? '+' : ''}${sayi(v)}` : sayi(v));
  for (const o of oyuncular) {
    if (!o.mac || !aktif(o.id) || (yalnizYerli && (!turkMu(o.id) || devsirmeMi(o.id, o.ad)))) continue;
    const top = oyuncuToplamDegeri(o, kod), mb = top / o.mac;
    (o.mac >= esik ? liste : az).push({ id: o.id, ad: o.ad, takim: o.takim, mac: o.mac, deger: toplamMi ? top : mb, tam: toplamMi,
      alt: toplamMi ? `${yaz(mb)} / maç` : `toplam ${kod === 'pm' ? isaretli(top) : top}`, atis: null, es: oyuncuEsitlik(kod, o, toplamMi) });
  }
  const sirala = esitlikli();
  return { liste: liste.sort(sirala), az: az.sort(sirala) };
}
// Liderlerin grupları (kullanıcı 2026-12-23: "sayfayı açınca bir sürü şey çıkıyor"): bir seferde bir grup açık. Kodlar: liderler.json
// kategorisi (sayi…), OYUNCU_GELISMIS (g-…), OYUNCU_FIBA (f-…). g- ve f- kartları (eskiden Gelişmiş) yalnız giriş yapan üyelere.
const LIDER_GRUPLARI = [['one', 'Öne çıkanlar'], ['hucum', 'Hücum'], ['ribpas', 'Ribaund ve pas'], ['savunma', 'Savunma'], ['isabet', 'İsabet'], ['kritik', 'Kritik anlar'], ['diger', 'Diğer']];
const OYUNCU_GRUP = {
  one: ['sayi', 'rib', 'ast', 'vp'],
  hucum: ['sayi', 'uc', 'f-ba', 'f-and1', 'f-hh', 'f-is', 'f-tks', 'f-smac', 'f-fy', 'sad', 'o-asz', 'f-bly'],
  ribpas: ['rib', 'hr', 'ast', 'ikili', 'tk', 'g-astk'],
  savunma: ['tc', 'blk', 'tcblk', 'f-ch', 'faul', 'f-and1v'],
  isabet: ['g-ts', 'g-efg', 'g-iki', 'g-uc', 'g-sa', 'o-k', 'o-o', 'o-kc'],
  kritik: ['f-cs', 'o-csy', 'f-c4'],
  diger: ['vp', 'dk', 'pm', 'y20', 'dd', 'g-usg', 'g-pay', 'g-yedek', 'f-tf'],
};
const uyeKarti = kod => /^[gfo]-/.test(kod) || kod === 'ikili';
const liderGrubu = (v, gruplar = LIDER_GRUPLARI) => (gruplar.some(([k]) => k === v) ? v : 'one');
// ---------- En verimli dizilişler (kullanıcı 2026-12-23): takım sayfasında ve Liderler > Takımlar > Dizilişler ----------
// dizilis.json: takımın sahadaki 5'lileri [oyuncular, saniye, atılan, yenilen, maç] (FIBA oyun akışından). 2'li–4'lüler 5'lilerin
// alt kümeleri toplanarak. Verimlilik: 40 dakikada net sayı farkı. Listeye girmek için takımın maçı başına DIZILIS_DK kadar
// birlikte süre.
// Listeye girmek için takımın maçı başına birlikte en az şu kadar dakika (kullanıcı 2026-12-23: "maç başı belirli dakika, sen belirle")
const DIZILIS_DK = { 2: 10, 3: 7, 4: 5, 5: 3 };
const dizilisNotu = (k, mac) => `Birlikte sahadayken 40 dakikada net sayı farkı · en az maç × ${DIZILIS_DK[k]} dk birlikte (${mac ? `${mac} maçta ${mac * DIZILIS_DK[k]}` : `ör. 15 maçta ${15 * DIZILIS_DK[k]}`} dk) · altta toplam ve maç başı dakika, +/-`;
const DIZILIS_ADI = { 2: "2'liler", 3: "3'lüler", 4: "4'lüler", 5: "5'liler" };
function altKumeler(dizi, k, bas = 0, secili = [], cikti = []) {
  if (secili.length === k) { cikti.push(secili.slice()); return cikti; }
  for (let i = bas; i < dizi.length; i++) { secili.push(dizi[i]); altKumeler(dizi, k, i + 1, secili, cikti); secili.pop(); }
  return cikti;
}
function verimliDizilisler(lig, takimlar, k) {
  const d = S.dizilis[lig]?.takimlar;
  yukle(S.rehber, lig, rehberAdresi(lig));
  yukle(S.oyuncuIleri, lig, `data/${lig}/oyuncu-ileri.json`, { bosDeger: {} });
  if (!d || !S.rehber[lig] || !S.oyuncuIleri[lig]) return null;
  // Eşik: maç sayısı × DIZILIS_DK (kullanıcı 2026-12-23: "2'liler en az 10 dk, 15 maç oldu 150 dk, altında kalan giremesin; yeni
  // Mersin girebilsin"). Maç sayısı: takımın maçı, sonradan gelen oyuncuda kendi FIBA maç sayısı (ikilinin en az oynayanı); en az 5 maçlık
  // süre (az oynayan yedeklerin 3 dakikalık 5'lileri girmesin)
  const oyMac = id => S.oyuncuIleri[lig].oyuncular?.[id]?.[0];
  // Ligde lisansı olmayan oyuncu olan diziliş listeye girmez (kullanıcı 2026-12-23: Mersin dağıldı). Takım değiştirenin eski takımındaki
  // dizilişleri sayılır (kullanıcı: "Alp, Pinkins Mersin'deydi şimdi Antep'te, iki takımdaki verileri de sayılsın")
  const aktif = lisansBulucu(S.rehber[lig]);
  const sonuc = [];
  for (const t of takimlar) {
    const besliler = d[t] ?? [];
    const toplam = besliler.reduce((a, x) => a + x[1], 0), takimMac = Math.max(1, Math.round(toplam / 2400)); // uzatmalar küçük pay
    const birikim = new Map();
    for (const [oy, sn, at, ye] of besliler) for (const alt of altKumeler([...oy].sort(), k)) {
      const anah = alt.join(',');
      const x = birikim.get(anah) ?? birikim.set(anah, { oy: alt, sn: 0, at: 0, ye: 0, takim: t }).get(anah);
      x.sn += sn; x.at += at; x.ye += ye;
    }
    for (const x of birikim.values()) {
      // Maç başı dakika (kullanıcı 2026-12-23): toplam süre ÷ maç (takımın maçı; sonradan gelende kendi maç sayısı)
      const mac = Math.min(takimMac, ...x.oy.map(id => oyMac(id) ?? takimMac));
      if (x.oy.every(aktif) && x.sn >= DIZILIS_DK[k] * 60 * Math.max(5, mac)) sonuc.push({ ...x, mac, net40: ((x.at - x.ye) * 2400) / x.sn });
    }
  }
  return sonuc.sort((a, b) => yuvarla(b.net40) - yuvarla(a.net40) || b.sn - a.sn); // eşitse birlikte çok oynayan üstte
}
const soyadi = ad => { const k = String(ad ?? '').trim().split(/\s+/); return /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(k.at(-1) ?? '') && k.length > 2 ? k.slice(-2).join(' ') : k.at(-1); };
function dizilisListesiHtml(lig, liste, kac, k, takimGoster) {
  const oyuncular = ligVerisi(lig, 'oyuncular');
  if (!liste || !oyuncular) return '<p class="bos">Yükleniyor…</p>';
  if (!liste.length) return '<p class="bos">Henüz veri yok</p>';
  const ad = new Map(oyuncular.map(o => [String(o.id), o.ad]));
  const isim = id => esc(k === 2 ? ad.get(id) ?? id : soyadi(ad.get(id) ?? id));
  return `<ol class="lider-listesi">${liste.slice(0, kac).map((x, i) => `<li><span class="no">${i + 1}</span>
    <span class="ad"><b>${x.oy.map(id => `<a href="#/oyuncu/${lig}/${id}" class="oyuncu-link">${isim(id)}</a>`).join(' · ')}</b><small>${takimGoster ? `<a href="#/takim/${lig}/${x.takim}">${esc(takimKisa(lig, x.takim))}</a> · ` : ''}${Math.round(x.sn / 60)} dk (maç başı ${sayi(x.sn / 60 / x.mac)}) · ${isaretli(x.at - x.ye)}</small></span>
    <span class="deger">${x.net40 > 0 ? '+' : ''}${sayi(x.net40)}<small class="mb-deger">/ 40 dk</small></span></li>`).join('')}</ol>`;
}
function dizilisKarti(lig, takimlar, k, takimGoster, anahtar) {
  yukle(S.dizilis, lig, `data/${lig}/dizilis.json`, { bosDeger: { takimlar: {} } });
  return `<div class="kart" style="margin:0"><div class="baslik-satir"><h3>En verimli ${DIZILIS_ADI[k]}</h3><span class="kart-dugmeler"><span class="sag">${kartAcDugme(anahtar)}</span></span></div>
    ${kartNotu(dizilisNotu(k), lig)}${dizilisListesiHtml(lig, verimliDizilisler(lig, takimlar, k), kartKac(anahtar), k, takimGoster)}</div>`;
}
const grupSecimi = (is, secili, gruplar = LIDER_GRUPLARI) => `<div class="ld-gruplar">${gruplar.map(([k, ad]) => `<button class="ld-sec${secili === k ? ' aktif' : ''}" data-is="${is}" data-id="${k}">${ad}</button>`).join('')}</div>`;
const gelismisYazisi = (kod, v) => (kod === 'g-yedek' ? sayi(v) : kod === 'g-astk' ? v.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : /^g-.*30$/.test(kod) ? sayi(v) : `%${sayi(v)}`);
// En değerli +/- (kullanıcı 2026-12-13, +/- sayfasında): oyuncu sahadayken takımın farkı (+/-) − kenardayken farkı (maç farkı − +/-).
// Sezon: maç başı (oyuncular.json top.etki), liderlerdeki maç eşiği ve maç başı 15 dakika; hafta: o hafta en az 15 dakika.
// TBF'de lisanslı görünse de takımdan ayrılan oyuncular elle (kullanıcı 2026-12-13: Washington)
const LISANSSIZ_ELLE = new Set(['777502']);
function degerliListesi(lig, donem, ters = false) {
  const oyuncular = ligVerisi(lig, 'oyuncular'), l = ligVerisi(lig, 'liderler'), t = ligVerisi(lig, 'tablo'); // tablo: takım adları
  yukle(S.rehber, lig, rehberAdresi(lig));
  S.etkiHafta ??= {};
  if (donem !== 'sezon') yukle(S.etkiHafta, lig, `data/${lig}/etki-hafta.json`, { bosDeger: { haftalar: {} } });
  if (!oyuncular || !l || !t || !S.rehber[lig] || (donem !== 'sezon' && !S.etkiHafta[lig])) return null;
  const aktif = aktifBulucu(S.rehber[lig]);
  const uygun = id => aktif(id) && !LISANSSIZ_ELLE.has(String(id));
  let liste;
  if (donem === 'sezon') {
    liste = oyuncular.filter(o => o.top?.etki && o.mac >= l.esik && o.top.sn / o.mac >= OYUNCU_GELISMIS_DK * 60 && uygun(o.id))
      .map(o => ({ id: o.id, ad: o.ad, takim: o.takim, mac: o.mac, deger: (o.top.etki[0] - o.top.etki[1]) / o.mac, sahada: o.top.etki[0] / o.mac, kenarda: o.top.etki[1] / o.mac, es: [o.mac] }));
  } else {
    const adlar = new Map(oyuncular.map(o => [String(o.id), o.ad]));
    liste = Object.entries(S.etkiHafta[lig].haftalar?.[donem] ?? {})
      .filter(([id, [, , sn]]) => sn >= OYUNCU_GELISMIS_DK * 60 && uygun(id))
      .map(([id, [pm, fark, sn, n, takim]]) => ({ id, ad: adlar.get(id) ?? id, takim, mac: n, deger: 2 * pm - fark, sahada: pm, kenarda: fark - pm, es: [sn] }));
  }
  return liste.sort(esitlikli(1, ters ? -1 : 1)).slice(0, 10).map((x, i) => ({ ...x, sira: i + 1 }));
}
function liderListesi(lig, k0, kac, eslesme = () => 0) {
  const uygun = bireyselUygunBulucu(lig);
  if (!uygun) return '<p class="bos">Yükleniyor…</p>';
  const k = { ...k0, liste: k0.liste.filter(x => uygun(x.id)), az: (k0.az ?? []).filter(x => uygun(x.id)) };
  if (!k.liste.length && k0.liste.length && !k.az.length) return '<p class="bos">Şartı tutan oyuncu yok</p>';
  const deger = x => (k.tur === 'fiba' ? `${k.id === 'pm' ? (x.tam ? isaretli(x.deger) : `${x.deger > 0 ? '+' : ''}${sayi(x.deger)}`) : x.tam ? x.deger : sayi(x.deger)}<small class="mb-deger">${x.alt}</small>` : k.tur === 'gelismis' ? `${gelismisYazisi(k.id, x.deger)}${x.alt ? `<small class="mb-deger">${x.alt}</small>` : ''}` : k.tur === 'atis' ? `${x.atis[0]}<small class="soluk" style="font-weight:400"> / ${x.atis[1]}</small>` : k.tur === 'toplam' ? isaretli(x.deger) : sayi(x.deger));
  if (!k.liste.length) return `<p class="bos">${k.bos ? 'Henüz veri yok' : k.az?.length ? 'Yeterli maçı olan yok' : 'Yükleniyor…'}</p>`;
  const satir = (x, i) => `<li class="${KIYAS_SINIF[eslesme(x, i)]}"><span class="no">${i === Infinity ? '–' : i + 1}</span>
    <span class="ad"><a href="#/oyuncu/${lig}/${x.id}" class="oyuncu-link"><b>${esc(x.ad)}</b></a><small><a href="#/takim/${lig}/${x.takim}">${esc(takimKisa(lig, x.takim))}</a> · ${x.mac} maç</small></span>
    <span class="deger">${deger(x)}${['uc', 'pm'].includes(k.id) && k.tur !== 'fiba' ? `<small class="mb-deger">${macBasiLider(k.id, x)} / maç</small>` : ''}</span></li>`;
  // Aranan oyuncular görünen listede yoksa kendi sıralarıyla alta eklenir
  const ekler = [...k.liste.map((x, i) => [x, i]), ...(k.az ?? []).map(x => [x, Infinity])].filter(([x, i]) => i >= kac && eslesme(x, i));
  return `<ol class="lider-listesi">${k.liste.slice(0, kac).map(satir).join('')}${ekler.length ? `<li class="tl-ayrac">…</li>${ekler.map(([x, i]) => satir(x, i)).join('')}` : ''}</ol>`;
}

// Liderler sekmesi: Oyuncular (liderler.json) | Takımlar (takımların istatistiklerinden, ilk 5)
function liderlerKarti(lig) {
  const tur = S.ui.liderTur === 'takim' ? 'takim' : 'oyuncu';
  const secim = `<div class="ld-tur"><span class="ld-dugmeler">${[['oyuncu', 'Oyuncular'], ['takim', 'Takımlar']].map(([k, ad]) => `<button class="ld-sec${tur === k ? ' aktif' : ''}" data-is="ld-tur" data-id="${k}">${ad}</button>`).join('')}</span></div>`;
  return secim + (tur === 'takim' ? takimLiderleriKarti(lig) : oyuncuLiderleriKarti(lig));
}

// ---------- Takım liderleri: her istatistikte ilk 5 takım, maç başı ortalama ya da sezon toplamı ----------
// Kaynak: takimlar.json (oyuncuların kutu skor toplamı, kutuMac), takim-istatistik.json (takım ribaundu / takım top kaybı;
// ribaund ve top kaybına eklenir), ileri-istatistik.json (boyalı alan, hızlı hücum, ikinci şans, top kaybından ve yedeklerden
// sayı; maç maç), tablo.json (yenilen sayı). yon -1: az olan üstte.
// [kod, ad, yön, grup, izin] grup: 't' temel, 'g' gelişmiş (kullanıcı 2026-11-27: Temel / Gelişmiş düğmesiyle ayrı).
// izin: kartta "İzin verilen" düğmesi olur; basınca aynı istatistik rakiplerin o takıma karşı yaptığıyla sıralanır (yön ters döner:
// rakibe az ribaund verdiren üstte; top kaybı ve faulde rakibe çok yaptıran üstte). Sayı kartında izin verilen = yenilen sayı.
const TAKIM_LIDER = [
  ['sayi', 'Sayı', 1, 't', 1], ['rib', 'Ribaund', 1, 't', 1], ['hr', 'Hücum ribaundu', 1, 't', 1], ['sr', 'Savunma ribaundu', 1, 't', 1],
  ['ast', 'Asist', 1, 't', 1], ['tc', 'Top çalma', 1, 't', 1], ['blk', 'Blok', 1, 't', 1], ['tk', 'Top kaybı', -1, 't', 1],
  ['vp', 'Verimlilik', 1, 't', 1], ['iki%', '2 sayı %', 1, 't', 1], ['ucI', 'Üçlük isabeti (adet)', 1, 't', 1], ['uc%', '3 sayı %', 1, 't', 1],
  ['sa%', 'Serbest atış %', 1, 't', 1], ['faul', 'Faul', -1, 't', 1],
  ['hv', 'Hücum verimliliği', 1, 'g'], ['sv', 'Savunma verimliliği', -1, 'g'],
  ['net', 'Net verimlilik', 1, 'g'], ['tempo', 'Tempo', 1, 'g'], ['efg', 'Etkili isabet (eFG%)', 1, 'g', 1],
  ['ts', 'Gerçek isabet (TS%)', 1, 'g', 1], ['astk', 'Asist / top kaybı', 1, 'g', 1], ['astor', 'Asistli basket oranı', 1, 'g', 1],
  ['ba', 'Boyalı alan sayısı', 1, 'g', 1], ['hh', 'Hızlı hücum sayısı', 1, 'g', 1], ['is', 'İkinci şans sayısı', 1, 'g', 1],
  ['tks', 'Top kaybından sayı', 1, 'g', 1], ['benc', 'Yedeklerden sayı', 1, 'g', 1],
  ['hro', 'Hücum ribaundu yüzdesi', 1, 'g', 1], ['tko', 'Top kaybı yüzdesi', -1, 'g', 1], ['ucp', 'Üçlük payı', 1, 'g', 1],
  // Yerli oyuncuların maç başı sayısı ve süresi (kullanıcı 2026-12-12; süre yalnız BSL'de); devşirmeler takımda yerli sayılır
  // (kullanıcı 2026-12-19), oyuncu listelerinde değil
  ['yerliSayi', 'Yerli sayısı', 1, 'g'], ['yerliSure', 'Yerlilere süre', 1, 'g', 0, 'bsl'],
  // kullanıcı 2026-12-14: rotasyon derinliği ve skor dağılımı
  ['yedekSure', 'Yedeklerin süre payı', 1, 'g'], ['skorcu', '10+ sayı ortalayan oyuncu', 1, 'g'],
  // kullanıcı 2026-12-23 ("hepsini ekle"): maçın akışı (FIBA) ve oyuncu-ileri.json takım toplamları
  ['cekis', 'Çekişmeli maçlar', 1, 'g'], ['geri10', 'Geri dönüş', 1, 'g'], ['c4', '4. çeyrek sayısı', 1, 'g', 1],
  ['lider', 'Önde geçen süre', 1, 'g'], ['fark', 'En büyük fark', 1, 'g'], ['seri', 'En uzun seri', 1, 'g'],
  ['degisim', 'Liderlik değişimi', 1, 'g'], ['esitlik', 'Eşitlik', 1, 'g'],
  ['ch', 'Hücum faulü aldırma', 1, 'g'], ['tf', 'Teknik faul', 1, 'g'],
];
// Takım liderlerinin grupları (oyuncularla aynı düğmeler); TAKIM_LIDER'deki 'g' kartları yalnız giriş yapan üyelere
const TAKIM_GRUP = {
  one: ['sayi', 'rib', 'ast', 'vp'],
  hucum: ['sayi', 'ucI', 'ba', 'hh', 'is', 'tks', 'benc', 'hv', 'tempo', 'ucp'],
  ribpas: ['rib', 'hr', 'sr', 'hro', 'ast', 'astk', 'astor', 'tk', 'tko'],
  savunma: ['tc', 'blk', 'ch', 'faul', 'sv', 'net'],
  isabet: ['iki%', 'uc%', 'sa%', 'efg', 'ts'],
  kritik: ['cekis', 'geri10', 'c4', 'lider', 'fark', 'seri', 'degisim', 'esitlik'],
  diger: ['vp', 'yerliSayi', 'yerliSure', 'yedekSure', 'skorcu', 'tf'],
};
// Oran ve ortalamalardan oluşan takım kartları: Toplam düğmesi yok
const TAKIM_ORAN = new Set(['cekis', 'geri10', 'fark', 'seri', 'iki%', 'uc%', 'sa%', 'efg', 'ts', 'astor', 'hro', 'tko', 'ucp', 'yedekSure', 'hv', 'sv', 'net', 'tempo', 'astk', 'skorcu', 'yerliSayi', 'yerliSure']);
const YUZDE_LIDER = new Set(['iki%', 'uc%', 'sa%', 'efg', 'ts', 'astor', 'hro', 'tko', 'ucp', 'yedekSure']);
// Başlığın üzerine gelince açıklama
const TAKIM_EK_ACIKLAMA = { cekis: '5 sayı ve altı farkla biten maçlarda galibiyet yüzdesi (en az 3 maç)', geri10: '10 ve üstü sayı geriden gelip kazandığı maç', c4: '4. çeyrekte attığı sayı (uzatma hariç)', lider: 'Maç başı önde geçirdiği süre', fark: 'Maç başı ulaştığı en büyük fark (ortalama)', seri: 'Maç başı en uzun sayı serisi (ortalama, ör. 12-0)', degisim: 'Maç başı liderliğin el değiştirmesi', esitlik: 'Maç başı skorun eşitlenmesi', ch: 'Rakibe yaptırdığı hücum faulü (charge dahil)', tf: 'Oyuncu, koç ve kulübe teknikleri' };
const TAKIM_LIDER_ACIKLAMA = { yedekSure: 'Takımın oyuncu süresinin yedeklere düşen payı', skorcu: 'Maç başı 10 ve üstü sayı ortalayan oyuncu sayısı (takımın maçlarının en az yarısında oynamış)', yerliSayi: 'Yerli oyuncuların maç başı sayısı (devşirmeler dahil)', yerliSure: 'Yerli oyuncuların maç başı toplam süresi (devşirmeler dahil)', hv: '100 hücumda atılan sayı', sv: '100 hücumda yenilen sayı', net: 'Hücum verimliliği − savunma verimliliği', tempo: 'Maç başı hücum sayısı', efg: 'Üçlükler 1,5 sayılık atış sayılır', ts: 'Serbest atışlar da hesaba katılır', astor: 'İsabetli basketlerin asistli olanları', hro: 'Kaçan atışların geri alınanları', tko: '100 hücumda top kaybı', ucp: 'Atışların üçlük olanları' };
Object.assign(TAKIM_LIDER_ACIKLAMA, TAKIM_EK_ACIKLAMA);
const TAKIM_LIDER_KAC = 5; // her istatistikte ilk 5 takım; her kartın kendi "Tümü" düğmesi o kartı açar (kullanıcı 2026-11-27)
const ILERI_LIDER = ['ba', 'hh', 'is', 'tks', 'benc', 'lider', 'fark', 'seri', 'degisim', 'esitlik'];
function takimLiderVerisi(lig) {
  const t = ligVerisi(lig, 'takimlar');
  const tablo = ligVerisi(lig, 'tablo');
  yukle(S.takimIst, lig, `data/${lig}/takim-istatistik.json`, { bosDeger: {} });
  yukle(S.ileriIst, lig, `data/${lig}/ileri-istatistik.json`, { bosDeger: {} });
  yukle(S.oyuncuIleri, lig, `data/${lig}/oyuncu-ileri.json`, { bosDeger: {} });
  const ti = S.takimIst[lig], ii = S.ileriIst[lig], fiba = S.oyuncuIleri[lig]?.takimlar ?? {};
  if (!t || !tablo || !ti || !ii) return null;
  const biten = t.maclar.filter(m => m.durum === 'bitti');
  return t.takimlar.map(x => {
    const n = x.kutuMac ?? x.o;
    const top = { ...(x.toplam ?? Object.fromEntries(Object.entries(x.ort).map(([k, v]) => [k, Math.round(v * n)]))) };
    const ileri = Object.fromEntries(ILERI_LIDER.map(k => [k, 0])), ileriR = Object.fromEntries(ILERI_LIDER.map(k => [k, 0]));
    let ileriN = 0;
    const cekis = [0, 0]; // 5 sayı ve altı farkla biten maçlar: [galibiyet, mağlubiyet]
    for (const m of biten) {
      const taraf = m.ev === x.id ? 'ev' : m.dep === x.id ? 'dep' : null;
      if (!taraf) continue;
      const fk = (Number(m.evSkor) - Number(m.depSkor)) * (taraf === 'ev' ? 1 : -1);
      if (Math.abs(fk) <= 5 && fk) cekis[fk > 0 ? 0 : 1]++;
      const e = ti[m.id]?.[taraf];
      if (e) for (const k of ['rib', 'hr', 'sr', 'tk']) top[k] = (top[k] ?? 0) + (e[k] ?? 0);
      const d = ii[m.id]?.[taraf], dr = ii[m.id]?.[taraf === 'ev' ? 'dep' : 'ev'];
      if (d && dr) { ileriN++; for (const k of ILERI_LIDER) { ileri[k] += d[k] ?? 0; ileriR[k] += dr[k] ?? 0; } }
    }
    const sira = tablo.find(r => r.id === x.id);
    const r = x.rakipToplam;
    const yerliler = x.sure ? Object.values(x.sure.yerli) : null;
    const yerli = yerliler && { sayi: yerliler.reduce((a, v) => a + v[0], 0), sn: yerliler.reduce((a, v) => a + v[1], 0), toplamSn: x.sure.sn };
    const yedekPay = x.sure?.yedekSn != null && x.sure.sn ? (100 * x.sure.yedekSn) / x.sure.sn : null;
    const skorcu = x.kadro ? x.kadro.filter(o => o.mac >= Math.ceil(n / 2) && o.sayi >= 10).length : null;
    return {
      id: x.id, ad: x.ad, n, sira: sira?.sira ?? 99, ileriN, yenilen: sira?.yenilen ?? null, o: sira?.o ?? x.o, yerli, yedekPay, skorcu, cekis, fiba: fiba[x.id] ?? null,
      // Kendi istatistikleri ve rakiplerinin ona karşı yaptıkları (izin verilen; takimlar.json rakipToplam)
      kendi: { top, atis: x.atis, ileri },
      rakip: r ? { top: r, atis: { iki: r.iki, uc: r.uc, sa: r.sa }, ileri: ileriR } : null,
    };
  });
}
function takimLiderDegeri(x, kod, mod, izin = false) {
  const bol = (v, n) => (mod === 'ort' ? (n ? v / n : null) : v);
  const k = izin ? x.rakip : x.kendi;
  if (!k) return { deger: null };
  const { top, atis, ileri } = k;
  if (kod.endsWith('%')) {
    const [i, d] = atis[kod.slice(0, -1)] ?? [0, 0];
    return { deger: d ? (100 * i) / d : null, es: [d], alt: x.n ? `${sayi(i / x.n)}/${sayi(d / x.n)}` : '' };
  }
  if (kod === 'ucI') return { deger: bol(atis.uc[0], x.n), es: [atisOrani(atis.uc)] };
  if (kod === 'sayi' && izin) return { deger: x.yenilen == null ? null : bol(x.yenilen, x.o) };
  if (kod === 'yedekSure') return { deger: x.yedekPay };
  if (kod === 'cekis') { const [g, m] = x.cekis; return { deger: g + m >= 3 ? (100 * g) / (g + m) : null, ek: `${g}-${m}`, es: [g + m] }; } // en az 3 çekişmeli maç
  if (['geri10', 'c4', 'ch', 'tf'].includes(kod)) {
    const f = x.fiba;
    if (!f?.mac) return { deger: null };
    if (kod === 'geri10') return { deger: f.geri10 || null };
    return { deger: bol(kod === 'c4' && izin ? f.c4y : f[kod], f.mac) };
  }
  if (kod === 'lider' && ILERI_LIDER.includes(kod)) return { deger: x.ileriN ? bol(ileri.lider / 60, x.ileriN) : null };
  if (kod === 'skorcu') return { deger: x.skorcu };
  if (kod === 'yerliSayi') return { deger: x.yerli && x.n ? x.yerli.sayi / x.n : null };
  if (kod === 'yerliSure') return { deger: x.yerli && x.n ? x.yerli.sn / 60 / x.n : null, pay: x.yerli?.toplamSn ? (100 * x.yerli.sn) / x.yerli.toplamSn : null };
  if (ILERI_LIDER.includes(kod)) return { deger: x.ileriN ? bol(ileri[kod], x.ileriN) : null };
  // Gelişmiş: hücum sayısı ≈ atış denemesi + 0,44 × serbest atış denemesi − hücum ribaundu + top kaybı (sezon toplamı)
  const sb = (atis.iki[0] ?? 0) + (atis.uc[0] ?? 0), sd = (atis.iki[1] ?? 0) + (atis.uc[1] ?? 0);
  const hucum = sd + 0.44 * (atis.sa[1] ?? 0) - (top.hr ?? 0) + (top.tk ?? 0);
  const yenilen = x.yenilen == null ? null : (x.yenilen * x.n) / (x.o || x.n);
  if (kod === 'tempo') return { deger: x.n && hucum > 0 ? hucum / x.n : null };
  if (kod === 'hv') return { deger: hucum > 0 ? (100 * (top.sayi ?? 0)) / hucum : null };
  if (kod === 'sv') return { deger: hucum > 0 && yenilen != null ? (100 * yenilen) / hucum : null };
  if (kod === 'net') return { deger: hucum > 0 && yenilen != null ? (100 * ((top.sayi ?? 0) - yenilen)) / hucum : null };
  if (kod === 'efg') return { deger: sd ? (100 * (sb + 0.5 * (atis.uc[0] ?? 0))) / sd : null };
  if (kod === 'ts') { const p = 2 * (sd + 0.44 * (atis.sa[1] ?? 0)); return { deger: p ? (100 * (top.sayi ?? 0)) / p : null }; }
  if (kod === 'hro') { const p = (top.hr ?? 0) + ((izin ? x.kendi : x.rakip)?.top.sr ?? NaN); return { deger: p ? (100 * (top.hr ?? 0)) / p : null }; }
  if (kod === 'tko') return { deger: hucum > 0 ? (100 * (top.tk ?? 0)) / hucum : null };
  if (kod === 'ucp') return { deger: sd ? (100 * (atis.uc[1] ?? 0)) / sd : null };
  if (kod === 'astk') return { deger: top.tk ? (top.ast ?? 0) / top.tk : null };
  if (kod === 'astor') return { deger: sb ? (100 * (top.ast ?? 0)) / sb : null };
  return { deger: bol(top[kod] ?? 0, x.n) };
}
// Oyuncu liderleri ve rekor kartları ilk 5; kartın "Tümü" düğmesi 10'a açar (kullanıcı 2026-11-27)
const kartKac = anahtar => (S.ui.kartAcik?.[anahtar] ? 10 : 5);
const kartAcDugme = anahtar => `<button class="tl-ac${S.ui.kartAcik?.[anahtar] ? ' aktif' : ''}" data-is="kart-ac" data-id="${anahtar}">${S.ui.kartAcik?.[anahtar] ? 'İlk 5' : 'Tümü'}</button>`;
function takimLiderleriKarti(lig) {
  const veri = takimLiderVerisi(lig);
  if (!veri) return '<p class="bos">Yükleniyor…</p>';
  // Maç başı; kartın Toplam düğmesiyle sezon toplamı (kullanıcı 2026-12-23; oranlarda düğme yok)
  S.ui.takimLiderToplam ??= {};
  const yaz = (kod, v) => (YUZDE_LIDER.has(kod) || kod === 'cekis' ? `%${sayi(v)}` : kod === 'yerliSure' || kod === 'lider' ? `${sayi(v)} dk` : kod === 'net' ? `${v > 0 ? '+' : ''}${sayi(v)}` : kod === 'astk' ? v.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : sayi(v));
  // Her kartın başlığında kendi düğmeleri: Tümü (bütün takımlar) ve İzin verilen (rakiplerin ona karşı yaptığı)
  S.ui.takimLiderAcik ??= {};
  S.ui.takimLiderIzin ??= {};
  const girisli = girisliMi(); // arama ve Gelişmiş yalnız giriş yapanlara
  const gruplar = [...LIDER_GRUPLARI, ['dizilis', 'Dizilişler']];
  const grup = liderGrubu(S.ui.takimLiderGrup, gruplar);
  if (grup === 'dizilis') {
    const takimlar = veri.map(x => x.id);
    return `${grupSecimi('ld-takim-grup', grup, gruplar)}${girisli ? `<div class="izgara esit">${[2, 3, 4, 5].map(k => dizilisKarti(lig, takimlar, k, true, `${lig}|dz|${k}`)).join('')}</div>` : `<div class="baslik-satir tl-ust" style="margin-bottom:8px">${girisDugmesi('Bütün istatistikler')}</div>`}`;
  }
  const tanim = new Map(TAKIM_LIDER.map(x => [x[0], x]));
  const kodlar = TAKIM_GRUP[grup].map(k => tanim.get(k)).filter(x => x && (!x[5] || x[5] === lig) && (girisli || x[3] !== 'g'));
  const kilitli = !girisli && TAKIM_GRUP[grup].some(k => tanim.get(k)?.[3] === 'g');
  // Takım ara (kullanıcı 2026-11-27): yazılan takım her kartta kendi sırasıyla görünür (ilk 5'te değilse altta "7. Takım")
  // Virgülle ikinci takım yazılınca iki takım kıyaslanır; ikincisi ayrı renkte (kullanıcı 2026-12-02)
  const bul = kiyasArama(girisli ? S.ui.takimLiderAra : '');
  const eslesme = x => bul([takimAdi(lig, x.id), takimKisa(lig, x.id)]);
  const satir = (r, sira) => `<li class="${KIYAS_SINIF[eslesme(r.x)]}"><span class="no">${sira}</span>
        <span class="ad"><a href="#/takim/${lig}/${r.x.id}" class="oyuncu-link" title="${esc(takimAdi(lig, r.x.id))}"><b>${esc(takimKisa(lig, r.x.id))}</b></a></span>
        <span class="deger"${r.alt ? ` title="Maç başı isabet/deneme: ${r.alt}"` : r.pay != null ? ` title="Takımın süresinin %${sayi(r.pay)}'i"` : ''}>${yaz(r.kod, r.deger)}${r.pay != null ? ` <small class="soluk">%${sayi(r.pay)}</small>` : ''}${r.ek ? ` <small class="soluk">${r.ek}</small>` : ''}</span></li>`;
  const ust = girisli ? `<input type="search" id="tl-ara" data-ui="takimLiderAra" placeholder="Takım ara, ikinci takım" value="${esc(S.ui.takimLiderAra ?? '')}" class="tl-ara">` : kilitli ? girisDugmesi('Bütün istatistikler') : '';
  return `${grupSecimi('ld-takim-grup', grup, gruplar)}${ust ? `<div class="baslik-satir tl-ust" style="margin-bottom:8px">${ust}</div>` : ''}
    <div class="izgara takim-lider-izgara">${kodlar.map(([kod, ad, yon0, , izinVar]) => {
      const anahtar = `${lig}|${kod}`;
      const toplamVar = !TAKIM_ORAN.has(kod), mod = toplamVar && S.ui.takimLiderToplam[anahtar] ? 'toplam' : 'ort';
      const acik = !!S.ui.takimLiderAcik[anahtar];
      const izin = !!izinVar && !!S.ui.takimLiderIzin[anahtar];
      const yon = izin ? -yon0 : yon0;
      const kac = acik ? Infinity : TAKIM_LIDER_KAC;
      // Eşitlikte (es yoksa) ortalamada çok maç oynayan, toplamda az maçta yapan; o da eşitse puan durumunda önde olan
      const topla = mod === 'toplam' || kod === 'geri10';
      const tum = veri.map(x => { const r = takimLiderDegeri(x, kod, mod, izin); return { x, kod, ad: x.ad, ...r, es: [...(r.es ?? [topla ? -yon * x.n : x.n]), yon * (r.deger ?? 0), -x.sira] }; })
        .filter(r => r.deger != null).sort(esitlikli(kod === 'astk' ? 2 : 1, yon));
      const liste = tum.slice(0, kac);
      // Aranan takım görünen listede yoksa sırasıyla alta eklenir
      const ekler = tum.map((r, i) => [r, i + 1]).filter(([r, sira]) => sira > liste.length && eslesme(r.x));
      const baslik = izin && kod === 'sayi' ? 'Yenilen sayı' : ad; // izin verilen durumu düğme (turuncu) ve kart kenarından belli
      return `<div class="kart takim-lider${acik ? ' acik' : ''}${izin ? ' izin' : ''}" style="margin:0"><div class="baslik-satir"><h3${TAKIM_LIDER_ACIKLAMA[kod] ? ` title="${TAKIM_LIDER_ACIKLAMA[kod]}"` : ''}>${esc(baslik)}${yon < 0 ? ' <small class="soluk">(en az)</small>' : ''}</h3>
        <span class="kart-dugmeler">${izinVar ? `<button class="tl-ac${izin ? ' aktif' : ''}" data-is="ld-takim-izin" data-id="${anahtar}" title="${izin ? 'Takımın yaptığı' : 'Rakiplerinin bu takıma karşı yaptığı'}">${izin ? 'Yaptığı' : 'İzin verilen'}</button>` : ''}
        <span class="sag">${toplamVar ? `<button class="tl-ac${mod === 'toplam' ? ' aktif' : ''}" data-is="ld-takim-toplam" data-id="${anahtar}" title="${mod === 'toplam' ? 'Maç başına dön' : 'Sezon toplamı'}">Toplam</button>` : ''}<button class="tl-ac${acik ? ' aktif' : ''}" data-is="ld-takim-ac" data-id="${anahtar}" title="${acik ? `İlk ${TAKIM_LIDER_KAC}` : 'Bütün takımlar'}">${acik ? `İlk ${TAKIM_LIDER_KAC}` : 'Tümü'}</button></span></span></div>${kartNotu(takimKartNotu(kod, mod, izin), ['geri10', 'c4', 'ch', 'tf'].includes(kod) ? lig : null)}${liste.length ? `<ol class="lider-listesi">${liste.map((r, i) => satir(r, i + 1)).join('')}${ekler.length ? `<li class="tl-ayrac">…</li>${ekler.map(([r, sira]) => satir(r, sira)).join('')}` : ''}</ol>` : '<p class="bos">Veri yok</p>'}</div>`;
    }).join('')}</div>`;
}

function oyuncuLiderleriKarti(lig) {
  const l = ligVerisi(lig, 'liderler');
  ligVerisi(lig, 'tablo');
  if (!l) return '<p class="bos">Yükleniyor…</p>';
  // Oyuncu ya da takım ara, virgülle ikincisi (kullanıcı 2026-12-02): takım yazılınca o takımın oyuncuları sıralarıyla görünür
  const girisli = girisliMi(); // arama ve g-/f- kartları yalnız giriş yapanlara
  const bul = kiyasArama(girisli ? S.ui.liderAra : '');
  // Takım yazılınca yalnız ilk 50'deki oyuncuları çıkar (kullanıcı 2026-12-02: hepsi fazla); adı yazılan oyuncu sırası ne olursa olsun çıkar
  const eslesme = (x, i) => bul([x.ad]) || (i < 50 ? bul([takimAdi(lig, x.takim), takimKisa(lig, x.takim)]) : 0);
  const grup = liderGrubu(S.ui.oyuncuLiderGrup);
  const kodlar = OYUNCU_GRUP[grup].filter(k => girisli || !uyeKarti(k));
  const araniyor = girisli && String(S.ui.liderAra ?? '').split(',').some(a => a.trim().length >= 2);
  const temel = new Map(l.kategoriler.map(k => [k.id, k]));
  if (kodlar.some(k => /^[fo]-/.test(k) || k === 'ikili')) yukle(S.oyuncuIleri, lig, `data/${lig}/oyuncu-ileri.json`, { bosDeger: {} });
  const lazim = araniyor || kodlar.some(uyeKarti);
  if (lazim) yukle(S.rehber, lig, rehberAdresi(lig));
  const hepsi = lazim && S.rehber[lig] ? ligVerisi(lig, 'oyuncular') : null;
  const kartlar = kodlar.map(kod => {
    // "Yerli"ye dokununca kartın listesi yalnız yerli oyunculara döner (kullanıcı 2026-11-16), "Genel" geri getirir
    const yerli = !!S.ui.liderYerli[`${lig}|${kod}`];
    let k, liste;
    if (kod === 'ikili') {
      return `<div class="kart" style="margin:0"><div class="baslik-satir"><h3 title="Kimin kime kaç asist yaptığı (sezon toplamı)">Asist ikilileri${yerli ? ' <small class="soluk">· Yerli</small>' : ''}</h3><span class="kart-dugmeler">${liderDugmeleri(lig, kod, yerli).sol}<span class="sag">${kartAcDugme(`${lig}|ld|${kod}`)}</span></span></div>${kartNotu('Asist yapan → sayıyı atan · sezon toplamı asist', lig)}${ikiliKarti(lig, kartKac(`${lig}|ld|${kod}`), yerli)}</div>`;
    }
    if (kod.startsWith('o-')) {
      const [ad, aciklama] = OYUNCU_ORAN[kod];
      k = { id: kod, ad, aciklama, tur: 'gelismis', liste: [] };
      liste = hepsi && S.oyuncuIleri[lig] ? { ...k, ...oranLiderler(lig, kod, l.esik, hepsi, S.rehber[lig], yerli) } : k;
    } else if (EK_TOPLAM[kod]) {
      const [ad, aciklama] = EK_TOPLAM[kod];
      k = { id: kod, ad, aciklama, tur: 'fiba', liste: [] };
      const oyuncular = ligVerisi(lig, 'oyuncular');
      yukle(S.rehber, lig, rehberAdresi(lig));
      liste = oyuncular && S.rehber[lig] ? { ...k, ...degerLiderleri(kod, l.esik, oyuncular, S.rehber[lig], yerli, liderToplamMi(lig, kod)) } : k;
    } else if (kod.startsWith('g-')) {
      const [, ad, aciklama] = OYUNCU_GELISMIS.find(([id]) => id === kod);
      k = { id: kod, ad, aciklama, tur: 'gelismis', liste: [] };
      liste = hepsi ? { ...k, ...gelismisLiderler(kod, l.esik, hepsi, S.rehber[lig], yerli, lig) } : k;
    } else if (kod.startsWith('f-')) {
      const [ad, , , aciklama] = OYUNCU_FIBA[kod];
      k = { id: kod, ad, aciklama, tur: 'fiba', liste: [] };
      liste = hepsi && S.oyuncuIleri[lig] ? { ...k, ...fibaLiderler(lig, kod, l.esik, hepsi, S.rehber[lig], yerli, liderToplamMi(lig, kod)) } : k;
    } else {
      k = temel.get(kod);
      if (!k) return '';
      liste = k;
      // Hep bütün oyunculardan hesaplanır (liderler.json yalnız ilk 15'i tutar; kartın süre şartı ve eşitlik kuralı burada)
      const oyuncular = ligVerisi(lig, 'oyuncular');
      yukle(S.rehber, lig, rehberAdresi(lig));
      if (liderToplamMi(lig, kod) !== toplamVarsayilan(kod)) {
        liste = { ...k, ad: k.ad.replace(' (toplam)', ''), tur: 'fiba', liste: [], ...(oyuncular && S.rehber[lig] ? degerLiderleri(kod, l.esik, oyuncular, S.rehber[lig], yerli, liderToplamMi(lig, kod)) : {}) };
      } else liste = { ...k, liste: [], ...(oyuncular && S.rehber[lig] ? tumLiderler(kod, l.esik, oyuncular, S.rehber[lig], yerli) : {}) };
    }
    const ldD = liderDugmeleri(lig, kod, yerli);
    const top = toplamDugmeli(kod) ? `<button class="tl-ac${liderToplamMi(lig, kod) ? ' aktif' : ''}" data-is="ld-toplam" data-id="${lig}|${kod}" title="${liderToplamMi(lig, kod) ? 'Maç başına dön' : 'Sezon toplamı'}">Toplam</button>` : '';
    return `<div class="kart" style="margin:0"><div class="baslik-satir"><h3${k.aciklama ? ` title="${esc(k.aciklama)}"` : ''}>${esc((liste.ad ?? k.ad).replace(' (toplam)', ''))}${yerli ? ' <small class="soluk">· Yerli</small>' : ''}</h3><span class="kart-dugmeler">${ldD.sol}<span class="sag">${ldD.sag}${top}${kartAcDugme(`${lig}|ld|${kod}`)}</span></span></div>${kartNotu(oyuncuKartNotu(kod, liderToplamMi(lig, kod), !['fiba', 'gelismis'].includes(liste.tur) && !['uc', 'pm'].includes(kod)), /^[fo]-/.test(kod) ? lig : null)}${liderListesi(lig, liste, kartKac(`${lig}|ld|${kod}`), eslesme)}</div>`;
  }).join('');
  const kilitli = !girisli && OYUNCU_GRUP[grup].some(uyeKarti);
  const ust = girisli ? `<input type="search" id="ld-ara" data-ui="liderAra" placeholder="Oyuncu ya da takım ara" value="${esc(S.ui.liderAra ?? '')}" class="tl-ara">` : kilitli ? girisDugmesi('Bütün istatistikler') : '';
  return `${grupSecimi('ld-oyuncu-grup', grup)}${ust ? `<div class="baslik-satir tl-ust" style="margin-bottom:8px">${ust}</div>` : ''}
    <p class="soluk kucuk ld-aciklama">${UYGUN_YAZI}${grup === 'isabet' ? ` · maç başı ${OYUNCU_GELISMIS_DK} dk ve yeterli deneme` : ''}.</p>
    ${kartlar ? `<div class="izgara esit">${kartlar}</div>` : ''}`;
}

// ---------- Kart notu (kullanıcı 2026-12-23: "insanlar bakınca ne olduğunu anlasın, tüm değerler için") ----------
// Her lider ve rekor kartının başlığı altında tek kısa satır: değer ne, küçük yazı ne
const kartNotu = (t, lig) => { const e = lig ? fibaEksik(lig) : ''; return t || e ? `<p class="kart-not">${esc([t, e].filter(Boolean).join(' · '))}</p>` : ''; };
// FIBA'dan gelen kartlarda verisi olmayan maç sayısı (kullanıcı 2026-12-23): oyuncu-ileri.json / dizilis.json kapsam [işlenen, biten]
function fibaEksik(lig) {
  const [var_, biten] = S.oyuncuIleri[lig]?.kapsam ?? S.dizilis[lig]?.kapsam ?? [0, 0];
  return biten > var_ ? `${biten - var_} maçın verisi henüz yok` : '';
}
const NOT_MB = 'Maç başı · altta sezon toplamı', NOT_TOP = 'Sezon toplamı · altta maç başı';
const YUZDE_NOT = 'İsabet yüzdesi · altta isabet/deneme';
// Oyuncu liderleri: [tanım] ya da [tanım, sabit not]; sabit not yoksa maç başı/toplam notu eklenir
const OYUNCU_NOT = {
  vp: ['Verimlilik puanı'], dk: ['Dakika'], tcblk: ['Top çalma + blok'], hr: ['Kendi potasında değil, rakip potada'],
  pm: ['Sahadayken takımın sayı farkı'], uc: ['İsabetli üçlük'], sad: ['Kazandığı serbest atış (deneme)'],
  y20: ['20 ve üstü sayı attığı maç'], dd: ['Sayı, ribaund, asist, top çalma, bloktan ikisinde 10+'],
  'f-ba': ['Boyalı alandan attığı sayı'], 'f-and1': ['Faul alarak attığı basket'], 'f-and1v': ['Faul yaparak rakibe verdiği basket'],
  'f-hh': ['Hızlı hücumdan attığı sayı'], 'f-is': ['Hücum ribaundundan sonra attığı sayı'], 'f-tks': ['Rakibin top kaybından sonra attığı sayı'],
  'f-fy': ['Rakibe yaptırdığı faul'], 'f-bly': ['Şutunun bloklanması'],
  'f-cs': ['Son 5 dakikada, fark 5 ve altıyken attığı sayı'], 'f-c4': ['4. çeyrekte attığı sayı'], 'f-ch': ['Rakibe yaptırdığı hücum faulü'],
  'g-ts': ['', 'Yüzde · serbest atışlar da hesaba katılır'], 'g-efg': ['', 'Yüzde · üçlük 1,5 şut sayılır'],
  'g-iki': ['', YUZDE_NOT], 'g-uc': ['', YUZDE_NOT], 'g-sa': ['', YUZDE_NOT],
  'g-astk': ['', 'Asistin top kaybına oranı · altta asist/top kaybı'],
  'g-usg': ['', 'Sahadayken takım hücumlarının yüzde kaçını bitirdiği'], 'g-pay': ['', 'Takımının sayılarının yüzde kaçını attığı'],
  'g-yedek': ['', 'Yedekten girdiği maçlarda maç başı sayı'],
  'o-csy': ['', 'Son 5 dk, fark 5 ve altıyken isabet yüzdesi · altta isabet/deneme'],
  'o-asz': ['', 'İsabetlerinin asistsiz olanları (yüzde) · altta asistsiz/isabet'],
  'o-k': ['', 'Pota altından isabet yüzdesi · altta isabet/deneme'], 'o-o': ['', 'Orta mesafeden isabet yüzdesi · altta isabet/deneme'],
  'o-kc': ['', 'Köşeden üçlük isabet yüzdesi · altta isabet/deneme'],
};
function oyuncuKartNotu(kod, toplamMi, altYok) {
  const [tanim, sabit] = OYUNCU_NOT[kod] ?? [''];
  if (sabit) return sabit;
  const birim = kod === 'uc' && toplamMi ? 'Sezon toplamı, isabet / deneme · altta maç başı' : altYok ? (toplamMi ? 'Sezon toplamı' : 'Maç başı') : toplamMi ? NOT_TOP : NOT_MB;
  return tanim ? `${tanim} · ${birim.charAt(0).toLowerCase()}${birim.slice(1)}` : birim;
}
// Takım liderleri: açıklama (TAKIM_LIDER_ACIKLAMA) + maç başı / sezon toplamı; izin verilende rakiplerinin
function takimKartNotu(kod, mod, izin) {
  const ac = TAKIM_LIDER_ACIKLAMA[kod] ?? (YUZDE_LIDER.has(kod) ? 'Yüzde' : '');
  const birim = TAKIM_ORAN.has(kod) || /^Maç başı/.test(ac) ? '' : mod === 'toplam' ? 'Sezon toplamı' : 'Maç başı';
  const parca = [izin ? 'Rakiplerinin bu takıma karşı' : '', birim, ac].filter(Boolean);
  return parca.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(' · ');
}
// Rekor kartları (tek maçta): yalnız başlığı yetmeyenler
const REKOR_NOT = {
  oyuncu: { iki: 'Altta isabet/deneme', uc: 'Altta isabet/deneme', sa: 'Altta isabet/deneme', fg: 'İsabet yüzdesi · altta isabet/deneme',
    ucd: 'Altta isabet/deneme', pm: 'Sahadayken takımın sayı farkı', etki: 'Sahadayken farkı − kenardayken farkı · altta +/- ve maç farkı',
    sra: 'Toplamı · altta sayı-ribaund-asist', cseri: 'Art arda 10+ sayı attığı maç', genc: 'Yaşı · altta ay ve sayı', yasli: 'Yaşı · altta ay ve sayı',
    dd: 'Sezonda double-double sayısı', vp: 'Verimlilik puanı', yedek: 'Yedekten girip attığı sayı',
    ba: 'Boyalı alandan attığı sayı', and1: 'Faul alarak attığı basket', hh: 'Hızlı hücumdan attığı sayı', fy: 'Rakibe yaptırdığı faul',
    ch: 'Rakibe yaptırdığı hücum faulü', cs: 'Son 5 dakikada, fark 5 ve altıyken attığı sayı', c4: '4. çeyrekte attığı sayı' },
  takim: { iseri: 'Rakip sayı atamadan art arda attığı sayı', donus: 'Kazandığı maçta en çok geride olduğu fark', c4: '4. çeyrekte attığı sayı',
    benc: 'Yedeklerin attığı sayı', is: 'Hücum ribaundundan sonra attığı sayı', tks: 'Rakibin top kaybından sonra attığı sayı',
    seri: 'Art arda galibiyet', mseri: 'Art arda mağlubiyet', evseri: 'Evde art arda galibiyet', depseri: 'Deplasmanda art arda galibiyet',
    seyirci: 'Seyirci sayısı', iki: 'İsabet · altta deneme', sa: 'İsabet · altta deneme', vp: 'Takımın verimlilik puanı' },
  mac: { degisim: 'Önde olan takımın kaç kez değiştiği', esitlik: 'Skorun kaç kez eşitlendiği', donus: 'Kazananın en çok geride olduğu fark',
    c4: 'İki takımın 4. çeyrekte attığı sayı', ucluk: 'İsabet · altta isabet/deneme', azucluk: 'İsabet · altta isabet/deneme',
    sa: 'Deneme · altta isabet/deneme', skor: 'İki takımın sayısı', azskor: 'İki takımın sayısı', seyirci: 'Seyirci sayısı' },
};

// ---------- Liderler görseli (yönetici): her istatistikte ilk 5, bir de yalnız yerli oyuncularla (lider-gorsel.js) ----------
const LIDER_GORSEL = {
  sayi: ['SAYI LİDERLERİ', 'POINTS PER GAME', 'SAYI / MAÇ'], rib: ['RİBAUND LİDERLERİ', 'REBOUNDS PER GAME', 'RİBAUND / MAÇ'],
  ast: ['ASİST LİDERLERİ', 'ASSISTS PER GAME', 'ASİST / MAÇ'], vp: ['VERİMLİLİK LİDERLERİ', 'EFFICIENCY PER GAME', 'VP / MAÇ'],
  tc: ['TOP ÇALMA LİDERLERİ', 'STEALS PER GAME', 'TOP ÇALMA / MAÇ'], blk: ['BLOK LİDERLERİ', 'BLOCKS PER GAME', 'BLOK / MAÇ'],
  hr: ['HÜCUM RİBAUNDU LİDERLERİ', 'OFFENSIVE REBOUNDS PER GAME', 'H. RİBAUND / MAÇ'],
  pm: ['+/- LİDERLERİ', 'PLUS-MINUS (TOTAL)', 'SEZON TOPLAMI'], dk: ['SÜRE LİDERLERİ', 'MINUTES PER GAME', 'DAKİKA / MAÇ'],
  uc: ['ÜÇLÜK LİDERLERİ', '3-POINTERS MADE', 'İSABETLİ ÜÇLÜK'],
};
const liderDegeri = (kod, o) => (kod === 'uc' ? o.uc[0] : kod === 'tcblk' ? oyuncuToplamDegeri(o, kod) / o.mac : o[kod]);
const liderYazisi = (kod, v) => (kod === 'uc' ? String(v) : kod === 'pm' ? isaretli(v)
  : (Math.round(Number(v) * 10) / 10).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
// Kart düğmeleri (kullanıcı 2026-11-27): solda Genel | Yerli, sağda yöneticiye tek ⬇ (seçili olanın görselini indirir; paylaş yok)
function liderDugmeleri(lig, kod, secili) {
  const sec = (yerli, ad) => `<button class="ld-sec${!!yerli === !!secili ? ' aktif' : ''}" data-is="ld-yerli" data-id="${lig}|${kod}|${yerli}">${ad}</button>`;
  const indir = yoneticiMi() && LIDER_GORSEL[kod] && liderToplamMi(lig, kod) === toplamVarsayilan(kod)
    ? `<button class="secenek kart-indir" data-is="ld-indir" data-id="${lig}|${kod}|${secili ? 1 : 0}" title="${secili ? 'Yerli' : 'Genel'} görselini indir">⬇</button>` : '';
  return { sol: `<span class="ld-dugmeler">${sec(0, 'Genel')}${sec(1, 'Yerli')}</span>`, sag: indir };
}
async function liderGorselPaylas(anahtar, indir) {
  const [lig, kod, yerliMi] = anahtar.split('|');
  const yerli = yerliMi === '1';
  const l = ligVerisi(lig, 'liderler');
  const [gorsel, elle, rehberHam] = await Promise.all([getir(`data/${lig}/gorsel.json`).catch(() => ({ foto: {}, logo: {} })),
    getir('odul/foto/liste.json').catch(() => ({})), S.rehber[lig] ?? getir(rehberAdresi(lig)).catch(() => null)]);
  const turk = turkBulucu(rehberHam);
  const logolar = new Map(Object.entries(gorsel.logo ?? {}).map(([ad, url]) => [takimAnahtari(ad), `data/${lig}/logo/${dosyaAnahtari(ad)}${uzanti(url)}`]));
  const foto = id => (elle[id] ? `odul/foto/${elle[id]}` : gorsel.foto?.[id] ? `data/${lig}/foto/${id}${uzanti(gorsel.foto[id])}` : null);
  // Karttakiyle aynı liste (süre şartı ve eşitlik kuralı dahil)
  const oyuncular = S.oyuncular?.[lig] ?? await getir(`data/${lig}/oyuncular.json`), uygun = bireyselUygunBulucu(lig) ?? (() => true);
  const liste = tumLiderler(kod, l.esik, oyuncular, rehberHam, yerli).liste.filter(x => uygun(x.id)).slice(0, 5);
  const [baslik, ingilizce, birim] = LIDER_GORSEL[kod];
  const satirlar = liste.map(x => ({ ad: x.ad, id: x.id, yerli: turk(x.id), takimId: x.takim, deger: liderYazisi(kod, x.deger), foto: foto(x.id),
    logo: logolar.get(takimAnahtari(takimAdi(lig, x.takim))) ?? null,
    alt: kod === 'uc' && x.atis?.[1] ? `${takimAdi(lig, x.takim)} · ${x.atis[0]}/${x.atis[1]} · %${Math.round((100 * x.atis[0]) / x.atis[1])}` : `${takimAdi(lig, x.takim)} · ${x.mac} maç`,
    alt2: ['uc', 'pm'].includes(kod) && x.mac ? `Maç başı ${macBasiLider(kod, x)}` : null }));
  const blob = await LG.liderGorseli({ lig, baslik, yerli, ingilizce, birim, altBilgi: '2026-27', satirlar });
  const dosya = new File([blob], `pota-alti-${lig}-lider-${kod}${yerli ? '-yerli' : ''}.png`, { type: 'image/png' });
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  dosyaIndir(dosya);
}

function takimlarKarti(lig) {
  const t = ligVerisi(lig, 'tablo');
  if (!t) return '<p class="bos">Yükleniyor…</p>';
  return `<div class="takim-izgara">${[...t].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')).map(s => `<a class="kart takim-kutu" href="#/takim/${lig}/${s.id}">
      ${tLogo(lig, s.id)}<strong>${esc(baslik(s.ad))}</strong><span class="soluk">${s.g}G ${s.m}M · ${s.sira}. sırada</span></a>`).join('')}</div>`;
}

// Oyuncular sekmesi sıralamaları (kullanıcı 2026-12-06: Liderler'den farklı olarak bütün oyuncular, daha çok seçenek)
const OYUNCU_SIRALARI = [['vp', 'VP'], ['sayi', 'Sayı'], ['rib', 'Ribaund'], ['ast', 'Asist'], ['tc', 'Top çalma'], ['blk', 'Blok'], ['tk', 'Top kaybı'],
  ['hr', 'Hücum rib.'], ['ucm', 'Üçlük'], ['iki', '2S%'], ['uc', '3S%'], ['sa', 'SA%'], ['pm', '+/-'], ['dk', 'Dakika'], ['mac', 'Maç']];
// Yüzdelerde maç başı en az deneme (Liderler > Gelişmiş ile aynı); altındakiler listenin sonuna iner
const OYUNCU_ATIS_ENAZ = { iki: 3, uc: 2.5, sa: 2 };
const oyuncuSiraDegeri = (o, k) => (k === 'ucm' ? o.uc[0] / o.mac : k in OYUNCU_ATIS_ENAZ ? (o[k][1] ? o[k][0] / o[k][1] : -1) : o[k]);
const oyuncuAtisYeter = (o, k) => !(k in OYUNCU_ATIS_ENAZ) || o[k][1] / o.mac >= OYUNCU_ATIS_ENAZ[k];
// Sıralamaya girmek için takımının biten maçlarının en az üçte birinde kadroda (kutu skorda) olmak (kullanıcı 2026-12-06: "kadroya
// girmesi de yeterli"; %60 Euroleague takımlarının yabancı rotasyonu yüzünden fazla geldi, %40'tan sonra kullanıcı 1/3 dedi: 9 maçta 3); altındakiler
// listenin sonuna iner. kadro alanı yoksa (eski veri) süre aldığı maç sayılır.
const OYUNCU_MAC_BOLEN = 3; // maçların 1/3'ü
// Sabit sütunlar dışındaki bir istatistiğe göre sıralanınca o sütun da eklenir
const OYUNCU_EK_SUTUN = {
  tc: ['Tç', o => sayi(o.tc)], blk: ['Bl', o => sayi(o.blk)], tk: ['Tk', o => sayi(o.tk)], hr: ['HRb', o => sayi(o.hr)],
  ucm: ['3S', o => sayi(o.uc[0] / o.mac)], iki: ['2S%', o => yuzde(o.iki)], uc: ['3S%', o => yuzde(o.uc)], sa: ['SA%', o => yuzde(o.sa)],
};
function oyuncularKarti(lig) {
  const liste = ligVerisi(lig, 'oyuncular');
  ligVerisi(lig, 'tablo');
  if (!liste) return '<p class="bos">Yükleniyor…</p>';
  // Virgülle iki oyuncu ya da takım kıyaslanır; renk yalnız kıyasta çıkar
  const metin = String(S.ui.ara ?? ''), bul = kiyasArama(metin), kiyas = metin.includes(',');
  const ara = metin.split(',').some(a => aramaNorm(a).trim().length >= 2);
  const sirala = OYUNCU_SIRALARI.some(([k]) => k === S.ui.oyuncuSirala) ? S.ui.oyuncuSirala : 'vp';
  const eslesme = o => bul([o.ad, takimAdi(lig, o.takim), takimKisa(lig, o.takim)]);
  const takimMac = Object.fromEntries((ligVerisi(lig, 'takimlar')?.takimlar ?? []).map(t => [t.id, t.kutuMac ?? 0]));
  const yeter = o => (o.kadro ?? o.mac) >= Math.ceil((takimMac[o.takim] ?? 0) / OYUNCU_MAC_BOLEN) && oyuncuAtisYeter(o, sirala);
  const secili = liste.filter(o => o.mac > 0 && (!ara || eslesme(o)))
    .map(o => ({ o, ad: o.ad, deger: oyuncuSiraDegeri(o, sirala) * (sirala in OYUNCU_ATIS_ENAZ ? 100 : 1),
      es: sirala in OYUNCU_ATIS_ENAZ ? [o[sirala][1]] : sirala === 'mac' ? [o.dk] : oyuncuEsitlik(sirala === 'ucm' ? 'uc' : sirala, o, sirala === 'pm') }))
    .sort((a, b) => yeter(b.o) - yeter(a.o) || esitlikli(sirala in OYUNCU_ATIS_ENAZ ? 6 : 1)(a, b)).map(x => x.o);
  // Sıralanan istatistik adın hemen yanında (telefonda tablonun sağı ekrana sığmıyor)
  const sutunlar = [...(OYUNCU_EK_SUTUN[sirala] ? [[sirala, ...OYUNCU_EK_SUTUN[sirala]]] : []), ['dk', 'Dk', o => sayi(o.dk)], ['sayi', 'Sy', o => sayi(o.sayi)],
    ['rib', 'Rb', o => sayi(o.rib)], ['ast', 'As', o => sayi(o.ast)], ['pm', '+/-', o => isaretli(o.pm)], ['vp', 'VP', o => sayi(o.vp)], ['mac', 'M', o => o.mac]]
    .sort((a, b) => (b[0] === sirala) - (a[0] === sirala));
  return `<input type="search" id="ara" data-ui="ara" placeholder="Oyuncu ya da takım ara" value="${esc(S.ui.ara)}" style="margin-bottom:10px">
    <div class="secenekler">${OYUNCU_SIRALARI.map(([k, ad]) => `<button class="secenek ${k === sirala ? 'aktif' : ''}" data-is="oyuncu-sirala" data-id="${k}">${ad}</button>`).join('')}</div>
    <div class="kart" style="padding:6px 10px"><div class="tablo-kap"><table>
      <thead><tr><th>Oyuncu</th>${sutunlar.map(([, ad]) => `<th class="sayi">${ad}</th>`).join('')}</tr></thead>
      <tbody>${secili.slice(0, 150).map(o => `<tr class="tikla ${kiyas ? KIYAS_SINIF[eslesme(o)] : ''}" onclick="location.hash='#/oyuncu/${lig}/${o.id}'">
        <td><b>${esc(o.ad)}</b><div class="soluk kucuk">${esc(takimAdi(lig, o.takim))}</div></td>
        ${sutunlar.map(([k, , f]) => `<td class="sayi">${k !== sirala ? f(o) : yeter(o) ? `<b>${f(o)}</b>` : `<span class="soluk">${f(o)}</span>`}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${sutunlar.length + 1}" class="bos">Oyuncu bulunamadı</td></tr>`}</tbody></table></div></div>
    <p class="soluk kucuk">Maç başı ortalamalar (+/-: sezon toplamı). Sıraya girmek için takımının maçlarının en az üçte birinde kadroda olmak gerekir.${sirala in OYUNCU_ATIS_ENAZ ? ` Yüzdede sıraya girmek için maç başı en az ${String(OYUNCU_ATIS_ENAZ[sirala]).replace('.', ',')} deneme gerekir.` : ''} ${secili.length > 150 ? `İlk 150 oyuncu gösteriliyor; aramayla daralt.` : ''}</p>`;
}

// ---------- Takım sayfası ----------
// Takım sayfasındaki kadro (TBL, BSL ve Avrupa ortak): sütun başlığına dokununca sıralanır (çoktan aza, azdan çoka, ilk
// sıra). Telefonda ilk sütunlar ekrana sığar, oyuncu adı sabit kalır, diğer istatistikler yana kaydırılarak görülür.
const KADRO_SUTUNLARI = [
  ['mac', 'M', x => x.mac, x => x.mac], ['dk', 'Dk', x => x.dk, x => sayi(x.dk)], ['sayi', 'Sy', x => x.sayi, x => sayi(x.sayi)],
  ['rib', 'Rb', x => x.rib, x => sayi(x.rib)], ['ast', 'As', x => x.ast, x => sayi(x.ast)], ['vp', 'VP', x => x.vp, x => `<b>${sayi(x.vp)}</b>`],
  ['tc', 'Tç', x => x.tc, x => sayi(x.tc)], ['blk', 'Bl', x => x.blk, x => sayi(x.blk)], ['tk', 'Tk', x => x.tk, x => sayi(x.tk)],
  ['iki', '2S%', x => (x.iki?.[1] ? x.iki[0] / x.iki[1] : -1), x => yuzde(x.iki ?? [0, 0])],
  ['uc', '3S%', x => (x.uc?.[1] ? x.uc[0] / x.uc[1] : -1), x => yuzde(x.uc ?? [0, 0])],
  ['sa', 'SA%', x => (x.sa?.[1] ? x.sa[0] / x.sa[1] : -1), x => yuzde(x.sa ?? [0, 0])],
  ['pm', '+/-', x => x.pm ?? 0, x => isaretli(x.pm ?? 0)],
];
const KADRO_ACIKLAMA = 'Sütun başlığına dokununca sıralanır; telefonda diğer istatistikler için tabloyu yana kaydır. Tç: top çalma · Bl: blok · Tk: top kaybı · +/-: toplam.';
function kadroTablosu(kadro, href) {
  const s = S.ui.kadroSirala;
  const c = s && KADRO_SUTUNLARI.find(([k]) => k === s.k);
  const liste = c ? [...kadro].sort((a, b) => s.yon * (c[2](b) - c[2](a)) || (['iki', 'uc', 'sa'].includes(s.k) ? (b[s.k]?.[1] ?? 0) - (a[s.k]?.[1] ?? 0) : 0) || (b.mac ?? 0) - (a.mac ?? 0)) : kadro;
  const th = ([k, ad]) => `<th class="sayi sirala ${s?.k === k ? 'aktif' : ''}" data-is="kd-sirala" data-id="${k}">${ad}${s?.k === k ? (s.yon > 0 ? ' ▼' : ' ▲') : ''}</th>`;
  return `<div class="tablo-kap"><table class="kadro">
    <thead><tr><th>Oyuncu</th>${KADRO_SUTUNLARI.map(th).join('')}</tr></thead>
    <tbody>${liste.map(x => `<tr class="tikla" onclick="location.hash='${href(x)}'"><th>${ME.formaNo(x.no)}<b>${esc(x.ad)}</b></th>
      ${KADRO_SUTUNLARI.map(col => `<td class="sayi">${col[3](x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
// Takım sayfalarında kaç sıradaki maç (kullanıcı 2026-12-03: 5); saati açıklanmamış maç TBF'de 00:00 gelir, günü de değişebilir
const SIRADAKI_MAC = 5;
const macTarihi = iso => (!iso ? 'Tarih belli değil' : iso.endsWith('T00:00:00')
  ? `${kisaTarih(iso)}<small class="soluk" style="display:block">saati belli değil</small>` : tarihSaat(iso));
function gorunumTakim(lig, id) {
  const t = ligVerisi(lig, 'takimlar');
  const tablo = ligVerisi(lig, 'tablo');
  if (!t || !tablo) return '<p class="bos">Yükleniyor…</p>';
  const tk = t.takimlar.find(x => x.id === id);
  const sira = tablo.find(x => x.id === id);
  if (!tk) return '<p class="bos">Takım bulunamadı.</p>';
  const maclar = t.maclar.filter(m => m.ev === id || m.dep === id).sort((a, b) => a.tarih.localeCompare(b.tarih));
  const oynanan = maclar.filter(m => m.durum !== 'oynanmadi');
  const gelecek = maclar.filter(m => m.durum === 'oynanmadi').slice(0, SIRADAKI_MAC);
  const macSatir = m => {
    const ev = m.ev === id;
    const rakip = ev ? m.dep : m.ev;
    const biz = Number(ev ? m.evSkor : m.depSkor);
    const onlar = Number(ev ? m.depSkor : m.evSkor);
    const sonuc = m.durum === 'canli' ? '<span class="canli-yazi">canlı</span>' : m.durum === 'bitti'
      ? `<span class="${biz > onlar ? 'yesil-yazi' : 'kirmizi-yazi'}">${biz > onlar ? 'G' : 'M'}</span> ${biz}-${onlar}` : macTarihi(m.tarih);
    return `<tr class="tikla" onclick="location.hash='#/mac/${lig}/${m.id}'"><td class="sira">${m.hafta}.</td>
      <td class="rakip">${tLogo(lig, rakip)}${ev ? '' : '@ '}${esc(MOBIL.matches ? takimKisa(lig, rakip) : takimAdi(lig, rakip))}</td><td class="sayi">${sonuc}</td></tr>`;
  };
  const o = tk.ort;
  return `<a class="geri" href="#/lig/${lig}/tablo">‹ ${LIGLER[lig].kisa} puan tablosu</a>
    <div class="kart sayfa-baslik"><div class="baslik-satir"><h1>${tLogo(lig, id)}${esc(baslik(tk.ad))}</h1>${(() => { const f = favori(); const ben = f?.lig === lig && f.id === id;
      return `<button class="secenek ${ben ? 'aktif' : ''}" data-is="favori" data-id="${lig}/${id}" title="Ana sayfada en üstte görünür">${ben ? '★ Takımım' : '☆ Takımım yap'}</button>`; })()}</div>
      <p class="soluk" style="margin:0 0 12px"><span class="lig-etiket">${LIGLER[lig].kisa}</span> ${sira ? `${sira.sira}. sıra · ${sira.g} galibiyet, ${sira.m} mağlubiyet · averaj ${isaretli(sira.averaj)}` : ''}</p>
      <div class="istatistik">${[['Sayı', o.sayi], ['Ribaund', o.rib], ['Asist', o.ast], ['Top çalma', o.tc], ['Blok', o.blk], ['Top kaybı', o.tk], ['2S %', yuzde(tk.atis.iki)], ['3S %', yuzde(tk.atis.uc)], ['SA %', yuzde(tk.atis.sa)]]
        .map(([ad, d]) => `<div><b>${typeof d === 'number' ? sayi(d) : d}</b><span>${ad}</span></div>`).join('')}</div>
      <p class="soluk kucuk" style="margin:8px 0 0">Maç başı takım ortalamaları.</p></div>
    <div class="takim-duzen">
      <div class="kart td-maclar"><h3>Maçlar</h3><div class="tablo-kap"><table><tbody>${oynanan.map(macSatir).join('') || '<tr><td class="bos">Henüz maç yok</td></tr>'}</tbody></table></div></div>
      ${gelecek.length ? `<div class="kart td-sirada"><h3>Sıradaki maçlar</h3><div class="tablo-kap"><table><tbody>${gelecek.map(macSatir).join('')}</tbody></table></div></div>` : ''}
      <div class="kart td-kadro"><h3>Kadro</h3>${kadroTablosu(tk.kadro, x => `#/oyuncu/${lig}/${x.id}`)}
        <p class="soluk kucuk" style="margin:8px 0 0">Bu sezon takımda süre almış oyuncular (en son oynadığı takıma göre). ${KADRO_ACIKLAMA}</p></div>
    </div>
    ${takimDizilisKarti(lig, id)}`;
}
// Takım sayfasında en verimli 2'li–5'liler (yalnız giriş yapan üyelere, gelişmiş istatistikler gibi)
function takimDizilisKarti(lig, id) {
  if (!girisliMi()) return `<div class="kart"><h3>En verimli dizilişler</h3>${girisDugmesi('Dizilişler')}</div>`;
  yukle(S.dizilis, lig, `data/${lig}/dizilis.json`, { bosDeger: { takimlar: {} } });
  const k = [2, 3, 4, 5].includes(Number(S.ui.dizilisK)) ? Number(S.ui.dizilisK) : 5, anahtar = `${lig}|tdz|${id}`;
  return `<div class="kart"><div class="baslik-satir"><h3>En verimli dizilişler</h3><span class="kart-dugmeler"><span class="ld-dugmeler">${[2, 3, 4, 5].map(n => `<button class="ld-sec${n === k ? ' aktif' : ''}" data-is="dz-k" data-id="${n}">${DIZILIS_ADI[n]}</button>`).join('')}</span><span class="sag">${kartAcDugme(anahtar)}</span></span></div>
    ${kartNotu(dizilisNotu(k, S.oyuncuIleri[lig]?.takimlar?.[id]?.mac), lig)}${dizilisListesiHtml(lig, verimliDizilisler(lig, [id], k), kartKac(anahtar), k, false)}</div>`;
}

// ---------- Oyuncu sayfası ----------
// Atışlar maç başı isabet/deneme: [16, 19] ve 4 maç -> "4/4,8"
const macBasiAtis = ([b, d], mac) => { const f = x => (mac ? x / mac : 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 }); return `${f(b)}/${f(d)}`; };
// Oyuncu sayfasının vitrini: takım renklerinde zemin (logodan), adın üstünde forma numarası, sağda fotoğraf (dekupe belden
// yukarı zemine oturur, vesikalık çerçeveli), arkada büyük soluk numara. Fotoğrafı yoksa yalnız numara.
function takimRengi(lig, takim, logo) {
  const k = `${lig}|${takim}`;
  if (!(k in S.takimRenk)) {
    S.takimRenk[k] = null;
    LG.takimRenkleri(takim, logo).then(r => { S.takimRenk[k] = r; ciz(); }).catch(() => {});
  }
  return S.takimRenk[k];
}
// a (Avrupa için): kok (görsel yollarının başı), etiket, takimId (renk), takimAd, takimHref, ek (alt satırın sonuna HTML)
function oyuncuVitrini(lig, o, g = {}, a = {}) {
  const kok = a.kok ?? `data/${lig}/`;
  const yol = x => (x ? `${kok}${x}` : null);
  const renk = takimRengi(lig, a.takimId ?? o.takim, yol(g.logo));
  const k = String(o.ad).trim().split(/\s+/);
  const ek = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(k.at(-1) ?? '') && k.length > 2 ? 2 : 1;
  const [ad, soyad] = [k.slice(0, -ek).join(' '), k.slice(-ek).join(' ')];
  const no = String(o.no ?? '').trim();
  const foto = g.foto ? `<div class="ov-foto ${g.dekupe ? 'dekupe' : 'vesikalik'}"><img src="${yol(g.foto)}" alt="${esc(o.ad)}" decoding="async" onerror="this.parentNode.remove()"></div>` : '';
  return `<div class="kart oyuncu-vitrin${foto ? '' : ' fotosuz'}"${renk ? ` style="--t1:${renk[0]};--t2:${renk[1]}"` : ''}>
    ${no ? `<span class="ov-arka-no" aria-hidden="true">${esc(no)}</span>` : ''}
    <div class="ov-yazi">
      <div class="ov-ust"><span class="ov-lig">${esc(a.etiket ?? LIGLER[lig].kisa)}</span>${no ? `<span class="ov-no">#${esc(no)}</span>` : ''}</div>
      <h1>${ad ? `<span>${esc(ad)}</span>` : ''}${esc(soyad)}</h1>
      <a class="ov-takim" href="${a.takimHref ?? `#/takim/${lig}/${o.takim}`}">${g.logo ? `<img src="${yol(g.logo)}" alt="" decoding="async">` : ''}${esc(a.takimAd ?? takimAdi(lig, o.takim))}</a>
      <small>${o.mac} maç · ${o.ilk5} kez ilk 5${o.mac ? ` · ${sayi(o.dk)} dk` : ''}${a.ek ?? ''}</small>
      ${dogumYazisi(o.dogum)}
    </div>${foto}</div>`;
}
// Doğum tarihi ve yaş (TBF kadrolarından, veri/uret.py gorsel_uret); doğum günüyse pasta
function dogumYazisi(d) {
  const [y, a, g] = String(d ?? '').split('-').map(Number);
  if (!y || !a || !g) return '';
  const b = new Date();
  const ay = b.getMonth() + 1;
  const yas = b.getFullYear() - y - (ay < a || (ay === a && b.getDate() < g) ? 1 : 0);
  const bugun = ay === a && b.getDate() === g;
  const tarih = new Date(y, a - 1, g).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<small class="ov-dogum">${bugun ? '🎂 Bugün doğum günü · ' : ''}${tarih} · ${yas} yaş</small>`;
}
// Oyuncunun kulüpleri (data/kariyer/<id>.json, veri/kariyer.py): TBF liglerinden sezon sezon, yurt dışı Wikidata'dan.
// Kutu skoru olan sezon (ist: TBF lig kimliği) tek satır ve dokununca sezonun istatistikleri açılır; olmayan art arda aynı takım
// tek satırda birleşir. Yeni sezon üstte.
// Fantezi üyelerine açık (kullanıcı 2026-12-08); girmeyen giriş düğmesini görür
function kulupKarti(lig, id, bu) {
  if (!girisliMi()) return `<div class="kart"><div class="baslik-satir"><h3 style="margin:0">Kulüpler</h3>${girisDugmesi('Kulüpler')}</div></div>`;
  yukle(S.kariyer, id, `data/kariyer/${id}.json`);
  const k = S.kariyer[id]?.kulupler;
  if (!k?.length) return '';
  const satirlar = [];
  for (const x of k) {
    const o = satirlar.at(-1);
    if (o && o.takim === x.takim && o.lig === x.lig && !x.yil && !o.yil && !x.ist && !o.ist && !x.ort && !o.ort) { o.ilk = x.sezon; o.mac = (o.mac ?? 0) + (x.mac ?? 0); continue; }
    satirlar.push({ ...x, son: x.sezon, ilk: x.sezon });
  }
  // Bu sezon (TBF kadrosu, satırda istatistik yok): oyuncunun bu sayfadaki özetinden
  const yuz = a => (a?.[1] ? Math.round((100 * a[0]) / a[1]) : null);
  if (bu?.mac) for (const x of satirlar.filter(s => !s.ort && !s.yil && s.son === satirlar[0]?.son && s.lig === LIGLER[lig]?.kisa)) {
    x.mac = bu.mac;
    const mb = (a, i) => (a ? Math.round((10 * a[i]) / bu.mac) / 10 : null);
    x.ort = { dk: bu.dk, sy: bu.sayi, rb: bu.rib, as: bu.ast, tc: bu.tc, bl: bu.blk, tk: bu.tk, vp: bu.vp, y2: yuz(bu.iki), y3: yuz(bu.uc), ys: yuz(bu.sa),
      i2: mb(bu.iki, 0), d2: mb(bu.iki, 1), i3: mb(bu.uc, 0), d3: mb(bu.uc, 1), is: mb(bu.sa, 0), ds: mb(bu.sa, 1) };
  }
  const donem = x => x.yil ?? (x.ilk === x.son ? x.son : `${x.ilk.slice(0, 4)}–${+x.son.slice(0, 4) + 1}`);
  // Elle eklenen yurt dışı sezonlarda 2S% yok, saha içi (yf) var: aynı sütunda soluk gösterilir
  // Atışlar: maç başı isabet/deneme ve yüzde birlikte (kullanıcı 2026-12-08); elle girilenlerde yalnız yüzde
  const ATIS = { y2: ['i2', 'd2'], y3: ['i3', 'd3'], ys: ['is', 'ds'] };
  const yz = v => `%${Math.round(v)}`;
  const ort = (x, k) => (ATIS[k] && x.ort?.[ATIS[k][1]] ? `${sayi(x.ort[ATIS[k][0]])}/${sayi(x.ort[ATIS[k][1]])}${x.ort[k] != null ? ` <small class="soluk">${yz(x.ort[k])}</small>` : ''}`
    : x.ort?.[k] != null ? (k[0] === 'y' ? yz(x.ort[k]) : sayi(x.ort[k]))
    : k === 'y2' && x.ort?.yf != null ? `<span class="soluk" title="Saha içi">%${Math.round(x.ort.yf)}</span>` : '');
  const SUT = [['dk', 'Dk'], ['sy', 'Sy'], ['rb', 'Rb'], ['as', 'As'], ['tc', 'Tç'], ['bl', 'Bl'], ['tk', 'Tk'], ['y2', '2S'], ['y3', '3S'], ['ys', 'SA'], ['vp', 'VP']];
  return `<div class="kart"><h3>Kulüpler</h3><div class="tablo-kap"><table>
    <thead><tr><th>Sezon</th><th>Takım</th><th>Lig</th><th class="sayi">M</th>${SUT.map(([, b]) => `<th class="sayi">${b}</th>`).join('')}</tr></thead>
    <tbody>${satirlar.map(x => `<tr${x.ist ? ` class="tikla" onclick="location.hash='#/oyuncu/${lig}/${id}/${x.ist}'"` : ''}>
      <td class="soluk" style="white-space:nowrap">${esc(donem(x))}</td><td>${esc(x.yil ? x.takim : baslik(x.takim))}</td>
      <td class="soluk">${esc(x.lig ?? x.ulke ?? '')}</td><td class="sayi">${x.mac || ''}</td>
      ${SUT.map(([k]) => `<td class="sayi"${ATIS[k] ? ' style="white-space:nowrap"' : ''}>${ort(x, k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    </div>`;
}

// TBF hafta adı kısaltması: "5. Hafta" -> 5, "Playoff Yarı Final" -> YF
const HAFTA_KISA = { 'Playoff Final': 'F', Final: 'F', 'Playoff Yarı Final': 'YF', 'Yarı Final': 'YF', 'Playoff Çeyrek Final': 'ÇF', 'Çeyrek Final': 'ÇF',
  'Playoff Eleme Turu': 'ET', 'Play-in': 'PI', Playout: 'PA', 'Final Grubu': 'FG', 'Playoff Final Grubu': 'FG', 'Yükselme Grubu': 'YG' };
const haftaKisa = h => String(h ?? '').match(/^(\d+)\.? ?Hafta/i)?.[1] ?? HAFTA_KISA[h] ?? String(h ?? '').slice(0, 3);
// Geçmiş bir sezonun istatistikleri (data/kariyer/<id>/<TBF lig kimliği>.json: maç maç kutu skor satırları)
function gorunumKariyerSezon(lig, id, ligId) {
  if (!girisliMi()) return `<a class="geri" href="#/oyuncu/${lig}/${id}">‹ Oyuncu</a><div class="kart"><p class="bos">${girisDugmesi('Kulüpler')}</p></div>`;
  S.oyuncu[lig] ??= {};
  yukle(S.oyuncu[lig], id, `data/${lig}/oyuncu/${id}.json`);
  yukle(S.kariyer, `${id}/${ligId}`, `data/kariyer/${id}/${ligId}.json`);
  const d = S.oyuncu[lig][id];
  const v = S.kariyer[`${id}/${ligId}`];
  if (d === undefined || v === undefined) return '<p class="bos">Yükleniyor…</p>';
  if (!d || !v) return '<p class="bos">İstatistik bulunamadı.</p>';
  const maclar = v.m.map(r => Object.fromEntries(v.k.map((k, i) => [k, r[i]])));
  const oyn = maclar.filter(x => x.sn > 0);
  const n = oyn.length;
  const top = k => oyn.reduce((t, x) => t + (x[k] ?? 0), 0);
  const o = k => (n ? Math.round((top(k) / n) * 10) / 10 : 0);
  const takimlar = [...new Set(maclar.map(x => x.takim))];
  const pmVar = oyn.some(x => x.pm); // eski sezonlarda TBF +/- vermiyor (boş ya da hep 0)
  const acik = S.ui.kariyerMac === `${id}/${ligId}`; // geçmiş sezonun maç maç tablosu kapalı gelir (kullanıcı 2026-12-08)
  const ozet = { ad: d.ozet.ad, no: '', mac: n, ilk5: oyn.filter(x => x.i5).length, dk: n ? Math.round(top('sn') / n / 6) / 10 : 0 };
  const atis = (b, dd) => [top(b), top(dd)];
  const vitrin = oyuncuVitrini(lig, ozet, {}, { // bugünkü forma eski sezona yakışmaz: fotoğrafsız
    etiket: `${v.l} · ${v.s}`, takimAd: takimlar.map(baslik).join(' / '), takimHref: `#/oyuncu/${lig}/${id}` });
  const kutu = (baslik_, liste) => `<div class="kart"><h3>${baslik_}</h3><div class="istatistik oyuncu-ist">${liste
    .map(([ad, deger, alt]) => `<div><b>${typeof deger === 'number' ? sayi(deger) : deger}</b><span>${ad}</span>${alt ? `<small>${alt}</small>` : ''}</div>`).join('')}</div></div>`;
  const iki = atis('i2', 'd2'), uc = atis('i3', 'd3'), sa = atis('is', 'ds');
  const satirlar = [...maclar].reverse().map(x => {
    const oynadi = x.sn > 0;
    const g = x.skor > x.rs;
    return `<tr><td class="soluk" style="white-space:nowrap" title="${esc(x.h)}">${esc(haftaKisa(x.h))}</td>
      <td>${x.ev ? '' : '@ '}${esc(baslik(x.rakip))}<div class="soluk kucuk"><span class="${g ? 'yesil-yazi' : 'kirmizi-yazi'}">${g ? 'G' : 'M'}</span> ${x.skor}-${x.rs}</div></td>
      ${oynadi ? `<td class="sayi">${Math.round(x.sn / 60)}</td>${[x.sy, `${x.i2}/${x.d2}`, `${x.i3}/${x.d3}`, `${x.is}/${x.ds}`, x.hr, x.sr, x.rb, x.as, x.tc, x.bl, x.tk, x.fa]
        .map(v => `<td class="sayi">${v}</td>`).join('')}${pmVar ? `<td class="sayi">${x.pm == null ? '' : isaretli(x.pm)}</td>` : ''}<td class="sayi"><b>${x.vp}</b></td>`
        : `<td class="sayi">—</td><td colspan="${pmVar ? 14 : 13}"></td>`}</tr>`;
  }).join('');
  return `<a class="geri" href="#/oyuncu/${lig}/${id}">‹ ${esc(d.ozet.ad)}</a>
    ${vitrin}
    ${kutu('Maç başı', [['Dakika', ozet.dk], ['Sayı', o('sy')], ['Ribaund', o('rb')], ['Asist', o('as')], ['VP', o('vp')],
      ['+/-', pmVar ? isaretli(top('pm')) : '–'], ['2S %', yuzde(iki), macBasiAtis(iki, n)], ['3S %', yuzde(uc), macBasiAtis(uc, n)], ['SA %', yuzde(sa), macBasiAtis(sa, n)],
      ['Hücum rib.', o('hr')], ['Savunma rib.', o('sr')], ['Top çalma', o('tc')], ['Blok', o('bl')], ['Top kaybı', o('tk')], ['Faul', o('fa')]])}
    ${kutu('Toplam', [['Maç', n], ['Sayı', top('sy')], ['Ribaund', top('rb')], ['Asist', top('as')], ['Top çalma', top('tc')], ['Blok', top('bl')],
      ['2 sayı', `${iki[0]}/${iki[1]}`], ['3 sayı', `${uc[0]}/${uc[1]}`], ['Serbest', `${sa[0]}/${sa[1]}`]])}
    <div class="kart"><div class="baslik-satir" data-is="kariyer-mac" data-id="${id}/${ligId}" role="button" tabindex="0" style="cursor:pointer;align-items:center">
      <h3 style="margin:0">Maç maç</h3><span class="soluk">${acik ? 'Gizle ▴' : `${maclar.length} maç ▾`}</span></div>
      ${acik ? `<div class="tablo-kap" style="margin-top:8px"><table>
      <thead><tr><th>Hf</th><th>Rakip</th>${['Dk', 'Sy', '2S', '3S', 'SA', 'HR', 'SR', 'Rb', 'As', 'Tç', 'Bl', 'Tk', 'Fa', ...(pmVar ? ['+/-'] : []), 'VP']
        .map(b => `<th class="sayi">${b}</th>`).join('')}</tr></thead>
      <tbody>${satirlar}</tbody></table></div>` : ''}</div>`;
}

function gorunumOyuncu(lig, id) {
  S.oyuncu[lig] ??= {};
  yukle(S.oyuncu[lig], id, `data/${lig}/oyuncu/${id}.json`);
  ligVerisi(lig, 'tablo');
  const d = S.oyuncu[lig][id];
  if (d === undefined) return '<p class="bos">Yükleniyor…</p>';
  if (!d) return '<p class="bos">Oyuncu bulunamadı.</p>';
  const o = d.ozet;
  // Kutu skor gibi (kullanıcı 2026-12-08: "çok istatistik göreyim"); açıklama yazısı yok
  const ab = a => (a ? `${a[0]}/${a[1]}` : '');
  const satirlar = [...d.maclar].reverse().map(x => {
    const oynadi = x.sn > 0;
    const sonuc = x.durum === 'canli' ? '<span class="canli-yazi">canlı</span>'
      : `<span class="${x.skor > x.rakipSkor ? 'yesil-yazi' : 'kirmizi-yazi'}">${x.skor > x.rakipSkor ? 'G' : 'M'}</span> ${x.skor}-${x.rakipSkor}`;
    const h = v => `<td class="sayi">${oynadi ? v : ''}</td>`;
    return `<tr class="tikla" onclick="location.hash='#/mac/${lig}/${x.mac}'"><td class="sira">${x.hafta}.</td>
      <td class="rakip">${MOBIL.matches ? tLogo(lig, x.rakip) : ''}${x.evde ? '' : '@ '}${esc(MOBIL.matches ? takimKisa(lig, x.rakip) : takimAdi(lig, x.rakip))}<div class="soluk kucuk">${sonuc}</div></td>
      <td class="sayi">${oynadi ? x.sure.split(':')[0] : '—'}</td>${h(x.sayi)}${h(ab(x.iki))}${h(ab(x.uc))}${h(ab(x.sa))}${h(x.hr)}${h(x.sr)}${h(x.rib)}
      ${h(x.ast)}${h(x.tc)}${h(x.blk)}${h(x.tk)}${h(x.faul)}${h(isaretli(x.pm))}<td class="sayi"><b>${oynadi ? x.vp : ''}</b></td></tr>`;
  }).join('');
  const oyn = d.maclar.filter(x => x.sn > 0);
  const top = k => oyn.reduce((t, x) => t + (x[k] ?? 0), 0);
  const topA = k => oyn.reduce((t, x) => [t[0] + (x[k]?.[0] ?? 0), t[1] + (x[k]?.[1] ?? 0)], [0, 0]);
  const izgara = liste => `<div class="istatistik oyuncu-ist">${liste
    .map(([ad, v, alt]) => `<div><b>${typeof v === 'number' ? sayi(v) : v}</b><span>${ad}</span>${alt ? `<small>${alt}</small>` : ''}</div>`).join('')}</div>`;
  return `<a class="geri" href="#/takim/${lig}/${o.takim}">‹ ${esc(takimAdi(lig, o.takim))}</a>
    ${oyuncuVitrini(lig, o, d.gorsel)}
    <div class="kart"><h3>Maç başı</h3>
      ${izgara([['Dakika', o.dk], ['Sayı', o.sayi], ['Ribaund', o.rib], ['Asist', o.ast], ['VP', o.vp], ['+/-', isaretli(o.pm)],
        ['2S %', yuzde(o.iki), macBasiAtis(o.iki, o.mac)], ['3S %', yuzde(o.uc), macBasiAtis(o.uc, o.mac)], ['SA %', yuzde(o.sa), macBasiAtis(o.sa, o.mac)],
        ['Hücum rib.', o.hr ?? '–'], ['Savunma rib.', o.sr ?? '–'], ['Top çalma', o.tc ?? '–'], ['Blok', o.blk ?? '–'], ['Top kaybı', o.tk ?? '–'], ['Faul', o.faul ?? '–']])}</div>
    ${oyn.length ? `<div class="kart"><h3>Toplam</h3>
      ${izgara([['Sayı', top('sayi')], ['Ribaund', top('rib')], ['Asist', top('ast')], ['Top çalma', top('tc')], ['Blok', top('blk')], ['Top kaybı', top('tk')],
        ['2 sayı', ab(topA('iki'))], ['3 sayı', ab(topA('uc'))], ['Serbest', ab(topA('sa'))]])}</div>` : ''}
    <div class="kart"><h3>Maç maç</h3><div class="tablo-kap"><table>
      <thead><tr><th>Hf</th><th>Rakip</th><th class="sayi">Dk</th><th class="sayi">Sy</th><th class="sayi">2S</th><th class="sayi">3S</th><th class="sayi">SA</th>
        <th class="sayi">HR</th><th class="sayi">SR</th><th class="sayi">Rb</th><th class="sayi">As</th><th class="sayi">Tç</th><th class="sayi">Bl</th><th class="sayi">Tk</th>
        <th class="sayi">Fa</th><th class="sayi">+/-</th><th class="sayi">VP</th></tr></thead>
      <tbody>${satirlar || '<tr><td colspan="17" class="bos">Henüz maç yok</td></tr>'}</tbody></table></div></div>
    ${kulupKarti(lig, id, o)}`;
}

// ---------- Ana sayfa ----------
function buHaftaKarti(lig) {
  const n = varsayilanHafta(lig);
  const maclar = macListesi(lig, n);
  const sirali = maclar ? [...maclar].sort((a, b) => a.tarih.localeCompare(b.tarih)) : [];
  const gunler = new Set(sirali.map(m => m.tarih.slice(0, 10)));
  const satirlar = sirali.map((m, i) => `${gunler.size > 1 && m.tarih.slice(0, 10) !== sirali[i - 1]?.tarih.slice(0, 10) ? `<h3>${gunBasligi(m.tarih)}</h3>` : ''}${macSatiri(lig, m)}`).join('');
  return `<div class="kart mac-gun"><div class="baslik-satir" style="padding:12px 14px 0"><h2 style="margin:0">${LIGLER[lig].kisa} · ${n}. hafta</h2><a href="#/maclar/${lig}/${n}">Fikstür ›</a></div>
    <p class="soluk kucuk" style="margin:2px 14px 6px">${maclar ? haftaDurumu(maclar) : 'Yükleniyor…'}</p>
    ${satirlar}</div>`;
}

// ---------- TBL'yi izle ----------
// TBF TV ve HT Spor'un YouTube'daki TBL maç yayınları (data/tbl/yayin.json; veri/uret.py kanalların Canlı sekmesinden eşler).
// Sayfada tek hafta: bir haftanın maçları bittikten sonra Çarşamba akşamına (20.00) kadar o haftanın kayıtları, sonra gelecek
// haftanın maçları (gelecek hafta daha erken başlıyorsa, hafta arası maçlarda, ilk maç günü geçilir).
const IZLE_GECIS = { gun: 3, saat: 20 };
const tblYayinlari = () => { yukle(S, 'tblYayin', 'data/tbl/yayin.json', { bosDeger: { maclar: {} } }); return S.tblYayin; };
const ytKapak = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
// Video sayfanın içine gömülmez: canlı skor dakikada bir yeniden çizildikçe baştan başlardı. Yüzen oynatıcıda (oynatici.js) açılır.
// Maç şu an oynanıyor mu (liste birkaç dakikada bir yenilenir; saati geldiyse 2,5 saat oynanıyor sayılır)
const macOynaniyor = m => m.durum === 'canli' || (m.durum === 'oynanmadi' && !m.tarih.endsWith('T00:00:00')
  && Date.now() >= new Date(m.tarih) && Date.now() - new Date(m.tarih) < 2.5 * 3600e3);

function izlenecekHafta(maclar) {
  const haftalar = [...new Set(maclar.map(m => m.hafta))].sort((a, b) => a - b);
  const sonraki = haftalar.find(h => maclar.some(m => m.hafta === h && m.durum !== 'bitti'));
  if (sonraki === undefined) return haftalar.at(-1);
  const onceki = haftalar.filter(h => h < sonraki).at(-1);
  const yeni = maclar.filter(m => m.hafta === sonraki);
  if (onceki === undefined || yeni.some(m => m.durum !== 'oynanmadi' || macOynaniyor(m))) return sonraki;
  // Önceki haftanın son maçından sonraki ilk Çarşamba 20.00
  const son = new Date(Math.max(...maclar.filter(m => m.hafta === onceki).map(m => +new Date(m.tarih))));
  const gecis = new Date(son);
  gecis.setHours(IZLE_GECIS.saat, 0, 0, 0);
  while (gecis.getDay() !== IZLE_GECIS.gun || gecis <= son) gecis.setDate(gecis.getDate() + 1);
  const ilk = new Date(Math.min(...yeni.map(m => +new Date(m.tarih))));
  ilk.setHours(0, 0, 0, 0);
  return Date.now() < Math.min(+gecis, +ilk) ? onceki : sonraki;
}

function gorunumIzle(secilen) {
  const t = ligVerisi('tbl', 'takimlar');
  const y = tblYayinlari();
  if (!t || !y) return '<p class="bos">Yükleniyor…</p>';
  const ad = id => baslik(t.takimlar.find(x => x.id === id)?.ad ?? id);
  const macAdi = m => `${ad(m.ev)} - ${ad(m.dep)}`;
  const h = izlenecekHafta(t.maclar);
  const liste = t.maclar.filter(m => m.hafta === h).sort((a, b) => a.tarih.localeCompare(b.tarih));
  const yayinli = liste.filter(m => y.maclar[m.id]);
  const secili = secilen ? t.maclar.find(m => String(m.id) === String(secilen)) : yayinli.find(macOynaniyor);
  const sv = secili && y.maclar[secili.id];
  // Adresle gelinen maç (#/izle/<maç>) bir kez açılır; kapatılırsa sayfa yenilendikçe yeniden açılmaz
  if (secilen && sv && S.ui.izleAcilan !== secilen) { S.ui.izleAcilan = secilen; Oynatici.ac({ v: sv.v, ad: macAdi(secili), kanal: sv.kanal }, true); }
  const durumYazisi = m => (m.durum === 'bitti' ? `${m.evSkor} - ${m.depSkor} · Maç sonu` : macOynaniyor(m) ? 'Şu an oynanıyor' : gunSaat(m.tarih));
  const kart = m => {
    const v = y.maclar[m.id];
    return `<a class="video-kart" href="#/izle/${m.id}" data-buyuk="1" data-oynat="${esc(JSON.stringify({ v: v.v, ad: macAdi(m), kanal: v.kanal }))}"><span class="kapak"><img src="${ytKapak(v.v)}" alt="" loading="lazy">${macOynaniyor(m) ? '<span class="canli-rozet">● CANLI</span>' : ''}</span>
      <strong>${esc(macAdi(m))}</strong><small>${esc(durumYazisi(m))} · ${esc(v.kanal)}</small></a>`;
  };
  const yok = liste.filter(m => !y.maclar[m.id]);
  const bitti = liste.every(m => m.durum === 'bitti');
  return `${Yayin.sekmeler('mac')}<div class="sayfa-baslik baslik-satir"><h1>TBL maç yayınları</h1>
      <span class="satir"><a class="secenek" href="#/maclar/tbl/${h}">${h}. hafta maçları ›</a></span></div>
    ${sv ? `<div class="kart"><p style="margin:0 0 10px"><b>${esc(macAdi(secili))}</b>${macOynaniyor(secili) ? ' <span class="canli-rozet">● CANLI</span>' : ''}<br>
      <small class="soluk">${secili.hafta}. hafta · ${esc(durumYazisi(secili))} · ${esc(sv.kanal)} YouTube</small></p>
      <div class="oynat-satir" style="margin:0">${Oynatici.dugme(sv, macAdi(secili), secili.durum === 'bitti', 'secenek aktif oynat-dugme')}
      <a class="secenek" href="#/mac/tbl/${secili.id}">Kutu skor ›</a></div></div>` : ''}
    <h2>${h}. hafta ${bitti ? 'maç kayıtları' : 'maçları'}</h2>
    ${yayinli.length ? `<div class="video-izgara">${yayinli.map(kart).join('')}</div>` : '<p class="bos">Bu haftanın yayınları henüz eklenmedi.</p>'}
    ${yok.length ? `<p class="soluk kucuk">YouTube yayını bulunamayan: ${yok.map(m => `<a href="#/mac/tbl/${m.id}">${esc(macAdi(m))}</a>`).join(' · ')}</p>` : ''}
    <p class="alt-bilgi">Maçlar TBF TV ve HT Spor'un YouTube kanallarından yayınlanır. Video köşede açılır; sayfalar arasında gezerken
      (kutu skor, oyuncular) kesilmez. Haftanın maçları bitince Çarşamba akşamına kadar kayıtlar, sonra gelecek haftanın maçları görünür. Liste ${y.guncelleme ? tarihSaat(y.guncelleme) : '-'} itibarıyla.</p>`;
}

// Maç sayfası: TBL maçının YouTube yayını varsa "Maçı izle" düğmesi (kutu skor gelince düğme kutu skorun içinde, mac-ek.js)
const macYayinVerisi = (lig, m) => (lig === 'tbl' ? tblYayinlari()?.maclar[m.id] ?? null : null);
function macYayini(lig, m) {
  const v = macYayinVerisi(lig, m);
  return v ? `<div class="oynat-satir">${Oynatici.dugme(v, `${baslik(m.ev)} - ${baslik(m.dep)}`, m.durum === 'bitti')}</div>` : '';
}

// ---------- Favori takım (kullanıcı 2026-12-04) ----------
// Takım sayfasında seçilir (bu tarayıcıda); ana sayfanın üstünde sırası, son maçı ve sıradaki (ya da canlı) maçı
const FAVORI_ANAHTARI = 'potaAltiFavori';
function favori() {
  try { const f = JSON.parse(localStorage.getItem(FAVORI_ANAHTARI) ?? 'null'); return f && LIGLER[f.lig] && f.id ? f : null; } catch { return null; }
}
function favoriKarti() {
  const f = favori();
  if (!f) return '';
  const tablo = canliTablo(f.lig, ligVerisi(f.lig, 'tablo'));
  const t = ligVerisi(f.lig, 'takimlar');
  const s = tablo?.find(x => x.id === f.id);
  if (!s || !t) return '';
  const ad = new Map(tablo.map(x => [x.id, x.ad]));
  const b = S.index?.maclar?.[f.lig];
  const hafta = [...new Set([b?.guncel, varsayilanHafta(f.lig)].filter(Boolean))].flatMap(h => macListesi(f.lig, h) ?? []);
  const maclar = [...new Map([...t.maclar.map(m => ({ ...m, ev: ad.get(m.ev) ?? m.ev, dep: ad.get(m.dep) ?? m.dep })), ...hafta]
    .filter(m => m.ev === s.ad || m.dep === s.ad).map(m => [m.id, m])).values()].sort((x, y) => x.tarih.localeCompare(y.tarih));
  const son = maclar.filter(m => m.durum === 'bitti').at(-1);
  const sonraki = maclar.find(m => m.durum === 'canli') ?? maclar.find(m => m.durum === 'oynanmadi');
  const satir = (etiket, m) => (m ? `<p class="soluk kucuk" style="margin:8px 14px 0">${etiket}${m.durum === 'oynanmadi' ? ` · ${esc(gunBasligi(m.tarih))}` : ''}</p>${macSatiri(f.lig, m)}` : '');
  return `<div class="kart mac-gun favori-kart"><div class="baslik-satir" style="padding:12px 14px 0"><h2 style="margin:0">★ ${esc(baslik(s.ad))}</h2>
      <a href="#/takim/${f.lig}/${f.id}">Takım ›</a></div>
    <p class="soluk kucuk" style="margin:2px 14px 0"><span class="lig-etiket">${LIGLER[f.lig].kisa}</span> ${s.sira}. sıra · ${s.g}G ${s.m}M · Av. ${isaretli(s.averaj)}</p>
    ${satir('Son maç', son)}${satir(sonraki?.durum === 'canli' ? 'Şu an' : 'Sıradaki maç', sonraki)}<div style="height:8px"></div></div>`;
}

function gorunumAna() {
  // Ana sayfada solda BSL, sağda TBL (puan tablosunun ilk 10'u); iki puan tablosu aynı hizada başlar (kullanıcı 2026-12-07). Bugün temsilcilerimizin Avrupa maçı varsa en üstte kartı;
  // yoksa Avrupa bölümü TBL/BSL'nin altında (telefonda BSL · TBL · Avrupa seçimi)
  const sutun = lig => `<div>${buHaftaKarti(lig)}${tabloKarti(lig, 11)}</div>`;
  const karsilama = `<div class="karsilama"><img src="icon-192.png" alt=""><div><strong>Pota Altı</strong><small>TBL ve BSL canlı skorlar, istatistikler, fantezi ligleri ve yayınlar</small></div></div>`;
  const fantezi = `<h2 class="bolum-baslik">Fantezi ligleri</h2><div class="fantezi-kartlari">${fantezKartlari()}</div>`;
  const avIdx = av('index');
  const bugun = avIdx ? avGunKarti(avIdx, true) : '';  // bugün temsilcilerimizin maçı varsa
  const avrupaBolumu = avIdx ? avAnaBolum(avIdx, !!bugun) : '<p class="bos">Yükleniyor…</p>';
  if (TELEFON.matches) {
    const lig = S.ui.anaLig;
    const secici = `<div class="lig-secici">${[...Object.entries(LIGLER).map(([l, v]) => [l, v.kisa]), ['avrupa', 'Avrupa']]
      .map(([l, ad]) => `<button class="${l === lig ? 'aktif' : ''}" data-is="ana-lig" data-id="${l}">${ad}</button>`).join('')}</div>`;
    return `${Yayin.anaKart()}${favoriKarti()}${bugun}${secici}${lig === 'avrupa' ? avrupaBolumu : sutun(lig)}${fantezi}${altBilgi()}`;
  }
  return `<div class="ana-ust">${karsilama}${Yayin.anaKart()}</div>
    ${favoriKarti()}${bugun}<div class="iki-sutun ana-ligler"><div class="a1">${buHaftaKarti('bsl')}</div><div class="a2">${buHaftaKarti('tbl')}</div>
      <div class="a3">${tabloKarti('bsl', 11)}</div><div class="a4">${tabloKarti('tbl', 11)}</div></div>${bugun ? '' : `<h2 class="bolum-baslik">Avrupa'daki temsilcilerimiz</h2>${avrupaBolumu}`}${fantezi}${altBilgi()}`;
}
// Ana sayfadaki Avrupa bölümü: sıradaki maç günü (bugün varsa bugün) ve dört kupadaki son sonuçlar
function avAnaBolum(idx, bugunUstte = false) {
  if (idx.kupalar.some(k => av(k.kod) === undefined)) return '<p class="bos">Yükleniyor…</p>';
  const son = idx.kupalar.flatMap(k => (S.avrupa[k.kod]?.maclar ?? []).filter(m => m.durum === 'bitti').map(m => ({ k, d: S.avrupa[k.kod], m })))
    .sort((a, b) => b.m.tarih.localeCompare(a.m.tarih)).slice(0, 6);
  const gun = bugunUstte ? '' : avGunKarti(idx);
  return `<div class="${gun ? 'iki-sutun av-ana' : ''}">${gun}<div class="kart mac-gun"><h3 style="padding:12px 14px 0;margin:0">Son sonuçlar <a href="#/avrupa" style="float:right;font-weight:600">Avrupa ›</a></h3>
    ${son.map(({ k, d, m }) => avMacSatiri(k.kod, d, m, k.kisa)).join('')}</div></div>`;
}

// ---------- Fantezi ----------
function fantezKartlari() {
  return `<a class="kart fantezi-kart bsl" href="bsl/"><span class="fantezi-etiket">BSL</span><strong>BSL Fantezi Ligi ›</strong>
      <span class="soluk">Puan durumu, kadron, takaslar ve talep kurası. Katıl üyelerine özel.</span></a>
    <a class="kart fantezi-kart tbl" href="tbl/"><span class="fantezi-etiket">TBL</span><strong>TBL Fantezi Ligi ›</strong>
      <span class="soluk">Puan durumu, kadron, takaslar ve talep kurası. Katıl üyelerine özel.</span></a>`;
}
function gorunumFantezi() {
  return `<div class="sayfa-baslik"><h1>Fantezi ligleri</h1><p class="soluk">Pota Altı'nın fantezi ligleri. Menajerler davet linkiyle ve Google hesabıyla girer.</p></div>
    <div class="fantezi-kartlari">${fantezKartlari()}</div>`;
}

function altBilgi() {
  const g = S.meta?.guncelleme;
  return `<p class="alt-bilgi">Veriler TBF'den alınmıştır · İstatistikler ${g ? tarihSaat(g) : '-'} itibarıyla · Canlı skorlar maç saatlerinde yarım dakikada bir yenilenir${yoneticiMi() ? ' · <a href="#/durum">Sistem durumu</a> · <a href="#/istatistik">Ziyaret istatistikleri</a> · <a href="#/uyeler">Üyeler</a>' : ''}${S.oturum ? ' · <a role="button" tabindex="0" data-is="cikis" style="cursor:pointer">Çıkış yap</a>' : ''}</p>`;
}

// ---------- Avrupa'daki temsilcilerimiz (2026-11-12) ----------
// Veriler veri/avrupa.py'den (data/avrupa/): EuroLeague, EuroCup, BCL, FIBA Europe Cup. Menüde şimdilik yalnızca yöneticiye
// görünür; adres (#/avrupa) herkese açık. Kaldırmak için: bu bölüm, menuListesi()'ndeki avrupa, gorunum()'deki 'avrupa'
// satırı, S.avrupa ve data/avrupa.
const av = yol => { yukle(S.avrupa, yol, `data/avrupa/${yol}.json`); return S.avrupa[yol]; };
const avTakimAdi = (d, id) => d?.takimlar?.[id]?.ad ?? id;
const avTurkMu = (d, id) => !!d?.takimlar?.[id]?.turk;
const kisaTarih = iso => (iso ? new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) : '');
const mmss = sn => `${Math.floor(sn / 60)}:${String(sn % 60).padStart(2, '0')}`;
function avKazanan(m, taraf) {
  if (m.durum !== 'bitti') return '';
  return (taraf === 'ev' ? m.evSkor > m.depSkor : m.depSkor > m.evSkor) ? 'kazanan' : '';
}
function avMacSatiri(kod, d, m, etiket = '') {
  // etiket verilirse (günün maçları) tarih yerine kupanın kısa adı yazılır
  const alt = etiket ? `<span class="lig-etiket">${esc(etiket)}</span>` : esc(gunBasligi(m.tarih));
  const orta = m.durum === 'oynanmadi'
    ? `<strong>${saatYazisi(m.tarih)}</strong><small>${alt}</small>`
    : `<strong>${m.evSkor ?? 0} - ${m.depSkor ?? 0}</strong><small>${m.durum === 'canli' ? `<span class="canli-yazi">${esc(m.periyot ?? '')} ${esc(m.sure ?? '')}</span>` : `MS · ${alt}`}</small>`;
  const href = `#/avrupa/${kod}/mac/${m.id}`;
  // Biten maçta kazanan koyu, kaybeden soluk; oynanmamışta temsilcimiz koyu
  const sinif = t => (m.durum === 'bitti' ? (avKazanan(m, t) || 'kaybeden') : avTurkMu(d, m[t]) ? 'turk' : '');
  const ad = t => `<span class="ad">${esc(avTakimAdi(d, m[t]))}</span>`;
  if (MOBIL.matches) {
    const sk = t => (m.durum === 'oynanmadi' ? '' : `<b class="sk">${(t === 'ev' ? m.evSkor : m.depSkor) ?? 0}</b>`);
    const ust = etiket ? `<span class="lig-etiket">${esc(etiket)}</span>` : `<small>${esc(kisaTarih(m.tarih))}</small>`;
    const durum = m.durum === 'oynanmadi' ? `${ust}<b>${saatYazisi(m.tarih)}</b>`
      : m.durum === 'canli' ? `<span class="canli-yazi">${esc(m.periyot ?? '')} ${esc(m.sure ?? '')}</span>` : `${ust}<small>MS</small>`;
    const satir = t => `<span class="m2-t ${sinif(t)}">${avLogo(d, m[t])}${ad(t)}${sk(t)}</span>`;
    return `<a class="mac m2" href="${href}"><span class="m2-takimlar">${satir('ev')}${satir('dep')}</span><span class="m2-d">${durum}</span></a>`;
  }
  return `<a class="mac sb" href="${href}"><span class="sb-t ${sinif('ev')}">${ad('ev')}${avLogo(d, m.ev)}</span><span class="skor">${orta}</span>
    <span class="sb-t dep ${sinif('dep')}">${avLogo(d, m.dep)}${ad('dep')}</span></a>`;
}
function avPuanTablosu(kod, d, g) {
  const satir = s => {
    const turk = avTurkMu(d, s.takim);
    return `<tr class="tikla ${turk ? 'ben' : ''}" onclick="location.hash='#/avrupa/${kod}/takim/${s.takim}'">
      <td class="sira"><span class="madalya">${s.sira}</span></td><td class="takim-ad">${avLogo(d, s.takim)}${turk ? `<b>${esc(avTakimAdi(d, s.takim))}</b>` : esc(avTakimAdi(d, s.takim))}</td>
      <td class="sayi">${s.o}</td><td class="sayi"><b>${s.g}</b></td><td class="sayi">${s.m}</td>
      <td class="sayi dar-gizle">${s.atilan}</td><td class="sayi dar-gizle">${s.yenilen}</td><td class="sayi">${isaretli(s.averaj)}</td></tr>`;
  };
  return `<div class="kart"><h3>${esc(g.ad)}</h3><div class="tablo-kap"><table class="av-puan">
    <thead><tr><th>#</th><th>Takım</th><th class="sayi">O</th><th class="sayi">G</th><th class="sayi">M</th><th class="sayi dar-gizle">A</th><th class="sayi dar-gizle">Y</th><th class="sayi">Av.</th></tr></thead>
    <tbody>${g.satirlar.map(satir).join('')}</tbody></table></div></div>`;
}
function avKupa(kod, k) {
  const d = av(kod);
  if (!d) return '<p class="bos">Yükleniyor…</p>';
  const sira = new Map(d.gruplar.flatMap(g => g.satirlar.map(s => [s.takim, { ...s, grup: g.ad }])));
  const temsilciler = k.temsilciler.map(t => {
    const s = sira.get(t.id);
    return `<a class="f-satir" href="#/avrupa/${kod}/takim/${t.id}"><div class="ad"><strong>${esc(avTakimAdi(d, t.id))}</strong>
      <small>${s ? `${d.gruplar.length > 1 ? `${esc(s.grup)} · ` : ''}${s.sira}. sıra · ${s.g} galibiyet, ${s.m} mağlubiyet · averaj ${isaretli(s.averaj)}` : ''}</small></div><span class="soluk">›</span></a>`;
  }).join('');
  const sirali = [...d.maclar].sort((a, b) => (a.tarih ?? '').localeCompare(b.tarih ?? ''));
  const gelecek = sirali.filter(m => m.durum !== 'bitti').slice(0, 6);
  const biten = sirali.filter(m => m.durum === 'bitti').reverse().slice(0, 9);
  return `<div class="kart"><h2>Temsilcilerimiz</h2>${temsilciler}</div>
    ${gelecek.length ? `<div class="kart mac-gun"><h3 style="padding:12px 14px 0;margin:0">Sıradaki maçlar</h3>${gelecek.map(m => avMacSatiri(kod, d, m)).join('')}</div>` : ''}
    <div class="kart mac-gun"><h3 style="padding:12px 14px 0;margin:0">Son maçlar</h3>${biten.map(m => avMacSatiri(kod, d, m)).join('') || '<p class="bos">Henüz maç yok</p>'}</div>
    <h2 style="margin:18px 2px 8px">Puan durumu</h2>${d.gruplar.map(g => avPuanTablosu(kod, d, g)).join('')}
    <p class="soluk kucuk">Temsilcilerimizin grupları, resmi sıralama. Takıma dokununca sayfası açılır (rakiplerin istatistikleri temsilcilerimize karşı maçlarından).</p>`;
}
function avTakim(kod, k, id) {
  const d = av(kod);
  const t = av(`${kod}/takim/${id}`);
  if (!d || t === undefined) return '<p class="bos">Yükleniyor…</p>';
  if (!t) return '<p class="bos">Takım bulunamadı.</p>';
  const s = d.gruplar.flatMap(g => g.satirlar).find(x => x.takim === id);
  const macSatir = m => {
    const ev = m.ev === id, rakip = ev ? m.dep : m.ev;
    const biz = ev ? m.evSkor : m.depSkor, onlar = ev ? m.depSkor : m.evSkor;
    const sonuc = m.durum === 'canli' ? '<span class="canli-yazi">canlı</span>' : m.durum === 'bitti'
      ? `<span class="${biz > onlar ? 'yesil-yazi' : 'kirmizi-yazi'}">${biz > onlar ? 'G' : 'M'}</span> ${biz}-${onlar}` : m.tarih ? saatYazisi(m.tarih) : 'Tarih belli değil'; // tarih ilk sütunda
    return `<tr class="tikla" onclick="location.hash='#/avrupa/${kod}/mac/${m.id}'"><td class="sira kucuk">${kisaTarih(m.tarih)}</td>
      <td>${ev ? '' : '@ '}${esc(avTakimAdi(d, rakip))}</td><td class="sayi">${sonuc}</td></tr>`;
  };
  // EuroLeague/EuroCup listesi yeniden eskiye gelir: tarihe göre sıralanmazsa sıradaki yerine sezonun son maçları çıkar (2026-12-03)
  const maclar = [...t.maclar].sort((a, b) => (a.tarih ?? '9').localeCompare(b.tarih ?? '9'));
  const oynanan = maclar.filter(m => m.durum !== 'oynanmadi');
  const gelecek = maclar.filter(m => m.durum === 'oynanmadi').slice(0, SIRADAKI_MAC);
  const o = t.ort;
  if (!t.o) {
    return `<a class="geri" href="#/avrupa/${kod}">‹ ${esc(k.ad)}</a>
      <div class="kart sayfa-baslik"><h1>${esc(t.ad)}</h1>
        <p class="soluk" style="margin:0">${esc(k.kisa)} ${s ? `${s.sira}. sıra · ${s.g} galibiyet, ${s.m} mağlubiyet · averaj ${isaretli(s.averaj)}` : ''}</p>
        <p class="soluk kucuk" style="margin:8px 0 0">Bu takımın temsilcilerimizle henüz maçı yok; istatistikleri temsilcilerimize karşı maçlarından gelir.</p></div>
      ${gelecek.length ? `<div class="kart"><h3>Temsilcilerimizle maçları</h3><div class="tablo-kap"><table><tbody>${gelecek.map(macSatir).join('')}</tbody></table></div></div>` : ''}`;
  }
  return `<a class="geri" href="#/avrupa/${kod}">‹ ${esc(k.ad)}</a>
    <div class="kart sayfa-baslik"><h1>${esc(t.ad)}</h1>
      <p class="soluk" style="margin:0 0 12px"><span class="lig-etiket">${esc(k.kisa)}</span> ${s ? `${s.sira}. sıra · ${s.g} galibiyet, ${s.m} mağlubiyet · averaj ${isaretli(s.averaj)}` : ''}</p>
      <div class="istatistik">${[['Sayı', o.sayi], ['Ribaund', o.rib], ['Asist', o.ast], ['Top çalma', o.tc], ['Blok', o.blk], ['Top kaybı', o.tk], ['VP', o.vp],
        ['2S %', yuzde(t.atis.iki), t.atis.iki], ['3S %', yuzde(t.atis.uc), t.atis.uc], ['SA %', yuzde(t.atis.sa), t.atis.sa]]
        .map(([ad, v, atis]) => `<div><b>${typeof v === 'number' ? sayi(v) : v}</b><span>${ad}</span>${atis ? `<small>${macBasiAtis(atis, t.o)}</small>` : ''}</div>`).join('')}</div>
      <p class="soluk kucuk" style="margin:8px 0 0">${esc(k.ad)} maç başı takım ortalamaları (${t.o} maç)${t.turk === false ? '; yalnızca temsilcilerimize karşı oynadığı maçlardan' : ''}.</p></div>
    <div class="takim-duzen">
      <div class="kart td-maclar"><h3>Maçlar</h3><div class="tablo-kap"><table><tbody>${oynanan.map(macSatir).join('') || '<tr><td class="bos">Henüz maç yok</td></tr>'}</tbody></table></div></div>
      ${gelecek.length ? `<div class="kart td-sirada"><h3>Sıradaki maçlar</h3><div class="tablo-kap"><table><tbody>${gelecek.map(macSatir).join('')}</tbody></table></div></div>` : ''}
      <div class="kart td-kadro"><h3>Kadro</h3>${kadroTablosu(t.kadro, x => `#/avrupa/${kod}/oyuncu/${x.id}`)}
        <p class="soluk kucuk" style="margin:8px 0 0">Bu turnuvada süre almış oyuncular, maç başı ortalamalar. ${KADRO_ACIKLAMA}</p></div>
    </div>`;
}
function avOyuncu(kod, k, id) {
  const d = av(kod);
  const p = av(`${kod}/oyuncu/${id}`);
  if (!d || p === undefined) return '<p class="bos">Yükleniyor…</p>';
  if (!p) return '<p class="bos">Oyuncu bulunamadı.</p>';
  const o = p.ozet;
  const satirlar = [...p.maclar].sort((x, y) => (y.tarih ?? '').localeCompare(x.tarih ?? '')).map(x => {
    const oynadi = x.sn > 0;
    const sonuc = `<span class="${x.skor > x.rakipSkor ? 'yesil-yazi' : 'kirmizi-yazi'}">${x.skor > x.rakipSkor ? 'G' : 'M'}</span> ${x.skor}-${x.rakipSkor}`;
    return `<tr class="tikla" onclick="location.hash='#/avrupa/${kod}/mac/${x.mac}'"><td class="sira kucuk">${kisaTarih(x.tarih)}</td>
      <td>${x.evde ? '' : '@ '}${esc(avTakimAdi(d, x.rakip))}<div class="soluk kucuk">${sonuc}</div></td>
      <td class="sayi">${oynadi ? Math.round(x.sn / 60) : '—'}</td><td class="sayi">${oynadi ? x.sayi : ''}</td><td class="sayi">${oynadi ? x.rib : ''}</td>
      <td class="sayi">${oynadi ? x.ast : ''}</td><td class="sayi">${oynadi ? isaretli(x.pm) : ''}</td><td class="sayi"><b>${oynadi ? x.vp : ''}</b></td></tr>`;
  }).join('');
  // Temsilcilerimizin oyuncularında fotoğraflı vitrin (veri/avrupa.py: BSL'deki TBF fotoğrafı ya da kupanınki), rakiplerde sade başlık
  const takimHref = `#/avrupa/${kod}/takim/${p.takim}`;
  const baslikHtml = p.gorsel
    ? `${oyuncuVitrini('avrupa', { ad: p.ad, no: p.no, takim: p.takim, mac: o.mac, ilk5: o.ilk5, dk: o.dk }, p.gorsel, {
      kok: 'data/', etiket: k.kisa, takimId: takimAnahtari(avTakimAdi(d, p.takim)), takimAd: avTakimAdi(d, p.takim), takimHref,
      ek: p.gorsel.bsl ? ` · <a href="#/oyuncu/bsl/${p.gorsel.bsl}">BSL istatistikleri ›</a>` : '' })}
    <div class="kart"><h3>Maç başı</h3>`
    : `<div class="kart sayfa-baslik"><h1>${esc(p.ad)}</h1>
      <p class="soluk" style="margin:0 0 12px"><span class="lig-etiket">${esc(k.kisa)}</span> <a href="${takimHref}">${esc(avTakimAdi(d, p.takim))}</a> · ${o.mac} maç (${o.ilk5} ilk 5)</p>`;
  return `<a class="geri" href="${takimHref}">‹ ${esc(avTakimAdi(d, p.takim))}</a>
    ${baslikHtml}
      <div class="istatistik oyuncu-ist">${[['Dakika', o.dk], ['Sayı', o.sayi], ['Ribaund', o.rib], ['Asist', o.ast], ['VP', o.vp], ['+/-', isaretli(o.pm)],
        ['2S %', yuzde(o.iki), o.iki], ['3S %', yuzde(o.uc), o.uc], ['SA %', yuzde(o.sa), o.sa]]
        .map(([ad, v, atis]) => `<div><b>${typeof v === 'number' ? sayi(v) : v}</b><span>${ad}</span>${atis ? `<small>${macBasiAtis(atis, o.mac)}</small>` : ''}</div>`).join('')}</div>
      <p class="soluk kucuk" style="margin:8px 0 0">${esc(k.ad)} maç başı ortalamaları (+/-: turnuva toplamı). Atış yüzdelerinin altında maç başı isabet/deneme.</p></div>
    <div class="kart"><h3>Maç maç</h3><div class="tablo-kap"><table>
      <thead><tr><th>Tarih</th><th>Rakip</th><th class="sayi">Dk</th><th class="sayi">Sy</th><th class="sayi">Rb</th><th class="sayi">As</th><th class="sayi">+/-</th><th class="sayi">VP</th></tr></thead>
      <tbody>${satirlar || '<tr><td colspan="8" class="bos">Henüz maç yok</td></tr>'}</tbody></table></div>
      <p class="soluk kucuk" style="margin:6px 0 0">Maça dokununca kutu skor açılır.</p></div>`;
}
function avMac(kod, k, id) {
  const d = av(kod);
  // Oynanmamış maçın kutu skoru yok: istenmez (404 olmasın)
  const kb = d?.maclar?.find(x => x.id === id)?.durum === 'oynanmadi' && S.avrupa[`${kod}/mac/${id}`] === undefined ? null : av(`${kod}/mac/${id}`);
  if (!d || kb === undefined) return '<p class="bos">Yükleniyor…</p>';
  const liste = d.maclar.find(x => x.id === id);
  if (!kb && !liste) return '<p class="bos">Maç bulunamadı.</p>';
  const m = liste ?? { tarih: kb.tarih, ev: kb.ev.id, dep: kb.dep.id, evSkor: kb.ev.skor, depSkor: kb.dep.skor, durum: 'bitti' };
  const taraf = (t, i) => ({ id: t.id, ad: avTakimAdi(d, t.id), skor: t.skor, ceyrekler: m.ceyrekler?.[i] ?? t.ceyrekler, takim: t.takim, koc: t.koc,
    oyuncular: t.oyuncular.map(o => ({ ...o, sure: mmss(o.sn), hr: o.or, sr: o.dr })) });
  // Çeyrek çeyrek kutu skor (veri/avrupa.py donemler, 9 Kasım 2026 haftasından itibaren): BSL/TBL'deki dönem seçiciyle aynı
  const kutu = kb?.ev?.oyuncular ? { ev: taraf(kb.ev, 0), dep: taraf(kb.dep, 1), donemler: kb.donemler } : null;
  const bilgi = [gunSaat(m.tarih), m.tur, m.salon, m.seyirci ? `${binlik(m.seyirci)} seyirci` : ''].filter(Boolean).map(esc).join(' · ');
  const takimLink = t => `<a href="#/avrupa/${kod}/takim/${t}">${esc(avTakimAdi(d, t))}</a>`;
  return `<a class="geri" href="#/avrupa/${kod}">‹ ${esc(k.ad)}</a>
    <div class="kart mac-baslik"><div class="mac-takimlar">
      <span class="${avKazanan(m, 'ev')}">${takimLink(m.ev)}</span>
      <div class="mac-skor"><strong>${m.evSkor ?? kb?.ev.skor ?? 0} - ${m.depSkor ?? kb?.dep.skor ?? 0}</strong><small>${m.durum === 'canli' ? `<span class="canli-yazi">${esc(m.periyot ?? '')} ${esc(m.sure ?? '')}</span>` : m.durum === 'bitti' ? 'Maç sonu' : saatYazisi(m.tarih)}</small></div>
      <span class="${avKazanan(m, 'dep')}">${takimLink(m.dep)}</span></div>
      <p class="soluk kucuk" style="margin:10px 0 0;text-align:center"><span class="lig-etiket">${esc(k.kisa)}</span> ${bilgi}</p></div>
    ${!kb && m.durum === 'oynanmadi' ? avMacOnu(kod, d, m) : !kutu ? `${kb?.fark ? ME.farkGrafigi(avTakimAdi(d, m.ev), avTakimAdi(d, m.dep), kb.fark) : ''}<p class="bos">${m.durum === 'canli'
      ? 'Bu kupada kutu skor ve gelişmiş istatistikler maç bitince gelir. Skor farkı grafiği maç sırasında birkaç dakikada bir güncellenir.'
      : 'Kutu skor maç başlayınca gelir (birkaç dakika sürebilir).'}</p>` : ME.macGovdesi(kutu, { canli: m.durum === 'canli', sirala: S.ui.kutuSirala, donem: S.ui.kutuDonem, fark: kb.fark, ileriDosya: kb.ileri,
      tempoOrt: d.tempoOrt, tempoAd: 'kupa ortalaması',
      aciklamaEki: kb?.ileriResmi === false ? ' · Gelişmiş istatistiklerde top kaybından, ikinci şanstan ve boyalı alandan sayılar maç akışından hesaplandı (resmi değil); hızlı hücum bu kupanın verisinde yok.' : '',
      takimBasligi: t => `<a href="#/avrupa/${kod}/takim/${t.id}">${esc(t.ad)}</a>`,
      oyuncuAdi: o => `<a href="#/avrupa/${kod}/oyuncu/${o.id}" class="oyuncu-link">${esc(o.ad)}</a>` })}`;
}

// Avrupa maç önü (oynanmamış maç): puan durumundan kıyas, son maçlar, öne çıkan oyuncular; rakibin temsilcilerimize karşı
// maçlarında kime kaç sayı attığı (rakiplerin yalnızca temsilcilerimizle oynadığı maçların verisi var)
function avMacOnu(kod, d, m) {
  const s = id => d.gruplar.flatMap(g => g.satirlar).find(x => x.takim === id);
  const tf = id => av(`${kod}/takim/${id}`);
  const [te, td] = [tf(m.ev), tf(m.dep)];
  if (te === undefined || td === undefined) return '<p class="bos">Yükleniyor…</p>';
  const se = s(m.ev), sd = s(m.dep);
  const ort = (x, o) => (o ? x / o : 0);
  const oran = ([b, n]) => (n ? b / n : 0);
  const KIYAS = [
    ...(se && sd ? [['Sıra', se.sira, sd.sira, x => `${x}.`, false], ['Galibiyet', se.g, sd.g, x => x, true], ['Mağlubiyet', se.m, sd.m, x => x, false],
      ['Averaj', se.averaj, sd.averaj, isaretli, true], ['Attığı sayı', ort(se.atilan, se.o), ort(sd.atilan, sd.o), sayi, true],
      ['Yediği sayı', ort(se.yenilen, se.o), ort(sd.yenilen, sd.o), sayi, false]] : []),
    // Takımların bu kupadaki bütün maçlarının ortalamaları (rakiplerin temsilcilerimiz dışındaki maçları da: veri/avrupa.py)
    ...(te?.o && td?.o ? [['Ribaund', te.ort.rib, td.ort.rib, sayi, true], ['Asist', te.ort.ast, td.ort.ast, sayi, true],
      ['Top çalma', te.ort.tc, td.ort.tc, sayi, true], ['Blok', te.ort.blk, td.ort.blk, sayi, true], ['Top kaybı', te.ort.tk, td.ort.tk, sayi, false],
      ['2 sayılık %', oran(te.atis.iki), oran(td.atis.iki), x => `%${Math.round(x * 100)}`, true],
      ['3 sayılık %', oran(te.atis.uc), oran(td.atis.uc), x => `%${Math.round(x * 100)}`, true],
      ['Serbest atış %', oran(te.atis.sa), oran(td.atis.sa), x => `%${Math.round(x * 100)}`, true],
      ['Verimlilik (VP)', te.ort.vp, td.ort.vp, sayi, true]] : []),
  ];
  const kiyas = KIYAS.map(([ad, a, b, f, buyukIyi]) => {
    const iyiA = a !== b && (buyukIyi ? a > b : a < b), iyiB = a !== b && !iyiA;
    return `<div class="ileri-satir"><b class="${iyiA ? 'iyi' : ''}">${f(a)}</b><span>${ad}</span><b class="${iyiB ? 'iyi' : ''}">${f(b)}</b></div>`;
  }).join('');
  const sonuc = (id, x) => {
    const ev = x.ev === id, biz = ev ? x.evSkor : x.depSkor, onlar = ev ? x.depSkor : x.evSkor;
    return `<tr class="tikla" onclick="location.hash='#/avrupa/${kod}/mac/${x.id}'"><td class="sira kucuk">${kisaTarih(x.tarih)}</td><td>${ev ? '' : '@ '}${esc(avTakimAdi(d, ev ? x.dep : x.ev))}</td>
      <td class="sayi"><span class="${biz > onlar ? 'yesil-yazi' : 'kirmizi-yazi'}">${biz > onlar ? 'G' : 'M'}</span> ${biz}-${onlar}</td></tr>`;
  };
  // Kupadaki sıralar (ilk 20): kupanın bütün oyuncuları (en az 2 maç)
  const havuzHam = av(`${kod}/oyuncular`);
  const havuz = Array.isArray(havuzHam) ? havuzHam.filter(x => x.mac >= 2) : null;
  const takimKarti = (id, t) => {
    const son = (t?.maclar ?? d.maclar).filter(x => x.durum === 'bitti' && (x.ev === id || x.dep === id)).sort((a, b) => b.tarih.localeCompare(a.tarih)).slice(0, 5);
    const yildiz = (t?.kadro ?? []).filter(x => x.mac).sort((a, b) => b.vp - a.vp).slice(0, 5);
    const oyuncu = x => `<div class="f-satir"><div class="ad"><a href="#/avrupa/${kod}/oyuncu/${x.id}" class="oyuncu-link"><strong>${esc(x.ad)}</strong></a>
      <small>${[['sayi', 'sayı'], ['rib', 'ribaund'], ['ast', 'asist'], ['dk', 'dk']].map(([a, ad]) => `${sayi(x[a])} ${ad}${ligSirasi(x[a], a, havuz, 'kupada')}`).join(' · ')}</small>
      ${x.karsi?.length ? `<small>Temsilcilerimize karşı: ${x.karsi.map(([r, p]) => `${p} sayı · ${esc(avTakimAdi(d, r))}`).join(' — ')}</small>` : ''}${gucluYanlari(x, havuz, 'kupada')}</div>
      <div class="f-sayi"><strong>${sayi(x.vp)}</strong><small>VP</small>${ligSirasi(x.vp, 'vp', havuz, 'kupada')}</div></div>`;
    return `<div class="kart"><h3><a href="#/avrupa/${kod}/takim/${id}">${esc(avTakimAdi(d, id))}</a></h3>
      <h3 style="margin-top:4px">Öne çıkan oyuncular</h3>${yildiz.map(oyuncu).join('') || '<p class="bos">Henüz veri yok</p>'}
      <h3 style="margin-top:14px">Bu kupadaki son 5 maçı</h3>
      <div class="tablo-kap"><table><tbody>${son.map(x => sonuc(id, x)).join('') || '<tr><td class="bos">Henüz maç yok</td></tr>'}</tbody></table></div></div>`;
  };
  const aralarinda = d.maclar.filter(x => x.id !== m.id && x.durum === 'bitti' && [x.ev, x.dep].includes(m.ev) && [x.ev, x.dep].includes(m.dep));
  return `${kiyas ? `<div class="kart ileri-kart"><h3>Maç önü</h3><div class="ileri-takimlar"><a href="#/avrupa/${kod}/takim/${m.ev}">${esc(avTakimAdi(d, m.ev))}</a><a href="#/avrupa/${kod}/takim/${m.dep}">${esc(avTakimAdi(d, m.dep))}</a></div>${kiyas}
      <p class="soluk kucuk" style="margin:8px 0 0;text-align:center">Bu kupadaki puan durumu ve maç başı ortalamalar (bütün maçları); vurgulu olan daha iyi.</p></div>` : ''}
    ${aralarinda.length ? `<div class="kart"><h3>Bu sezonki karşılaşmaları</h3><div class="tablo-kap"><table><tbody>${aralarinda.map(x => sonuc(m.ev, x)).join('')}</tbody></table></div></div>` : ''}
    <div class="iki-sutun">${takimKarti(m.ev, te)}${takimKarti(m.dep, td)}</div>`;
}
// Günün Avrupa maçları (bütün kupalar, temsilcilerimizin maçları): bugün maç yoksa sıradaki maç günü
function avGunKarti(idx, sadeceBugun = false) {
  const veriler = idx.kupalar.map(k => [k, av(k.kod)]);
  if (veriler.some(([, d]) => d === undefined)) return '';
  const hepsi = veriler.flatMap(([k, d]) => (d?.maclar ?? []).filter(m => m.tarih).map(m => ({ k, d, m })));
  const gun = iso => iso.slice(0, 10);
  const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  let secili = hepsi.filter(x => gun(x.m.tarih) === bugun);
  let baslik = 'Bugünün maçları';
  if (!secili.length) {
    if (sadeceBugun) return '';
    const sonraki = hepsi.filter(x => gun(x.m.tarih) > bugun).map(x => gun(x.m.tarih)).sort()[0];
    if (!sonraki) return '';
    secili = hepsi.filter(x => gun(x.m.tarih) === sonraki);
    baslik = `Sıradaki maç günü · ${gunBasligi(`${sonraki}T12:00:00`)}`;
  }
  secili.sort((a, b) => a.m.tarih.localeCompare(b.m.tarih));
  if (sadeceBugun) baslik = "Bugün Avrupa'da";
  return `<div class="kart mac-gun"><h3 style="padding:12px 14px 0;margin:0">${esc(baslik)}${sadeceBugun ? ' <a href="#/avrupa" style="float:right;font-weight:600">Avrupa ›</a>' : ''}</h3>
    ${secili.map(({ k, d, m }) => avMacSatiri(k.kod, d, m, k.kisa)).join('')}</div>`;
}

// Haftalık Avrupa görseli (yönetici): bu haftanın (Pazartesi–Pazar, Türkiye saati) programı ve sonuçları
// Hafta seçimi (S.ui.avKaydir): 0 bu hafta, -1 geçen hafta (pazartesi geçen haftanın sonuçları), 1 gelecek hafta
function avHafta() {
  const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const g = new Date(new Date(`${bugun}T12:00:00Z`).getTime() + (S.ui.avKaydir ?? 0) * 7 * 864e5);
  const pzt = new Date(g.getTime() - ((g.getUTCDay() + 6) % 7) * 864e5);
  const pz = new Date(pzt.getTime() + 6 * 864e5);
  const gun = d => d.toISOString().slice(0, 10);
  const ay = d => d.toLocaleDateString('tr-TR', { month: 'long', timeZone: 'UTC' }).toLocaleUpperCase('tr');
  const aralik = ay(pzt) === ay(pz) ? `${pzt.getUTCDate()}–${pz.getUTCDate()} ${ay(pz)}` : `${pzt.getUTCDate()} ${ay(pzt)} – ${pz.getUTCDate()} ${ay(pz)}`;
  return { bas: gun(pzt), son: gun(pz), aralik };
}
function avHaftaMaclari(idx) {
  const { bas, son } = avHafta();
  return idx.kupalar.flatMap(k => {
    const d = S.avrupa[k.kod];
    return (d?.maclar ?? []).filter(m => m.tarih && m.tarih.slice(0, 10) >= bas && m.tarih.slice(0, 10) <= son)
      .flatMap(m => [m.ev, m.dep].filter(t => avTurkMu(d, t)).map(t => ({ k, d, m, biz: t })));
  }).sort((a, b) => a.m.tarih.localeCompare(b.m.tarih));
}
function avGorselKarti(idx) {
  if (!yoneticiMi() || idx.kupalar.some(k => S.avrupa[k.kod] === undefined)) return '';
  const liste = avHaftaMaclari(idx);
  const { aralik } = avHafta();
  const satir = (tur, ad) => `<div class="f-satir"><div class="ad"><strong>${ad}</strong><small>${aralik} · ${liste.length} maç</small></div><span class="satir">
    <button class="secenek" data-is="av-yazi" data-id="${tur}">📝 Yazı</button><button class="secenek" data-is="av-paylas" data-id="${tur}">📤 Paylaş</button><button class="secenek" data-is="av-indir" data-id="${tur}">⬇ İndir</button></span></div>`;
  const y = S.ui.avYazi;
  const yaziKutusu = y ? `<div class="av-yazi"><div class="baslik-satir"><small class="soluk">${y.kopyalandi ? '✓ Panoya kopyalandı · ' : ''}Düzenleyip kopyalayabilirsin</small>
    <span class="satir"><button class="secenek" data-is="av-yazi-kopyala">📋 Kopyala</button><button class="secenek" data-is="av-yazi-kapat">✕</button></span></div>
    <textarea id="av-yazi-metin" rows="${Math.min(24, y.metin.split('\n').length + 1)}">${esc(y.metin)}</textarea></div>` : '';
  const secici = `<div class="secenekler" style="margin-bottom:6px">${[[-1, 'Geçen hafta'], [0, 'Bu hafta'], [1, 'Gelecek hafta']].map(([k, ad]) =>
    `<button class="secenek ${(S.ui.avKaydir ?? 0) === k ? 'aktif' : ''}" data-is="av-hafta" data-id="${k}">${ad}</button>`).join('')}</div>`;
  return `<div class="kart gorsel-kart">${secici}${satir('program', 'Haftanın Avrupa temsilcilerimizin programı')}
    ${liste.some(x => x.m.durum === 'bitti') ? satir('sonuc', 'Haftanın Avrupa temsilcilerimizin sonuçları') : ''}${yaziKutusu}</div>`;
}
// Haftanın Avrupa programı ve sonuçları yazısı (yönetici; sosyal medya için kopyalanır): günlere göre, saat ve kupa adıyla.
// İki temsilcimiz karşılaşırsa maç bir kez yazılır.
// Haftanın maçları, iki temsilcimizin karşılaştığı maç bir kez (yazı ve görsel ortak); sonuçlarda yalnız bitenler
function avHaftaListesi(tur) {
  const gorulen = new Set();
  return avHaftaMaclari(S.avrupa.index).filter(x => !gorulen.has(`${x.k.kod}-${x.m.id}`) && gorulen.add(`${x.k.kod}-${x.m.id}`))
    .filter(x => tur === 'program' || x.m.durum === 'bitti');
}
// Tarih aralığı haftanın günleri değil, ilk ve son maç günü ("17–20 Kasım", ay değişirse "30 Kasım – 3 Aralık"; tek gün "17 Kasım")
function avMacAraligi(maclar) {
  const g = [...new Set(maclar.map(x => x.m.tarih.slice(0, 10)))].sort();
  const gunAy = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  if (!g.length) return avHafta().aralik.replace(/[A-ZÇĞİÖŞÜ]{2,}/g, w => w[0] + w.slice(1).toLocaleLowerCase('tr'));
  if (g.length === 1) return gunAy(g[0]);
  return g[0].slice(0, 7) === g.at(-1).slice(0, 7) ? `${Number(g[0].slice(8))}–${gunAy(g.at(-1))}` : `${gunAy(g[0])} – ${gunAy(g.at(-1))}`;
}
function avHaftaYazisi(tur) {
  const maclar = avHaftaListesi(tur);
  const baslik = tur === 'program' ? '🏀 Avrupa Kupalarındaki Temsilcilerimizin Maç Programı 🗓️' : '🏀 Avrupa Kupalarındaki Temsilcilerimizin Maç Sonuçları 📊';
  const gunler = new Map();
  for (const x of maclar) {
    const g = x.m.tarih.slice(0, 10);
    gunler.set(g, [...(gunler.get(g) ?? []), x]);
  }
  const satir = ({ k, d, m, biz }) => {
    const ev = avTakimAdi(d, m.ev), dep = avTakimAdi(d, m.dep);
    if (tur === 'program') return `⏰ ${m.tarih.endsWith('T00:00:00') ? 'Saat belli değil' : saatYazisi(m.tarih)} | ${ev} – ${dep} (${k.ad})`;
    const kazanan = m.evSkor > m.depSkor ? m.ev : m.dep;
    const isaret = avTurkMu(d, m.ev) && avTurkMu(d, m.dep) ? '🇹🇷' : kazanan === biz ? '✅' : '❌';
    return `${isaret} ${ev} ${m.evSkor}-${m.depSkor} ${dep} (${k.ad})`;
  };
  const govde = [...gunler].map(([g, liste]) => `📅 ${gunBasligi(`${g}T12:00:00`)}\n${liste.map(satir).join('\n')}`).join('\n\n');
  return `${baslik}\n${avMacAraligi(maclar)}\n\n${govde || (tur === 'program' ? 'Bu hafta maç yok.' : 'Bu hafta biten maç yok.')}`;
}
async function avGorselPaylas(tur, indir) {
  const idx = S.avrupa.index;
  const gorsel = await getir('data/bsl/gorsel.json');
  // Logo: temsilcilerimizde BSL'deki logo (yoksa kupanınki), rakiplerde kupa kaynağından indirilen (data/avrupa/logo, veri/avrupa.py)
  const logo = (d, t) => {
    const anah = dosyaAnahtari(avTakimAdi(d, t));
    const bsl = avTurkMu(d, t) && Object.keys(gorsel.logo ?? {}).find(x => dosyaAnahtari(x) === anah);
    return bsl ? `data/bsl/logo/${anah}${uzanti(gorsel.logo[bsl])}` : d.takimlar?.[t]?.logo ? `data/avrupa/${d.takimlar[t].logo}` : null;
  };
  const liste = avHaftaListesi(tur);
  // Ev sahibi solda, deplasman sağda; biz: temsilcimiz hangi tarafta ('ev' | 'dep' | 'ikisi')
  const maclar = liste.map(({ k, d, m }) => ({
    kupa: k.kod, kupaKisa: k.kisa, tarih: m.tarih, durum: m.durum,
    ev: avTakimAdi(d, m.ev), dep: avTakimAdi(d, m.dep), evLogo: logo(d, m.ev), depLogo: logo(d, m.dep), evSkor: m.evSkor, depSkor: m.depSkor,
    biz: avTurkMu(d, m.ev) && avTurkMu(d, m.dep) ? 'ikisi' : avTurkMu(d, m.ev) ? 'ev' : 'dep',
  }));
  const blob = await AG.haftaGorseli({ maclar, tur, aralik: avMacAraligi(liste) });
  const dosya = new File([blob], `pota-alti-avrupa-${avHafta().bas}-${tur === 'sonuc' ? 'sonuclar' : 'program'}.png`, { type: 'image/png' });
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  dosyaIndir(dosya);
}
function gorunumAvrupa(kod, tur, id) {
  const idx = av('index');
  if (!idx) return idx === null ? '<p class="bos">Avrupa verisi henüz yok.</p>' : '<p class="bos">Yükleniyor…</p>';
  const k = idx.kupalar.find(x => x.kod === kod) ?? idx.kupalar[0];
  const cipler = `<div class="secenekler">${idx.kupalar.map(x => `<a class="secenek ${x.kod === k.kod ? 'aktif' : ''}" href="#/avrupa/${x.kod}">${esc(x.ad)}</a>`).join('')}</div>`;
  const icerik = tur === 'takim' ? avTakim(k.kod, k, id) : tur === 'oyuncu' ? avOyuncu(k.kod, k, id) : tur === 'mac' ? avMac(k.kod, k, id) : avKupa(k.kod, k);
  return `${tur ? '' : `<div class="sayfa-baslik" style="margin-bottom:10px"><h1>Avrupa'daki temsilcilerimiz</h1>
      <p class="soluk" style="margin:0 0 10px">2026-27 sezonu${idx.guncelleme ? ` · ${tarihSaat(idx.guncelleme)} itibarıyla` : ''}</p></div>${avGunKarti(idx)}${cipler}`}${icerik}${tur ? '' : avGorselKarti(idx)}`;
}

// ---------- TB2L (kullanıcı 2026-12-30): fikstür, puan durumu, liderler; data/tb2l.json, tb2l-lider.json (yalnız Liderler açılınca iner), veri/tb2l.py ----------
const tb2lVeri = () => { yukle(S.tb2l, 'v', 'data/tb2l.json'); return S.tb2l.v; };
// Açılan hafta: maçları bitmemiş ilk hafta; ondan önce bir hafta bittiyse ve sıradaki maça 2 günden çok varsa biten hafta
function tb2lHafta(d, haftalar) {
  const mac = h => d.maclar.filter(m => m.hafta === h);
  const simdi = Date.now(), gun = 864e5;
  // Ertelenmiş maç haftayı açık tutmasın: son 3 günde ya da ileride maçı olan ilk hafta
  const i = haftalar.findIndex(h => mac(h).some(m => m.durum !== 'bitti' && new Date(m.tarih).getTime() > simdi - 3 * gun));
  if (i < 0) return haftalar.at(-1);
  const ilk = Math.min(...mac(haftalar[i]).map(m => new Date(m.tarih).getTime()));
  return i > 0 && ilk - simdi > 2 * gun ? haftalar[i - 1] : haftalar[i];
}
function tb2lMacSatiri(m) {
  const kay = t => (m.durum === 'bitti' && !kazananSinifi(m, t) ? 'kaybeden' : '');
  const ad = t => `<span class="ad">${esc(kisaAd(baslik(m[t])))}</span>`;
  const saat = m.tarih.endsWith('T00:00:00') ? '–' : saatYazisi(m.tarih);
  if (MOBIL.matches) {
    const satir = t => `<span class="m2-t ${kazananSinifi(m, t)} ${kay(t)}">${ad(t)}${m.durum === 'oynanmadi' ? '' : `<b class="sk">${m[`${t}Skor`] ?? 0}</b>`}</span>`;
    const durum = m.durum === 'oynanmadi' ? `<b>${saat}</b>` : m.durum === 'canli' ? `<span class="canli-yazi">${m.canliDurum ? canliYazisi(m) : 'Canlı'}</span>` : '<small>MS</small>';
    return `<div class="mac m2"><span class="m2-takimlar">${satir('ev')}${satir('dep')}</span><span class="m2-d">${durum}</span></div>`;
  }
  const orta = m.durum === 'oynanmadi' ? `<strong>${saat}</strong>`
    : `<strong>${m.evSkor ?? 0} - ${m.depSkor ?? 0}</strong><small>${m.durum === 'canli' ? `<span class="canli-yazi">${m.canliDurum ? canliYazisi(m) : 'Canlı'}</span>` : 'MS'}</small>`;
  return `<div class="mac sb"><span class="sb-t ${kazananSinifi(m, 'ev')} ${kay('ev')}">${ad('ev')}</span><span class="skor">${orta}</span>
    <span class="sb-t dep ${kazananSinifi(m, 'dep')} ${kay('dep')}">${ad('dep')}</span></div>`;
}
function tb2lTablo(g) {
  return `<div class="kart"><h3>${esc(g.ad)}</h3><div class="tablo-kap"><table class="puan-tablosu">
    <thead><tr><th>#</th><th>Takım</th><th class="sayi">O</th><th class="sayi">G</th><th class="sayi">M</th><th class="sayi">G%</th><th class="sayi dar-gizle">A</th><th class="sayi dar-gizle">Y</th><th class="sayi">Av.</th><th>Son 5</th></tr></thead>
    <tbody>${g.satirlar.map(s => `<tr><td class="sira"><span class="madalya">${s.sira}</span></td><td class="takim-ad">${esc(MOBIL.matches ? kisaAd(baslik(s.ad)) : baslik(s.ad))}</td>
      <td class="sayi">${s.o}</td><td class="sayi"><b>${s.g}</b></td><td class="sayi">${s.m}</td><td class="sayi">${yuzdeYazisi(s)}</td>
      <td class="sayi dar-gizle">${s.atilan}</td><td class="sayi dar-gizle">${s.yenilen}</td><td class="sayi">${isaretli(s.averaj)}</td>
      <td><span class="form">${s.son5.map(x => `<i class="${x}">${x}</i>`).join('')}</span></td></tr>`).join('')}</tbody></table></div></div>`;
}
function tb2lLiderler() {
  yukle(S.tb2l, 'lider', 'data/tb2l-lider.json');
  const l = S.tb2l.lider;
  if (!l) return `<p class="bos">${l === null ? 'Lider verisi okunamadı.' : 'Yükleniyor…'}</p>`;
  return `<p class="soluk kucuk">Maç başı ortalamalar. Şart: takımının maçlarının en az %40'ında oynamış olmak.${l.mac < l.biten ? ` ${l.biten} maçın ${l.mac}'i sayıldı.` : ''}</p>
    <div class="izgara esit">${l.kategoriler.map(k => `<div class="kart" style="margin:0"><h3>${esc(k.ad)}</h3><ol class="lider-listesi">${k.liste.map((o, i) => `<li><span class="no">${i + 1}</span>
      <span class="ad"><strong>${esc(o.ad)}</strong><small>${esc(kisaAd(baslik(o.takim)))} · ${o.n} maç</small></span><b class="deger">${o.deger.toFixed(1)}</b></li>`).join('')}</ol></div>`).join('')}</div>`;
}
function gorunumTb2l(sec) {
  const d = tb2lVeri();
  if (!d) return `<p class="bos">${d === null ? 'TB2L verisi henüz yok.' : 'Yükleniyor…'}</p>`;
  const tablo = sec === 'tablo', lider = sec === 'lider' && d.lider;
  const ust = `<div class="secenekler">${[['', 'Fikstür', !tablo && !lider], ['/tablo', 'Puan durumu', tablo], ...(d.lider ? [['/lider', 'Liderler', lider]] : [])].map(([y, ad, a]) => `<a class="secenek ${a ? 'aktif' : ''}" href="#/tb2l${y}">${ad}</a>`).join('')}</div>`;
  const alt = `<p class="soluk kucuk">${tarihSaat(d.guncelleme)} itibarıyla.</p>`;
  if (tablo) return `${ust}${d.gruplar.map(tb2lTablo).join('')}${alt}`;
  if (lider) return `${ust}${tb2lLiderler()}${alt}`;
  const haftalar = [...new Set(d.maclar.map(m => m.hafta))].sort((x, y) => x - y);
  const n = haftalar.includes(Number(sec)) ? Number(sec) : tb2lHafta(d, haftalar), i = haftalar.indexOf(n);
  const maclar = d.maclar.filter(m => m.hafta === n), gunler = new Map();
  for (const m of [...maclar].sort((x, y) => x.tarih.localeCompare(y.tarih))) gunler.set(m.tarih.slice(0, 10), [...(gunler.get(m.tarih.slice(0, 10)) ?? []), m]);
  const ok = (h, isaret) => (h === undefined ? `<span>${isaret}</span>` : `<a href="#/tb2l/${h}" aria-label="${h}. hafta">${isaret}</a>`);
  return `${ust}<div class="hafta-secici">${ok(haftalar[i - 1], '‹')}<div class="baslik"><strong>TB2L ${n}. Hafta</strong><small>${haftaDurumu(maclar)}</small></div>${ok(haftalar[i + 1], '›')}</div>
    ${[...gunler.values()].map(g => `<section class="kart mac-gun"><h3>${gunBasligi(g[0].tarih)}</h3>${g.map(tb2lMacSatiri).join('')}</section>`).join('')}${alt}`;
}

// ---------- Sezon rekorları (data/<lig>/rekorlar.json, veri/uret.py) ----------
// Seri kartları (kullanıcı 2026-12-14: mağlubiyet, evde ve deplasmanda galibiyet serisi eklendi)
const SERI_REKOR = new Set(['seri', 'mseri', 'evseri', 'depseri']);
const rekorDegeri = (id, v) => (id === 'donus' ? `${v} geriden` : id === 'fark' ? `+${v}` : id === 'mseri' ? `${v} M` : SERI_REKOR.has(id) ? `${v} G` : id === 'seyirci' ? binlik(v) : id === 'iseri' ? `${v}-0` : v);
// Oyuncu tek maç rekoru: +/- işaretli, süre "38:12" (veride yazı olarak)
const oyuncuRekorDegeri = (id, v) => (['pm', 'etki'].includes(id) ? isaretli(v) : id === 'fg' ? `%${v}` : ['genc', 'yasli'].includes(id) ? `${v} yaş` : id === 'cseri' ? `${v} maç` : v);
// Oyuncu rekor kartında değerin altındaki küçük satır
const oyuncuRekorAlt = (id, x) => (ATIS_REKOR.includes(id) && x.deneme != null ? `${x.isabet ?? x.deger}/${x.deneme}`
  : id === 'etki' ? `+/- ${isaretli(x.pm)} · maç ${isaretli(x.fark)}` : id === 'sra' ? x.sra.join('-')
  : ['genc', 'yasli'].includes(id) ? `${x.ay} ay · ${x.sayi} sayı` : '');
const ATIS_REKOR = ['iki', 'uc', 'sa', 'fg', 'ucd'];
// Rekorlar gruplara bölündü (kullanıcı 2026-12-23, Liderler'deki gibi). FIBA'dan gelen rekorlar yalnız giriş yapan üyelere
// (önceden Takımlar/Maçlar'daki "Gelişmiş"); oyuncuların FIBA rekorları: boyalı alan, basket faul, smaç, hızlı hücum, faul
// yaptırma, hücum faulü aldırma, clutch ve 4. çeyrek sayısı
const REKOR_GRUP = {
  oyuncu: [['one', 'Öne çıkanlar', ['sayi', 'rib', 'ast', 'vp', 'sra', 'etki']],
    ['hucum', 'Hücum', ['sayi', 'iki', 'uc', 'sa', 'ucd', 'fg', 'yedek', 'ba', 'and1', 'smac', 'hh', 'fy']],
    ['ribpas', 'Ribaund ve pas', ['rib', 'hr', 'sr', 'ast', 'tk']],
    ['savunma', 'Savunma', ['tc', 'blk', 'faul', 'ch']],
    ['kritik', 'Kritik anlar', ['cs', 'c4']],
    ['diger', 'Diğer', ['pm', 'dk', 'dd', 'cseri', 'genc', 'yasli']]],
  takim: [['one', 'Öne çıkanlar', ['skor', 'fark', 'seri', 'yenilen']],
    ['hucum', 'Hücum', ['skor', 'ucluk', 'iki', 'sa', 'ba', 'hh', 'is', 'tks', 'benc']],
    ['ribpas', 'Ribaund ve pas', ['rib', 'hr', 'sr', 'ast', 'tk', 'tkaz']],
    ['savunma', 'Savunma', ['yenilen', 'tc', 'blk', 'faul']],
    ['kritik', 'Kritik anlar', ['donus', 'c4', 'iseri']],
    ['seri', 'Seriler', ['seri', 'mseri', 'evseri', 'depseri']],
    ['diger', 'Diğer', ['vp', 'dusuk', 'seyirci', 'tf']]],
  mac: [['skor', 'Skor', ['skor', 'azskor', 'fark', 'kaybeden', 'kazanan']],
    ['atis', 'Atış', ['ucluk', 'azucluk', 'ucd', 'sa']],
    ['kritik', 'Kritik anlar', ['degisim', 'esitlik', 'donus', 'c4']],
    ['diger', 'Diğer', ['tk', 'tkaz', 'faul', 'seyirci']]],
};
// Oyuncu FIBA istatistiklerinden (oyuncu-ileri-mac.json) gelen rekorlar: notta eksik maç sayısı
const FIBA_REKOR = { oyuncu: new Set(['ba', 'and1', 'smac', 'hh', 'fy', 'ch', 'cs', 'c4']), takim: new Set(['c4', 'tf']), mac: new Set(['c4']) };
const UYE_REKOR = {
  oyuncu: new Set(['ba', 'and1', 'smac', 'hh', 'fy', 'ch', 'cs', 'c4']),
  takim: new Set(['ba', 'hh', 'is', 'tks', 'benc', 'iseri', 'donus', 'c4', 'tf']),
  mac: new Set(['esitlik', 'donus', 'c4']),
};
const macRekorDegeri = (id, v) => (id === 'seyirci' ? binlik(v) : id === 'yakin' && v === 0 ? 'berabere' : id === 'fark' || id === 'yakin' ? `${v} fark` : id === 'uzatma' ? `${v} uz.` : v);
// Yerli rekorlar (rekorlaryerli.json, devşirmeler çıkarılmış): kategori listesi; null: yükleniyor / yok
function yerliRekorlar(d, grup, id) {
  const liste = grup === 'dd' ? d?.dd : d?.oyuncu.find(k => k.id === id)?.liste;
  return liste?.filter(x => !devsirmeMi(x.oyuncu, x.ad)).slice(0, 50) ?? null;
}
const YERLI_GRUP = new Set(['oyuncu', 'dd']); // Genel | Yerli düğmesi olan rekor kartları
function rekorKarti(lig) {
  const d0 = ligVerisi(lig, 'rekorlar');
  yukle(S.rehber, lig, rehberAdresi(lig));
  if (d0 && !S.rehber[lig]) return '<p class="bos">Yükleniyor…</p>';
  // Bireysel rekorlara ligde lisansı olmayan oyuncu girmez (kullanıcı 2026-12-23)
  const lisans = S.rehber[lig] ? lisansBulucu(S.rehber[lig]) : () => true;
  const suz = liste => liste?.filter(x => x.oyuncu == null || lisans(x.oyuncu));
  const d = d0 && { ...d0, oyuncu: d0.oyuncu.map(k => ({ ...k, liste: suz(k.liste) })), dd: suz(d0.dd) };
  yukle(S.oyuncuIleri, lig, `data/${lig}/oyuncu-ileri.json`, { bosDeger: {} });
  ligVerisi(lig, 'tablo');
  if (!d) return '<p class="bos">Yükleniyor…</p>';
  // Oyuncular | Takımlar (Liderler'deki gibi; kullanıcı 2026-11-27)
  const tur = S.ui.rekorTur === 'takim' ? 'takim' : S.ui.rekorTur === 'mac' && d.mac ? 'mac' : 'oyuncu';
  // Arama (kullanıcı 2026-12-03): Liderler'deki gibi, virgülle kıyas; aranan her kartta ilk 50 içindeki sıralarıyla görünür
  const girisli = girisliMi();
  const aranan = girisli ? (tur === 'takim' ? S.ui.rekorTakimAra : tur === 'mac' ? S.ui.rekorMacAra : S.ui.rekorAra) ?? '' : '';
  const araniyor = aranan.split(',').some(a => a.trim().length >= 2);
  const bul = kiyasArama(aranan);
  const eslesme = x => bul(tur === 'mac' ? [x.ev, x.dep].flatMap(t => [takimAdi(lig, t), takimKisa(lig, t)])
    : [...(tur === 'oyuncu' ? [x.ad] : []), takimAdi(lig, x.takim), takimKisa(lig, x.takim)]);
  const elli0 = araniyor ? ligVerisi(lig, 'rekorlar50') : null;
  const elli = elli0 && { ...elli0, oyuncu: elli0.oyuncu.map(k => ({ ...k, liste: suz(k.liste) })), dd: suz(elli0.dd) };
  // Hafta seçimi (kullanıcı 2026-12-14): o haftanın maçlarından ilk 10'a girenler gerçek sıralarıyla; girmeyen kart gizlenir
  const haftalar = [...new Set([...d.oyuncu, ...d.takim, ...(d.mac ?? [])].flatMap(k => k.liste.map(x => x.hafta)).filter(Boolean))].sort((a, b) => b - a);
  const rkHafta = girisli && haftalar.includes(Number(S.ui.rekorHafta)) ? Number(S.ui.rekorHafta) : null;
  // Kartın satırları: görünen ilk 5/10, aramada altına ilk 50'de bulunanlar
  const satirlar = (liste50, liste, kac, satir, yerli = null) => {
    if (yerli === 'bekle') return '<p class="bos">Yükleniyor…</p>';
    if (rkHafta) {
      const bu = (yerli ?? liste).slice(0, 10).map((x, i) => [x, i]).filter(([x]) => x.hafta === rkHafta);
      return bu.length ? `<ol class="lider-listesi">${bu.map(([x, i]) => satir(x, i)).join('')}</ol>` : null;
    }
    const tum = yerli ?? liste50 ?? liste;
    const ekler = araniyor ? tum.map((x, i) => [x, i]).filter(([x, i]) => i >= kac && eslesme(x)) : [];
    return `<ol class="lider-listesi">${tum.slice(0, kac).map((x, i) => satir(x, i)).join('')}${ekler.length ? `<li class="tl-ayrac">…</li>${ekler.map(([x, i]) => satir(x, i)).join('')}` : ''}${tum.length ? '' : '<li class="bos">Henüz yok</li>'}</ol>`;
  };
  // Genel | Yerli (kullanıcı 2026-12-03): her oyuncu kartında ayrı, Liderler'deki gibi
  const yerliMi = id => !!S.ui.rekorYerli?.[`${lig}|${id}`];
  const yerliVeri = tur === 'oyuncu' && Object.entries(S.ui.rekorYerli ?? {}).some(([k, v]) => v && k.startsWith(`${lig}|`)) ? ligVerisi(lig, 'rekorlaryerli') : null;
  const yerliDugme = id => `<span class="ld-dugmeler">${[[0, 'Genel'], [1, 'Yerli']].map(([v, ad]) => `<button class="ld-sec${!!v === yerliMi(id) ? ' aktif' : ''}" data-is="rk-yerli" data-id="${lig}|${id}|${v}">${ad}</button>`).join('')}</span>`;
  // Yerli seçiliyse kartın listesi; seçili değilse null
  const yerliListe = (grup, id) => (!yerliMi(id) ? null : yerliVeri === undefined ? 'bekle' : suz(yerliRekorlar(yerliVeri, grup, id)) ?? []);
  const bas = (x, i) => `<li class="${araniyor ? KIYAS_SINIF[eslesme(x)] : ''}"><span class="no">${i + 1}</span>`;
  const macBilgi = x => `${x.hafta}. hafta · ${x.evde ? '' : '@ '}${esc(takimKisa(lig, x.rakip))}`;
  const oyuncuListesi = k => satirlar(elli?.oyuncu.find(y => y.id === k.id)?.liste, k.liste, kartKac(`${lig}|rk|oyuncu|${k.id}`), (x, i) => `${bas(x, i)}
    <span class="ad"><a href="#/oyuncu/${lig}/${x.oyuncu}" class="oyuncu-link"><b>${esc(x.ad)}</b></a>
      <small><a href="#/takim/${lig}/${x.takim}">${esc(takimKisa(lig, x.takim))}</a> · ${x.mac ? `<a href="#/mac/${lig}/${x.mac}">${macBilgi(x)}</a>` : x.suruyor ? 'seri sürüyor' : 'sezon içinde'}</small></span>
    <span class="deger">${oyuncuRekorDegeri(k.id, x.deger)}${oyuncuRekorAlt(k.id, x) ? `<small class="mb-deger">${oyuncuRekorAlt(k.id, x)}</small>` : ''}</span></li>`, yerliListe('oyuncu', k.id));
  const takimListesi = k => satirlar(elli?.takim.find(y => y.id === k.id)?.liste, k.liste, kartKac(`${lig}|rk|takim|${k.id}`), (x, i) => `${bas(x, i)}
    <span class="ad"><a href="#/takim/${lig}/${x.takim}"><b>${esc(takimKisa(lig, x.takim))}</b></a>
      <small>${SERI_REKOR.has(k.id) ? (x.suruyor ? 'seri sürüyor' : 'sezon içinde') : `<a href="#/mac/${lig}/${x.mac}">${x.hafta}. hafta · ${esc(takimKisa(lig, x.rakip))} · ${x.skor}-${x.rakipSkor}${x.deneme != null ? ` · ${x.deneme} deneme` : ''}</a>`}</small></span>
    <span class="deger">${rekorDegeri(k.id, x.deger)}</span></li>`);
  // Uzatmasız (kullanıcı 2026-12-11): uzatmalı maçlar skor kartlarında 40. dakika skoruyla, istatistik kartlarında hiç yok
  const uzsiz = !!S.ui.rekorUzatmasiz && !!d.macUz;
  const macGrup = uzsiz ? 'macuz' : 'mac';
  const macListesi = k => satirlar(elli?.[uzsiz ? 'macUz' : 'mac']?.find(y => y.id === k.id)?.liste, k.liste, kartKac(`${lig}|rk|${macGrup}|${k.id}`), (x, i) => {
    const kazanan = x.evSkor > x.depSkor ? x.ev : x.dep;
    const ek = (k.id === 'donus' ? ` · ${esc(takimKisa(lig, kazanan))} ${x.deger} sayı geriden` : x.isabet != null ? ` · ${x.isabet}/${x.deger}` : x.deneme != null ? ` · ${x.deger}/${x.deneme}` : '')
      + (x.son ? ` · uzatmada ${x.son[0]}-${x.son[1]}` : '');
    // Takım adları uzun: adlar iki satıra kadar sarar, skor alt satırda hep görünür (kullanıcı 2026-12-14)
    return `${bas(x, i)}<span class="ad mac-rekor"><a href="#/mac/${lig}/${x.mac}"><b>${esc(takimKisa(lig, x.ev))} – ${esc(takimKisa(lig, x.dep))}</b></a>
      <small><b class="mr-skor">${x.evSkor}-${x.depSkor}</b> · ${x.hafta}. hafta${ek}</small></span><span class="deger">${macRekorDegeri(k.id, x.deger)}</span></li>`;
  });
  const dd = rkHafta ? null : satirlar(elli?.dd, d.dd, kartKac(`${lig}|rk|dd|dd`), (x, i) => `${bas(x, i)}
    <span class="ad"><a href="#/oyuncu/${lig}/${x.oyuncu}" class="oyuncu-link"><b>${esc(x.ad)}</b></a><small><a href="#/takim/${lig}/${x.takim}">${esc(takimKisa(lig, x.takim))}</a>${x.td ? ` · ${x.td} triple-double` : ''}</small></span>
    <span class="deger">${x.dd}</span></li>`, yerliListe('dd', 'dd'));
  // Yöneticiye her kategori için ayrı görsel (ilk 10, takım logolu)
  const dugme = (grup, id) => (!yoneticiMi() ? '' : `<button class="secenek kart-indir" data-is="rk-indir" data-id="${lig}|${grup}|${id}|${YERLI_GRUP.has(grup) && yerliMi(id) ? 1 : 0}" title="Görseli indir">⬇</button>`);
  const kart = (ad, grup, id, ic) => ic == null ? '' : `<div class="kart" style="margin:0"><div class="baslik-satir"><h3>${esc(ad)}${YERLI_GRUP.has(grup) && yerliMi(id) ? ' <small class="soluk">· Yerli</small>' : ''}</h3><span class="kart-dugmeler">${YERLI_GRUP.has(grup) ? yerliDugme(id) : ''}<span class="sag">${dugme(grup, id)}${rkHafta ? '' : kartAcDugme(`${lig}|rk|${grup}|${id}`)}</span></span></div>${kartNotu(REKOR_NOT[grup === 'dd' ? 'oyuncu' : grup === 'macuz' ? 'mac' : grup]?.[id], FIBA_REKOR[grup === 'macuz' ? 'mac' : grup]?.has(id) ? lig : null)}${ic}</div>`;
  const gruplar = REKOR_GRUP[tur];
  const rkGrup = gruplar.find(([k]) => k === S.ui.rekorGrup?.[tur]) ?? gruplar[0];
  const gruptaMi = (id, sira = rkGrup[2]) => sira.includes(id) && (girisli || !UYE_REKOR[tur].has(id));
  // Kartlar grubun sırasıyla; üyelere özel olanlar girişsiz gizli, yerine giriş düğmesi
  const grupKartlari = (kategoriler, ciz) => rkGrup[2].filter(id => gruptaMi(id)).map(id => (id === 'dd' && tur === 'oyuncu' ? ciz({ id: 'dd' }) : kategoriler.find(k => k.id === id) ? ciz(kategoriler.find(k => k.id === id)) : '')).join('');
  const gizli = !girisli && rkGrup[2].some(id => UYE_REKOR[tur].has(id));
  const secim = `<div class="ld-tur"><span class="ld-dugmeler">${[['oyuncu', 'Oyuncular'], ['takim', 'Takımlar'], ...(d.mac ? [['mac', 'Maçlar']] : [])].map(([k, ad]) => `<button class="ld-sec${tur === k ? ' aktif' : ''}" data-is="rk-tur" data-id="${k}">${ad}</button>`).join('')}</span></div>`;
  const haftaSec = girisli && haftalar.length ? `<div class="rk-hafta"><select data-ui="rekorHafta" aria-label="Hafta" class="${rkHafta ? 'secili' : ''}">
      <option value="">Bütün sezon</option>${haftalar.map(h => `<option value="${h}" ${h === rkHafta ? 'selected' : ''}>${h}. hafta</option>`).join('')}</select></div>` : '';
  // Hafta seçiliyken hiç kart kalmayan ızgara yerine kısa not
  const izgara = ic => (ic.trim() ? `<div class="izgara esit">${ic}</div>` : `<p class="bos">${rkHafta}. haftadan bu bölümde ilk 10'a giren yok.</p>`);
  return `${secim}${grupSecimi('rk-grup', rkGrup[0], gruplar)}${haftaSec}<p class="soluk kucuk ld-aciklama">${rkHafta ? `${rkHafta}. haftanın maçlarından ilk 10'a girenler, sezon sıralarıyla.` : 'Bu sezonun biten maçlarından. Maça dokununca kutu skor açılır.'}</p>
    ${tur === 'oyuncu' ? `<div class="baslik-satir tl-ust" style="margin-bottom:8px"><h2 class="bolum-baslik">Tek maçta en çok</h2>${girisli ? `<input type="search" id="rk-ara" data-ui="rekorAra" placeholder="Oyuncu ya da takım ara" value="${esc(aranan)}" class="tl-ara">` : girisDugmesi(gizli ? 'Arama ve bütün rekorlar' : 'Arama')}</div>
    ${izgara(grupKartlari(d.oyuncu, k => (k.id === 'dd' ? kart(yerliMi('dd') ? 'Double-double' : `Double-double · sezonda ${d.ddToplam}`, 'dd', 'dd', dd) : kart(k.ad, 'oyuncu', k.id, oyuncuListesi(k)))))}`
    : tur === 'mac' ? `<div class="baslik-satir tl-ust" style="margin-bottom:8px"><h2 class="bolum-baslik">Maç rekorları <small class="soluk">· iki takımın toplamı</small></h2>${d.macUz ? `<span class="ld-dugmeler">${[[0, 'Uzatma dahil'], [1, 'Uzatmasız']].map(([v, ad]) => `<button class="ld-sec${!!v === uzsiz ? ' aktif' : ''}" data-is="rk-uzatma" data-id="${v}">${ad}</button>`).join('')}</span>` : ''}${girisli ? `
    <input type="search" id="rk-mac-ara" data-ui="rekorMacAra" placeholder="Takım ara, ikinci takım" value="${esc(aranan)}" class="tl-ara">` : girisDugmesi(gizli ? 'Arama ve bütün rekorlar' : 'Arama')}</div>
    ${izgara(grupKartlari(d[uzsiz ? 'macUz' : 'mac'], k => kart(k.ad, macGrup, k.id, macListesi(k))))}`
    : `<div class="baslik-satir tl-ust" style="margin-bottom:8px"><h2 class="bolum-baslik">Takım rekorları</h2>${girisli ? `
    <input type="search" id="rk-takim-ara" data-ui="rekorTakimAra" placeholder="Takım ara, ikinci takım" value="${esc(aranan)}" class="tl-ara">` : girisDugmesi(gizli ? 'Arama ve bütün rekorlar' : 'Arama')}</div>
    ${izgara(grupKartlari(d.takim, k => kart(k.ad, 'takim', k.id, takimListesi(k))))}`}`;
}

async function rekorGorselPaylas(anahtar, indir) {
  const [lig, grup, id, yerliSecim] = anahtar.split('|');
  const d = S.rekorlar[lig];
  const yerli = yerliSecim === '1' ? yerliRekorlar(S.rekorlaryerli[lig] ?? await getir(`data/${lig}/rekorlaryerli.json`), grup, id) : null;
  const on = yerli ? 'YERLİ · ' : '';
  const [gorsel, rehberHam] = await Promise.all([getir(`data/${lig}/gorsel.json`), S.rehber[lig] ?? getir(rehberAdresi(lig)).catch(() => null)]);
  const turk = turkBulucu(rehberHam);
  const logolar = new Map(Object.entries(gorsel.logo ?? {}).map(([ad, url]) => [takimAnahtari(ad), `data/${lig}/logo/${dosyaAnahtari(ad)}${uzanti(url)}`]));
  const T = t => takimAdi(lig, t);
  let baslik, satirlar;
  if (grup === 'oyuncu') {
    const k = d.oyuncu.find(x => x.id === id);
    // Kullanıcı 2026-12-14 eklenenler: "TEK MAÇTA EN ÇOK" kalıbına uymayanlar
    baslik = `${on}${['etki', 'sra'].includes(id) ? 'TEK MAÇTA ' : ['cseri', 'genc', 'yasli'].includes(id) ? '' : 'TEK MAÇTA EN ÇOK '}${k.ad.toLocaleUpperCase('tr')}`;
    satirlar = (yerli?.slice(0, 10) ?? k.liste).map(x => ({ ad: x.ad, id: x.oyuncu, yerli: turk(x.oyuncu), alt: id === 'cseri' ? `${T(x.takim)} · ${x.suruyor ? 'seri sürüyor' : 'sezon içinde'}` : `${T(x.takim)} · ${x.hafta}. hafta · ${x.evde ? '' : '@ '}${T(x.rakip)}${x.deneme != null ? ` · ${x.isabet ?? x.deger}/${x.deneme}` : ''}`,
      deger: oyuncuRekorDegeri(id, x.deger), logo: logolar.get(x.takim) }));
  } else if (grup === 'dd') {
    baslik = `${on}EN ÇOK DOUBLE-DOUBLE`;
    satirlar = (yerli ?? d.dd).slice(0, 10).map(x => ({ ad: x.ad, id: x.oyuncu, yerli: turk(x.oyuncu), alt: `${T(x.takim)}${x.td ? ` · ${x.td} triple-double` : ''}`, deger: x.dd, logo: logolar.get(x.takim) }));
  } else if (grup === 'mac' || grup === 'macuz') {
    const k = d[grup === 'macuz' ? 'macUz' : 'mac'].find(x => x.id === id);
    baslik = `MAÇ REKORU · ${k.ad.toLocaleUpperCase('tr')}${grup === 'macuz' ? ' · UZATMASIZ' : ''}`;
    satirlar = k.liste.map(x => {
      const kazanan = x.evSkor > x.depSkor ? x.ev : x.dep;
      return { ad: `${T(x.ev)} ${x.evSkor}-${x.depSkor} ${T(x.dep)}`, yerli: true, logo: logolar.get(kazanan),
        alt: `${x.hafta}. hafta${id === 'donus' ? ` · ${T(kazanan)} ${x.deger} sayı geriden` : x.deneme != null ? ` · ${x.deger}/${x.deneme}` : ''}${x.son ? ` · uzatmada ${x.son[0]}-${x.son[1]}` : ''}`,
        deger: macRekorDegeri(id, x.deger) };
    });
  } else {
    const k = d.takim.find(x => x.id === id);
    baslik = k.ad.toLocaleUpperCase('tr');
    satirlar = k.liste.map(x => ({ ad: T(x.takim), yerli: true, logo: logolar.get(x.takim),
      alt: SERI_REKOR.has(id) ? (x.suruyor ? 'Seri sürüyor' : 'Sezon içinde') : `${x.hafta}. hafta · ${T(x.rakip)} · ${x.skor}-${x.rakipSkor}${x.deneme != null ? ` · ${x.deneme} deneme` : ''}`,
      deger: rekorDegeri(id, x.deger) }));
  }
  const blob = await RG.rekorGorseli({ lig, baslik, satirlar });
  const dosya = new File([blob], `pota-alti-${lig}-rekor-${grup}-${id}${yerli ? '-yerli' : ''}.png`, { type: 'image/png' });
  if (!indir && navigator.canShare?.({ files: [dosya] })) {
    try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  dosyaIndir(dosya);
}

// Öne çıkan oyuncunun en güçlü olduğu 1–2 istatistik (blok, top çalma, üçlük...). havuz verilirse (TBL/BSL: ligin oyuncuları)
// ligdeki sırasıyla ("1,9 blok (ligde 2.)"), verilmezse (Avrupa) eşiklere göre
const GUCLU = [
  ['tc', 'top çalma', o => o.tc, v => sayi(v), 1.2],
  ['blk', 'blok', o => o.blk, v => sayi(v), 0.7],
  ['ucm', 'üçlük', o => (o.mac ? o.uc[0] / o.mac : 0), v => sayi(v), 1.8],
  ['ucy', 'üçlük isabeti', o => (o.mac && o.uc[1] >= 2 * o.mac ? o.uc[0] / o.uc[1] : 0), v => `%${Math.round(v * 100)}`, 0.4],
  ['say', 'serbest atış', o => (o.mac && o.sa[1] >= 2 * o.mac ? o.sa[0] / o.sa[1] : 0), v => `%${Math.round(v * 100)}`, 0.85],
  ['hr', 'hücum ribaundu', o => o.hr ?? o.or ?? 0, v => sayi(v), 1.8],
];
// Sıralarda ilk 20 (kullanıcı 2026-11-17); yer: "ligde" (TBL/BSL) ya da "kupada" (Avrupa)
const SIRA_SINIRI = 20;
function gucluYanlari(o, havuz, yer = 'ligde') {
  const adaylar = GUCLU.map(([, ad, f, bicim, esik]) => {
    const v = f(o);
    if (!(v > 0)) return null;
    if (havuz) {
      const sira = havuz.filter(x => f(x) > v).length + 1;
      return sira <= SIRA_SINIRI ? { puan: sira, yazi: `${bicim(v)} ${ad} (${yer} ${sira}.)` } : null;
    }
    return v >= esik ? { puan: -v / esik, yazi: `${bicim(v)} ${ad}` } : null;
  }).filter(Boolean).sort((a, b) => a.puan - b.puan).slice(0, 2);
  return adaylar.length ? `<small class="guclu">${adaylar.map(x => esc(x.yazi)).join(' · ')}</small>` : '';
}

// Ligdeki sıra (ilk 20'deyse): sayı, ribaund, asist, dakika ve VP'nin yanına "(ligde 3.)" (kullanıcı 2026-11-17: bütün kıyaslarda)
function ligSirasi(v, alan, havuz, yer = 'ligde') {
  if (!havuz || !(v > 0)) return '';
  const sira = havuz.filter(x => (x[alan] ?? 0) > v).length + 1;
  return sira <= SIRA_SINIRI ? ` <span class="lig-sira">(${yer} ${sira}.)</span>` : '';
}

// ---------- Maç önü (oynanmamış maç) ----------
// İki takımın sezon kıyası (iyi olan vurgulu), son 5 maç, bu sezonki karşılaşmaları ve öne çıkan oyuncular. Yayın hazırlığı için.
function macOnu(lig, m) {
  const t = ligVerisi(lig, 'takimlar');
  const tablo = canliTablo(lig, ligVerisi(lig, 'tablo'));
  if (!t || !tablo) return '<p class="bos">Yükleniyor…</p>';
  const evId = takimAnahtari(m.ev), depId = takimAnahtari(m.dep);
  const te = t.takimlar.find(x => x.id === evId), td = t.takimlar.find(x => x.id === depId);
  const se = tablo.find(x => x.id === evId), sd = tablo.find(x => x.id === depId);
  if (!te || !td || !se || !sd) return '<p class="bos">Maç henüz oynanmadı.</p>';
  const oran = ([b, d]) => (d ? b / d : 0);
  // [ad, ev değeri, dep değeri, gösterim, büyük olan mı iyi]
  const KIYAS = [
    ['Sıra', se.sira, sd.sira, x => `${x}.`, false],
    ...(lig === 'tbl' ? [['Galibiyet yüzdesi', galibiyetYuzdesi(se), galibiyetYuzdesi(sd), x => `%${Math.round(x * 100)}`, true]] : []),
    ['Galibiyet', se.g, sd.g, x => x, true], ['Averaj', se.averaj, sd.averaj, isaretli, true],
    ['Attığı sayı', te.ort.sayi, td.ort.sayi, sayi, true], ['Yediği sayı', se.o ? se.yenilen / se.o : 0, sd.o ? sd.yenilen / sd.o : 0, sayi, false],
    ['Ribaund', te.ort.rib, td.ort.rib, sayi, true], ['Asist', te.ort.ast, td.ort.ast, sayi, true], ['Top çalma', te.ort.tc, td.ort.tc, sayi, true],
    ['Blok', te.ort.blk, td.ort.blk, sayi, true], ['Top kaybı', te.ort.tk, td.ort.tk, sayi, false],
    ['2 sayılık %', oran(te.atis.iki), oran(td.atis.iki), x => `%${Math.round(x * 100)}`, true],
    ['3 sayılık %', oran(te.atis.uc), oran(td.atis.uc), x => `%${Math.round(x * 100)}`, true],
    ['Serbest atış %', oran(te.atis.sa), oran(td.atis.sa), x => `%${Math.round(x * 100)}`, true],
    ['Verimlilik (VP)', te.ort.vp, td.ort.vp, sayi, true],
  ];
  const kiyas = KIYAS.map(([ad, a, b, f, buyukIyi]) => {
    const iyiA = a !== b && (buyukIyi ? a > b : a < b), iyiB = a !== b && !iyiA;
    return `<div class="ileri-satir"><b class="${iyiA ? 'iyi' : ''}">${f(a)}</b><span>${ad}</span><b class="${iyiB ? 'iyi' : ''}">${f(b)}</b></div>`;
  }).join('');
  const sonMaclar = id => t.maclar.filter(x => x.durum === 'bitti' && (x.ev === id || x.dep === id)).sort((a, b) => b.tarih.localeCompare(a.tarih)).slice(0, 5);
  const macSatir = (id, x) => {
    const ev = x.ev === id, biz = Number(ev ? x.evSkor : x.depSkor), onlar = Number(ev ? x.depSkor : x.evSkor);
    return `<tr class="tikla" onclick="location.hash='#/mac/${lig}/${x.id}'"><td class="sira">${x.hafta}.</td><td>${ev ? '' : '@ '}${esc(takimAdi(lig, ev ? x.dep : x.ev))}</td>
      <td class="sayi"><span class="${biz > onlar ? 'yesil-yazi' : 'kirmizi-yazi'}">${biz > onlar ? 'G' : 'M'}</span> ${biz}-${onlar}</td></tr>`;
  };
  const havuz = (ligVerisi(lig, 'oyuncular') ?? []).filter(x => x.mac >= 3);
  const yildizlar = tk => [...tk.kadro].filter(x => x.mac >= Math.min(2, tk.o)).sort((a, b) => b.vp - a.vp).slice(0, 5)
    .map(x => `<div class="f-satir"><div class="ad"><a href="#/oyuncu/${lig}/${x.id}" class="oyuncu-link"><strong>${esc(x.ad)}</strong></a>
      <small>${[['sayi', 'sayı'], ['rib', 'ribaund'], ['ast', 'asist'], ['dk', 'dk']].map(([a, ad]) => `${sayi(x[a])} ${ad}${ligSirasi(x[a], a, havuz)}`).join(' · ')}</small>${gucluYanlari(x, havuz)}</div>
      <div class="f-sayi"><strong>${sayi(x.vp)}</strong><small>VP</small>${ligSirasi(x.vp, 'vp', havuz)}</div></div>`).join('');
  const takimKarti = (id, tk, st) => `<div class="kart"><h3><a href="#/takim/${lig}/${id}">${esc(baslik(tk.ad))}</a></h3>
    <h3 style="margin-top:4px">Öne çıkan oyuncular</h3>${yildizlar(tk) || '<p class="bos">—</p>'}
    <h3 style="margin-top:14px">Son 5 maç <span class="form" style="margin-left:6px">${st.son5.map(x => `<i class="${x}">${x}</i>`).join('')}</span></h3>
    <div class="tablo-kap"><table><tbody>${sonMaclar(id).map(x => macSatir(id, x)).join('') || '<tr><td class="bos">Henüz maç yok</td></tr>'}</tbody></table></div></div>`;
  const aralarinda = t.maclar.filter(x => x.id !== m.id && ((x.ev === evId && x.dep === depId) || (x.ev === depId && x.dep === evId)) && x.durum === 'bitti');
  return `<div class="kart ileri-kart"><h3>Maç önü</h3>
      <div class="ileri-takimlar"><a href="#/takim/${lig}/${evId}">${esc(baslik(te.ad))}</a><a href="#/takim/${lig}/${depId}">${esc(baslik(td.ad))}</a></div>${kiyas}
      <p class="soluk kucuk" style="margin:8px 0 0;text-align:center">Sezon maç başı ortalamaları; vurgulu olan o istatistikte daha iyi.</p></div>
    ${aralarinda.length ? `<div class="kart"><h3>Bu sezonki karşılaşmaları</h3><div class="tablo-kap"><table><tbody>${aralarinda.map(x => macSatir(evId, x)).join('')}</tbody></table></div></div>` : ''}
    <div class="iki-sutun">${takimKarti(evId, te, se)}${takimKarti(depId, td, sd)}</div>`;
}

// ---------- Maç tahmini (yönetici, #/tahmin/<lig>[/<maçId>]; model ve sayfa tahmin.js'te) ----------
function gorunumTahmin(a, b) {
  if (!yoneticiMi()) return '<p class="bos">Bu sayfa yöneticiye özel.</p>';
  const lig = LIGLER[a] ? a : 'bsl';
  const takimlar = ligVerisi(lig, 'takimlar');
  const tablo = ligVerisi(lig, 'tablo');
  ileriIstatistigi(lig, 0);
  yukle(S.rehber, lig, rehberAdresi(lig));
  yukle(S.sutBolge, lig, `data/${lig}/sut-bolge.json`, { bosDeger: {} });
  yukle(S.mevki, lig, `data/${lig}/mevki.json`, { bosDeger: {} });
  yukle(S.seyirci, lig, `data/${lig}/seyirci.json`, { bosDeger: { maclar: {} } });
  yukle(S.tahminKayit, lig, `data/${lig}/tahmin-kayit.json`, { bosDeger: {} }); // maç öncesi kayıt (veri/tahmin_kayit.mjs); beklenmez
  const avrupa = lig === 'bsl' ? ['el', 'ec', 'bcl', 'fec'].map(av) : [];
  if (!takimlar || !tablo || S.ileriIst[lig] === undefined || S.rehber[lig] === undefined || S.sutBolge[lig] === undefined || S.mevki[lig] === undefined || S.seyirci[lig] === undefined) return '<p class="bos">Yükleniyor…</p>';
  // Kadro: oyuncu rehberinde lisansı düşen (aktif: false) ya da başka takıma geçen oyuncu beklenen kadroda yok
  const rh = S.rehber[lig], rehber = new Map((Array.isArray(rh) ? rh : Object.entries(rh ?? {}).map(([id, v]) => ({ id, ...v }))).map(r => [String(r.id), r]));
  const resmiAd = id => takimlar.takimlar.find(t => t.id === id)?.ad;
  return TM.gorunum(lig, b ? Number(b) : null, {
    takimlar, ileri: S.ileriIst[lig] ?? {}, bolge: S.sutBolge[lig] ?? {}, mevki: S.mevki[lig] ?? {}, seyirci: S.seyirci[lig]?.maclar ?? {}, kayit: S.tahminKayit[lig] ?? {}, avrupa: avrupa.filter(Boolean), ciz, ligler: LIGLER,
    ad: id => takimAdi(lig, id), kisa: id => takimKisa(lig, id),
    kadroda: (oid, t) => { const r = rehber.get(String(oid)), ad = resmiAd(t); return !r || (r.aktif !== false && (!r.takim || !ad || r.takim === ad)); },
    gelenler: t => { const ad = resmiAd(t); return ad ? [...rehber.values()].filter(r => r.aktif !== false && r.takim === ad).map(r => String(r.id)) : []; },
  });
}

// ---------- Sistem durumu (yönetici, #/durum) ----------
// Her veri kaynağının son çalışması tek sayfada: yeşil normal, sarı gecikmiş, kırmızı sorun, gri şu an beklenmiyor. Kaynaklar
// herkese açık adresler (site dosyaları, GitHub'ın açık API'si, yedek dalı); sayfa açıkken dakikada bir yenilenir.
const DEPO_API = 'https://api.github.com/repos/potaalti/potaalti.github.io';
const ESKI_API = 'https://api.github.com/repos/potaalti/tbl_fantezi_lig';
async function durumGetir(ad, url) {
  try {
    const dis = url.startsWith('https://api.github.com') || url.startsWith('https://raw.githubusercontent');
    const r = await fetch(dis ? url : `${url}?t=${Date.now()}`, { cache: 'no-store' });
    S.durum[ad] = r.ok ? await r.json() : { hata: r.status };
  } catch (e) { S.durum[ad] = { hata: e.message }; }
}
function durumYukle(zorla = false) {
  if (!zorla && S.durum.zaman && Date.now() - S.durum.zaman < 55000) return;
  S.durum.zaman = Date.now();
  Promise.all([
    durumGetir('meta', 'data/meta.json'),
    durumGetir('telefon', 'data/telefon.json'),
    durumGetir('canli', `${KAYNAK}/hafta/index.json`),
    durumGetir('avrupa', 'data/avrupa/index.json'),
    durumGetir('seyirciTbl', 'data/tbl/seyirci.json'),
    durumGetir('seyirciBsl', 'data/bsl/seyirci.json'),
    durumGetir('yedek', 'https://raw.githubusercontent.com/potaalti/potaalti.github.io/yedek/tbl/son.json'),
    durumGetir('isler', `${DEPO_API}/actions/runs?per_page=60`),
    durumGetir('eskiIsler', `${ESKI_API}/actions/runs?per_page=10`),
    durumGetir('avKayit', `${DEPO_API}/commits?path=site/data/avrupa/index.json&per_page=40`),
  ]).then(() => ciz());
}
const dkOnce = iso => (iso ? Math.round((Date.now() - Date.parse(iso)) / 60000) : null);
function sureYazisi(dk) {
  if (dk === null || Number.isNaN(dk)) return 'bilinmiyor';
  if (dk < 1) return 'az önce';
  if (dk < 60) return `${dk} dk önce`;
  if (dk < 48 * 60) return `${Math.floor(dk / 60)} sa ${dk % 60} dk önce`;
  return `${Math.floor(dk / 1440)} gün önce`;
}
// Yönetici: önümüzdeki 30 günde doğum günü olan BSL ve TBL oyuncuları, en yakından uzağa. Bugünün tarihine göre
// tarayıcıda hesaplanır, her gün kendiliğinden yenilenir (doğum tarihleri: data/<lig>/oyuncular.json, veri/uret.py)
const DOGUM_GUN = 30;
function gorunumDogum() {
  if (!yoneticiMi()) return '<p class="bos">Bu sayfa yöneticiye özel.</p>';
  const listeler = ['bsl', 'tbl'].map(lig => { ligVerisi(lig, 'tablo'); return [lig, ligVerisi(lig, 'oyuncular')]; });
  if (listeler.some(([, l]) => !l)) return '<p class="bos">Yükleniyor…</p>';
  const bugun = new Date();
  bugun.setHours(0, 0, 0, 0);
  const satirlar = [];
  for (const [lig, liste] of listeler) {
    for (const o of liste) {
      const [y, a, g] = String(o.dogum ?? '').split('-').map(Number);
      if (!y || !a || !g) continue;
      let gun = new Date(bugun.getFullYear(), a - 1, g);
      if (gun < bugun) gun = new Date(bugun.getFullYear() + 1, a - 1, g);
      const kalan = Math.round((gun - bugun) / 864e5);
      if (kalan <= DOGUM_GUN) satirlar.push({ lig, o, kalan, gun, yas: gun.getFullYear() - y });
    }
  }
  satirlar.sort((x, z) => x.kalan - z.kalan || x.o.ad.localeCompare(z.o.ad, 'tr'));
  const kalanYazisi = k => (k === 0 ? '<b class="dg-bugun">Bugün 🎂</b>' : k === 1 ? '<b>Yarın</b>' : `<b>${k}</b> gün`);
  return `<div class="kart"><h2>Doğum günleri 🎂</h2>
    <p class="soluk kucuk" style="margin-top:0">Önümüzdeki ${DOGUM_GUN} gün · BSL ve TBL · ${satirlar.length} oyuncu</p>
    ${satirlar.length ? `<div class="tablo-kap"><table class="dogum-tablo"><tbody>${satirlar.map(({ lig, o, kalan, gun, yas }) => `<tr class="tikla${kalan === 0 ? ' dg-bugun-satir' : ''}" onclick="location.hash='#/oyuncu/${lig}/${o.id}'">
      <td class="sayi dg-kalan">${kalanYazisi(kalan)}</td>
      <td><a href="#/oyuncu/${lig}/${o.id}"><b>${esc(o.ad)}</b></a><div class="soluk kucuk">${LIGLER[lig].kisa} · ${esc(takimAdi(lig, o.takim))}</div></td>
      <td class="sayi kucuk">${gun.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'short' })}<div class="soluk">${yas} yaşına</div></td></tr>`).join('')}</tbody></table></div>`
      : `<p class="bos">Önümüzdeki ${DOGUM_GUN} günde doğum günü yok.</p>`}</div>`;
}

function gorunumDurum() {
  if (!yoneticiMi()) return '<p class="bos">Bu sayfa yöneticiye özel.</p>';
  durumYukle();
  const d = S.durum;
  if (!d.meta) return '<p class="bos">Yükleniyor…</p>';
  const satir = (renk, ad, ayrinti, aciklama = '') => `<div class="f-satir"><span class="durum-isik ${renk}"></span>
    <div class="ad"><strong>${esc(ad)}</strong><small>${aciklama}</small></div><div class="f-sayi"><small>${ayrinti}</small></div></div>`;
  const yas = (iso, sari, kirmizi) => { const dk = dkOnce(iso); return dk === null ? 'kirmizi' : dk >= kirmizi ? 'kirmizi' : dk >= sari ? 'sari' : 'yesil'; };
  const trSaat = (new Date().getUTCHours() + 3) % 24;
  const meta = d.meta?.guncelleme;
  const satirlar = [satir(yas(meta, 90, 180), 'Telefon · istatistikler', sureYazisi(dkOnce(meta)), 'Puan tablosu, liderler, takım ve oyuncu istatistikleri (saat başı)')];
  // Telefonun TBL/BSL canlı skor döngüsü: yalnızca maç saatinde değerlendirilir
  const tr = t => Date.parse(`${t}+03:00`);
  const suren = (d.canli?.macSaatleri ?? []).filter(m => !m.bitti && !m.tarih.endsWith('T00:00:00') && Date.now() >= tr(m.tarih) && Date.now() <= tr(m.tarih) + 150 * 60e3);
  const canliIso = d.canli?.guncelleme;
  satirlar.push(satir(suren.length ? yas(canliIso, 10, 20) : 'gri', 'Telefon · TBL/BSL canlı skor', sureYazisi(dkOnce(canliIso)),
    suren.length ? `${suren.length} maç sürüyor: 3 dakikada bir güncellenmeli` : 'Şu an maç yok (maç saatinde 3 dakikada bir)'));
  // Telefonun eski TBL görevi (site/data/telefon.json, telefon saat başı yazar): son kayıtları; 2026-11-28 telefon günlerce TBL
  // verisi gönderemedi ve uzaktan görülemedi
  const tf = d.telefon;
  if (tf?.zaman) {
    satirlar.push(satir(tf.tblKayitYasi == null ? 'kirmizi' : yas(tf.zaman, 90, 180), 'Telefon · TBL görevi',
      `${tf.tblDongu ? 'maç döngüsü çalışıyor' : 'döngü yok'} · ${sureYazisi(dkOnce(tf.zaman))}`,
      `Son TBL gönderisi: ${esc(tf.tblSonCommit || '-')}<br><code style="white-space:pre-wrap;font-size:.72rem">${esc((tf.tblKayit ?? []).slice(-8).join(' ⏎ '))}</code>`));
  }
  // GitHub işleri
  const isler = d.isler?.workflow_runs ?? [];
  const isSatiri = (ad, aciklama, sari, kirmizi) => {
    const x = isler.find(i => i.name === ad);
    if (!x) return satir('gri', `GitHub · ${ad}`, d.isler?.hata ? 'okunamadı' : 'son 60 çalışmada yok', aciklama);
    const basarisiz = x.status === 'completed' && !['success', 'skipped'].includes(x.conclusion);
    const renk = basarisiz ? 'kirmizi' : yas(x.updated_at, sari, kirmizi);
    const hal = x.status === 'completed' ? (basarisiz ? 'hata' : 'tamam') : 'çalışıyor';
    return satir(renk, `GitHub · ${ad}`, `<a href="${x.html_url}" target="_blank" rel="noopener">${hal}</a> · ${sureYazisi(dkOnce(x.updated_at))}`, aciklama);
  };
  satirlar.push(isSatiri('Siteyi yayınla', 'Her veri gönderiminden sonra siteyi yayınlar', 180, 600));
  satirlar.push(isSatiri('Avrupa verileri', 'Avrupa: 18:00–02:00 arası 3 dakikada bir, diğer saatlerde saatte bir', 75, 150));
  satirlar.push(isSatiri('Robot yönetici', 'TBL Fantezi talep süreleri ve kuralar (15 dakikada bir)', 40, 90));
  satirlar.push(isSatiri('Fantezi yedeği', 'TBL Fantezi verilerinin şifreli yedeği (saat başı)', 90, 180));
  satirlar.push(isSatiri('Maç öncesi tahmin kaydı', 'Günün maçlarının tahminini kaydeder (her gece 02:10)', 1560, 3000));
  // Avrupa: kim gönderiyor (GitHub, telefon, bilgisayar). Veri değişmediyse gönderi olmaz: eski olması tek başına sorun değil
  const kayitlar = Array.isArray(d.avKayit) ? d.avKayit : [];
  for (const [ad, adi] of [['github-actions', 'GitHub'], ['pota-alti-telefon', 'telefon'], ['pota-alti-pc', 'bilgisayar']]) {
    const c = kayitlar.find(k => (k.commit?.author?.name ?? '').includes(ad));
    satirlar.push(satir(c ? 'yesil' : 'gri', `Avrupa · ${adi} gönderisi`, c ? sureYazisi(dkOnce(c.commit.author.date)) : 'son 40 kayıtta yok',
      'Veri değişmediyse gönderi yapılmaz'));
  }
  const avIso = d.avrupa?.guncelleme;
  satirlar.push(satir([18, 19, 20, 21, 22, 23, 0, 1].includes(trSaat) ? yas(avIso, 180, 720) : 'gri', 'Avrupa verisi', sureYazisi(dkOnce(avIso)),
    'Son değişiklik (veri değişmeyince ilerlemez)'));
  // Fantezi yedeği
  const y = d.yedek;
  satirlar.push(satir(y?.zaman ? yas(y.zaman, 24 * 60, 48 * 60) : 'kirmizi', 'TBL Fantezi son yedek', y?.zaman ? sureYazisi(dkOnce(y.zaman)) : 'yedek yok',
    y?.sayilar ? Object.entries(y.sayilar).map(([k, v]) => `${k} ${v}`).join(' · ') : 'Yedek henüz alınmadı'));
  // Eski TBL sitesi (canlı skorların yayınlandığı yer)
  const eski = d.eskiIsler?.workflow_runs?.[0];
  if (eski) {
    const basarisiz = eski.status === 'completed' && eski.conclusion !== 'success';
    satirlar.push(satir(basarisiz ? 'kirmizi' : 'yesil', 'GitHub · eski TBL sitesi yayını',
      `<a href="${eski.html_url}" target="_blank" rel="noopener">${basarisiz ? 'hata' : eski.status === 'completed' ? 'tamam' : 'çalışıyor'}</a> · ${sureYazisi(dkOnce(eski.updated_at))}`,
      'Canlı skorların yayınlandığı site'));
  }
  for (const [k, ad] of [['seyirciTbl', 'TBL'], ['seyirciBsl', 'BSL']]) {
    satirlar.push(satir('gri', `Seyirci · ${ad}`, sureYazisi(dkOnce(d[k]?.guncelleme)), 'Cumartesi–Salı günde 2 kez'));
  }
  const sorun = satirlar.filter(x => x.includes('durum-isik kirmizi')).length;
  return `<div class="sayfa-baslik"><h1>Sistem durumu</h1><p class="soluk" style="margin:0 0 10px">${sorun ? `<b class="kirmizi-yazi">${sorun} sorun var</b>` : 'Her şey yolunda görünüyor'} · dakikada bir yenilenir</p></div>
    <div class="kart">${satirlar.join('')}</div>
    <p class="soluk kucuk">Yeşil: normal · sarı: gecikmiş · kırmızı: sorun · gri: şu an beklenmiyor ya da bilgi amaçlı. Bağlantılar GitHub'daki çalışmayı açar.</p>`;
}

// ---------- Ziyaret istatistikleri (yönetici, #/istatistik) ----------
// Veri: data/istatistik.json (veri/istatistik.mjs, GoatCounter'dan yarım saatte bir; sayaç site/sayac.js). Sade görünüm: dönem seçici,
// özet sayılar, tek renk çubuk grafik (dokununca / üstüne gelince değer yazar), cihaz · sistem · kaynak · bölüm dağılımları.
const IST_DONEMLER = [['bugun', 'Bugün'], ['hafta', '7 gün'], ['ay', '30 gün']];
const IST_LIG = { bsl: 'BSL', tbl: 'TBL', el: 'EuroLeague', ec: 'EuroCup', bcl: 'BCL', fec: 'FIBA Europe Cup' };
const IST_BOLUM = { '': 'Ana sayfa', maclar: 'Maçlar', mac: 'Maç sayfaları', takim: 'Takımlar', oyuncu: 'Oyuncular', avrupa: 'Avrupa', tb2l: 'TB2L', yayin: 'Yayın', izle: 'Maç yayınları', fantezi: 'Fantezi', durum: 'Durum' };
function istBolumAdi(yol) {
  const [kok, h = ''] = yol.split('#');
  if (/\/tbl\/$/.test(kok)) return 'TBL Fantezi';
  if (/\/bsl\/$/.test(kok)) return 'BSL Fantezi';
  if (kok.startsWith('/tbl_fantezi_lig')) return 'Eski TBL Fantezi sitesi';
  const [s = '', l] = h.replace(/^\//, '').split('/');
  const lig = IST_LIG[l];
  if (s === 'lig') return lig ?? 'Lig';
  if (s === 'avrupa') return lig ? `Avrupa · ${lig}` : 'Avrupa';
  const ad = IST_BOLUM[s] ?? s;
  return lig ? `${lig} · ${ad.toLocaleLowerCase('tr-TR')}` : ad;
}
// Giriş yeri: hangi sayfadan açıldı ('/', '/tbl/', '/bsl/', eski TBL sitesi)
// (GoatCounter sondaki / işaretini atar: '/tbl/' -> '/tbl')
const istGirisAdi = yol => (yol.startsWith('/tbl_fantezi_lig') ? 'Eski TBL Fantezi sitesi' : /^\/tbl(\/|$)/.test(yol) ? 'TBL Fantezi'
  : /^\/bsl(\/|$)/.test(yol) ? 'BSL Fantezi' : 'Pota Altı uygulaması');
function istCihazAdi(x) {
  const t = `${x.id} ${x.ad}`.toLowerCase();
  // GoatCounter ekran genişliği grupları: Phones / Tablets and large phones / Computer monitors (…larger than HD)
  return /tablet|large ?phone/.test(t) ? 'Tablet / büyük telefon' : /phone/.test(t) ? 'Telefon' : /monitor|computer|desktop|laptop/.test(t) ? 'Bilgisayar' : 'Bilinmiyor';
}
const IST_ULKE = { Turkey: 'Türkiye', 'Türkiye': 'Türkiye', Germany: 'Almanya', Netherlands: 'Hollanda', 'United States': 'ABD', 'United Kingdom': 'Birleşik Krallık',
  France: 'Fransa', Belgium: 'Belçika', Austria: 'Avusturya', Cyprus: 'Kıbrıs', Azerbaijan: 'Azerbaycan', Greece: 'Yunanistan', Spain: 'İspanya', Italy: 'İtalya' };
const IST_KAYNAK = [[/youtube|youtu\.be/, 'YouTube'], [/instagram/, 'Instagram'], [/whatsapp|wa\.me/, 'WhatsApp'], [/facebook|fb\.com/, 'Facebook'],
  [/(^|\.)(x|twitter)\.com|^t\.co$/, 'X (Twitter)'], [/google/, 'Google'], [/telegram|t\.me/, 'Telegram'], [/tiktok/, 'TikTok'], [/bing/, 'Bing']];
// Kaynak adı: boşsa doğrudan (adres, ana ekran simgesi, mesajlaşma uygulaması); bilinen siteler adıyla, diğerleri www'siz alan adıyla
const istKaynakAdi = ad => (!ad || /^\(?(no data|unknown|direct)/i.test(ad) ? 'Doğrudan'
  : IST_KAYNAK.find(([d]) => d.test(ad.toLowerCase()))?.[1] ?? ad.replace(/^www\./, ''));
// Aynı ada düşenleri toplar (ör. bütün TBL Fantezi sayfaları), büyükten küçüğe
function istTopla(liste, adFn) {
  const m = new Map();
  for (const x of liste ?? []) { const ad = adFn(x); m.set(ad, (m.get(ad) ?? 0) + x.n); }
  return [...m].map(([ad, n]) => ({ ad, n })).sort((a, b) => b.n - a.n);
}
function istDagilim(baslik, liste, { yuzdeli = true, kac = 6 } = {}) {
  if (!liste.length) return `<div class="kart ist-kart"><h3>${baslik}</h3><p class="soluk kucuk" style="margin:0">Bu dönemde veri yok.</p></div>`;
  const top = liste.reduce((t, x) => t + x.n, 0);
  const goster = liste.length > kac ? [...liste.slice(0, kac - 1), { ad: 'Diğer', n: liste.slice(kac - 1).reduce((t, x) => t + x.n, 0) }] : liste;
  const max = Math.max(...goster.map(x => x.n));
  return `<div class="kart ist-kart"><h3>${baslik}</h3>${goster.map(x => `<div class="ist-satir"><span class="ad">${esc(x.ad)}</span>
    <span class="ist-bar"><i style="width:${Math.max(2, (x.n / (yuzdeli ? top : max)) * 100)}%"></i></span>
    <span class="deger">${binlik(x.n)}${yuzdeli ? `<small>%${Math.round((x.n / top) * 100)}</small>` : ''}</span></div>`).join('')}</div>`;
}
function istCubukGoster(el) {
  document.querySelectorAll('.ist-cubuk.secili').forEach(x => x.classList.remove('secili'));
  el.classList.add('secili');
  const b = document.getElementById('ist-bilgi');
  if (b) b.innerHTML = el.dataset.bilgi;
}
function gorunumIstatistik() {
  if (!yoneticiMi()) return '<p class="bos">Bu sayfa yöneticiye özel.</p>';
  yukle(S.istatistik, 'veri', 'data/istatistik.json', { bosDeger: null });
  const v = S.istatistik.veri;
  if (v === undefined) return '<p class="bos">Yükleniyor…</p>';
  const hataNotu = v?.hata ? `<p class="ist-hata">GoatCounter'dan okunamadı (${esc(sureYazisi(dkOnce(v.hataZamani)))}): ${esc(v.hata)}</p>` : '';
  if (!v || !v.donemler) return `<div class="kart"><h2>Ziyaret istatistikleri</h2>${hataNotu}<p class="soluk">Henüz veri yok. Ziyaret sayacı (GoatCounter) kurulunca ilk sayılar yarım saat içinde burada görünür.</p></div>`;
  const donem = S.ui.istDonem, d = v.donemler?.[donem] ?? {};
  // Çubuklar yalnızca sayfa açılınca, dönem ya da ölçü değişince büyüyerek gelir (dakikalık yenilemede yeniden oynamaz)
  const girisVar = !!v.giris?.gunler;
  const olcuSecili = girisVar && S.ui.istOlcu !== 'kisi' ? 'giris' : 'kisi';
  const anim = S.ui.istAnim !== `${donem}-${olcuSecili}`;
  S.ui.istAnim = `${donem}-${olcuSecili}`;
  const gunAnahtari = t => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
  const bugun = gunAnahtari(Date.now()), dun = gunAnahtari(Date.now() - 864e5);
  const saatSimdi = (new Date().getUTCHours() + 3) % 24;
  const iki = n => String(n).padStart(2, '0');
  const gunYazi = g => new Date(`${g}T12:00:00Z`).toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
  const n = donem === 'hafta' ? 7 : 30;
  // Bir ölçünün (kişi ya da giriş) dönemdeki değeri, önceki döneme göre değişimi ve çubukları
  function olcu(gunlerVeri, saatlikVeri, birim) {
    const gunZ = new Map((gunlerVeri ?? []).map(g => [g.gun, g.z]));
    const gunler = Array.from({ length: 60 }, (_, i) => { const g = gunAnahtari(Date.now() - (59 - i) * 864e5); return { gun: g, z: gunZ.get(g) ?? 0 }; });
    const topla = l => l.reduce((t, g) => t + g.z, 0);
    const saatlik = g => Array.from({ length: 24 }, (_, i) => saatlikVeri?.[g]?.[i] ?? 0);
    let deger, kiyasBu, onceki, kiyasYazi, cubuklar;
    if (donem === 'bugun') {
      deger = gunZ.get(bugun) ?? 0;
      // Kıyas saatlik toplamlarla (bugün şu saate kadar / dün aynı saate kadar)
      kiyasBu = saatlik(bugun).slice(0, saatSimdi + 1).reduce((t, x) => t + x, 0);
      onceki = saatlik(dun).slice(0, saatSimdi + 1).reduce((t, x) => t + x, 0);
      kiyasYazi = 'dünün aynı saatine göre';
      cubuklar = saatlik(bugun).map((z, i) => ({ z, bos: i > saatSimdi, etiket: i % 6 === 0 ? `${iki(i)}:00` : '', saat: `${iki(i)}:00`,
        bilgi: `<b>${iki(i)}:00–${iki((i + 1) % 24)}:00</b> · ${binlik(z)} ${birim}` }));
    } else {
      const son = gunler.slice(-n);
      deger = kiyasBu = topla(son);
      onceki = topla(gunler.slice(-2 * n, -n));
      kiyasYazi = `önceki ${n} güne göre`;
      cubuklar = son.map((g, i) => ({ z: g.z, etiket: n === 7 ? new Date(`${g.gun}T12:00:00Z`).toLocaleDateString('tr-TR', { weekday: 'short' })
        : (i % 5 === 4 || i === n - 1 ? String(Number(g.gun.slice(8))) : ''), bilgi: `<b>${gunYazi(g.gun)}</b> · ${binlik(g.z)} ${birim}` }));
    }
    const degisim = onceki ? Math.round(((kiyasBu - onceki) / onceki) * 100) : null;
    const kiyas = degisim === null ? '' : `<span class="${degisim >= 0 ? 'artis' : 'azalis'}">${degisim >= 0 ? '▲' : '▼'} %${Math.abs(degisim)}</span> ${kiyasYazi}`;
    return { deger, kiyas, cubuklar, enYogun: cubuklar.reduce((a, c) => (c.z > a.z ? c : a), cubuklar[0]) };
  }
  const kisi = olcu(v.gunler, v.saatlik, 'kişi');
  const giris = girisVar ? olcu(v.giris.gunler, v.giris.saatlik, 'giriş') : null;
  const g = olcuSecili === 'giris' ? giris : kisi;
  const max = Math.max(1, ...g.cubuklar.map(c => c.z));
  const cihaz = istTopla(d.cihaz, istCihazAdi);
  const cihazTop = cihaz.reduce((t, x) => t + x.n, 0);
  const mobil = cihazTop ? Math.round((cihaz.filter(x => x.ad === 'Telefon' || x.ad.startsWith('Tablet')).reduce((t, x) => t + x.n, 0) / cihazTop) * 100) : null;
  const kutucuk = (deger, ad, alt = '') => `<div class="ist-kutu"><b>${deger}</b><span>${ad}</span>${alt ? `<small>${alt}</small>` : ''}</div>`;
  const ucuncu = donem === 'bugun'
    ? kutucuk(g.enYogun?.z ? g.enYogun.saat : '–', 'En yoğun saat', g.enYogun?.z ? `${binlik(g.enYogun.z)} ${olcuSecili === 'giris' ? 'giriş' : 'kişi'}` : '')
    : kutucuk(binlik(Math.round(g.deger / n)), olcuSecili === 'giris' ? 'Günlük ortalama giriş' : 'Günlük ortalama kişi');
  const olcuSecici = girisVar ? `<span class="satir ist-olcu">${[['giris', 'Giriş'], ['kisi', 'Kişi']].map(([k, ad]) => `<button class="secenek ${k === olcuSecili ? 'aktif' : ''}" data-is="ist-olcu" data-id="${k}">${ad}</button>`).join('')}</span>` : '';
  const yer = girisVar ? (v.giris.yer?.[donem] ?? []) : d.giris;
  return `<div class="ist${anim ? ' ist-anim' : ''}"><div class="kart"><div class="baslik-satir"><h2>Ziyaret istatistikleri</h2><small class="soluk">${v.guncelleme ? `Güncelleme: ${sureYazisi(dkOnce(v.guncelleme))}` : ''}</small></div>
      ${hataNotu}${v.girisHata ? `<p class="ist-hata">Giriş sayacı okunamadı (ikinci GoatCounter sitesi kurulu olmalı ve anahtar ona da erişebilmeli): ${esc(v.girisHata)}</p>` : ''}
      <div class="satir ist-donem">${IST_DONEMLER.map(([k, ad]) => `<button class="secenek ${k === donem ? 'aktif' : ''}" data-is="ist-donem" data-id="${k}">${ad}</button>`).join('')}</div>
      <div class="ist-kutular">${kutucuk(binlik(kisi.deger), 'Kişi', kisi.kiyas)}${kutucuk(giris ? binlik(giris.deger) : '–', 'Giriş', giris ? giris.kiyas : 'giriş sayacı kurulunca')}${ucuncu}${kutucuk(mobil === null ? '–' : `%${mobil}`, 'Mobilden', 'telefon ve tablet')}</div>
      <div class="ist-grafik-ust"><p id="ist-bilgi" class="ist-bilgi">${g.enYogun?.z ? `En yoğun: ${g.enYogun.bilgi}` : 'Bu dönemde ziyaret yok.'}</p>${olcuSecici}</div>
      <div class="ist-grafik">${g.cubuklar.map(c => `<button class="ist-cubuk${c.bos ? ' bos' : ''}" data-is="ist-cubuk" data-bilgi="${esc(c.bilgi)}" aria-label="${esc(c.bilgi.replace(/<[^>]+>/g, ''))}"><i style="height:${c.z ? Math.max(3, (c.z / max) * 100) : 0}%"></i><span>${c.etiket}</span></button>`).join('')}</div>
      <p class="soluk kucuk" style="margin:10px 0 0"><b>Kişi:</b> siteyi açan farklı kişi; aynı telefon ve tarayıcı 8 saat içinde yeniden açsa da bir sayılır. <b>Giriş:</b> her açılış, her yenileme ve 1 dakikadan uzun aradan sonra uygulamaya her dönüş (maç izlerken girip çıkanlar dahil). Bölümler arası gezinti sayılmaz; yöneticilerin kendi gezintisi sayılmaz.</p></div>
    <div class="ist-izgara">
      ${istDagilim(girisVar ? 'Nereden açıldı (giriş)' : 'Nereden açıldı', istTopla(yer, x => istGirisAdi(x.ad)))}
      ${istDagilim('Cihaz', cihaz)}
      ${istDagilim('İşletim sistemi', istTopla(d.sistem, x => x.ad || 'Bilinmiyor'))}
      ${istDagilim('Nereden geldi', istTopla(d.kaynak, x => istKaynakAdi(x.ad)))}
      ${istDagilim('Tarayıcı', istTopla(d.tarayici, x => x.ad || 'Bilinmiyor'))}
      ${istDagilim('En çok bakılan bölümler', istTopla(d.bolum, x => istBolumAdi(x.ad)), { yuzdeli: false, kac: 10 })}
      ${istDagilim('Ülke', istTopla(d.ulke, x => IST_ULKE[x.ad] ?? x.ad ?? 'Bilinmiyor'))}
    </div></div>`;
}
// Bilgisayarda çubuğun üstüne gelince de değer yazar (telefonda dokununca)
document.addEventListener('pointerover', e => {
  const el = e.pointerType === 'mouse' && e.target.closest?.('.ist-cubuk');
  if (el) istCubukGoster(el);
});

// ---------- Olaylar ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-is]');
  if (!el) return;
  if (el.dataset.is === 'favori') {
    const [lig, id] = el.dataset.id.split('/');
    const f = favori();
    try {
      if (f?.lig === lig && f.id === id) localStorage.removeItem(FAVORI_ANAHTARI);
      else localStorage.setItem(FAVORI_ANAHTARI, JSON.stringify({ lig, id }));
    } catch { /* gizli pencere */ }
    ciz();
  }
  if (el.dataset.is === 'ist-donem') { S.ui.istDonem = el.dataset.id; ciz(); }
  if (el.dataset.is === 'ist-olcu') { S.ui.istOlcu = el.dataset.id; ciz(); }
  if (el.dataset.is === 'ist-cubuk') istCubukGoster(el);
  if (el.dataset.is === 'oyuncu-sirala') { S.ui.oyuncuSirala = el.dataset.id; ciz(); }
  if (el.dataset.is === 'kd-sirala') {
    const k = el.dataset.id, o = S.ui.kadroSirala;
    S.ui.kadroSirala = o?.k !== k ? { k, yon: 1 } : o.yon === 1 ? { k, yon: -1 } : null;
    ciz();
  }
  if (el.dataset.is === 'pt-sirala') {
    // İlk dokunuş en iyi üstte (A ve Av. çoktan aza, Y azdan çoka), ikincisi tersi, üçüncüsü resmi sıra
    const k = el.dataset.id, ilkYon = k === 'yenilen' ? -1 : 1, o = S.ui.tabloSirala;
    S.ui.tabloSirala = o?.k !== k ? { k, yon: ilkYon } : o.yon === ilkYon ? { k, yon: -ilkYon } : null;
    ciz();
  }
  if (el.dataset.is === 'syh-sirala') {
    const o = S.ui.seyirciHaftaSirala;
    S.ui.seyirciHaftaSirala = { k: el.dataset.id, yon: o.k === el.dataset.id ? -o.yon : 1 };
    ciz();
  }
  if (el.dataset.is === 'sy-sirala') {
    const o = S.ui.seyirciSirala;
    S.ui.seyirciSirala = { k: el.dataset.id, yon: o.k === el.dataset.id ? -o.yon : 1 };
    ciz();
  }
  if (el.dataset.is === 'tm-kadro') { TM.kadroIsaretle(el.dataset.id); ciz(); return; }
  if (el.dataset.is === 'kutu-donem') { S.ui.kutuDonem = el.dataset.id; ciz(); }
  if (el.dataset.is === 'kutu-sirala') { S.ui.kutuSirala = ME.kutuSiralamaDegistir(S.ui.kutuSirala, el.dataset.id); ciz(); }
  // Paylaş / İndir yalnızca yöneticiye (kullanıcı kararı 2026-11-09); ödül üreticisi (?uret) zaten yöneticiye
  if (/^(ae|sy|odul|av|rk)-(paylas|indir)$|^odul-hepsi(-indir|-paylas)?$/.test(el.dataset.is) && !yoneticiMi()) return;
  if (el.dataset.is === 'kariyer-mac') { S.ui.kariyerMac = S.ui.kariyerMac === el.dataset.id ? null : el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'ld-tur') { S.ui.liderTur = el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'rk-tur') { S.ui.rekorTur = el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'rk-uzatma') { S.ui.rekorUzatmasiz = el.dataset.id === '1'; ciz(); return; }
  if (el.dataset.is === 'giris') { girisYap(); return; }
  if (el.dataset.is === 'cikis') { cikisYap(); return; }
  if (el.dataset.is === 'uye-ekle') {
    const parcalar = [...new Set(String(S.ui.uyeEkle ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    const bozuk = parcalar.filter(e => !EPOSTA.test(e));
    if (bozuk.length) alert(`Mail değil: ${bozuk.join(', ')}`);
    else if (parcalar.length) uyeIsle('ekle', parcalar);
    return;
  }
  if (el.dataset.is === 'uye-sil') { if (confirm(`${el.dataset.id} silinsin mi?`)) uyeIsle('sil', [el.dataset.id]); return; }
  if (el.dataset.is === 'dz-k') { S.ui.dizilisK = Number(el.dataset.id); ciz(); return; }
  if (el.dataset.is === 'ld-toplam') { const [lig, kod] = el.dataset.id.split('|'); (S.ui.liderToplam ??= {})[el.dataset.id] = !liderToplamMi(lig, kod); ciz(); return; }
  if (el.dataset.is === 'ld-takim-toplam') { (S.ui.takimLiderToplam ??= {})[el.dataset.id] = !S.ui.takimLiderToplam[el.dataset.id]; ciz(); return; }
  if (el.dataset.is === 'ld-oyuncu-grup') { S.ui.oyuncuLiderGrup = el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'ae-tur') { S.ui.aeTur = el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'ld-takim-grup') { S.ui.takimLiderGrup = el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'rk-grup') { (S.ui.rekorGrup ??= {})[S.ui.rekorTur === 'takim' || S.ui.rekorTur === 'mac' ? S.ui.rekorTur : 'oyuncu'] = el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'kart-ac') { S.ui.kartAcik ??= {}; S.ui.kartAcik[el.dataset.id] = !S.ui.kartAcik[el.dataset.id]; ciz(); return; }
  if (el.dataset.is === 'ld-takim-izin') { S.ui.takimLiderIzin ??= {}; S.ui.takimLiderIzin[el.dataset.id] = !S.ui.takimLiderIzin[el.dataset.id]; ciz(); return; }
  if (el.dataset.is === 'ld-takim-ac') { S.ui.takimLiderAcik ??= {}; S.ui.takimLiderAcik[el.dataset.id] = !S.ui.takimLiderAcik[el.dataset.id]; ciz(); return; }
  if (el.dataset.is === 'pt-yer') { S.ui.tabloYer = el.dataset.id; ciz(); return; }
  if (el.dataset.is === 'rk-yerli') {
    const [lig, id, v] = el.dataset.id.split('|');
    (S.ui.rekorYerli ??= {})[`${lig}|${id}`] = v === '1';
    ciz();
    return;
  }
  if (el.dataset.is === 'ld-yerli') {
    const [lig, kod, yerli] = el.dataset.id.split('|');
    S.ui.liderYerli[`${lig}|${kod}`] = yerli === '1';
    ciz();
    return;
  }
  if (el.dataset.is === 'ld-paylas' || el.dataset.is === 'ld-indir') {
    el.disabled = true;
    liderGorselPaylas(el.dataset.id, el.dataset.is === 'ld-indir').catch(e => alert(`Görsel hazırlanamadı: ${e.message}`)).finally(() => { el.disabled = false; });
    return;
  }
  if (el.dataset.is === 'rk-paylas' || el.dataset.is === 'rk-indir') {
    const yazi = el.textContent;
    el.disabled = true; el.textContent = '…';
    rekorGorselPaylas(el.dataset.id, el.dataset.is === 'rk-indir').catch(e => alert(`Görsel hazırlanamadı: ${e.message}`))
      .finally(() => { el.disabled = false; el.textContent = yazi; });
    return;
  }
  if (el.dataset.is === 'av-hafta') { S.ui.avKaydir = Number(el.dataset.id); S.ui.avYazi = null; ciz(); }
  if (el.dataset.is === 'av-yazi' && yoneticiMi()) {
    const metin = avHaftaYazisi(el.dataset.id);
    S.ui.avYazi = { metin, kopyalandi: false };
    navigator.clipboard?.writeText(metin).then(() => { S.ui.avYazi.kopyalandi = true; ciz(); }, () => {});
    ciz();
    return;
  }
  if (el.dataset.is === 'av-yazi-kopyala') {
    const metin = document.getElementById('av-yazi-metin')?.value ?? '';
    S.ui.avYazi = { metin, kopyalandi: false };
    navigator.clipboard?.writeText(metin).then(() => { S.ui.avYazi.kopyalandi = true; ciz(); }, () => alert('Kopyalanamadı: metni seçip elle kopyala.'));
    return;
  }
  if (el.dataset.is === 'av-yazi-kapat') { S.ui.avYazi = null; ciz(); return; }
  if (el.dataset.is === 'av-paylas' || el.dataset.is === 'av-indir') {
    const yazi = el.textContent;
    el.disabled = true; el.textContent = 'Hazırlanıyor…';
    avGorselPaylas(el.dataset.id, el.dataset.is === 'av-indir').catch(e => alert(`Görsel hazırlanamadı: ${e.message}`))
      .finally(() => { el.disabled = false; el.textContent = yazi; });
    return;
  }
  if (el.dataset.is === 'dg-indir') {
    const yazi = el.textContent;
    el.disabled = true;
    el.textContent = '…';
    degerliGorseliIndir(el.dataset.id).catch(e => alert(`Görsel hazırlanamadı: ${e.message}`)).finally(() => { el.disabled = false; el.textContent = yazi; });
    return;
  }
  if (el.dataset.is === 'ae-paylas' || el.dataset.is === 'ae-indir') {
    const yazi = el.textContent;
    el.disabled = true;
    el.textContent = '…';
    artieksiGorseliniPaylas(el.dataset.id, el.dataset.is === 'ae-indir').catch(e => alert(`Görsel hazırlanamadı: ${e.message}`))
      .finally(() => { el.disabled = false; el.textContent = yazi; });
  }
  if (el.dataset.is === 'sy-paylas' || el.dataset.is === 'sy-indir') {
    const yazi = el.textContent;
    el.disabled = true;
    el.textContent = '…';
    seyirciGorseliniPaylas(el.dataset.id, el.dataset.is === 'sy-indir').catch(e => alert(`Görsel hazırlanamadı: ${e.message}`))
      .finally(() => { el.disabled = false; el.textContent = yazi; });
  }
  if (el.dataset.is === 'odul-hazirla') odulHazirla(Number(el.dataset.id)).catch(e => alert(`Görseller hazırlanamadı: ${e.message}`));
  if (el.dataset.is === 'odul-paylas' || el.dataset.is === 'odul-indir') {
    const uretici = new URLSearchParams(location.search).has('uret');
    (uretici ? odulUreticiGorseli : odulGorseliniVer)(el.dataset.id, el.dataset.is === 'odul-indir').catch(e => alert(`İndirilemedi: ${e.message}`));
  }
  if (el.dataset.is === 'odul-ac') { S.ui.odulAcik = Number(el.dataset.id); ciz(); }
  if ((el.dataset.is === 'pt-paylas' || el.dataset.is === 'pt-indir') && yoneticiMi() && !el.disabled) {
    const yazi = el.textContent;
    el.disabled = true;
    el.textContent = 'Hazırlanıyor…';
    tabloPaylas(el.dataset.id, el.dataset.is === 'pt-indir').catch(e => alert(`Görsel hazırlanamadı: ${e.message}`))
      .finally(() => { el.disabled = false; el.textContent = yazi; });
  }
  if ((el.dataset.is === 'pr-paylas' || el.dataset.is === 'pr-indir') && yoneticiMi() && !el.disabled) {
    const yazi = el.textContent;
    el.disabled = true;
    el.textContent = 'Hazırlanıyor…';
    programPaylas(el.dataset.id, el.dataset.is === 'pr-indir').catch(e => alert(`Program hazırlanamadı: ${e.message}`))
      .finally(() => { el.disabled = false; el.textContent = yazi; });
  }

  if (el.dataset.is === 'odul-kapat' && (el.dataset.id === 'x' || e.target === el)) { S.ui.odulAcik = null; ciz(); }
  if (el.dataset.is === 'odul-hepsi-indir' || el.dataset.is === 'odul-hepsi-paylas') odulHepsi(Number(el.dataset.id), el.dataset.is === 'odul-hepsi-paylas').catch(e => alert(`İndirilemedi: ${e.message}`));
  if (el.dataset.is === 'odul-hepsi') {
    const n = S.odul[`${OL()}-sonuc-${el.dataset.id}`]?.gorseller?.length ?? 0;
    for (let i = 0; i < n; i++) setTimeout(() => odulUreticiGorseli(`${el.dataset.id}-${i}`, true), i * 400);
  }
  if (el.dataset.is === 'ana-lig') {
    S.ui.anaLig = el.dataset.id;
    try { localStorage.setItem('anaLig', el.dataset.id); } catch { /* gizli pencere */ }
    ciz();
  }
});
TELEFON.addEventListener('change', () => ciz());
document.addEventListener('input', e => {
  const k = e.target.dataset?.ui;
  if (!k) return;
  S.ui[k] = e.target.value;
  ciz();
});
window.addEventListener('hashchange', () => { S.ui.kutuSirala = null; S.ui.kutuDonem = null; S.ui.odulAcik = null; ciz(); window.scrollTo(0, 0); });

// ---------- Canlı yenileme: başlamış ama bitmemiş maçı olan haftaların listesi ve açık kutu skor ----------
async function canliYenile() {
  if (document.hidden || !S.index) return;
  await kaynakSec(); // Pages yayını takıldıysa depodan oku
  const simdi = Date.now();
  let degisti = false;
  const koy = (nesne, anahtar, yeni) => { if (JSON.stringify(nesne[anahtar]) !== JSON.stringify(yeni)) { nesne[anahtar] = yeni; degisti = true; } };
  for (const [k, v] of Object.entries(S.maclar)) {
    if (!v?.maclar?.some(m => m.durum !== 'bitti' && !m.tarih.endsWith('T00:00:00') && simdi >= new Date(m.tarih).getTime() - 10 * 60000)) continue;
    try { koy(S.maclar, k, listeDuzelt(await getir(`${KAYNAK}/maclar/${k}.json`))); } catch { /* sonraki denemede */ }
  }
  if (rota()[0] === 'durum') { durumYukle(true); degisti = true; }
  // Avrupa: maç saatindeki (canlı ya da başlamak üzere) kupaların dosyası yenilenir (GitHub'da 10 dakikada bir güncellenir)
  if (rota()[0] === 'avrupa' || (rota()[0] === 'maclar' && (rota()[1] ?? 'bugun') === 'bugun')) {
    for (const [k, v] of Object.entries(S.avrupa)) {
      if (k.includes('/') || !v?.maclar?.some(m => m.durum === 'canli' || (m.durum === 'oynanmadi' && m.tarih
        && simdi >= new Date(m.tarih).getTime() - 10 * 60000 && simdi <= new Date(m.tarih).getTime() + 3 * 3600000))) continue;
      try { const [a, i] = await Promise.all([getir(`data/avrupa/${k}.json`), getir('data/avrupa/index.json')]); koy(S.avrupa, k, a); koy(S.avrupa, 'index', i); } catch { /* sonraki denemede */ }
    }
    const [, kod, tur, mid] = rota();
    if (tur === 'mac' && S.avrupa[kod]?.maclar?.find(m => m.id === mid)?.durum === 'canli') {
      try { koy(S.avrupa, `${kod}/mac/${mid}`, await getir(`data/avrupa/${kod}/mac/${mid}.json`)); } catch { /* sonraki denemede */ }
    }
  }
  // TB2L sayfası açıkken: maç saatinde yarım dakikada bir, yoksa 5 dakikada bir
  const tb2lMacVar = () => S.tb2l.v.maclar.some(m => m.durum !== 'bitti' && Math.abs(simdi - new Date(m.tarih).getTime() - 5400000) < 6000000);
  if (rota()[0] === 'tb2l' && S.tb2l.v && simdi - (S.tb2l.zaman ??= simdi) > (tb2lMacVar() ? 28000 : 300000)) {
    S.tb2l.zaman = simdi;
    try { koy(S.tb2l, 'v', await getir('data/tb2l.json')); } catch { /* sonraki denemede */ }
  }
  const [s, lig, id] = rota();
  if (s === 'mac' && macBul(lig, Number(id))?.durum === 'canli') {
    try { koy(S.kutular, Number(id), await getir(`${KAYNAK}/mac/${id}.json`)); } catch { /* sonraki denemede */ }
  }
  if (degisti && s !== 'yayin') ciz();
}
setInterval(canliYenile, 15 * 1000); // canlı skor: bilgisayar maç saatinde 30 sn'de bir gönderir, Pages ~35 sn sonra yayınlar; yalnız maç sürerken indirir
document.addEventListener('visibilitychange', () => { if (!document.hidden) canliYenile(); });

Yayin.baglan(() => ciz());

async function basla() {
  try {
    [S.meta, S.index] = await Promise.all([getir('data/meta.json'), getir(`${KAYNAK}/hafta/index.json`).catch(() => null)]);
  } catch (e) {
    S.hata = `Veriler yüklenemedi: ${e.message}`;
  }
  ciz();
  girisiTani();
  yoneticiyiTani();
}
basla();

if ('serviceWorker' in navigator && !YEREL) navigator.serviceWorker.register('sw.js').catch(() => {});
