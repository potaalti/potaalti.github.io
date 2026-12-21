import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {
  getAuth, signInAnonymously, signOut, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCustomToken,
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import * as F from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
// Lig ayarı ve Firebase projesi her ligin kendi klasöründeki config.js'tedir (sayfadaki import map: 'lig-ayar')
import { firebaseConfig, lig as LIG_AYARI } from 'lig-ayar';
import * as C from './core.js';
C.puanTablosuAyarla(LIG_AYARI.puanTablosu);
import * as D from './db.js';
import * as ME from '../mac-ek.js';
import * as Oynatici from '../oynatici.js';
import { puanGorseli } from './puan-gorsel.js';
import { kupaHaftaGorseli, kupaTabloGorseli, kupaMacGorseli } from './kupa-gorsel.js';
// TBL verisi (eski TBL sitesi): Pages ya da depo, hangisi yeniyse (../ortak.js kaynakSec); TBL_VERI canlı bağ, her an güncel
import { KAYNAK as TBL_VERI, kaynakSec } from '../ortak.js';
import { takimRenkleri } from '../lider-gorsel.js';

// Aynı motor iki lig için çalışır. BSL: draftla kurulur, As 3 Ön + 2 Arka ve Türk kuralı.
// TBL: kadrolar eski TBL Fantezi Ligi'nden içe aktarılır (draft yok), kadroda en fazla 2 yabancı, fantezi hafta numaraları.
const LIG = {
  kod: 'bsl', kisa: 'BSL', ad: 'Pota Altı BSL Fantezi Ligi', yerelProje: 'demo-bsl-draft',
  kural: 'bsl', draft: true, mevki: true, takas: true, hareketler: true, fanteziHaftasi: false, iceAktar: null, ...LIG_AYARI,
};

// Bilgisayarda (localhost) açılınca gerçek Firebase yerine yerel emülatör kullanılır (deneme draftı için)
const YEREL = ['localhost', '127.0.0.1'].includes(location.hostname);
const app = initializeApp(YEREL ? { projectId: LIG.yerelProje, apiKey: 'demo-key', authDomain: `${LIG.yerelProje}.firebaseapp.com` } : firebaseConfig);
const auth = getAuth(app);
// Lig verisi telefonda da saklanır: bağlantı zayıfken ya da yokken son görülen veriler açılır
const fdb = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
if (YEREL) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  F.connectFirestoreEmulator(fdb, '127.0.0.1', 8080);
}
D.baglan(F, fdb);

// Açılmış ama henüz kullanılmamış davet linki (Google girişi sırasında sayfa yenilenince kaybolmasın)
const DAVET_ANAHTARI = `${LIG.kod}Davet`; // ligler aynı adreste: tarayıcıda saklananlar lige göre ayrı
const KURA_ARALIK_MS = 1500; // kurada takımlar son sıradan 1. sıraya doğru bu aralıkla açılır
const DRAFT_ASAMALARI = ['kurulum', 'kura', 'draft', 'duraklatildi'];

const S = {
  hazir: false, ligYok: false, hataMesaji: null,
  uid: null, kod: null, ben: null, saatFarki: 0,
  ayar: null, durum: null, takimlar: {}, kadrolar: {}, secimler: {}, teklifler: {}, hareketler: {},
  havuz: [], havuzMap: new Map(), havuzYuklendi: false, mevkiler: {}, mevkiListesi: {}, lisanssiz: [], bslHareketleri: [], maclar: {},
  bekleme: {}, beklemeYuklendi: false, beklemeYazilan: new Set(), istek: [],
  kutular: {}, kutuYukleniyor: new Set(), oyuncuMaclari: {}, oyuncuYukleniyor: new Set(),
  rehber: new Map(), sezon: new Map(), index: null, haftalar: {}, haftalarYuklendi: false,
  kodlar: null, kuraAcilan: -1, sonUyarilan: null,
  ui: {
    draftSekme: 'oyuncular', ara: '', bslTakim: '', sadeceTurk: false, alinanlar: false, mevkiFiltre: '', belirsiz: false,
    puanSekme: 'genel', acik: null, faAl: null, dizilis: null,
    takasTakim: '', verilen: [], alinan: [], duzeltNo: null, duzeltAra: '',
    yAra: '', yBirak: '', yDizilis: null, yDizilisTakim: null, faSirala: 'vp', draftSira: 'vp',
  },
};
let secimDinleyici = null;
if (YEREL) Object.assign(window, { S, ciz: () => ciz() }); // yerel denemede durumu konsoldan incelemek (ve sahte veriyle çizmek) için

// ---------- Yardımcılar ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sayi = n => (Math.round((n ?? 0) * 10) / 10).toLocaleString('tr-TR');
const simdi = () => Date.now() + S.saatFarki;
// Bilgisayar ekranı: draft odası ve lig sayfaları iki sütunlu çizilir
const GENIS = matchMedia('(min-width: 1100px)');
const genis = () => GENIS.matches;
const TELEFON = matchMedia('(max-width: 759px)');
const telefon = () => TELEFON.matches;
const takimlar = () => Object.values(S.takimlar).sort((a, b) => a.no - b.no);
const takimAdi = tid => S.takimlar[tid]?.ad ?? tid;
const kadroBoyu = () => (S.ayar?.asSayisi ?? 5) + (S.ayar?.yedekSayisi ?? 2);
// Eşit olmayan takas (BSL, kullanıcı 2026-12-07): kadro takastan sonra eksik ya da fazla kalabilir
const esitsizTakas = () => !!LIG.esitsizTakas;
const kadroSayisi = k => (k ? k.as.length + k.yedek.length : 0);
// > 0: fazla oyuncu sayısı, < 0: eksik
const kadroFarki = tid => (asama() === 'sezon' && S.kadrolar[tid] ? kadroSayisi(S.kadrolar[tid]) - kadroBoyu() : 0);
const benimTakimim = () => (S.ben && S.ben !== 'admin' ? S.ben : null);
// Yönetici: yönetici linkiyle girenler ve yönetici yetkisi verilen takımların menajerleri (hem oynar hem yönetir)
const yonetici = () => S.ben === 'admin' || (!!S.ben && (S.ayar?.yoneticiTakimlar ?? []).includes(S.ben));
const asama = () => S.durum?.asama;
// Herkesin ana ekranı (yönetici değiştirir): draft bitmeden hep draft ekranı, sonra 'draft' ya da 'lig'
const ligEkraniMi = d => ['kadro', 'sezon'].includes(d?.asama) && (d.ekran ?? (d.asama === 'sezon' ? 'lig' : 'draft')) === 'lig';
const ligEkrani = () => ligEkraniMi(S.durum);
// Aramada büyük/küçük harf ve Türkçe karakter farkı gözetilmez ("gultekin" → "Gültekin")
const aramaNorm = s => String(s ?? '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tarih = ts => (ts?.toDate ? ts.toDate() : new Date(ts)).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function oyuncu(pid) {
  return S.rehber.get(pid) ?? S.havuzMap.get(pid)
    ?? { id: pid, ad: String(pid).startsWith('adsiz:') ? pid.slice(6) : Object.values(S.secimler).find(s => s.oyuncu === pid)?.ad ?? `Oyuncu ${pid}`, takim: '', turk: false, vpOrt: 0, mac: 0 };
}
const turkMu = pid => !!oyuncu(pid).turk;
// Draft ekranı görselleri (kullanıcı 2026-12-04: "daha güzel"): küçük oyuncu fotoğrafı ve takım logosu (site/data/<lig>/foto-k, logo-k).
// Fotoğraf yoksa TBF'nin vesikalığı, o da yoksa baş harfler kalır; logo yoksa gizlenir.
const basHarf = ad => String(ad ?? '').trim().split(/\s+/).filter(Boolean).map(k => k[0]).slice(0, 2).join('').toLocaleUpperCase('tr');
const avatar = (o, buyuk = false) => `<span class="avatar ${buyuk ? 'buyuk' : ''}"><b>${esc(basHarf(o?.ad))}</b>${o?.id
  ? `<img src="../data/${LIG.kod}/foto-k/${esc(o.id)}.webp" loading="lazy" alt="" class="ok-gorsel" data-yedek="${esc(o.foto ?? '')}">` : ''}</span>`;
const miniLogo = takim => (takim ? `<img class="mini-logo ok-gorsel" src="../data/${LIG.kod}/logo-k/${takimKimligi(takim)}.webp" loading="lazy" alt="">` : '');
document.addEventListener('error', e => {
  const i = e.target;
  if (!(i instanceof HTMLImageElement) || !i.classList.contains('ok-gorsel')) return;
  if (i.dataset.yedek) { i.src = i.dataset.yedek; i.dataset.yedek = ''; } else i.remove();
}, true);
// Oyuncunun mevkisi (Ön = uzun/forvet, Arka = oyun kurucu/şutör): yöneticinin sitede değiştirdiği,
// yoksa yöneticinin listesi (data/mevkiler.json), listede olmayan yeni oyuncu için istatistik tahmini
const mevki = pid => S.mevkiler[pid] ?? S.mevkiListesi[pid] ?? S.havuzMap.get(pid)?.mevki ?? oyuncu(pid).mevkiTahmini ?? 'arka';
const bilgi = pid => ({ id: pid, mevki: mevki(pid), turk: turkMu(pid), vpOrt: oyuncu(pid).vpOrt ?? 0 });
// Draftta kurallar havuzdaki mevkiye bakar
const havuzBilgi = pid => {
  const o = S.havuzMap.get(pid);
  return o ? { id: pid, mevki: o.mevki, turk: !!o.turk, vpOrt: o.vpOrt ?? 0 } : bilgi(pid);
};
const kural = () => ({ tur: LIG.kural, esnek: !!LIG.esnekDizilis, asOn: S.ayar.asOn ?? 3, asArka: S.ayar.asArka ?? 2, yedek: S.ayar.yedekSayisi, enFazlaYabanci: S.ayar.asEnFazlaYabanci ?? 2 });
// Kuralın kısa anlatımı (değişiklik ekranlarında)
const kuralCumlesi = () => (LIG.kural === 'tbl'
  ? `Kadroda en fazla ${kural().enFazlaYabanci} yabancı oyuncu olabilir`
  : `${dizilisMetni()}; As'ta ve Yedekte en az 1'er Türk`);
// BSL: As 2 Ön + 3 Arka ya da 3 Ön + 2 Arka (kullanıcı 2026-12-04)
const dizilisMetni = () => (kural().esnek ? `As ${kural().asOn} Ön + ${kural().asArka} Arka ya da ${kural().asArka} Ön + ${kural().asOn} Arka olabilir`
  : `As ${kural().asOn} Ön + ${kural().asArka} Arka olmalı`);
// Takımın şu anki As dizilişi ve nasıl değişeceği (kısa)
// Diziliş seçimi (kullanıcı 2026-12-05: "3 Ön 2 Arka seçimi görünür yerde, seçenek olsun"): diğerine basınca uygulama en iyi
// değişimi önerir (yedekteki en yüksek VP'li o mevkiden oyuncu As'a, As'taki en düşük VP'li öteki mevkiden yedeğe)
const dizilisDurumu = k => {
  if (!kural().esnek || !k) return '';
  const on = k.as.filter(p => mevki(p) === 'on').length;
  const sec = [kural().asOn, kural().asArka].sort();
  return `<div class="sekmeler dizilis-sec"><b>Diziliş</b>${sec.map(n => `<button data-is="dizilis-sec" data-id="${n}" class="${n === on ? 'aktif' : ''}">${n} Ön + ${k.as.length - n} Arka</button>`).join('')}</div>`;
};
// Hedef Ön sayısına geçmek için en iyi tek değişim: [As'tan çıkan, yedekten giren] ya da null
function dizilisDegisimi(k, hedefOn) {
  const on = k.as.filter(p => mevki(p) === 'on').length;
  if (on === hedefOn) return null;
  const girenMevki = hedefOn > on ? 'on' : 'arka';
  let enIyi = null;
  for (const a of k.as.filter(p => (mevki(p) === 'on') !== (girenMevki === 'on'))) {
    for (const y of k.yedek.filter(p => (mevki(p) === 'on') === (girenMevki === 'on'))) {
      if (dizilisSorunu({ as: k.as.map(p => (p === a ? y : p)), yedek: k.yedek.map(p => (p === y ? a : p)) }, k)) continue;
      const fark = (oyuncu(y).vpOrt ?? 0) - (oyuncu(a).vpOrt ?? 0);
      if (!enIyi || fark > enIyi.fark) enIyi = { a, y, fark };
    }
  }
  return enIyi;
}
// Sezonluk hak: 99 ve üstü sınırsız sayılır
// TBL'de serbest oyuncu ve As–Yedek değişikliği aynı haktan düşer: "transfer hakkı"
const ortakHak = () => !!(S.ayar?.ortakHak ?? LIG.ortakHak);
const hakAdi = () => (ortakHak() ? 'transfer hakkı' : 'serbest oyuncu hakkı');
const HakAdi = () => (ortakHak() ? 'Transfer hakkı' : 'Serbest oyuncu hakkı');
// Takım kartındaki hak satırı
const hakOzeti = (k, kisa) => (ortakHak() ? `Transfer hakkı: ${faSinirsiz() ? 'sınırsız' : `${k?.fa ?? 0}/${S.ayar.faHakki}`}`
  : kisa ? `Serbest: ${k?.fa ?? 0}/${S.ayar.faHakki} · Değişiklik: ${hakSayaci(k?.degisiklik, S.ayar.degisiklikHakki)}`
    : `Serbest oyuncu: ${k?.fa ?? 0}/${S.ayar.faHakki} · As–Yedek değişikliği: ${hakSayaci(k?.degisiklik, S.ayar.degisiklikHakki)}`);
// Bırakılan ya da lige yeni katılan oyuncunun kimse tarafından alınamadığı süre (talep ve kura süresi)
const beklemeSaati = () => S.ayar?.beklemeSaat ?? LIG.beklemeSaat ?? 36;
const hakYazisi = n => (n >= 99 ? 'istediğin kadar' : `${n} kez`);
const hakSayaci = (kullanilan, hak) => (hak >= 99 ? `${kullanilan ?? 0} (sınırsız)` : `${kullanilan ?? 0}/${hak}`);
// Transfer (serbest oyuncu) hakkı da 99 ve üstüyse sınırsız: kalan hak yerine "Sınırsız" yazılır
const faSinirsiz = () => (S.ayar?.faHakki ?? 0) >= 99;
const faKalan = k => (faSinirsiz() ? 'Sınırsız' : `${S.ayar.faHakki - (k?.fa ?? 0)}/${S.ayar.faHakki}`);
// Fantezi hafta numarası: TBL'de lig, TBL'nin başlangıç haftasında 1. hafta olarak başlar (eski TBL Fantezi gibi)
const hf = n => (LIG.fanteziHaftasi && S.ayar ? n - S.ayar.baslangicHaftasi + 1 : n);
let kadroTablosu = null;
const izinliTipler = tid => C.izinliTipler(S.kadrolar[tid]?.tip, kadroTablosu ??= C.kadroTablosu(kural()));
// Takımın sıradaki seçimi kısıtlıysa açıklaması ("sadece Türk Arka oyuncu"), değilse null
const secimKisiti = tid => C.kisitMetni(izinliTipler(tid));
// Takasla eksik kalan kadro tamamlanana kadar diziliş kuralına bakılmaz (boş yer boştakilerden doldurulur)
// onceki (değişiklikten önceki kadro) verilirse TBL'de kadroya yeni yabancı girmeyen değişiklik geçer: sınırı aşmış kadro
// kilitlenmez (As–Yedek değişikliği, yabancı bırakıp Türk alma) ama yabancı alamaz
const yabancilar = k => [...k.as, ...k.yedek].filter(p => !bilgi(p).turk);
const dizilisSorunu = (k, onceki) => {
  // Eksik kadroda mevki kuralına bakılmaz; TBL'nin yabancı sınırı her zaman geçerli
  if (LIG.kural !== 'tbl' && asama() === 'sezon' && kadroSayisi(k) < kadroBoyu()) return null;
  const hata = C.dizilisHatasi(k.as.map(bilgi), k.yedek.map(bilgi), kural());
  if (!hata || LIG.kural !== 'tbl' || !onceki) return hata;
  const eski = new Set(yabancilar(onceki));
  return yabancilar(k).every(p => eski.has(p)) ? null : hata;
};
// Fazla oyuncuyu bırakma süresi: takasın geçerli olduğu haftanın ilk maçı ({ hafta, ms }); bilinmiyorsa null
function fazlaSonu(tid) {
  const g = [...(S.kadrolar[tid]?.gecmis ?? [])].reverse().find(x => x.tur === 'takas' || x.tur === 'kura');
  const h = g && S.index?.haftalar?.find(x => x.hafta === g.hafta);
  return h?.ilkMac ? { hafta: g.hafta, iso: h.ilkMac, ms: new Date(h.ilkMac).getTime() } : null;
}
// Takımın son takasta aldığı oyuncular (süre dolunca bunlara dokunulmaz)
function takasGelenleri(tid) {
  const g = [...(S.kadrolar[tid]?.gecmis ?? [])].reverse().find(x => x.tur === 'takas' || x.tur === 'kura');
  if (g?.tur === 'kura') return g.gelen ? [g.gelen] : []; // kura düzeltmesiyle gelen oyuncu otomatik bırakılmaz
  const t = S.teklifler[S.kadrolar[tid]?.sonTeklif];
  return !t ? [] : t.veren === tid ? t.alinan : t.verilen;
}
// VP ortalaması oyuncunun bütün sezonundan (kullanıcı 2026-12-21: "sezonun tamamına baksın"; rehberdeki yalnız şimdiki takımı sayıyordu)
const fazlaAdayi = tid => C.fazlaBirakilacak(S.kadrolar[tid], takasGelenleri(tid), p => sezonu(oyuncu(p)).vp, dizilisSorunu);
const draftDizilisi = idler => C.dizilisOner(idler.map(havuzBilgi), kural());
// BSL takım adı: telefonda kısaltması (BSK, ERK...), geniş ekranda tam adı
// Gerçek (TBL/BSL) takım adı: ana uygulamadaki takım sayfasına bağlantı (takım kimlikleri aynı: takimKimligi)
const takimLinki = (ad, gorunen = ad, ham = false) => (!ad ? ''
  : `<a href="../#/takim/${LIG.kod}/${takimKimligi(ad)}" class="takim-link">${esc(ham ? gorunen : baslik(gorunen))}</a>`);
const bslTakimHucre = o => `<span class="uzun-ad">${takimLinki(o.takim)}</span><span class="kisa-ad" title="${esc(o.takim)}">${takimLinki(o.takim, o.takimKod || o.takim, true)}</span>`;
// Oyuncuların Ön/Arka mevkisi herkese gösterilir; yönetici Mevkiler sayfasından gizleyebilir (ayar.mevkilerHazir)
const mevkilerHazir = () => LIG.mevki && S.ayar?.mevkilerHazir !== false;
const mevkiRozeti = m => !mevkilerHazir() ? '' : `<span class="rozet mv mv-${m}" title="${m === 'on' ? 'Ön saha (uzun/forvet)' : 'Arka saha (oyun kurucu/şutör)'}">${C.MEVKI_ADI[m]}</span>`;

// Oyuncu id -> fantezi takımı (kadrolardan)
function sahipler() {
  const m = new Map();
  for (const [tid, k] of Object.entries(S.kadrolar)) for (const p of [...(k.as ?? []), ...(k.yedek ?? [])]) m.set(p, tid);
  return m;
}

// Takımlardaki oyunculardan lisansı TBF'de artık görünmeyenler (ligden ayrılanlar): [{ pid, tid }]
function lisansiDusenler() {
  return [...sahipler()].filter(([pid]) => S.rehber.get(pid)?.aktif === false).map(([pid, tid]) => ({ pid, tid }));
}

// Takımın zorunlu değişiklik bekleyen oyuncuları (yöneticinin ekranının onayladığı liste)
function zorunluBekleyen(tid) {
  const k = S.kadrolar[tid];
  if (!k || asama() !== 'sezon') return [];
  return [...k.as, ...k.yedek].filter(p => S.lisanssiz.includes(p));
}

// Mevkisi henüz belirlenmemiş (yöneticinin listesinde olmayan) oyuncular: genelde yeni transferler
const mevkisizler = () => !LIG.mevki ? [] : [...S.rehber.values()].filter(o => o.aktif && !S.mevkiler[o.id] && !S.mevkiListesi[o.id]);

const GORULDU_ANAHTARI = `${LIG.kod}BildirimGoruldu`;
function bildirimGoruldu() {
  try { return localStorage.getItem(GORULDU_ANAHTARI) ?? ''; } catch { return ''; }
}
const gorulmemisHareketler = () => S.bslHareketleri.filter(h => h.zaman > bildirimGoruldu());
// İki takımın anlaştığı, yöneticinin onayını bekleyen takaslar
const onayBekleyen = () => Object.values(S.teklifler).filter(t => t.durum === 'onay');
const bildirimSayisi = () => (yonetici() ? mevkisizler().length + gorulmemisHareketler().length + onayBekleyen().length : 0) + menajerBildirimSayisi();

// ---------- Menajer bildirimleri: takımı ilgilendiren her şey (zil, Bildirimler sayfası) ----------
// kalici: çözülene kadar durur (zorunlu ekleme, gelen teklif, As'ta bay); diğerleri olay (görülünce sayaçtan düşer)
const menajerGoruldAnahtari = () => `${LIG.kod}MenajerGoruldu-${benimTakimim()}`;
function menajerGoruldu() {
  try { return Number(localStorage.getItem(menajerGoruldAnahtari()) ?? 0); } catch { return 0; }
}
const ms = z => (z?.toMillis ? z.toMillis() : z ? new Date(z).getTime() : 0);
function menajerBildirimleri() {
  const tid = benimTakimim();
  if (!tid || !S.hazir || S.ligYok) return [];
  const k = S.kadrolar[tid];
  const benim = new Set([...(k?.as ?? []), ...(k?.yedek ?? [])]);
  const ad = p => oyuncuAdi(p, { link: true });
  const takim = t => `<b>${esc(takimAdi(t))}</b>`;
  const liste = [];
  const ekle = (zaman, ikon, metin, link, kalici = false) => liste.push({ zaman, ikon, metin, link, kalici });
  // Çözülene kadar duranlar
  const zorunlu = zorunluBekleyen(tid);
  if (zorunlu.length) ekle(simdi(), '⚠️', `${zorunlu.map(p => `${ad(p)} (${cikisNedeni(p)})`).join(', ')} takımından çıkarıldı: yerine boştakilerden oyuncu eklemelisin.`, '#/bostakiler', true);
  const fark = kadroFarki(tid);
  if (fark < 0) ekle(simdi(), '➕', `Kadronda ${-fark} oyuncu eksik: boştakilerden kimseyi bırakmadan takviye yap.`, '#/bostakiler', true);
  if (fark > 0) { const son = fazlaSonu(tid); ekle(simdi(), '⚠️', `Kadronda ${fark} fazla oyuncu var: ${son && son.ms > simdi() ? `${gunSaat(son.iso)}'e kadar` : 'hemen'} bırakmalısın, yoksa yedeklerden VP ortalaması en düşük olan otomatik bırakılır.`, '#/kadrom', true); }
  for (const t of Object.values(S.teklifler)) {
    if (t.durum === 'bekliyor' && t.alan === tid) ekle(ms(t.zaman), '🔄', `${takim(t.veren)} sana takas teklif etti: ${t.verilen.map(ad).join(', ')} ⇄ ${t.alinan.map(ad).join(', ')}. Yanıtını bekliyor.`, '#/takas', true);
  }
  if (asama() === 'sezon' && k) {
    const bay = k.as.filter(p => bayMi(oyuncu(p)));
    if (bay.length) ekle(simdi(), '😴', `As'ındaki ${bay.map(ad).join(', ')} ${hf(etkinHafta())}. haftada maç oynamıyor (bay). Yedekle değiştirmek isteyebilirsin.`, '#/kadrom', true);
  }
  // Olaylar
  for (const d of LIG.duyurular ?? []) ekle(Date.parse(d.zaman), d.ikon ?? '📣', d.metin, d.link);
  for (const t of Object.values(S.teklifler)) {
    if (t.veren !== tid && t.alan !== tid) continue;
    const karsi = t.veren === tid ? t.alan : t.veren;
    if (t.durum === 'red' && t.veren === tid) ekle(ms(t.yanitZamani), '❌', `${takim(karsi)} takas teklifini reddetti.`, '#/takas');
    if (t.durum === 'onay') ekle(ms(t.yanitZamani), '🤝', `${takim(karsi)} ile takasta anlaştınız; yöneticinin onayı bekleniyor.`, '#/takas');
    if (t.durum === 'yonetici-red') ekle(ms(t.onayZamani), '⛔', `${takim(karsi)} ile takasınızı yönetici onaylamadı.`, '#/takas');
  }
  for (const h of Object.values(S.hareketler)) {
    const z = ms(h.zaman);
    if (h.tur === 'talep' && h.talipler?.includes(tid)) {
      ekle(z, h.takim === tid ? '🎉' : '🎲', h.takim === tid ? `Talep kurasını kazandın: ${ad(h.alinan)} takımına katıldı, ${ad(h.birakilan)} bırakıldı.`
        : `${ad(h.alinan)} için talep kurasını ${takim(h.takim)} kazandı (${h.talipler.length} talip vardı).`, '#/hareketler');
    } else if (h.tur === 'talep-yok' && h.talipler?.includes(tid)) ekle(z, '🎲', `${ad(h.alinan)} için talebin o an kurala uymadığı için geçersiz sayıldı; oyuncu boştakilere düştü.`, '#/bostakiler');
    else if (h.tur === 'takas' && (h.takim === tid || h.veren === tid)) ekle(z, '✅', `Takas onaylandı: ${h.verilen.map(ad).join(', ')} ⇄ ${h.alinan.map(ad).join(', ')}.`, '#/kadrom');
    else if (h.tur === 'kura-duzelt' && h.takim === tid) ekle(z, '🎉', `Kura düzeltildi: ${ad(h.alinan)} takımına katıldı. Kadronda 1 fazla oyuncu var; haftanın ilk maçına kadar birini bırak.`, '#/kadrom');
    else if (h.tur === 'kura-duzelt' && h.onceki === tid) ekle(z, '🛠️', `Talebini geri çektiğin için ${ad(h.alinan)} kurası düzeltildi: ${ad(h.geri)} takımına döndü.`, '#/hareketler');
    else if (h.tur === 'yonetici-birak' && h.takim === tid) ekle(z, '🛠️', `Yönetici ${ad(h.birakilan)} oyuncusunu kadrondan çıkardı.`, '#/hareketler');
    else if (['yonetici', 'yonetici-dizilis'].includes(h.tur) && h.takim === tid) ekle(z, '🛠️', 'Yönetici takımında değişiklik yaptı.', '#/hareketler');
    else if (h.tur === 'otomatik' && h.takim === tid) ekle(z, '🔁', `Lisansı düşen ${ad(h.birakilan)} yerine ${ad(h.alinan)} otomatik geçti.`, '#/kadrom');
    else if (h.tur === 'birakma' && h.otomatik && h.takim === tid) ekle(z, '✂️', `Kadron fazla kaldığı için ${ad(h.birakilan)} otomatik bırakıldı.`, '#/kadrom');
  }
  for (const h of S.bslHareketleri) {
    if (!benim.has(h.id)) continue;
    if (h.tur === 'transfer') ekle(ms(h.zaman), '🔁', `Oyuncun ${ad(h.id)} takım değiştirdi: ${esc(baslik(h.eskiTakim))} → ${esc(baslik(h.yeniTakim))}.`, `#/oyuncu/${h.id}`);
    if (h.tur === 'ayrildi') ekle(ms(h.zaman), '👋', `Oyuncun ${ad(h.id)} ${esc(baslik(h.eskiTakim ?? ''))} kadrosundan ayrıldı.`, `#/oyuncu/${h.id}`);
  }
  return liste.sort((a, b) => b.kalici - a.kalici || b.zaman - a.zaman);
}
function menajerBildirimSayisi() {
  const g = menajerGoruldu();
  return menajerBildirimleri().filter(b => b.kalici || b.zaman > g).length;
}
function menajerBildirimKarti() {
  const liste = menajerBildirimleri();
  const g = menajerGoruldu();
  const yeni = liste.some(b => !b.kalici && b.zaman > g);
  return `<div class="kart"><div class="baslik-satir"><h2>${esc(takimAdi(benimTakimim()))} bildirimleri</h2>
      ${yeni ? '<button class="btn kucuk" data-is="menajer-gordum">Hepsini gördüm</button>' : ''}</div>
    ${liste.length ? liste.slice(0, 40).map(b => `<div class="teklif ${b.kalici || b.zaman > g ? 'yeni-bildirim' : ''}">
      <div class="kucuk soluk">${b.kalici ? 'Bekliyor' : b.zaman ? tarih(new Date(b.zaman).toISOString()) : ''}</div>
      ${b.ikon} ${b.metin} ${b.link ? `<a href="${b.link}" class="kucuk">Git ›</a>` : ''}</div>`).join('')
      : '<p class="soluk" style="margin:0">Şimdilik bildirim yok ✓</p>'}</div>`;
}

// Bekleme: bırakılan ya da lige yeni katılan oyuncu beklemeSaati() kadar kimse tarafından alınamaz. Kalan ms (yoksa 0)
function beklemeKalani(pid) {
  if (asama() !== 'sezon') return 0;
  const yeni = S.bslHareketleri.filter(h => h.id === pid && h.tur === 'yeni')
    .map(h => new Date(h.zaman).getTime() + D.BEKLEME_MS - simdi());
  return Math.max(0, D.beklemeKalan(S.bekleme[pid]), ...yeni);
}
// Talep: bekleme süresinde takımlar oyuncuya talip olur, süre bitince talipler arasında kura çekilir.
// evre 'talep' (süre işliyor; acik: talep edilebilir) ya da 'kura' (süre bitti, kura bekleniyor); boştaysa null
function talepDurumu(pid) {
  if (asama() !== 'sezon') return null;
  const b = S.bekleme[pid];
  const talepler = b?.talepler ?? {};
  const talipler = Object.keys(talepler).sort((a, c) => (S.takimlar[a]?.no ?? 0) - (S.takimlar[c]?.no ?? 0));
  const kalan = beklemeKalani(pid);
  if (kalan > 0) return { evre: 'talep', kalan, talipler, talepler, acik: !!b };
  if (talipler.length) return { evre: 'kura', kalan: 0, talipler, talepler };
  return null;
}
// Talep süresindeki (ya da kurası bekleyen) boştaki oyuncular; kurası bekleyenler ve süresi azalanlar üstte
function talepteOyuncular() {
  if (asama() !== 'sezon') return [];
  const sahip = sahipler();
  const idler = new Set([...Object.keys(S.bekleme), ...S.bslHareketleri.filter(h => h.tur === 'yeni').map(h => h.id)]);
  const sira = td => (td.evre === 'kura' ? -1 : td.kalan);
  return [...idler].filter(pid => !sahip.has(pid) && S.rehber.get(pid)?.aktif)
    .map(pid => ({ pid, td: talepDurumu(pid) })).filter(x => x.td)
    .sort((a, b) => sira(a.td) - sira(b.td));
}
// Oyuncu nereden geldi: bir fantezi takımı mı bıraktı, lisansı mı yeni çıktı
function talepKaynagi(pid) {
  const birakma = Object.values(S.hareketler).filter(h => h.birakilan === pid)
    .sort((a, b) => (b.zaman?.toMillis?.() ?? 0) - (a.zaman?.toMillis?.() ?? 0))[0];
  if (birakma) return `${takimAdi(birakma.takim)} bıraktı`;
  const yeni = S.bslHareketleri.find(h => h.id === pid && h.tur === 'yeni');
  return yeni ? `yeni lisans · ${baslik(yeni.yeniTakim ?? '')}` : 'bırakıldı';
}
const sureYazisi = ms => (ms >= 3600000 ? `${Math.ceil(ms / 3600000)} sa` : `${Math.max(1, Math.ceil(ms / 60000))} dk`);

// link: adı oyuncu sayfasına bağlar (düğme içinde kullanılmaz)
// Türk oyuncu rozeti: BSL'de kadro kuralı Türk sayısına bağlı; TBL'de gösterilmez
const trRozeti = o => (o?.turk && LIG.kural !== 'tbl' ? ' <span class="rozet tr" title="Türk oyuncu">TR</span>' : '');
// Oyuncu adı bağlantısı: bilgisayarda sağdan açılan panel, telefonda oyuncu sayfası (hafta hafta performans)
const oyuncuLinki = (pid, ad) => (S.rehber.has(String(pid))
  ? `<a href="#/oyuncu/${esc(pid)}" class="oyuncu-link" data-is="oyuncu-panel" data-id="${esc(pid)}">${esc(ad)}</a>` : esc(ad));

// Oyuncu sayfasındaki fantezi satırının düğmesi (kullanıcı 2026-12-21: "boştaysa boşta yazsın, al/talep ol tuşu olsun");
// kural Boştakiler'deki gibi: transfer açık ve hak varsa (ya da zorunlu değişiklik / eksik kadro) Al, talep süresindeyse Talep et
function alDugmeleri(pid) {
  const tid = benimTakimim();
  const k = tid && S.kadrolar[tid];
  const o = S.rehber.get(pid);
  if (!k || !o || o.aktif === false || sahipler().has(pid)) return '';
  const alimAcik = transferAcik();
  const hak = alimAcik || topluTalepAcik() ? S.ayar.faHakki - k.fa : 0;
  const td = talepDurumu(pid);
  if (td) {
    if (td.evre !== 'talep' || !td.acik) return '';
    if (td.talepler[tid]) return `<button class="btn kucuk" data-is="talep-git" data-id="${esc(pid)}">Bırakacağımı değiştir</button><button class="btn kucuk tehlike" data-is="talep-geri" data-id="${esc(pid)}">Geri çek</button>`;
    return hak > 0 ? `<button class="btn ana" data-is="talep-git" data-id="${esc(pid)}">Talep et</button>` : '';
  }
  const alabilir = alimAcik && (hak > 0 || zorunluBekleyen(tid).length > 0 || kadroFarki(tid) < 0);
  return alabilir ? `<button class="btn ana" data-is="fa-al" data-id="${esc(pid)}">Al</button>` : '';
}

// Bilgisayarda oyuncuya tıklanınca sağdan açılan panel (her sayfada); Al / Talep et oyuncu sayfasının fantezi satırında
function oyuncuCekmecesi() {
  const o = genis() && S.ui.panel && S.rehber.get(S.ui.panel);
  if (!o) return '';
  return `<div class="cekmece-arka" data-is="panel-kapat"></div>
    <aside class="cekmece" aria-label="${esc(o.ad)}">
      <div class="cekmece-ust"><a href="#/oyuncu/${o.id}" class="kucuk">Oyuncu sayfası ›</a>
        <button class="btn" data-is="panel-kapat" aria-label="Kapat">✕</button></div>
      ${gorunumOyuncu(o.id)}</aside>`;
}

function oyuncuAdi(pid, { takim = true, link = false } = {}) {
  const o = oyuncu(pid);
  const ad = link ? oyuncuLinki(pid, o.ad) : esc(o.ad);
  return `${ad} ${mevkiRozeti(mevki(pid))}${trRozeti(o)}${takim && o.takim ? ` <span class="bsl">${esc(o.takimKod || o.takim)}</span>` : ''}`;
}

function bildir(mesaj, hata = false) {
  const el = document.createElement('div');
  el.textContent = mesaj;
  if (hata) el.className = 'hata';
  if (window.robotJetonu) console.log(`BİLDİRİM${hata ? ' (hata)' : ''}: ${mesaj}`); // robotun iş kaydına
  $('#bildirim').append(el);
  setTimeout(() => el.remove(), hata ? 6000 : 3500);
}

function hataGoster(e) {
  console.warn(e);
  if (e instanceof D.Hata) return bildir(e.message, true);
  if (e?.code === 'permission-denied') return bildir('Bu işleme izin yok (kurallar ya da süre). Sayfayı yenileyip tekrar dene.', true);
  bildir(`Bir hata oluştu: ${e?.message ?? e}`, true);
}

// Veri dosyaları: tarayıcı önbelleği (10 dk) canlı skoru geciktirmesin diye her istekte sunucuya sorulur; değişmediyse (ETag)
// yeniden indirilmez
async function jsonGetir(yol) {
  const r = await fetch(yol, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${yol} okunamadı`);
  return r.json();
}

// Bir kadro değişikliğinin geçerli olacağı hafta
// Sezon öncesi (kadro) As–Yedek değişikliği, puanlamanın ilk haftasının ilk maçı başlayınca kapanır: sezon sonradan
// başlatılsa da o haftanın dizilişi geriye dönük değişmesin (kullanıcı 2026-12-04: transferler Pazartesi açılacak)
const ilkHaftaMaci = () => S.index?.haftalar?.find(h => h.hafta === S.ayar?.baslangicHaftasi)?.ilkMac;
// Transfer (serbest oyuncu, talep, takas) sezon başlasa da bu zamandan önce açılmaz (kullanıcı 2026-12-04: Pazartesi)
const transferAcilis = () => S.ayar?.transferAcilis ?? LIG.transferAcilis ?? null;
const transferAcik = () => asama() === 'sezon' && (!transferAcilis() || simdi() >= new Date(transferAcilis()).getTime());
// Toplu talep (config topluTalep): transferler açılana kadar boştaki her oyuncu talep süresinde, talepler açılışta kurayla sonuçlanır
const topluTalepAcik = () => !!LIG.topluTalep && asama() === 'sezon' && !!transferAcilis() && simdi() < new Date(transferAcilis()).getTime();
// Lisansı yeni çıkan ve 24 saati (bekleme) henüz dolmamış oyuncu
const yeniLisansli = pid => S.bslHareketleri.some(h => h.id === pid && h.tur === 'yeni' && new Date(h.zaman).getTime() + D.BEKLEME_MS > simdi());
const transferKapaliMetni = () => (asama() === 'sezon' ? `Transferler ${gunSaat(transferAcilis())}'da açılır.` : 'Transferler sezon başlayınca açılır.');
const kadroKilitli = () => asama() === 'kadro' && !!ilkHaftaMaci() && new Date(ilkHaftaMaci()).getTime() <= simdi();

function etkinHafta() {
  const h = C.etkinHafta(S.index, S.ayar.baslangicHaftasi, simdi());
  return Math.max(h, S.durum?.aktifHafta ?? 0);
}

function kalanMs() {
  const d = S.durum;
  if (!d?.saatBaslangic?.toMillis) return null;
  return d.saatBaslangic.toMillis() + d.saatSure * 1000 - simdi();
}

// Draft başlatıldı ama hazırlık süresi bitmedi: ilk seçimin saati henüz işlemiyor (kalan ms, yoksa 0)
function hazirlikMs() {
  const d = S.durum;
  if (d?.asama !== 'draft' || d.secimNo !== 0 || !d.saatBaslangic?.toMillis) return 0;
  return Math.max(0, d.saatBaslangic.toMillis() - simdi());
}
const hazirlikSuresi = () => S.ayar?.hazirlikSuresi ?? 180;
let hazirlikVar = false;

function siradakiTakim() {
  const d = S.durum;
  return d && ['draft', 'duraklatildi'].includes(d.asama) ? d.secimSirasi[d.secimNo] : null;
}

// ---------- Giriş: davet linki + Google ----------
// Menajer davet linkini açar, Google hesabıyla girer; hesap takıma bağlanır ve davet kodu silinir (tek kullanımlık).
// Sonra her cihazdan aynı Google hesabıyla girer. Girmeyenler siteyi izleyici olarak görür.
const googleMi = () => !!auth.currentUser && !auth.currentUser.isAnonymous;
const hesapBilgisi = () => ({ email: auth.currentUser.email, ad: auth.currentUser.displayName ?? '' });

async function googleIleGir() {
  const saglayici = new GoogleAuthProvider();
  saglayici.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, saglayici);
  } catch (e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) return;
    // Açılır pencereye izin vermeyen tarayıcılarda sayfa Google'a gidip geri döner
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) return signInWithRedirect(auth, saglayici);
    throw e;
  }
  location.reload();
}

function davetiBirak() {
  S.davet = null;
  try { localStorage.removeItem(DAVET_ANAHTARI); } catch { /* tarayıcı izin vermiyorsa */ }
}

// Her sayfanın üstünde: davet linkiyle gelen ama henüz Google ile girmemiş kişiye, ya da takıma bağlı olmayan hesaba
function girisKarti() {
  if (S.davet && !googleMi()) {
    return `<div class="kart sira-sende davet-kart"><h2>🏀 ${esc(S.ayar?.ad ?? LIG.ad)}'ne davet edildin!</h2>
      <p>Takımına bağlanmak için Google hesabınla giriş yap. Sonraki girişlerde, telefondan ya da bilgisayardan, aynı Google hesabıyla girmen yeterli.</p>
      <button class="btn ana google-dugme" data-is="google-giris">${GOOGLE_LOGO} Google ile giriş yap</button></div>`;
  }
  if (googleMi() && !S.ben) {
    return `<div class="kart"><p style="margin:0"><b>${esc(auth.currentUser.email)}</b> ile giriş yaptın ama bu hesap bir takıma bağlı değil.
      Takımına katılmak için yöneticinin gönderdiği davet linkini aç.</p></div>`;
  }
  return takimAdiKarti(true);
}

// Takım adını menajer verir (kullanıcı 2026-12-04): davetle giren menajerin takımı hâlâ "Takım 3" gibi varsayılan adlıysa her
// sayfanın üstünde sorulur; kura/draft boyunca Kadrom'da değiştirilebilir. Firestore kuralı: menajer yalnız kendi takımının adını
const varsayilanAdMi = ad => /^Takım \d+$/.test(String(ad ?? '').trim());
function takimAdiKarti(sadeceVarsayilan) {
  const tid = benimTakimim();
  if (!tid || !S.takimlar?.[tid] || (sadeceVarsayilan && !varsayilanAdMi(S.takimlar[tid].ad))) return '';
  const deger = S.ui.adTaslak ?? (varsayilanAdMi(S.takimlar[tid].ad) ? '' : S.takimlar[tid].ad);
  return `<div class="kart ${sadeceVarsayilan ? 'sira-sende' : ''}"><h3>${sadeceVarsayilan ? 'Takımının adı ne?' : 'Takım adı'}</h3><div class="satir">
      <input type="text" id="takim-adi" data-ui="adTaslak" maxlength="30" value="${esc(deger)}" placeholder="Takım adı" class="ara">
      <button class="btn ana" data-is="takim-adi">Kaydet</button></div></div>`;
}

const GOOGLE_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

// ---------- Çizim ----------
let cizimBekliyor = false;
function ciz() {
  if (cizimBekliyor) return;
  cizimBekliyor = true;
  // Arka plandaki ya da görünmeyen sekmede requestAnimationFrame çalışmayabilir; ekran yine de güncel
  // kalsın diye hangisi önce gelirse onunla çizilir
  const ciz1 = () => {
    if (!cizimBekliyor) return;
    cizimBekliyor = false;
    cizHemen();
  };
  requestAnimationFrame(ciz1);
  setTimeout(ciz1, 150);
}

// ---------- Yayın ekranı (?yayin=1): YouTube/OBS için tam ekran draft: saat, tahta, son seçimler ve "SEÇİM YAPILDI" kartı ----------
const YAYIN = new URLSearchParams(location.search).has('yayin');
// ?yayin=1&kamera=2: sol altta OBS'deki kameralar için çerçeveli yer (1 ya da 2); "seçim yapıldı" kartı sağa kayar
// ?goster=kupa / ?goster=tahta: yayın ekranında kupa eşleşmeleri ya da draft tahtası sabit kalır (kullanıcı 2026-12-04)
const GOSTER = YAYIN ? new URLSearchParams(location.search).get('goster') : null;
const KUPA_EKRAN_MS = 60000; // eşleşmeler açıldıktan sonra bu kadar kalır, sonra draft tahtasına dönülür
const KAMERA = YAYIN ? Math.min(2, Math.max(0, Number(new URLSearchParams(location.search).get('kamera')) || 0)) : 0;
const yayinVeri = { dekupe: {}, logo: {}, son: null, kuyruk: [], gosterilen: null, zamanlayici: null };
if (YAYIN) {
  document.body.classList.add('yayin-modu', `yayin-${LIG.kod}`);
  if (KAMERA) document.body.classList.add('yayin-kamera', `kamera-${KAMERA}`);
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Oswald:wght@400;500;600;700&display=swap';
  document.head.append(l);
  fetch('../odul/foto/liste.json').then(r => r.json()).then(d => { yayinVeri.dekupe = d; }).catch(() => {});
  fetch(`../data/${LIG.kod}/gorsel.json`).then(r => r.json()).then(d => { yayinVeri.logo = d.logo ?? {}; ciz(); }).catch(() => {});
}
const dosyaAnahtari = ad => aramaNorm(String(ad).replace(/İ/g, 'I')).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function yayinLogo(takimAd) {
  const url = yayinVeri.logo[takimAd];
  return url ? `../data/${LIG.kod}/logo/${dosyaAnahtari(takimAd)}${(String(url).split('?')[0].match(/\.\w+$/)?.[0] ?? '.png').toLowerCase()}` : '';
}
// Fotoğraf sırası: ödül görsellerinin dekupesi, sitenin oyuncu fotoğrafı, TBF fotoğrafı
function yayinFoto(pid) {
  const o = oyuncu(pid);
  const adaylar = [yayinVeri.dekupe[pid] && `../odul/foto/${yayinVeri.dekupe[pid]}`, `../data/${LIG.kod}/foto/${pid}.webp`, o.foto].filter(Boolean);
  return { src: adaylar[0], yedek: adaylar.slice(1), dekupe: !!yayinVeri.dekupe[pid] };
}
// Çok takımda tahtaya yalnız soyadı (Jr./II gibi ekler soyadla kalır)
const soyad = ad => { const p = String(ad ?? '').trim().split(/\s+/); return p.length > 2 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(p.at(-1)) ? p.slice(-2).join(' ') : p.at(-1) ?? ''; };
const kisaAd = ad => { const p = String(ad ?? '').trim().split(/\s+/); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : p[0] ?? ''; };

function yayinTahta() {
  const d = S.durum;
  if (!d.sira) return '';
  const T = d.sira.length;
  const turlar = d.toplamSecim / T;
  let govde = '';
  for (let r = 0; r < turlar; r++) {
    let hucreler = '';
    for (let c = 0; c < T; c++) {
      const n = r * T + (r % 2 === 0 ? c : T - 1 - c);
      const sc = S.secimler[n];
      const simdiki = ['draft', 'duraklatildi'].includes(d.asama) && n === d.secimNo;
      const mv = sc?.mevki ?? (sc && mevki(sc.oyuncu));
      hucreler += `<td class="${simdiki ? 'simdi' : ''} ${sc ? `dolu mv-${mv}` : ''}">${sc
        ? `<b>${esc(T > 12 ? soyad(sc.ad) : kisaAd(sc.ad))}</b><small>${esc(oyuncu(sc.oyuncu).takimKod || sc.bslTakim || '')}${sc.turk ? ' · TR' : ''}${sc.otomatik ? ' · oto' : ''}</small>`
        : simdiki ? '<b class="seciyor">seçiyor…</b>' : `<small>${n + 1}</small>`}</td>`;
    }
    govde += `<tr><th>${r + 1}</th>${hucreler}</tr>`;
  }
  return `<table class="ye-tahta ${T > 12 ? 'cok' : ''}"><thead><tr><th></th>${d.sira.map(t => {
    // Dar sütunda uzun tek kelimelik ad ortadan bölünmesin: yazı küçülür
    const enUzun = Math.max(...takimAdi(t).split(/\s+/).map(k => k.length));
    const k = T > 12 && enUzun > 11 ? 11 / enUzun : 1; // tarayıcı yazıyı belli boydan küçültmüyor: kutu genişletilip ölçeklenir
    return `<th>${k < 1 ? `<span class="ye-sik" style="width:${(100 / k).toFixed(1)}%;transform:scale(${k.toFixed(3)})">${esc(takimAdi(t))}</span>` : esc(takimAdi(t))}</th>`;
  }).join('')}</tr></thead><tbody>${govde}</tbody></table>`;
}

function yayinEkrani() {
  if (!S.hazir) return '<div class="ye-bos">Yükleniyor…</div>';
  if (S.ligYok || S.hataMesaji) return `<div class="ye-bos">${S.hataMesaji ? 'Bağlantı kurulamadı' : 'Lig henüz kurulmadı'}</div>`;
  const d = S.durum;
  const T = S.ayar.takimSayisi;
  const baslikHtml = `<div class="ye-ust"><img class="ye-logo" src="../icon-192.png" alt=""><span class="ye-lig">POTA ALTI ${esc(LIG.kisa)} FANTEZİ LİGİ</span><span class="ye-draft">DRAFT</span>
    <span class="ye-bilgi">${['draft', 'duraklatildi'].includes(d.asama) ? (() => { const { tur, turSecimi } = C.secimBilgisi(d.secimNo, T); return `${tur}. TUR · ${turSecimi}. SEÇİM · ${d.secimNo + 1}/${d.toplamSecim}`; })()
      : d.asama === 'kadro' || d.asama === 'sezon' ? 'TAMAMLANDI' : d.asama === 'kura' ? 'KURA' : `${T} TAKIM · ${kadroBoyu()} TUR`}</span></div>`;
  if (d.asama === 'kurulum') {
    return `<div class="ye">${baslikHtml}<div class="ye-orta"><div class="ye-dev">Draft birazdan başlıyor</div>
      <div class="ye-takimlar">${takimlar().map(t => `<span>${esc(t.ad)}${t.menajer ? `<small>${esc(t.menajer)}</small>` : ''}</span>`).join('')}</div></div></div>`;
  }
  if (d.asama === 'kura') {
    const acilan = kuraAcilan();
    return `<div class="ye">${baslikHtml}<div class="ye-orta"><div class="ye-dev">Draft sırası</div><ol class="ye-kura">${d.sira.map((t, i) => {
      const acik = i >= d.sira.length - acilan;
      return `<li class="${acik ? 'acik' : ''}"><span class="no">${i + 1}</span><span>${acik ? esc(takimAdi(t)) : '?'}</span></li>`;
    }).join('')}</ol></div></div>`;
  }
  const kupaSure = () => { const t = S.durum?.kupaAciklama?.toMillis?.(); return t == null || simdi() - t < (kupaPlani().eslesme(kupaPlani().tk.duzenli[0]).length * KUPA_ARALIK_MS + KUPA_EKRAN_MS); };
  if (kupaAcik() && GOSTER !== 'tahta' && (GOSTER === 'kupa' || kupaSure())) {
    const plan = kupaPlani();
    const ilk = plan.tk.duzenli[0];
    const acilan = kupaAcilan();
    const ad = t => t ? esc(takimAdi(t)) : 'HAFTANIN ORTALAMASI';
    return `<div class="ye">${baslikHtml}<div class="ye-orta"><div class="ye-dev">${esc(LIG.kupa?.ad ?? 'Kupa').toLocaleUpperCase('tr')}</div>
      <div class="ye-etiket ye-kupa-alt">1. HAFTA EŞLEŞMELERİ</div>
      <div class="ye-kupa">${plan.eslesme(ilk).map(([a, b], i) => `<div class="ye-mac ${i < acilan ? 'acik' : ''}">${i < acilan
        ? `<span>${ad(a)}</span><b>VS</b><span>${ad(b)}</span>` : '<span>?</span><b>VS</b><span>?</span>'}</div>`).join('')}</div></div></div>`;
  }
  const draftta = ['draft', 'duraklatildi'].includes(d.asama);
  const tid = siradakiTakim();
  const son = [];
  for (let i = d.secimNo - 1; i >= 0 && son.length < 4; i--) if (S.secimler[i]) son.push(S.secimler[i]);
  const sonraki = draftta ? d.secimSirasi.slice(d.secimNo + 1, d.secimNo + (KAMERA === 2 ? 3 : KAMERA ? 4 : 5)) : [];
  const yan = draftta ? `<div class="ye-saat-kart">
      <div class="ye-etiket">${hazirlikMs() ? 'DRAFT BAŞLIYOR · İLK SEÇİM' : 'SIRADA'}</div>
      <div class="ye-siradaki">${esc(takimAdi(tid))}</div>
      ${S.takimlar[tid]?.menajer ? `<div class="ye-menajer">${esc(S.takimlar[tid].menajer)}</div>` : ''}
      <div id="sayac" class="ye-sayac">--:--</div>
      <div class="ye-cubuk"><div id="cubuk"></div></div>
      ${d.asama === 'duraklatildi' ? '<div class="ye-durdu">DURAKLATILDI</div>' : ''}
    </div>
    ${sonraki.length ? `<div class="ye-blok"><div class="ye-etiket">SONRAKİLER</div>${sonraki.map((t, i) => `<div class="ye-sonraki"><span>${d.secimNo + i + 2}</span>${esc(takimAdi(t))}</div>`).join('')}</div>` : ''}`
    : '<div class="ye-saat-kart"><div class="ye-siradaki">Draft tamamlandı</div></div>';
  return `<div class="ye">${baslikHtml}<div class="ye-govde">
    <aside class="ye-yan">${yan}
      ${son.length && !KAMERA ? `<div class="ye-blok"><div class="ye-etiket">SON SEÇİMLER</div>${son.map(x => `<div class="ye-son mv-${x.mevki ?? mevki(x.oyuncu)}"><span>${x.no + 1}</span><div><b>${esc(x.ad)}</b><small>${esc(takimAdi(x.takim))}</small></div></div>`).join('')}</div>` : ''}
    </aside>
    <section class="ye-ana">${yayinTahta()}</section></div></div>`;
}

// Yeni seçim: kuyruğa girer, her biri 7 sn "SEÇİM YAPILDI" kartıyla gösterilir (sayfa açılmadan önceki seçimler gösterilmez)
function yayinSecimKontrol() {
  const d = S.durum;
  if (!S.hazir || !d) return;
  const n = d.secimNo ?? 0;
  if (yayinVeri.son == null || n < yayinVeri.son) { yayinVeri.son = n; return; }
  // Seçim belgesi durumdan sonra gelebilir: gelmeyende durulur, sonraki çizimde devam edilir
  while (yayinVeri.son < n && S.secimler[yayinVeri.son]) yayinVeri.kuyruk.push(yayinVeri.son++);
  if (!yayinVeri.zamanlayici) yayinSecimGoster();
}
function yayinSecimGoster() {
  const kutu = document.getElementById('yayin-secim') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'yayin-secim' }));
  const n = yayinVeri.kuyruk.shift();
  if (n == null) { kutu.classList.remove('acik'); yayinVeri.zamanlayici = null; return; }
  const sc = S.secimler[n];
  const o = oyuncu(sc.oyuncu);
  const { tur, turSecimi } = C.secimBilgisi(n, S.ayar.takimSayisi);
  const f = yayinFoto(sc.oyuncu);
  const logo = yayinLogo(o.takim || sc.bslTakim);
  const mv = sc.mevki ?? mevki(sc.oyuncu);
  kutu.innerHTML = `<div class="ys-kart">
    <div class="ys-ust">SEÇİM YAPILDI <span>${tur}. TUR · ${turSecimi}. SEÇİM · ${n + 1}. SIRA</span></div>
    <div class="ys-ic">
      <div class="ys-foto ${f.dekupe ? 'dekupe' : ''}">${logo ? `<img class="ys-logo-arka" src="${logo}" alt="">` : ''}<img class="ys-oyuncu" src="${esc(f.src)}" alt="" data-yedek="${esc(f.yedek.join('|'))}"></div>
      <div class="ys-yazi">
        <div class="ys-takim">${esc(takimAdi(sc.takim))}</div>
        <div class="ys-ad">${esc(adBuyukYayin(sc.ad, o))}</div>
        <div class="ys-bsl">${logo ? `<img src="${logo}" alt="">` : ''}${esc(baslik(o.takim || sc.bslTakim || ''))}</div>
        <div class="ys-rozetler"><span class="mv-${mv}">${C.MEVKI_ADI[mv] ?? ''}</span>${sc.turk ? '<span class="tr">TÜRK</span>' : ''}${sc.otomatik ? '<span>OTOMATİK</span>' : ''}</div>
        <div class="ys-istat"><div><b>${sayi(o.vpOrt)}</b><small>VP ORT.</small></div><div><b>${sayi(o.sayiOrt)}</b><small>SAYI</small></div><div><b>${sayi(o.ribOrt)}</b><small>RİBAUND</small></div><div><b>${sayi(o.astOrt)}</b><small>ASİST</small></div></div>
      </div></div></div>`;
  const img = kutu.querySelector('.ys-oyuncu');
  img.onerror = () => { const y = img.dataset.yedek.split('|').filter(Boolean); if (!y.length) { img.remove(); return; } img.src = y.shift(); img.dataset.yedek = y.join('|'); };
  kutu.classList.remove('acik');
  void kutu.offsetWidth; // animasyon baştan
  kutu.classList.add('acik');
  yayinVeri.zamanlayici = setTimeout(yayinSecimGoster, yayinVeri.kuyruk.length ? 5000 : 7000);
}
const adBuyukYayin = (ad, o) => String(ad ?? '').toLocaleUpperCase(o?.turk ? 'tr' : 'en');
function yayinCiz() {
  $('#icerik').innerHTML = yayinEkrani()
    + (KAMERA ? `<div class="ye-kameralar">${Array.from({ length: KAMERA }, (_, i) => `<div class="ye-kamera"><img src="../marka/logo.webp" alt=""></div>`).join('')}</div>` : '');
  sayacGuncelle();
  yayinSecimKontrol();
}

function cizHemen() {
  if (YAYIN) return yayinCiz();
  const odak = document.activeElement;
  const odakId = odak?.id;
  let secim = null;
  try { secim = odak && odak.selectionStart != null ? [odak.selectionStart, odak.selectionEnd] : null; } catch { /* number input */ }
  $('#lig-adi').innerHTML = `<span class="uzun-baslik">${esc(S.ayar?.ad ?? LIG.ad)}</span><span class="kisa-baslik">${LIG.kisa} Fantezi</span>`;
  yanMenuCiz();
  $('#menu').innerHTML = menu();
  $('#alt-menu').innerHTML = altMenu();
  // Telefonda menü yana kayar: açık sekme görünür kalsın
  const menuEl = $('#menu');
  const aktif = menuEl.querySelector('.aktif');
  if (aktif && (aktif.offsetLeft + aktif.offsetWidth > menuEl.scrollLeft + menuEl.clientWidth || aktif.offsetLeft < menuEl.scrollLeft)) {
    menuEl.scrollLeft = Math.max(0, aktif.offsetLeft - 16);
  }
  $('#kimlik').innerHTML = kimlik();
  requestAnimationFrame(haftaCipiniOrtala);
  $('#icerik').innerHTML = (S.hazir && !S.ligYok ? girisKarti() : '')
    + (S.hazir && !S.ligYok && !['bostakiler', 'serbest'].includes(rota()[0]) ? zorunluBandi() : '') + gorunum() + oyuncuCekmecesi();
  if (odakId) {
    const el = document.getElementById(odakId);
    if (el) {
      el.focus();
      try { if (secim) el.setSelectionRange(...secim); } catch { /* number input */ }
    }
  }
  const benimSiram = siradakiTakim() && siradakiTakim() === benimTakimim() && asama() === 'draft';
  document.title = benimSiram ? '🔔 Sıra sende! · Fantezi' : (S.ayar?.ad ?? LIG.ad);
  sayacGuncelle();
  takimimiKaydet();
  kuraUyarisi();
}

// Kura düzeltmesiyle oyuncu gelen takıma bir kerelik uyarı (kullanıcı 2026-12-14): kadro fazla kaldıkça, bu cihazda bir kez
function kuraUyarisi() {
  const tid = benimTakimim();
  if (!tid || !S.hareketler || kadroFarki(tid) <= 0 || document.querySelector('dialog.kura-uyari')) return;
  // Kura düzeltmesiyle gelen oyuncu takımın kadro geçmişinden (tur 'kura'); hareket kaydı silinse de uyarı çıkar (kullanıcı 2026-12-14
  // hareketleri sildirdi). Daha önce hareket kimliğiyle görülmüşse (kuraUyari-<lig>-<hareket>) yine çıkmaz
  const h = [...(S.kadrolar[tid]?.gecmis ?? [])].reverse().find(x => x.tur === 'kura' && x.gelen);
  if (!h) return;
  const on = `kuraUyari-${LIG.kod}-`, anahtar = `${on}kura-${h.gelen}`;
  try {
    if (Object.keys(localStorage).some(k => k.startsWith(on))) return;
    localStorage.setItem(anahtar, '1');
  } catch { return; }
  const d = document.createElement('dialog');
  d.className = 'kura-uyari';
  d.innerHTML = `<h3>⚠️ Bir oyuncu bırakmalısın</h3>
    <p>${esc(oyuncu(h.gelen).ad)} talep kurasından takımına geçti, ama sistem hatası nedeniyle kurada bırakacağın oyuncu kaydedilemedi.</p>
    <p>Kadronda 1 fazla oyuncu var: <b>haftanın ilk maçına kadar</b> serbest bırakmak için bir oyuncu seç. Seçmezsen yedeklerden VP ortalaması en düşük olan otomatik bırakılır.</p>
    <div class="satir"><button class="btn ana" data-git="#/kadrom">Oyuncu seç</button><button class="btn" data-kapat>Kapat</button></div>`;
  d.addEventListener('click', e => {
    const git = e.target.closest('[data-git]');
    if (git) location.hash = git.dataset.git;
    if (git || e.target.closest('[data-kapat]') || e.target === d) { d.close(); d.remove(); }
  });
  document.body.append(d);
  d.showModal();
}

// Benim takımımın oyuncuları bu tarayıcıda saklanır: ana uygulamanın maç sayfası da onları şeritle işaretler (aynı site)
const TAKIMIM_ANAHTARI = `potaAltiTakimim-${LIG.kod}`;
// Pota Altı'nın Fantezi düğmesi son girilen lige gider (site/app.js fanteziAdresi)
try { localStorage.setItem('potaAltiSonFantezi', LIG.kod); } catch { /* gizli pencere */ }
function takimimiKaydet() {
  try { if (S.hazir && yonetici()) localStorage.setItem('potaAltiYonetici', '1'); } catch { /* gizli pencere */ }
  // Fantezi takımı olan (TBL ya da BSL) liderlerde arama ve Gelişmiş'i görür (kullanıcı 2026-12-05)
  try { if (S.hazir && benimTakimim()) localStorage.setItem('potaAltiGiris', '1'); } catch { /* gizli pencere */ }
  const tid = benimTakimim();
  const k = tid && S.kadrolar[tid];
  if (!k) return;
  const deger = JSON.stringify({ ad: takimAdi(tid), oyuncular: [...k.as, ...k.yedek] });
  try { if (localStorage.getItem(TAKIMIM_ANAHTARI) !== deger) localStorage.setItem(TAKIMIM_ANAHTARI, deger); } catch { /* gizli pencere */ }
}

function rota() {
  const parcalar = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return parcalar.length ? parcalar : [!ligEkrani() ? 'draft' : benimTakimim() && asama() === 'sezon' ? 'kadrom' : 'haftalik'];
}
window.potaAltiRota = () => (S.hazir ? rota() : []); // üye takibi (../uye-sayac.js) açılış sayfasını da doğru saysın

// Teklifimin sonucu (kullanıcı 2026-12-07): reddedildi / yönetici reddetti / onaylandı; Takas sayfası bir kez açılınca görülmüş sayılır
const takasGorulduAnahtari = () => `${LIG.kod}TakasGoruldu-${benimTakimim()}`;
function takasGoruldu() {
  // Hiç açılmadıysa son 3 gün (eski takasların hepsi birden düşmesin)
  const varsayilan = Date.now() - 3 * 864e5;
  try { return Number(localStorage.getItem(takasGorulduAnahtari()) ?? varsayilan); } catch { return varsayilan; }
}
function takasSonuclari() {
  const tid = benimTakimim();
  if (!tid) return [];
  const gor = takasGoruldu();
  return Object.values(S.teklifler).map(t => {
    if (t.veren !== tid && t.alan !== tid) return null;
    const karsi = takimAdi(t.veren === tid ? t.alan : t.veren);
    if (t.durum === 'red' && t.veren === tid) return { z: ms(t.yanitZamani), ikon: '❌', metin: `${karsi} takas teklifini reddetti.`, t };
    if (t.durum === 'yonetici-red') return { z: ms(t.onayZamani), ikon: '⛔', metin: `${karsi} ile takasınızı yönetici onaylamadı.`, t };
    if (t.durum === 'kabul') return { z: ms(t.onayZamani), ikon: '✅', metin: `${karsi} ile takasınız onaylandı.`, t };
    return null;
  }).filter(x => x && x.z > gor).sort((a, b) => b.z - a.z);
}

// Menü öğeleri: [sayfa, ad, ikon, rozet]. Lig ekranı: draft bittikten sonra yönetici açınca. Draft ekranı: kura ve canlı draft.
function menuOgeleri() {
  if (!S.hazir || S.ligYok || S.hataMesaji) return [];
  const a = asama();
  const gelen = Object.values(S.teklifler).filter(t => t.durum === 'bekliyor' && t.alan === benimTakimim()).length
    + (yonetici() ? onayBekleyen().length : 0) + takasSonuclari().length;
  const yonetim = [(yonetici() || benimTakimim()) && ['bildirimler', 'Bildirimler', '🔔', bildirimSayisi()],
    yonetici() && ['yonetici', 'Yönetici', '⚙️'], yonetici() && ['takip', 'Üye takibi', '📈'], yonetici() && LIG.draft && ligEkrani() && ['yayin', 'Yayın ekranı', '📺', 0, 'gizli'],
    yonetici() && LIG.draft && !ligEkrani() && ['yayin', 'Yayın ekranı', '📺'], LIG.mevki && yonetici() && ['mevkiler', 'Mevkiler', '🧭']];
  const zorunlu = benimTakimim() ? zorunluBekleyen(benimTakimim()).length : 0;
  return (ligEkrani() ? [
    benimTakimim() && ['kadrom', 'Takımım', '📋'],
    ['haftalik', 'Haftalık', '📊'],
    ['puan', 'Genel', '🏆'],
    LIG.kupa && ['kupa', 'Kupa', '🥇'],
    ['bostakiler', 'Boştakiler', '🧺', zorunlu + (topluTalepAcik() ? 0 : talepteOyuncular().length)],
    ['maclar', 'Maçlar', '📅'],
    LIG.takas && ['takas', 'Takas', '🔄', gelen],
    LIG.hareketler && ['hareketler', 'Hareketler', '📰'],
    ['takimlar', 'Takımlar', '👥'],
    // Draft ve Yayın ekranı sezonda gizli (kullanıcı 2026-12-05): menüde ve Diğer'de yok, yönetici "Gizli" altında açar
    yonetici() && LIG.draft && ['draft', 'Draft', '🏀', 0, 'gizli'],
    yonetici() && asama() === 'sezon' && ['transferler', 'Transferler', '🔁'],
    ['kurallar', 'Kurallar', '📖'],
    ...yonetim,
  ] : [
    LIG.draft && ['draft', 'Draft', '🏀'],
    ['maclar', 'Maçlar', '📅'],
    ['takimlar', 'Takımlar', '👥'],
    benimTakimim() && ['kadro', 'sezon'].includes(a) && ['kadrom', 'Takımım', '📋'],
    ['kadro', 'sezon'].includes(a) && ['bostakiler', 'Boştakiler', '🧺'],
    LIG.kupa && ['kupa', 'Kupa', '🥇'],
    ['kurallar', 'Kurallar', '📖'],
    ...yonetim,
  ]).filter(Boolean);
}

const aktifMi = (id, sayfa) => {
  const haftalik = sayfa === 'haftalik' || (sayfa === 'puan' && rota()[1] === 'hafta');
  if (id === 'haftalik') return haftalik;
  if (id === 'puan') return sayfa === 'puan' && !haftalik;
  return sayfa === id || (sayfa === 'takim' && id === 'takimlar') || (sayfa === 'serbest' && id === 'bostakiler');
};
const rozetHtml = n => (n ? ` <span class="rozet uyari">${n}</span>` : '');

function menu() {
  const [sayfa] = rota();
  // Bildirimler bilgisayarda başlıktaki 🔔 ile açılır (menü sığsın diye üst menüde yok)
  return menuOgeleri().filter(([id, , , , gizli]) => id !== 'bildirimler' && !gizli).map(([id, ad, ikon, n]) => `<a href="#/${id}" class="${aktifMi(id, sayfa) ? 'aktif' : ''}"><span class="ikon">${ikon}</span><span>${ad}</span>${rozetHtml(n)}</a>`).join('');
}

// Telefonun alt sekme çubuğu: ilk 5 öğe, gerisi (ve hesap) "Diğer" sayfasında
// Alt çubukta 6 düğme (kullanıcı 2026-12-05: "Maçlar da ana çubukta olsun"): Takımım, Haftalık, Genel, Kupa, Boştakiler, Maçlar
const ALT_SAYI = 6;
const gorunurOgeler = () => menuOgeleri().filter(o => !o[4]);
function altMenu() {
  const ogeler = gorunurOgeler();
  if (!ogeler.length) return '';
  const [sayfa] = rota();
  const kes = ogeler.length > ALT_SAYI || hesapVarMi();
  const ana = kes ? ogeler.slice(0, ALT_SAYI) : ogeler;
  const diger = kes ? ogeler.slice(ALT_SAYI) : [];
  const dugme = ([id, ad, ikon, n], aktif) => `<a href="#/${id}" class="${aktif ? 'aktif' : ''}"><span class="ikon">${ikon}</span><span>${ad.replace('Puan Durumu', 'Puan')}${n ? `<i class="nokta">${n}</i>` : ''}</span></a>`;
  return ana.map(o => dugme(o, aktifMi(o[0], sayfa))).join('')
    + (kes ? dugme(['diger', 'Diğer', '☰', diger.reduce((t, o) => t + (o[3] || 0), 0)], sayfa === 'diger' || diger.some(o => aktifMi(o[0], sayfa))) : '');
}

const hesapVarMi = () => !!(benimTakimim() || yonetici() || googleMi());

function gorunumDiger() {
  const ogeler = gorunurOgeler();
  const kes = ogeler.length > ALT_SAYI || hesapVarMi();
  const gizli = menuOgeleri().filter(o => o[4]);
  const satir = ([id, ad, ikon, n]) => `<a href="#/${id}"><span class="ikon">${ikon}</span><span>${ad}${rozetHtml(n)}</span><span class="ok">›</span></a>`;
  return `${hesapKarti()}<div class="kart diger-liste">${(kes ? ogeler.slice(ALT_SAYI) : []).map(satir).join('')}</div>
    ${gizli.length ? `<details class="kart diger-liste gizli-menu"><summary class="soluk kucuk">Gizli</summary>${gizli.map(satir).join('')}</details>` : ''}`;
}

// Bilgisayarın yan menüsü: üstte Pota Altı'nın bölümleri (ana uygulama), altında fantezi ligleri; açık olan lig genişler ve
// sayfaları (#menu) altında görünür. Tablet ve telefonda bu kısımlar gizli, sadece ligin menüsü kalır.
const ANA_MENU = [['', 'Ana Sayfa', '🏠'], ['maclar', 'Maçlar', '📅'], ['lig/bsl', 'BSL', '🏆'], ['lig/tbl', 'TBL', '🏀'], ['yayin', 'Yayın', '▶️']];
const FANTEZI_LIGLERI = [['bsl', 'BSL Fantezi'], ['tbl', 'TBL Fantezi']]; // BSL üst lig, önce gelir
function yanMenuCiz() {
  if (!$('#ana-menu')) return;
  $('#ana-menu').innerHTML = ANA_MENU.map(([y, ad, ikon]) => `<a href="../#/${y}"><span class="ikon">${ikon}</span><span>${ad}</span></a>`).join('');
  const i = FANTEZI_LIGLERI.findIndex(([kod]) => kod === LIG.kod);
  const lig = ([kod, ad]) => (kod === LIG.kod
    ? `<a href="#/" class="grup-baslik aktif"><span class="ikon">⭐</span><span>${ad}</span><span class="ok">▾</span></a>`
    : `<a href="../${kod}/" class="grup-baslik"><span class="ikon">⭐</span><span>${ad}</span><span class="ok">›</span></a>`);
  $('#grup-ust').innerHTML = `<span class="grup-ad">Fantezi ligleri</span>${FANTEZI_LIGLERI.slice(0, i + 1).map(lig).join('')}`;
  $('#grup-alt').innerHTML = FANTEZI_LIGLERI.slice(i + 1).map(lig).join('');
}

const basHarfler = ad => String(ad ?? '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2)
  .map(w => w[0]).join('').toLocaleUpperCase('tr') || '?';
// Telefon başlığında yazı yerine yuvarlak hesap simgesi: dokununca Diğer sayfasındaki hesap kartı açılır
function hesapSimgesi() {
  const ad = benimTakimim() ? takimAdi(benimTakimim()) : yonetici() ? 'Yönetici' : googleMi() ? auth.currentUser.email : '';
  return ad ? `<a href="#/diger" class="hesap-simge" title="Hesabım">${esc(basHarfler(ad))}</a>` : '';
}

function hesapKarti() {
  if (!S.hazir || S.ligYok) return '';
  const tid = benimTakimim();
  if (!tid && !yonetici() && !googleMi()) {
    return `<div class="kart hesap-kart"><span>Takımına girmek için yöneticinin gönderdiği davet linkini aç ya da giriş yap.</span>
      <button class="btn ana google-dugme" data-is="google-giris">${GOOGLE_LOGO} Giriş yap</button></div>`;
  }
  const ad = tid ? takimAdi(tid) : yonetici() ? 'Yönetici' : auth.currentUser.email;
  return `<div class="kart hesap-kart"><span class="hesap-simge buyuk">${esc(basHarfler(ad))}</span>
    <div class="ad"><b>${esc(ad)}</b><small>${esc(auth.currentUser?.email ?? '')}${yonetici() ? ' · Yönetici' : ''}</small></div>
    <a href="#" class="btn kucuk" data-is="cikis">Çıkış</a></div>`;
}

function kimlik() {
  if (!S.hazir || S.ligYok) return '';
  if (yonetici()) {
    const dugme = ['kadro', 'sezon'].includes(asama())
      && LIG.draft ? `<button class="ekran-dugme" data-is="ekran" data-id="${ligEkrani() ? 'draft' : 'lig'}" title="Herkesin ana ekranını değiştirir">${ligEkrani() ? '← Draft ekranı' : 'Lig ekranı →'}</button>` : '';
    const n = bildirimSayisi();
    const zil = `<a href="#/bildirimler" class="zil" title="Bildirimler">🔔${n ? `<i>${n}</i>` : ''}</a>`;
    const ad = benimTakimim() ? `${esc(takimAdi(benimTakimim()))} <span class="rozet yonetici-rozet">Yönetici</span>` : 'Yönetici';
    return `${dugme}${zil}<span class="kimlik-yazi"><b>${ad}</b> · <a href="#" data-is="cikis">çıkış</a></span>${hesapSimgesi()}`;
  }
  if (benimTakimim()) {
    const n = bildirimSayisi();
    return `<a href="#/bildirimler" class="zil" title="Bildirimler">🔔${n ? `<i>${n}</i>` : ''}</a><span class="kimlik-yazi"><b>${esc(takimAdi(benimTakimim()))}</b> · <a href="#" data-is="cikis">çıkış</a></span>${hesapSimgesi()}`;
  }
  if (googleMi()) return `<span class="kimlik-yazi">${esc(auth.currentUser.email)} · <a href="#" data-is="cikis">çıkış</a></span>${hesapSimgesi()}`;
  return '<button class="ekran-dugme google-dugme" data-is="google-giris">Giriş yap</button>';
}

function gorunum() {
  if (S.hataMesaji) return `<div class="kart hata-kutu">${S.hataMesaji}</div>`;
  if (!S.hazir) return '<p class="bos">Yükleniyor…</p>';
  if (S.ligYok) return `<div class="dar">${gorunumKurulum()}</div>`;
  const [sayfa, p1, p2] = rota();
  switch (sayfa) {
    case 'draft': return gorunumDraft();
    case 'haftalik': return gorunumPuan('hafta', Number(p1) || null);
    case 'puan': return p1 === 'hafta' ? gorunumPuan('hafta', Number(p2) || null) : gorunumPuan('genel');
    case 'kupa': return !LIG.kupa ? '<p class="bos">Bu ligde kupa yok.</p>'
      : p2 != null ? gorunumKupaMac(Number(p1), Number(p2)) : `<div class="dar">${gorunumKupa(Number(p1) || null)}</div>`;
    case 'takimlar': return gorunumTakimlar();
    case 'takim': return gorunumTakim(p1);
    case 'mac': return gorunumMac(Number(p1));
    case 'oyuncu': return `<div class="dar">${gorunumOyuncu(decodeURIComponent(p1 ?? ''))}</div>`;
    case 'kadrom': return ['sezon', 'kadro'].includes(asama()) ? gorunumKadrom() : `<div class="dar">${gorunumKadrom()}</div>`;
    case 'takas': return LIG.takas ? gorunumTakas() : '<p class="bos">Bu ligde takas yok.</p>';
    case 'serbest':
    case 'bostakiler': return gorunumSerbest();
    case 'hareketler': return LIG.hareketler ? `<div class="dar">${gorunumHareketler()}</div>` : '<p class="bos">Bu ligde Hareketler sayfası yok.</p>';
    case 'kurallar': return `<div class="dar">${gorunumKurallar()}</div>`;
    case 'transferler': return yonetici() ? `<div class="dar">${gorunumTransferler()}</div>` : '<p class="bos">Bu sayfa yönetici içindir.</p>';
    case 'diger': return gorunumDiger();
    case 'maclar': return `<div class="dar">${gorunumMaclar(Number(p1))}</div>`;
    case 'yonetici': return yonetici() ? `<div class="dar">${gorunumYonetici()}</div>` : '<p class="bos">Bu sayfa yönetici içindir.</p>';
    case 'takip': return yonetici() ? `<div class="dar">${gorunumTakip()}</div>` : '<p class="bos">Bu sayfa yönetici içindir.</p>';
    case 'yayin': return yonetici() ? gorunumYayin() : '<p class="bos">Bu sayfa yönetici içindir.</p>';
    case 'mevkiler': return yonetici() ? gorunumMevkiler() : '<p class="bos">Bu sayfa yönetici içindir.</p>';
    case 'bildirimler': return yonetici() || benimTakimim()
      ? `<div class="dar">${benimTakimim() ? menajerBildirimKarti() : ''}${yonetici() ? gorunumBildirimler() : ''}</div>` : '<p class="bos">Bildirimler için takımınla giriş yap.</p>';
    default: return gorunumDraft();
  }
}

// ---------- Üye takibi (yönetici, kullanıcı 2026-12-11: "takımlarına ne kadar bakıyor görmek istiyorum") ----------
// Veri: ../uye-sayac.js her üyenin kullanımını sayac/{uid}'ye yazar (açılış, ekranda geçen dakika, sayfa başına bakış; gün gün).
// Satırlar takım başına (bir takımı iki hesap yönetiyorsa toplanır). "Takımı": Takımım + kendi takım sayfası; "Rakip": bu ligdeki
// başka takımların sayfaları. Pota Altı'nın diğer bölümleri (ana uygulama, öbür fantezi ligi) açılan ayrıntıda görünür.
const TAKIP_ARALIKLARI = [[1, 'Bugün'], [7, '7 gün'], [30, '30 gün'], [0, 'Tümü']];
const TAKIP_SAYFA = { acilis: 'Açılış', kadrom: 'Takımım', haftalik: 'Haftalık', puan: 'Genel', kupa: 'Kupa', kupa_mac: 'Kupa maçı',
  bostakiler: 'Boştakiler', maclar: 'Maçlar', mac: 'Maç', takas: 'Takas', hareketler: 'Hareketler', takimlar: 'Takımlar', takim: 'Takım',
  oyuncu: 'Oyuncu', kurallar: 'Kurallar', bildirimler: 'Bildirimler', yonetici: 'Yönetici', takip: 'Üye takibi', transferler: 'Transferler',
  draft: 'Draft', diger: 'Diğer', mevkiler: 'Mevkiler', yayin: 'Yayın ekranı' };
const TAKIP_ANA = { anasayfa: 'Ana sayfa', maclar: 'Maçlar', mac: 'Maç', lig: 'Lig', takim: 'Takım', oyuncu: 'Oyuncu', yayin: 'Yayın', izle: 'İzle',
  avrupa: 'Avrupa', fantezi: 'Fantezi', durum: 'Durum', istatistik: 'İstatistik', uyeler: 'Üyeler', dogum: 'Doğum günleri' };
const gunAnahtari = ms => `d${new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }).replace(/-/g, '')}`;
function takipSayfaAdi(k) {
  const [on, ...r] = k.split('_');
  if (on === 'ana') return `Pota Altı · ${[TAKIP_ANA[r[0]] ?? r[0], r[1]?.toUpperCase(), r[2]].filter(Boolean).join(' ')}`;
  const bu = on === LIG.kod, ust = bu ? '' : `${on.toUpperCase()} Fantezi · `;
  if (r[0] === 'takim' && r[1]) return bu ? takimAdi(r[1]) : `${ust}Takım`;
  return ust + (TAKIP_SAYFA[r.join('_')] ?? r.join(' '));
}
function onceYazi(d) {
  if (!d) return '–';
  const dk = Math.round((Date.now() - d.getTime()) / 60000);
  return dk < 2 ? 'şimdi' : dk < 60 ? `${dk} dk` : dk < 1440 ? `${Math.floor(dk / 60)} sa` : `${Math.floor(dk / 1440)} gün`;
}
async function takipYukle() {
  S.takip = { yukleniyor: true };
  try {
    const [veri, uyeler] = await Promise.all([D.sayaclariGetir(), S.uyeler ? null : D.uyeleriGetir()]);
    if (uyeler) S.uyeler = uyeler;
    S.takip = { veri };
  } catch (e) {
    S.takip = { hata: e?.code === 'permission-denied' ? 'Okuma izni yok: Firebase kuralındaki sayac bloğu henüz yayınlanmamış olabilir.' : e.message };
  }
  ciz();
}
function takipSatirlari(n) {
  const gunler = n ? new Set(Array.from({ length: n }, (_, i) => gunAnahtari(Date.now() - i * 864e5))) : null;
  const uyeTakim = new Map((S.uyeler ?? []).map(u => [u.uid, u.takim]));
  const bosSatir = tid => ({ tid, a: 0, d: 0, gun: new Set(), p: {}, m: {}, son: null });
  const satirlar = new Map(takimlar().map(t => [t.id, bosSatir(t.id)]));
  for (const [uid, v] of Object.entries(S.takip.veri)) {
    const tid = uyeTakim.get(uid) ?? 'eski'; // takımdan çıkarılmış hesap
    if (!satirlar.has(tid)) satirlar.set(tid, bosSatir(tid));
    const x = satirlar.get(tid);
    const son = v.son?.toDate?.();
    if (son && (!x.son || son > x.son)) x.son = son;
    for (const [g, o] of Object.entries(v.g ?? {})) {
      if (gunler && !gunler.has(g)) continue;
      x.gun.add(g);
      x.a += o.a ?? 0; x.d += o.d ?? 0;
      for (const [k, c] of Object.entries(o.p ?? {})) x.p[k] = (x.p[k] ?? 0) + c;
      for (const [k, c] of Object.entries(o.m ?? {})) x.m[k] = (x.m[k] ?? 0) + c;
    }
  }
  const on = `${LIG.kod}_takim_`;
  return [...satirlar.values()].map(x => {
    const kendi = (x.p[`${LIG.kod}_kadrom`] ?? 0) + (x.p[on + x.tid] ?? 0);
    const rakipler = Object.entries(x.p).filter(([k]) => k.startsWith(on) && k !== on + x.tid).map(([k, c]) => [k.slice(on.length), c]).sort((a, b) => b[1] - a[1]);
    const toplam = Object.values(x.p).reduce((t, c) => t + c, 0);
    const site = Object.entries(x.p).filter(([k]) => k.startsWith('ana_')).reduce((t, [, c]) => t + c, 0);
    return { ...x, kendi, rakipler, rakip: rakipler.reduce((t, [, c]) => t + c, 0), toplam, site };
  }).sort((a, b) => b.a - a.a || b.d - a.d || (b.son ?? 0) - (a.son ?? 0));
}
// Üyeler nerede vakit geçiriyor: alan (bu fantezi / Pota Altı sitesi / öbür fantezi) ve her alanın sayfaları; "takım" = o sayfaya bakan takım sayısı
function takipAlanlar(satirlar) {
  const alanAdi = a => (a === 'ana' ? 'Pota Altı sitesi' : `${a.toUpperCase()} Fantezi`);
  const alan = new Map(), sayfalar = new Map();
  const ekle = (harita, k, bakis, dk, tid) => {
    const x = harita.get(k) ?? harita.set(k, { bakis: 0, dk: 0, takim: new Set() }).get(k);
    x.bakis += bakis; x.dk += dk; if (bakis || dk) x.takim.add(tid);
  };
  for (const x of satirlar) {
    for (const [k, c] of Object.entries(x.p)) {
      const a = k.split('_')[0];
      ekle(alan, a, c, 0, x.tid);
      // takım sayfaları tek satırda; Pota Altı sitesinde maç/oyuncu numarası zaten yok
      const ad = k.startsWith(`${LIG.kod}_takim_`) ? `${LIG.kod}_takim` : k;
      if (a === 'ana' || a === LIG.kod) ekle(sayfalar, ad, c, 0, x.tid);
    }
    for (const [a, d] of Object.entries(x.m)) ekle(alan, a, 0, d, x.tid);
  }
  if (!alan.size) return '';
  const cubuk = (n, max) => `<span class="takip-cubuk"><i style="width:${max ? Math.round((100 * n) / max) : 0}%"></i></span>`;
  const sirali = [...alan].sort((a, b) => (b[0] === LIG.kod) - (a[0] === LIG.kod) || b[1].dk - a[1].dk || b[1].bakis - a[1].bakis);
  const maxDk = Math.max(1, ...sirali.map(([, v]) => v.dk));
  const alanTablo = `<table class="takip-alan"><thead><tr><th></th><th class="sayi">Takım</th><th class="sayi">Sayfa</th><th class="sayi">Dk</th><th></th></tr></thead><tbody>
    ${sirali.map(([a, v]) => `<tr><td><b>${esc(alanAdi(a))}</b></td><td class="sayi">${v.takim.size}</td><td class="sayi">${v.bakis}</td><td class="sayi">${v.dk || '–'}</td><td>${cubuk(v.dk, maxDk)}</td></tr>`).join('')}</tbody></table>`;
  const liste = (on, baslik) => {
    const l = [...sayfalar].filter(([k]) => k.startsWith(on + '_')).sort((a, b) => b[1].bakis - a[1].bakis);
    if (!l.length) return '';
    const max = l[0][1].bakis;
    const ad = k => (k === `${LIG.kod}_takim` ? 'Takım sayfaları' : takipSayfaAdi(k).replace(/^Pota Altı · /, ''));
    return `<div class="kart"><h3>${baslik}</h3><table class="takip-alan"><tbody>${l.slice(0, 14).map(([k, v]) =>
      `<tr><td>${esc(ad(k))}</td><td class="sayi soluk kucuk">${v.takim.size} takım</td><td class="sayi">${v.bakis}</td><td>${cubuk(v.bakis, max)}</td></tr>`).join('')}</tbody></table></div>`;
  };
  return `<div class="kart"><h3>Nerede vakit geçiriyorlar?</h3>${alanTablo}
    <p class="kucuk soluk">Üye olmayanlar dahil tüm ziyaretçiler: <a href="../#/istatistik">Ziyaret istatistikleri</a></p></div>
    ${liste(LIG.kod, `${LIG.kod.toUpperCase()} Fantezi sayfaları`)}${liste('ana', 'Pota Altı sitesi')}`;
}
function gorunumTakip() {
  if (!S.takip) takipYukle();
  const baslik = `<div class="baslik-satir"><h2>Üye takibi</h2><button class="btn kucuk" data-is="takip-yenile" title="Yenile">↻</button></div>`;
  if (!S.takip || S.takip.yukleniyor) return `<div class="kart">${baslik}<p class="bos">Yükleniyor…</p></div>`;
  if (S.takip.hata) return `<div class="kart">${baslik}<p class="bos">${esc(S.takip.hata)}</p></div>`;
  const n = S.ui.takipAralik ?? 7;
  const satirlar = takipSatirlari(n);
  const giren = satirlar.filter(x => x.a || x.toplam);
  const top = k => giren.reduce((t, x) => t + x[k], 0);
  const ad = tid => (tid === 'admin' ? 'Yönetici' : tid === 'eski' ? 'Çıkarılan hesaplar' : takimAdi(tid));
  const menajer = tid => S.takimlar[tid]?.menajer ?? '';
  const gorulen = new Map(); // takım sayfasına başka takımlardan bakış
  for (const x of satirlar) for (const [t, c] of x.rakipler) gorulen.set(t, (gorulen.get(t) ?? 0) + c);
  const gorulenler = [...gorulen].filter(([t]) => S.takimlar[t]).sort((a, b) => b[1] - a[1]);
  const satir = x => {
    const acik = S.ui.takipAcik === x.tid;
    const ayrinti = acik ? `<tr class="takip-ayrinti"><td colspan="8">${x.toplam ? `
      <p class="kucuk"><b>Sayfalar</b> · ${Object.entries(x.p).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${esc(takipSayfaAdi(k))} <b>${c}</b>`).join(' · ')}</p>
      ${x.rakipler.length ? `<p class="kucuk"><b>Baktığı takımlar</b> · ${x.rakipler.map(([t, c]) => `${esc(takimAdi(t))} <b>${c}</b>`).join(' · ')}</p>` : ''}`
      : '<p class="kucuk soluk">Bu aralıkta giriş yok.</p>'}</td></tr>` : '';
    return `<tr data-is="takip-ac" data-id="${esc(x.tid)}" style="cursor:pointer" class="${x.a || x.toplam ? '' : 'soluk'}">
      <td><b>${esc(ad(x.tid))}</b>${menajer(x.tid) ? `<br><span class="soluk kucuk">${esc(menajer(x.tid))}</span>` : ''}</td>
      <td class="sayi">${x.gun.size || '–'}</td><td class="sayi">${x.a || '–'}</td><td class="sayi">${x.d || '–'}</td>
      <td class="sayi"><b>${x.kendi || '–'}</b></td><td class="sayi">${x.rakip || '–'}</td><td class="sayi">${x.site || '–'}</td><td class="sayi soluk kucuk">${onceYazi(x.son)}</td></tr>${ayrinti}`;
  };
  return `<div class="kart">${baslik}
    <div class="sekmeler">${TAKIP_ARALIKLARI.map(([g, a]) => `<button data-is="takip-aralik" data-id="${g}" class="${g === n ? 'aktif' : ''}">${a}</button>`).join('')}</div>
    <div class="istatistik">
      <div><b>${giren.filter(x => S.takimlar[x.tid]).length}/${takimlar().length}</b><span>Giren takım</span></div>
      <div><b>${top('a')}</b><span>Açılış</span></div><div><b>${top('d')}</b><span>Dakika</span></div>
      <div><b>${top('kendi')}</b><span>Kendi takımına</span></div><div><b>${top('rakip')}</b><span>Rakibe</span></div>
    </div>
    <p class="kucuk soluk" style="margin-top:8px">Giriş yapmış üyeler · satıra dokun: hangi sayfalar</p></div>
  <div class="kart"><div class="tablo-kap"><table><thead><tr><th>Takım</th><th class="sayi">Gün</th><th class="sayi">Açılış</th><th class="sayi">Dk</th>
    <th class="sayi">Takımı</th><th class="sayi">Rakip</th><th class="sayi" title="Pota Altı sitesinde (maçlar, lig, oyuncu…) baktığı sayfa">Site</th><th class="sayi">Son</th></tr></thead><tbody>${satirlar.map(satir).join('')}</tbody></table></div></div>
  ${takipAlanlar(satirlar)}
  ${gorulenler.length ? `<div class="kart"><h3>En çok bakılan takımlar</h3><p class="kucuk">${gorulenler.map(([t, c]) => `${esc(takimAdi(t))} <b>${c}</b>`).join(' · ')}</p></div>` : ''}`;
}

// ---------- İlk kurulum ----------
// TBL kurulumunda yazılan lig ayarları
const tblAktarimAyari = () => ({
  degisiklikHakki: LIG.degisiklikHakki ?? 99, ortakHak: !!LIG.ortakHak, beklemeSaat: LIG.beklemeSaat ?? 36, asEnFazlaYabanci: 2, mevkilerHazir: false,
});

// Kurulum ekranı yalnızca kurucunun adresinde: ?kurulum=1 ile açılınca bu tarayıcıda hatırlanır. Başkaları "yakında" yazısını
// görür. Asıl kilit Firestore kurallarında (kurucu(): yalnız kurucunun Google hesabı ligi kurabilir).
const KURULUM_ANAHTARI = `${LIG.kod}Kurulum`;
function kurulumIzni() {
  try {
    if (new URLSearchParams(location.search).get('kurulum') === '1') localStorage.setItem(KURULUM_ANAHTARI, '1');
    return localStorage.getItem(KURULUM_ANAHTARI) === '1';
  } catch { return new URLSearchParams(location.search).get('kurulum') === '1'; }
}

function gorunumKurulum() {
  if (S.ayarEksik && kurulumIzni()) {
    return `<div class="kart hata-kutu"><h2>Firebase bağlı değil</h2><p>Firebase ayarları girilmemiş: <code>site/${LIG.kod}/config.js</code>
      dosyasını <code>fantezi/KURULUM.md</code>'deki gibi doldur. Ziyaretçiler bu arada "yakında" yazısını görür.</p></div>`;
  }
  if (S.ayarEksik || (!S.kurulumSonucu && !kurulumIzni())) {
    return `<div class="kart"><h2>${esc(LIG.ad)} yakında başlıyor</h2>
      <p>Lig henüz kurulmadı. Kurulunca katılacak menajerlere kendi davet linkleri gönderilecek; linki açıp Google hesabınla girerek takımına katılacaksın.</p>
      <p class="soluk kucuk">Bu arada <a href="../">Pota Altı</a>'nda canlı skorlara ve istatistiklere bakabilirsin.</p></div>`;
  }
  if (S.kurulumSonucu) {
    return `<div class="kart">
      <h2>Lig kuruldu 🎉</h2>
      <p><b>${esc(auth.currentUser.email)}</b> Google hesabı artık <b>yönetici</b>. Başka bir cihazdan da aynı Google hesabıyla giriş yapman yeterli.</p>
      <p>Menajerlerin davet linkleri <b>Yönetici</b> sayfasında.</p>
      <p><a class="btn ana" href="#/yonetici" data-is="kurulum-bitti">Yönetici sayfasına git</a></p>
    </div>`;
  }
  if (!googleMi()) {
    return `<div class="kart"><h2>Ligi kur</h2>
      <p>Bu lig henüz kurulmamış. Ligi kuran Google hesabı <b>yönetici</b> olur; önce Google hesabınla giriş yap.</p>
      <button class="btn ana google-dugme" data-is="google-giris">${GOOGLE_LOGO} Google ile giriş yap</button></div>`;
  }
  if (LIG.iceAktar === 'tbl') {
    if (!S.tblKaynak) {
      if (!S.tblKaynakYukleniyor) {
        S.tblKaynakYukleniyor = true;
        tblKaynakKadrolar().then(k => { S.tblKaynak = k; }).catch(e => { S.tblKaynak = { hata: e.message }; }).finally(ciz);
      }
      return '<p class="bos">Eski TBL Fantezi Ligi kadroları okunuyor…</p>';
    }
    if (S.tblKaynak.hata) return `<div class="kart hata-kutu">Eski TBL Fantezi Ligi okunamadı: ${esc(S.tblKaynak.hata)}</div>`;
    return `<div class="kart sira-sende">
      <h2>Ligi kur</h2>
      <p>Puan durumu, haftalık sonuçlar, takımlar ve kadrolar lig kurulunca açılır. Ligi kuran Google hesabı
      (<b>${esc(auth.currentUser.email)}</b>) <b>yönetici</b> olur.</p>
      <p>Eski TBL Fantezi Ligi'nin ${S.tblKaynak.takimlar.length} takımı, menajer adları ve <b>her haftanın kadrosu</b> aktarılır; geçmiş haftaların
      puanları değişmez. Kullanılan transfer hakları eski sitedeki değişikliklerden hesaplanır; sonra takım sayfasından düzeltebilirsin.
      Kurulunca menajerlerin davet linklerinin olduğu sayfa açılır.</p>
      <div class="form-izgara"><label for="k-ad">Lig adı</label><input type="text" id="k-ad" value="${esc(LIG.ad)}"></div>
      <p style="margin-top:16px"><button class="btn ana" data-is="tbl-kur">Ligi kur ve kadroları aktar</button></p></div>`;
  }
  const varsayilanHafta = S.index ? C.etkinHafta(S.index, 1) : 1;
  return `<div class="kart">
    <h2>Ligi kur</h2>
    <p>Bu lig henüz kurulmamış. Ligi kuran Google hesabı (<b>${esc(auth.currentUser.email)}</b>) <b>yönetici</b> olur. Takım adları ve menajerler sonradan Yönetici sayfasından girilir; kura çekilene kadar takım eklenip çıkarılabilir.</p>
    <div class="form-izgara">
      <label for="k-ad">Lig adı</label><input type="text" id="k-ad" value="${esc(LIG.ad)}">
      <label for="k-hafta">Puanlamanın başlayacağı ${LIG.kisa} haftası</label><input type="number" id="k-hafta" min="1" max="40" value="${varsayilanHafta}">
      <label for="k-sure">Seçim süresi (saniye)</label><input type="number" id="k-sure" min="5" max="600" value="90">
      <label for="k-takim">Takım sayısı</label><input type="number" id="k-takim" min="2" max="99" value="17">
    </div>
    <p style="margin-top:16px"><button class="btn ana" data-is="ligi-kur">Ligi kur</button></p>
  </div>`;
}

function girisLinki(kod) {
  return `${location.origin}${location.pathname}?davet=${encodeURIComponent(kod)}`;
}

// ---------- Draft ----------
function gorunumDraft() {
  const a = asama();
  const draftta = DRAFT_ASAMALARI.includes(a);
  const sekmeler = [
    draftta && ['oyuncular', 'Oyuncular'],
    draftta && benimTakimim() && ['istek', `İstek listem${S.istek.length ? ` (${S.istek.length})` : ''}`],
    ['tahta', 'Draft tahtası'],
    ['kadrolar', 'Kadrolar'],
    ['sira', 'Kura sırası'],
  ].filter(Boolean);
  if (!sekmeler.some(([id]) => id === S.ui.draftSekme)) S.ui.draftSekme = sekmeler[0][0];
  if (!draftta) secimleriDinle();
  let icerik = '';
  switch (S.ui.draftSekme) {
    case 'oyuncular': icerik = draftOyunculari(); break;
    case 'istek': icerik = istekListesiKarti(); break;
    case 'tahta': icerik = draftTahtasi(); break;
    case 'kadrolar': icerik = draftKadrolari(); break;
    case 'sira': icerik = kuraKarti(false); break;
  }
  const sekmeHtml = `<div class="sekmeler">${sekmeler.map(([id, ad]) => `<button data-is="draft-sekme" data-id="${id}" class="${S.ui.draftSekme === id ? 'aktif' : ''}">${ad}</button>`).join('')}</div>`;
  if (['draft', 'duraklatildi'].includes(a)) {
    return `<div class="draft-duzen">
      <aside class="draft-yan">${durumKarti()}${oneriKarti()}${yoneticiAraclari()}${sonSecimler()}${benimDraftim()}</aside>
      <section class="draft-ana">${sekmeHtml}${icerik}</section>
    </div>`;
  }
  return `${durumKarti()}${benimDraftim()}${sekmeHtml}${icerik}`;
}

// Önerilen seçim (kullanıcı 2026-12-04: yayındayken hızlı karar için, yalnız kurucunun takımına (config oneriTakimi); diğer
// yönetici takımları ve menajerler görmez).
// Değer: VP ortalaması ve son 3 maçın formu (0,6/0,4; 3 maçtan az oynayan biraz düşük). Sıradaki seçimime kadar diğer takımların
// en iyi müsait oyuncuları alacağı varsayılır; bir oyuncunun tipinde (Ön/Arka, Türk/yabancı) o arada kaybolacak değer de eklenir
// (beklersen o tipte daha zayıf oyuncu kalır). Yalnız kadro kuralına uyan oyuncular önerilir.
// Kupa değeri: oyuncunun 9 kategorideki maç başı katkısının z-skoru (kullanıcı 2026-12-04: "daha kapsamlı öneri").
// Referans: maç başı süresi en yüksek (takım × kadro boyu) oyuncu; yüzdeler "lig yüzdesinin üstünde atılan isabet / maç"
// (çok deneyen iyi şutör daha değerli), top kaybı tersine. Haftalık dosyalardan; hafta ya da havuz değişince yeniden hesaplanır.
let kupaOnbellek = null;
function kupaDegerleri() {
  const anahtar = `${Object.keys(S.haftalar).length}:${S.havuz.length}`;
  if (kupaOnbellek?.anahtar === anahtar) return kupaOnbellek;
  const T = new Map();
  for (const h of Object.values(S.haftalar)) for (const [pid, v] of Object.entries(h.oyuncular ?? {})) {
    if (!v.saniye || !S.havuzMap.has(pid) || !Array.isArray(v.uc)) continue;
    const t = T.get(pid) ?? { g: 0, sn: 0, sayi: 0, rib: 0, ast: 0, tc: 0, blk: 0, tk: 0, uc: [0, 0], sah: [0, 0], sa: [0, 0] };
    t.g += v.mac || 1; t.sn += v.saniye;
    for (const k of ['sayi', 'rib', 'ast', 'tc', 'blk', 'tk']) t[k] += v[k] ?? 0;
    for (const k of ['uc', 'sah', 'sa']) { t[k][0] += v[k]?.[0] ?? 0; t[k][1] += v[k]?.[1] ?? 0; }
    T.set(pid, t);
  }
  const oyuncular = [...T].filter(([, t]) => t.g >= 2);
  const refIds = [...oyuncular].sort((a, b) => b[1].sn / b[1].g - a[1].sn / a[1].g).slice(0, (S.ayar?.takimSayisi ?? 16) * kadroBoyu()).map(([pid]) => pid);
  const ref = refIds.map(pid => T.get(pid));
  const ortSd = xs => { const m = xs.reduce((s, x) => s + x, 0) / (xs.length || 1); return [m, Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length || 1)) || 1]; };
  const olcum = {};
  for (const kat of C.KUPA_KATEGORILERI) {
    let f;
    if (kat.yuzde) {
      const lig = ref.reduce((s, t) => s + t[kat.k][0], 0) / (ref.reduce((s, t) => s + t[kat.k][1], 0) || 1);
      f = t => (t[kat.k][0] - lig * t[kat.k][1]) / t.g;
    } else if (kat.k === 'uc') f = t => t.uc[0] / t.g;
    else f = t => t[kat.k] / t.g;
    const [m, sd] = ortSd(ref.map(f));
    olcum[kat.k] = t => ((f(t) - m) / sd) * (kat.az ? -1 : 1);
  }
  const z = new Map(oyuncular.map(([pid, t]) => {
    const zk = Object.fromEntries(C.KUPA_KATEGORILERI.map(kat => [kat.k, olcum[kat.k](t)]));
    return [pid, { zk, toplam: Object.values(zk).reduce((s, x) => s + x, 0), dk: t.sn / t.g / 60, g: t.g }];
  }));
  const [km, ks] = ortSd(refIds.map(pid => z.get(pid).toplam));
  kupaOnbellek = { anahtar, z, km, ks };
  return kupaOnbellek;
}

// Takımın kupa profili: kadrodaki oyuncuların kategori z-skorlarının ortalaması (artı güçlü, eksi zayıf)
function kupaProfili(tid) {
  const { z } = kupaDegerleri();
  const k = S.kadrolar[tid];
  const ids = [...(k?.as ?? []), ...(k?.yedek ?? [])].filter(p => z.has(p));
  if (!ids.length) return null;
  return Object.fromEntries(C.KUPA_KATEGORILERI.map(kat => [kat.k, ids.reduce((s, p) => s + z.get(p).zk[kat.k], 0) / ids.length]));
}

const ONERI_AGIRLIK = { vp: ['VP', 0.8], dengeli: ['Dengeli', 0.5], kupa: ['Kupa', 0.2] };
const oneriAgirligi = () => { try { const a = localStorage.getItem('potaAltiOneriAgirlik'); return ONERI_AGIRLIK[a] ? a : 'dengeli'; } catch { return 'dengeli'; } };

// Önerilen seçimler. Değer = ağırlık × VP değeri + (1 − ağırlık) × kupa değeri (ikisi de havuzda standartlaştırılmış):
//  · VP değeri: sezon VP ort. %60 + son 3 maç %40 (3 maçtan az oynayan %15 düşük)
//  · kupa değeri: 9 kategori z-skoru toplamı + takımın zayıf kategorilerini kapatana ek
//  · az süre alan (maç başı 15 dk altı) biraz düşer
// Sonra sıram tekrar gelene kadar aynı tipte (Ön/Arka × Türk/yabancı) kaybolacak değerin yarısı eklenir; kadro kuralına uymayan önerilmez.
function onerilenSecimler(tid, adet = 5) {
  const d = S.durum;
  const sira = d.secimSirasi ?? [];
  const simdi = sira.indexOf(tid, d.secimNo);
  if (simdi < 0 || !S.havuz.length) return { liste: [], arada: 0, kac: -1 };
  const sahip = sahipler();
  const izin = izinliTipler(tid);
  const w = ONERI_AGIRLIK[oneriAgirligi()][1];
  const { z, km, ks } = kupaDegerleri();
  const profil = kupaProfili(tid);
  // Zayıf kategoriler: takım ortalamasının en altındaki 3 (en az 2 oyuncu varken)
  const kadroSay = [...(S.kadrolar[tid]?.as ?? []), ...(S.kadrolar[tid]?.yedek ?? [])].length;
  const zayif = profil && kadroSay >= 2 ? Object.entries(profil).sort((a, b) => a[1] - b[1]).slice(0, 3).filter(([, v]) => v < 0.3).map(([k]) => k) : [];
  const vpHam = o => {
    const f = formBilgisi(o.id);
    const v = f ? 0.6 * (o.vpOrt ?? 0) + 0.4 * f.ort : (o.vpOrt ?? 0);
    return (o.mac ?? 0) < 3 ? v * 0.85 : v;
  };
  const musaitHam = S.havuz.filter(o => !sahip.has(o.id));
  const vpler = musaitHam.map(vpHam);
  const vm = vpler.reduce((s, x) => s + x, 0) / (vpler.length || 1);
  const vs = Math.sqrt(vpler.reduce((s, x) => s + (x - vm) ** 2, 0) / (vpler.length || 1)) || 1;
  const musait = musaitHam.map((o, i) => {
    const vpZ = (vpler[i] - vm) / vs;
    const kz = z.get(o.id);
    const ihtiyac = kz ? zayif.filter(k => kz.zk[k] > 0.5) : [];
    const kupaZ = kz ? (kz.toplam - km) / ks + 0.15 * ihtiyac.reduce((s, k) => s + kz.zk[k], 0) : vpZ * 0.8;
    const azSure = kz && kz.dk < 15 ? 0.25 : 0;
    const v = 10 * (w * vpZ + (1 - w) * kupaZ - azSure);
    const guclu = kz ? C.KUPA_KATEGORILERI.filter(k => kz.zk[k.k] >= 1).sort((a, b) => kz.zk[b.k] - kz.zk[a.k]).slice(0, 3).map(k => k.kisa) : [];
    return { o, v, t: C.tipi(o.mevki, o.turk), vpHam: vpler[i], kupa: kz ? (kz.toplam - km) / ks : null, guclu, ihtiyac, dk: kz?.dk };
  }).sort((a, b) => b.v - a.v);
  const sonraki = sira.indexOf(tid, simdi + 1);
  const arada = sonraki < 0 ? 0 : sonraki - simdi - 1;
  const once = simdi - d.secimNo;
  const kalan = musait.slice(once);
  const gidecek = {};
  for (const x of kalan.slice(1, 1 + arada)) gidecek[x.t] = (gidecek[x.t] ?? 0) + 1;
  const tipte = t => kalan.filter(x => x.t === t);
  const yerine = t => { const l = tipte(t); return l[Math.min(gidecek[t] ?? 0, l.length - 1)]?.v ?? 0; };
  const liste = kalan.filter(x => izin.includes(x.t))
    .map(x => { const kayip = Math.max(0, x.v - yerine(x.t)); return { ...x, kayip, puan: x.v + 0.5 * kayip }; })
    .sort((a, b) => b.puan - a.puan).slice(0, adet);
  return { liste, arada, kac: once, profil, zayif };
}
function oneriKarti() {
  const tid = benimTakimim();
  const d = S.durum;
  if (!yonetici() || !tid || tid !== LIG.oneriTakimi || !['draft', 'duraklatildi'].includes(d?.asama)) return '';
  const k = S.kadrolar[tid];
  if ([...(k?.as ?? []), ...(k?.yedek ?? [])].length >= kadroBoyu()) return '';
  tumHaftalariYukle();
  const { liste, kac, profil, zayif } = onerilenSecimler(tid);
  if (!liste.length) return '';
  const benim = siradakiTakim() === tid && d.asama === 'draft' && !hazirlikMs();
  const ag = oneriAgirligi();
  const kisa = kk => C.KUPA_KATEGORILERI.find(x => x.k === kk)?.kisa ?? kk;
  return `<div class="kart oneri-kart"><h3>💡 Önerilen seçim <span class="soluk kucuk">${benim ? 'sıra sende' : `${kac} seçim sonra`} · yalnız sana</span></h3>
    <div class="oneri-agirlik">${Object.entries(ONERI_AGIRLIK).map(([a, [ad]]) => `<button class="${a === ag ? 'aktif' : ''}" data-is="oneri-agirlik" data-id="${a}">${ad}</button>`).join('')}</div>
    ${liste.map((x, i) => `<div class="oneri-satir"><span class="oneri-no">${i + 1}</span><span class="oneri-ad">${oyuncuAdi(x.o.id)}
      <span class="oneri-bilgi"><i>VP ${sayi(x.o.vpOrt ?? 0)}</i>${x.kupa != null ? (() => { const kp = Math.round(x.kupa * 10) / 10 || 0; return `<i class="${kp > 0 ? 'art' : kp < 0 ? 'eks' : ''}">Kupa ${kp > 0 ? '+' : ''}${sayi(kp)}</i>`; })() : ''}${x.guclu.length ? `<i>${x.guclu.join(' ')}</i>` : ''}${x.ihtiyac.length ? `<i class="art">ihtiyaç ${x.ihtiyac.map(kisa).join(' ')}</i>` : ''}${x.dk != null && x.dk < 15 ? `<i class="eks">${Math.round(x.dk)} dk</i>` : ''}${x.kayip >= 1 ? `<i class="eks">beklersen −${sayi(x.kayip)}</i>` : ''}</span></span>
      ${benim ? `<button class="btn kucuk ana" data-is="sec" data-id="${x.o.id}">Seç</button>` : ''}</div>`).join('')}
    ${profil ? `<div class="kupa-profil">${C.KUPA_KATEGORILERI.map(kat => { const v = profil[kat.k]; const g = Math.max(-1.5, Math.min(1.5, v));
      return `<div class="${zayif.includes(kat.k) ? 'zayif' : ''}" title="${kat.ad}: ${v >= 0 ? '+' : ''}${sayi(v)}"><span class="kp-cubuk"><i style="height:${Math.round(Math.abs(g) / 1.5 * 50)}%" class="${v >= 0 ? 'art' : 'eks'}"></i></span><small>${kat.kisa}</small></div>`; }).join('')}</div>` : ''}
  </div>`;
}

// Draft sırasında yöneticilerin araç kutusu
function yoneticiAraclari() {
  if (!yonetici()) return '';
  const d = S.durum;
  const durdu = d.asama === 'duraklatildi';
  if (hazirlikMs()) {
    return `<div class="kart yonetici-araclari"><h3>Yönetici araçları <a class="btn kucuk" href="?yayin=1" target="_blank" rel="noopener" title="YouTube/OBS için tam ekran draft">📺 Yayın ekranı</a></h3>
    <div class="satir"><button class="btn ana kucuk" data-is="hazirlik-bitir">▶ Hazırlığı bitir, şimdi başlat</button></div></div>`;
  }
  return `<div class="kart yonetici-araclari"><h3>Yönetici araçları <a class="btn kucuk" href="?yayin=1" target="_blank" rel="noopener" title="YouTube/OBS için tam ekran draft">📺 Yayın ekranı</a></h3>
    <div class="satir">
      ${durdu ? '<button class="btn ana kucuk" data-is="devam">▶ Devam ettir</button>' : '<button class="btn kucuk" data-is="duraklat">⏸ Duraklat</button>'}
      <button class="btn kucuk" data-is="saat-ekle">+30 sn</button>
      <button class="btn kucuk" data-is="saat-bastan">⟲ Saati baştan başlat</button>
      ${d.secimNo > 0 ? '<button class="btn kucuk tehlike" data-is="geri-al">↶ Son seçimi geri al</button>' : ''}
    </div>
    <p class="kucuk soluk" style="margin:8px 0 0">Sıradaki takım adına seçmek için oyuncu listesinde <b>Seç</b>'e bas. Yapılmış bir seçimi değiştirmek için <b>Draft tahtası</b>'nda o seçime dokun.</p>
  </div>`;
}

const duzenlenebilir = () => yonetici() && ['draft', 'duraklatildi', 'kadro'].includes(asama());
const kuralTablosu = () => (kadroTablosu ??= C.kadroTablosu(kural()));

// Yapılmış seçimin yerine konacak oyuncu kadro kuralını bozuyor mu
function duzeltSorunu(s, o) {
  const k = S.kadrolar[s.takim];
  const tip = { ...k.tip };
  tip[C.tipi(s.mevki, s.turk)] -= 1;
  tip[C.tipi(o.mevki, o.turk)] += 1;
  return kuralTablosu()[C.tipAnahtari(tip)] ? null : 'Bu takımın kadro kuralını bozar (mevki ya da Türk oyuncu)';
}

function duzeltPaneli() {
  const n = S.ui.duzeltNo;
  const s = S.secimler[n];
  if (n == null || !s || !duzenlenebilir()) return '';
  const sahip = sahipler();
  const ara = aramaNorm(S.ui.duzeltAra);
  const adaylar = S.havuz.filter(o => !sahip.has(o.id) && (!ara || aramaNorm(o.ad).includes(ara))).slice(0, 12);
  return `<div class="kart sira-sende"><div class="baslik-satir"><h3>${n + 1}. seçimi değiştir</h3><button class="btn kucuk" data-is="duzelt-vazgec">Vazgeç</button></div>
    <p style="margin-top:0">${esc(takimAdi(s.takim))}: <b>${esc(s.ad)}</b> yerine kimi koymak istiyorsun? Sıra ve saat değişmez; çıkan oyuncu boşa düşer.</p>
    <input type="search" id="duzelt-ara" data-ui="duzeltAra" placeholder="Oyuncu ara" value="${esc(S.ui.duzeltAra)}" style="width:100%">
    <div class="tablo-kap"><table>${adaylar.map(o => {
      const sorun = duzeltSorunu(s, o);
      return `<tr><td>${esc(o.ad)} ${mevkiRozeti(o.mevki)}${trRozeti(o)}</td><td class="kucuk">${bslTakimHucre(o)}</td><td class="sayi">${sayi(o.vpOrt)}</td>
        <td class="sayi"><button class="btn kucuk ${sorun ? '' : 'ana'}" data-is="duzelt-onay" data-id="${o.id}" ${sorun ? `disabled title="${sorun}"` : ''}>Bununla değiştir</button></td></tr>`;
    }).join('') || '<tr><td class="bos">Oyuncu bulunamadı</td></tr>'}</table></div></div>`;
}

// Bilgisayarın yan panelinde son seçimler (ana ekranda draftı izleyenler için)
function sonSecimler() {
  const n = S.durum.secimNo;
  const liste = [];
  for (let i = n - 1; i >= 0 && liste.length < 6; i--) if (S.secimler[i]) liste.push(S.secimler[i]);
  if (!liste.length) return '';
  return `<div class="kart son-secimler-kart"><h3>Son seçimler</h3><ol class="son-secimler">${liste.map(s => `<li>
    <span class="no">${s.no + 1}</span>
    <span><b>${esc(s.ad)}</b>${s.mevki ? ` ${mevkiRozeti(s.mevki)}` : ''}${trRozeti(s)}${s.otomatik ? ' <span class="rozet oto">oto</span>' : ''}
      <br><span class="soluk kucuk">${esc(takimAdi(s.takim))} · ${esc(oyuncu(s.oyuncu).takimKod || s.bslTakim)}</span></span></li>`).join('')}</ol></div>`;
}

function durumKarti() {
  const d = S.durum;
  const toplam = d.toplamSecim;
  switch (d.asama) {
    case 'kurulum':
      return `<div class="kart draft-hero">
        <div class="hero-etiket">${esc(LIG.kisa)} FANTEZİ DRAFT</div>
        <h2>Kura bekleniyor</h2>
        <div class="hero-kutular">
          <div><b>${S.ayar.takimSayisi}</b><small>takım</small></div>
          <div><b>${kadroBoyu()}</b><small>tur</small></div>
          <div><b>${sureMetni(S.ayar.secimSuresi)}</b><small>seçim süresi</small></div>
          ${hazirlikSuresi() ? `<div><b>${sureMetni(hazirlikSuresi())}</b><small>hazırlık</small></div>` : ''}
        </div>
        <p class="hero-alt">Sıra kurada canlı açılır.${benimTakimim() ? ' İstek listeni şimdiden kurabilirsin.' : ''} <a href="#/kurallar">Kurallar ›</a></p></div>`;
    case 'kura':
      return kuraKarti(true);
    case 'draft':
    case 'duraklatildi': {
      const n = d.secimNo;
      const tid = d.secimSirasi[n];
      const { tur, turSecimi } = C.secimBilgisi(n, S.ayar.takimSayisi);
      const benimSiram = tid === benimTakimim();
      const sonrakiler = d.secimSirasi.slice(n + 1, n + 6);
      const kisit = secimKisiti(tid);
      if (hazirlikMs()) {
        return `<div class="kart saat-kart">
        <div class="soluk saat-ust">Draft başlıyor · ilk seçim: ${benimSiram ? 'sende' : esc(takimAdi(tid))}</div>
        <div id="sayac" class="sayac">--:--</div>
        <div class="cubuk"><div id="cubuk" style="width:100%"></div></div>
        ${benimTakimim() ? '<div class="uyari-kutu">İstek listeni kur: oyuncuların yanındaki ☆ ile ekle.</div>' : ''}
      </div>`;
      }
      return `<div class="kart saat-kart ${benimSiram ? 'sira-sende' : ''}">
        <div class="soluk saat-ust">Tur ${tur} · ${turSecimi}. seçim · Genel ${n + 1}/${toplam}</div>
        <div class="siradaki">${benimSiram ? 'Sıra sende!' : esc(takimAdi(tid))}</div>
        ${S.takimlar[tid]?.menajer && !benimSiram ? `<div class="soluk saat-menajer">${esc(S.takimlar[tid].menajer)}</div>` : ''}
        <div id="sayac" class="sayac">--:--</div>
        <div class="cubuk"><div id="cubuk" style="width:100%"></div></div>
        ${d.asama === 'duraklatildi' ? '<div class="uyari-kutu">Draft yönetici tarafından duraklatıldı.</div>' : ''}
        ${kisit ? `<div class="uyari-kutu">Kadro kuralı gereği ${benimSiram ? `bu seçimde ${kisit} seçebilirsin` : `bu takım ${kisit} seçebilir`}.</div>` : ''}
        ${(() => { const ben = benimTakimim(); const i = ben && !benimSiram ? d.secimSirasi.indexOf(ben, n) : -1;
          return i > n ? `<div class="saat-sen">Senin sıran: <b>${i - n} seçim sonra</b></div>` : ''; })()}
        ${sonrakiler.length ? `<div class="sonraki saat-sonraki"><span class="soluk" style="border:0;background:none">Sıradakiler:</span>${sonrakiler.map(t => `<span class="${t === benimTakimim() ? 'rozet uyari' : ''}">${esc(takimAdi(t))}</span>`).join('')}</div>` : ''}
      </div>`;
    }
    case 'kadro':
      return `<div class="kart"><h2>Draft tamamlandı 🎉</h2>
        <p>Sezon başlayana kadar her takım As/Yedek dizilişini <a href="#/kadrom">Takımım</a> sayfasından serbestçe kurabilir
        (oyuncular mevkilerine göre yerleştirildi). Yönetici sezonu başlatınca dizilişler kilitlenir.</p>
        ${LIG.kupa && yonetici() && !d.kupaAciklama ? '<p><button class="btn ana" data-is="draft-bitir">🏁 Draftı bitir</button> <span class="soluk kucuk ipucu">Kupa eşleşmeleri açılır, yayın ekranında da.</span></p>' : ''}
        ${LIG.kupa && d.kupaAciklama ? `<p><a href="#/kupa">🥇 ${esc(LIG.kupa.ad)} eşleşmeleri ›</a></p>` : ''}
        ${yonetici() ? '<p style="margin-bottom:0"><button class="btn ana" data-is="ekran" data-id="lig">Herkesi lig ekranına geçir →</button> <span class="soluk kucuk">Puan durumu, takımlar, boştakiler… İstediğin an "Draft ekranı" düğmesiyle geri dönebilirsin.</span></p>' : ''}</div>`;
    default:
      return '';
  }
}

function sureMetni(sn) {
  return sn % 60 === 0 ? `${sn / 60} dk` : sn > 60 ? `${Math.floor(sn / 60)} dk ${sn % 60} sn` : `${sn} sn`;
}

function sayacGuncelle() {
  const el = document.getElementById('sayac');
  if (!el || !S.durum) return;
  const d = S.durum;
  const hz = hazirlikMs();
  let kalan = d.asama === 'duraklatildi' ? (d.kalanSure ?? 0) * 1000 : hz || kalanMs();
  if (kalan == null) return;
  kalan = Math.max(0, kalan);
  const sn = Math.ceil(kalan / 1000);
  el.textContent = `${Math.floor(sn / 60)}:${String(sn % 60).padStart(2, '0')}`;
  el.classList.toggle('az', sn <= 10);
  const cubuk = document.getElementById('cubuk');
  if (cubuk) cubuk.style.width = `${Math.min(100, (kalan / ((hz ? hazirlikSuresi() : d.saatSure) * 1000)) * 100)}%`;
}

function kuraAcilan() {
  const d = S.durum;
  if (!d?.sira) return 0;
  if (d.asama !== 'kura' || !d.kuraZamani?.toMillis) return d.sira.length;
  return Math.max(0, Math.min(d.sira.length, Math.floor((simdi() - d.kuraZamani.toMillis()) / KURA_ARALIK_MS) + 1));
}

function kuraKarti(canli) {
  const d = S.durum;
  if (!d.sira) return '<div class="kart"><p class="bos">Kura henüz çekilmedi.</p></div>';
  const T = d.sira.length;
  const acilan = kuraAcilan();
  const bitti = acilan >= T;
  // Menajer kendi takımını listede işaretli görür (kullanıcı 2026-12-04)
  const benSira = d.sira.indexOf(benimTakimim());
  const benAcik = benSira >= 0 && benSira >= T - acilan;
  return `<div class="kart">
    <h2>${canli && !bitti ? 'Kura çekiliyor…' : 'Draft sırası'}</h2>
    ${benAcik ? `<p class="kura-ben">Sen <b>${benSira + 1}.</b> sıradasın.</p>` : ''}
    <ol class="kura">${d.sira.map((tid, i) => {
      const acik = i >= T - acilan;
      const yeni = canli && i === T - acilan;
      return acik
        ? `<li class="${yeni ? 'yeni' : ''} ${tid === benimTakimim() ? 'ben' : ''}"><span class="no">${i + 1}</span><span><b>${esc(takimAdi(tid))}</b>${S.takimlar[tid]?.menajer ? `<br><span class="soluk kucuk">${esc(S.takimlar[tid].menajer)}</span>` : ''}</span></li>`
        : `<li class="gizli"><span class="no">${i + 1}</span><span>?</span></li>`;
    }).join('')}</ol>
    ${canli && bitti ? '<p style="margin-bottom:0">Draft, yönetici başlatınca başlayacak.</p>' : ''}
  </div>`;
}

function benimDraftim() {
  const tid = benimTakimim();
  if (!tid || !DRAFT_ASAMALARI.includes(asama())) return '';
  const k = S.kadrolar[tid];
  const oyuncular = [...(k?.as ?? []), ...(k?.yedek ?? [])];
  const benimSiralarim = (S.durum.secimSirasi ?? []).map((t, i) => (t === tid ? i : -1)).filter(i => i >= S.durum.secimNo);
  const siradaki = benimSiralarim[0];
  return `<div class="kart">
    <div class="baslik-satir"><h3>${esc(takimAdi(tid))} <span class="soluk kucuk">${oyuncular.length}/${kadroBoyu()}</span></h3>
    ${siradaki != null && S.durum.asama !== 'kurulum' ? `<span class="soluk kucuk">Sıradaki seçimin: ${siradaki + 1}. seçim${siradaki > S.durum.secimNo ? ` (${siradaki - S.durum.secimNo} seçim sonra)` : ''}</span>` : ''}</div>
    ${secimKisiti(tid) && oyuncular.length < kadroBoyu() && siradakiTakim() !== tid ? `<div class="uyari-kutu kucuk">Sıradaki seçiminde ${secimKisiti(tid)} seçebilirsin.</div>` : ''}
    ${kadroYuvalari(k)}
    ${oyuncular.length < kadroBoyu() ? `<p class="kucuk soluk" style="margin:6px 0 0">${S.istek.length
      ? `İstek listende ${S.istek.length} oyuncu${istekUygunlar(tid).length ? ` · ${istekUygunlar(tid).length} uygun` : ' · şu an uygun oyuncu yok'}`
      : ''}${S.istek.length ? ' · ' : ''}<a href="#" data-is="draft-sekme" data-id="istek">${S.istek.length ? 'Listeyi düzenle' : 'İstek listeni hazırla'}</a></p>` : ''}
  </div>`;
}

// Takımım kartında kadro: As (Ön/Arka yerleri) ve Yedek yuvaları; boş yuvada gereken mevki yazar
function kadroYuvalari(k) {
  const as = k?.as ?? [];
  const yedek = k?.yedek ?? [];
  const yuva = (pid, etiket) => {
    if (!pid) return `<div class="yuva bos"><span>${etiket}</span></div>`;
    const o = oyuncu(pid);
    return `<a class="yuva dolu mv-${mevki(pid)}" href="#/oyuncu/${esc(pid)}" title="${esc(o.ad)}">${avatar(o)}<span class="yuva-ad">${esc(soyad(o.ad))}</span>${o.turk ? '<i class="yuva-tr">TR</i>' : ''}</a>`;
  };
  const doldur = (liste, adet, etiket) => Array.from({ length: Math.max(adet, liste.length) }, (_, i) => yuva(liste[i], etiket)).join('');
  let asHtml;
  if (mevkilerHazir()) {
    const on = as.filter(p => mevki(p) === 'on');
    asHtml = doldur(on, S.ayar.asOn ?? 3, 'Ön') + doldur(as.filter(p => mevki(p) !== 'on'), S.ayar.asArka ?? 2, 'Arka');
  } else asHtml = doldur(as, S.ayar.asSayisi ?? 5, 'As');
  const tr = l => l.some(turkMu);
  const isaret = (ad, l) => `<span class="tr-sart ${tr(l) ? 'tamam' : ''}">${ad} TR ${tr(l) ? '✓' : '–'}</span>`;
  return `<div class="yuvalar">
    <div class="yuva-baslik"><span>As</span>${LIG.kural !== 'tbl' ? isaret('As', as) : ''}</div><div class="yuva-satir">${asHtml}</div>
    <div class="yuva-baslik"><span>Yedek</span>${LIG.kural !== 'tbl' ? isaret('Yedek', yedek) : ''}</div><div class="yuva-satir">${doldur(yedek, S.ayar.yedekSayisi ?? 2, 'Yedek')}</div>
  </div>`;
}

// İstek listesinde, süre dolarsa seçilebilecek oyuncular: müsait ve kadro kuralına uyanlar. Süre dolunca bunlardan
// RASTGELE biri seçilir (kullanıcı 2026-11-26: liste sırası önemli değil)
function istekUygunlar(tid, liste = S.istek) {
  const sahip = sahipler();
  const izin = izinliTipler(tid);
  return liste.map(id => S.havuzMap.get(id)).filter(o => o && !sahip.has(o.id) && izin.includes(C.tipi(o.mevki, o.turk)));
}

function istekListesiKarti() {
  const tid = benimTakimim();
  const sahip = sahipler();
  const izin = izinliTipler(tid);
  const liste = S.istek.map(id => S.havuzMap.get(id) ?? { ...oyuncu(id), mevki: mevki(id) });
  return `<div class="kart"><h3>İstek listem</h3>
    ${liste.length ? `<ol class="istek-liste">${liste.map((o, i) => {
      const kimde = sahip.get(o.id);
      const engel = !kimde && !izin.includes(C.tipi(o.mevki, o.turk));
      return `<li class="${kimde ? 'alindi' : ''}"><span>${esc(o.ad)} ${mevkiRozeti(o.mevki)}${trRozeti(o)} <span class="bsl">${esc(o.takimKod || o.takim || '')}</span>
          ${kimde ? `<span class="soluk kucuk">· ${esc(takimAdi(kimde))} aldı</span>` : engel ? '<span class="soluk kucuk">· şu an kadro kuralına uymuyor</span>' : ''}</span>
        <span class="satir" style="flex-wrap:nowrap">
          <button class="btn kucuk" data-is="istek" data-id="${o.id}" title="Listeden çıkar">✕</button></span></li>`;
    }).join('')}</ol>` : '<p class="soluk" style="margin:0">Listen boş.</p>'}
    ${liste.some(o => sahip.has(o.id)) ? '<button class="btn kucuk" data-is="istek-temizle" style="margin-top:8px">Alınanları listeden çıkar</button>' : ''}
  </div>`;
}

function draftOyunculari() {
  if (!S.havuz.length) {
    return `<div class="kart"><p class="bos">Oyuncu listesi henüz yüklenmedi.${yonetici() ? ' Yönetici sayfasından "Oyuncu havuzunu yükle"ye bas.' : ''}</p></div>`;
  }
  const d = S.durum;
  const sahip = sahipler();
  const tid = siradakiTakim();
  const secebilir = d.asama === 'draft' && tid && (tid === benimTakimim() || yonetici()) && !hazirlikMs();
  const izin = tid ? izinliTipler(tid) : C.TIPLER;
  const kisit = tid && secimKisiti(tid);
  const ara = aramaNorm(S.ui.ara);
  const bslTakimlar = [...new Set(S.havuz.map(o => o.takim))].sort((a, b) => a.localeCompare(b, 'tr'));
  const liste = S.havuz.filter(o => (S.ui.alinanlar || !sahip.has(o.id))
    && (!S.ui.sadeceTurk || o.turk)
    && (!S.ui.mevkiFiltre || o.mevki === S.ui.mevkiFiltre)
    && (!S.ui.bslTakim || o.takim === S.ui.bslTakim)
    && (!ara || aramaNorm(o.ad).includes(ara)));
  const musait = S.havuz.filter(o => !sahip.has(o.id)).length;
  tumHaftalariYukle(); // form ve rakibin verdirdiği VP için oynanmış haftalar
  const fiksturler = new Map(liste.map(o => [o.id, fikstur(o)]));
  const formlar = new Map(liste.map(o => [o.id, formBilgisi(o.id)]));
  const beklentiler = new Map(liste.map(o => [o.id, beklenti(o, fiksturler.get(o.id))]));
  const v = verilenVp();
  const kolaylik = o => { const r = fiksturler.get(o.id).filter(x => x.sira); return r.length ? r.reduce((t, x) => t + x.sira, 0) / r.length : 99; };
  const SIRALAR = { vp: ['VP ortalaması', (a, b) => a.sira - b.sira], form: ['Form (son 3 maç)', (a, b) => (formlar.get(b.id)?.ort ?? -99) - (formlar.get(a.id)?.ort ?? -99)],
    beklenti: ['3 haftalık beklenti', (a, b) => beklentiler.get(b.id) - beklentiler.get(a.id)],
    fikstur: ['Kolay fikstür', (a, b) => kolaylik(a) - kolaylik(b) || a.sira - b.sira] };
  const sirala = SIRALAR[S.ui.draftSira] ? S.ui.draftSira : 'vp';
  liste.sort(SIRALAR[sirala][1]);
  const haftalar = gelecekHaftalar();
  return `<div class="kart">
    <div class="satir" style="margin-bottom:10px">
      <input type="search" id="ara" data-ui="ara" placeholder="Oyuncu ara" value="${esc(S.ui.ara)}" class="ara">
      <select id="f-takim" data-ui="bslTakim"><option value="">Bütün ${LIG.kisa} takımları</option>${bslTakimlar.map(t => `<option ${t === S.ui.bslTakim ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      ${mevkilerHazir() ? `<select id="f-mevki" data-ui="mevkiFiltre"><option value="">Ön + Arka</option><option value="on" ${S.ui.mevkiFiltre === 'on' ? 'selected' : ''}>Sadece Ön</option><option value="arka" ${S.ui.mevkiFiltre === 'arka' ? 'selected' : ''}>Sadece Arka</option></select>` : ''}
      <label class="secenek"><input type="checkbox" id="f-turk" data-ui="sadeceTurk" ${S.ui.sadeceTurk ? 'checked' : ''}> Sadece Türkler</label>
      <label class="secenek"><input type="checkbox" id="f-alinan" data-ui="alinanlar" ${S.ui.alinanlar ? 'checked' : ''}> Seçilenleri de göster</label>
      <select id="f-draft-sira" data-ui="draftSira" title="Sıralama">${Object.entries(SIRALAR).map(([k, [ad]]) => `<option value="${k}" ${k === sirala ? 'selected' : ''}>Sırala: ${ad}</option>`).join('')}</select>
    </div>
    <p class="kucuk soluk ipucu">${musait} müsait oyuncu</p>
    <div class="tablo-kap"><table class="draft-havuz">
      <thead><tr><th class="sayi c-no">#</th><th>Oyuncu</th><th class="c-takim">${LIG.kisa} takımı</th><th class="sayi dar-gizle">Maç</th><th class="sayi">VP ort.</th><th class="sayi" title="Son 3 maçın VP ortalaması">Form</th><th title="${haftalar.map(hf).join(', ')}. haftaların rakipleri · yeşil kolay, kırmızı zor, @ deplasman">Fikstür</th><th class="sayi" title="Bu 3 haftada tahmini toplam VP">Beklenti</th><th></th></tr></thead>
      <tbody>${liste.slice(0, 300).map(o => {
        const kimde = sahip.get(o.id);
        const engel = !izin.includes(C.tipi(o.mevki, o.turk));
        return `<tr class="${kimde ? 'alindi' : ''}">
          <td class="sayi soluk c-no">${o.sira}</td>
          <td class="c-oy"><div class="oy">${benimTakimim() && !kimde ? `<button class="yildiz ${S.istek.includes(o.id) ? 'acik' : ''}" data-is="istek" data-id="${o.id}" title="${S.istek.includes(o.id) ? 'İstek listemden çıkar' : 'İstek listeme ekle'}">${S.istek.includes(o.id) ? '★' : '☆'}</button>` : ''}${avatar(o)}
            <div class="oy-yazi"><a href="#/oyuncu/${o.id}" class="oyuncu-link">${esc(o.ad)}</a><div class="oy-alt">${mevkiRozeti(o.mevki)}${trRozeti(o)}<span class="oy-takim">${miniLogo(o.takim)}${esc(o.takimKod || '')}</span></div></div></div></td>
          <td class="c-takim"><span class="bsl-takim" title="${esc(baslik(o.takim))}">${miniLogo(o.takim)}<span class="tam">${takimLinki(o.takim)}</span><span class="kod">${esc(o.takimKod || '')}</span></span></td>
          <td class="sayi dar-gizle c-mac">${o.mac}</td><td class="sayi c-vp" data-e="VP ort."><b>${sayi(o.vpOrt)}</b></td><td class="sayi c-form" data-e="Form">${formHtml(formlar.get(o.id))}</td>
          <td class="c-fik">${fiksturHtml(fiksturler.get(o.id))}</td><td class="sayi c-bek" data-e="Beklenti">${v.n ? sayi(beklentiler.get(o.id)) : '–'}</td>
          <td class="sayi c-sec">${kimde ? `<span class="kucuk">${esc(takimAdi(kimde))}</span>`
            : secebilir ? `<button class="btn kucuk ${engel ? '' : 'ana'}" data-is="sec" data-id="${o.id}" ${engel ? `disabled title="Kadro kuralı: ${kisit}"` : ''}>Seç</button>` : ''}</td>
        </tr>`;
      }).join('') || '<tr><td colspan="9" class="bos">Oyuncu bulunamadı</td></tr>'}</tbody>
    </table></div>
  </div>`;
}

function draftTahtasi() {
  const d = S.durum;
  if (!d.sira) return '<div class="kart"><p class="bos">Kura çekilince draft tahtası burada görünür.</p></div>';
  const T = d.sira.length;
  const turlar = d.toplamSecim / T;
  let satirlar = '';
  for (let r = 0; r < turlar; r++) {
    let hucreler = '';
    for (let c = 0; c < T; c++) {
      const p = r % 2 === 0 ? c : T - 1 - c;
      const n = r * T + p;
      const s = S.secimler[n];
      const simdiki = ['draft', 'duraklatildi'].includes(d.asama) && n === d.secimNo;
      const sinif = [simdiki && 'simdi', !s && 'bos-hucre', d.sira[c] === benimTakimim() && 'ben', s && duzenlenebilir() && 'tikla',
        S.ui.duzeltNo === n && 'duzeltilen'].filter(Boolean).join(' ');
      hucreler += `<td class="${sinif}" ${s && duzenlenebilir() ? `data-is="duzelt" data-id="${n}" title="Bu seçimi değiştir"` : ''}><span class="soluk">${n + 1}.</span> ${s
        ? `${esc(s.ad)}${s.mevki ? ` ${mevkiRozeti(s.mevki)}` : ''}${trRozeti(s)}${s.otomatik ? ' <span class="rozet oto" title="Süre doldu, otomatik seçildi">oto</span>' : ''}${s.duzeltildi ? ' <span class="rozet" title="Yönetici değiştirdi">düzeltildi</span>' : ''}<div class="bsl">${esc(oyuncu(s.oyuncu).takimKod || s.bslTakim)}</div>`
        : simdiki ? '<b>seçiyor…</b>' : ''}</td>`;
    }
    satirlar += `<tr><th>${r + 1}. tur ${r % 2 === 0 ? '→' : '←'}</th>${hucreler}</tr>`;
  }
  return `${duzeltPaneli()}<div class="kart"><div class="tablo-kap"><table class="tahta">
    <thead><tr><th></th>${d.sira.map((t, i) => `<th>${i + 1}. ${esc(takimAdi(t))}</th>`).join('')}</tr></thead>
    <tbody>${satirlar}</tbody></table></div></div>`;
}

function draftKadrolari() {
  const sira = S.durum.sira ?? takimlar().map(t => t.id);
  return `<div class="izgara">${sira.map(tid => takimKarti(tid)).join('')}</div>`;
}

function takimKarti(tid, ek = '') {
  const t = S.takimlar[tid];
  const k = S.kadrolar[tid] ?? { as: [], yedek: [] };
  const satir = (p, rol) => `<li><span>${oyuncuAdi(p, { link: true })}</span><span><span class="rozet ${rol}">${rol === 'as' ? 'As' : 'Yedek'}</span> <span class="soluk kucuk">${sayi(oyuncu(p).vpOrt)}</span></span></li>`;
  const bos = kadroBoyu() - k.as.length - k.yedek.length;
  return `<div class="kart ${tid === benimTakimim() ? 'sira-sende' : ''}">
    <div class="baslik-satir"><h3><a href="#/takim/${tid}">${esc(t?.ad ?? tid)}</a></h3><span class="soluk kucuk">${esc(t?.menajer ?? '')}</span></div>
    ${ek}
    <ul class="oyuncu-liste">${k.as.map(p => satir(p, 'as')).join('')}${k.yedek.map(p => satir(p, 'yedek')).join('')}
    ${bos > 0 ? Array.from({ length: bos }, () => '<li class="soluk"><span>—</span></li>').join('') : ''}</ul>
  </div>`;
}

// ---------- Puanlama ----------
// Başlamış bir puanlama haftasının dosyası gelmemişse (ağ hatası, yükleme sırası) yeniden yüklenir; yoksa genel klasman eksik kalır
function eksikHaftalariTamamla() {
  if (!S.index || !S.ayar || S.haftalarYukleniyor || Date.now() - (S.sonTamamlama ?? 0) < 15000) return;
  const t = simdi();
  const eksik = S.index.haftalar.filter(h => h.hafta >= S.ayar.baslangicHaftasi && h.ilkMac && new Date(h.ilkMac).getTime() <= t && !S.haftalar[h.hafta]);
  if (!eksik.length) return;
  S.sonTamamlama = Date.now();
  S.haftalarYukleniyor = true;
  Promise.all(eksik.map(h => VERI.hafta(h.hafta).then(v => { S.haftalar[h.hafta] = v; }).catch(() => {})))
    .finally(() => { S.haftalarYukleniyor = false; S.haftalarYuklendi = true; ciz(); });
}

function puanHaftalari() {
  if (!S.ayar) return [];
  eksikHaftalariTamamla();
  return Object.values(S.haftalar)
    .filter(h => h.hafta >= S.ayar.baslangicHaftasi && h.maclar.some(m => m.durum !== 'oynanmadi'))
    .sort((a, b) => a.hafta - b.hafta);
}

function haftaTakimlari(hafta) {
  return takimlar().map(t => {
    const k = C.haftaKadrosu(S.kadrolar[t.id] ?? { as: [], yedek: [] }, hafta);
    // BSL: süre almayan As'ın yerine önce aynı mevkiden yedek (kullanıcı 2026-12-04)
    const o = pid => (LIG.mevki ? { ...oyuncu(pid), mevki: mevki(pid) } : oyuncu(pid));
    return { id: t.id, ad: t.ad, menajer: t.menajer, ayniMevki: !!LIG.mevki, onSayilari: kural().esnek ? [kural().asOn, kural().asArka] : null, as: k.as.map(o), yedek: k.yedek.map(o) };
  });
}

function genelTablo() {
  return C.genelKlasman(haftaTakimlari, puanHaftalari());
}
// Toplam VP yalnız eşitliği bozmak için: puanı başka bir takımla aynı olan takımlarda yazılır (kullanıcı 2026-11-17)
const puanEsit = (tablo, s) => tablo.some(x => x.id !== s.id && x.puan === s.puan);

// Genel sıralamada geçen haftaya göre değişim: takım id -> kaç sıra yükseldi (eksi: düştü)
function siraDegisimleri() {
  const haftalar = puanHaftalari();
  if (haftalar.length < 2) return new Map();
  const once = new Map(C.genelKlasman(haftaTakimlari, haftalar.slice(0, -1)).map(s => [s.id, s.sira]));
  return new Map(genelTablo().map(s => [s.id, (once.get(s.id) ?? s.sira) - s.sira]));
}
const degisimHtml = d => (d > 0 ? `<span class="degisim yukari" title="Geçen haftaya göre ${d} sıra yukarı">▲${d}</span>`
  : d < 0 ? `<span class="degisim asagi" title="Geçen haftaya göre ${-d} sıra aşağı">▼${-d}</span>` : '');
// Haftalık lig puanları küçük çubuklarla (tek seri, üzerine gelince hafta ayrıntısı)
function haftaCubuklari(s) {
  const enCok = Math.max(...C.PUAN_TABLOSU);
  return `<span class="cubuklar" role="img" aria-label="Haftalık puanlar: ${s.haftalar.map(h => h.puan).join(', ')}">${s.haftalar.map(h =>
    `<i style="height:${Math.max(8, (h.puan / enCok) * 100)}%" title="${hf(h.hafta)}. hafta: ${h.sira}. sıra · ${sayi(h.vp)} VP · +${h.puan} puan"></i>`).join('')}</span>`;
}

// Menajerin özeti: sırası, puanı, bu haftası, kalan hakkı ve varsa zorunlu değişiklik uyarısı
// Takımın özet kartı (genel sıra, puan, son hafta, hak); Takımım'da kendi takımım, takım sayfasında o takım
const benimOzetKarti = () => takimOzetKarti(benimTakimim());
// Hak sınırsızken "Sınırsız" kutusu yerine (kullanıcı 2026-12-21): kupada oynadıysa kupa sırası, yoksa en iyi haftası
function ucuncuKutu(tid, g, kutu) {
  let x = null;
  try { x = LIG.kupa && kupaAcik() ? kupaDurumu().tablo.find(t => t.id === tid && t.o > 0) : null; } catch { x = null; }
  if (x) return `<a href="#/kupa" class="ozet-link">${kutu(`${x.sira}.`, 'Kupa sırası', `<small>${x.mg}G${x.mb ? ` ${x.mb}B` : ''} ${x.mm}M</small>`)}</a>`;
  const en = [...(g.haftalar ?? [])].sort((a, b) => b.vp - a.vp)[0];
  return en ? kutu(sayi(en.vp), 'En iyi hafta', `<small>${hf(en.hafta)}. hafta · ${en.sira}. sıra</small>`) : '';
}
function takimOzetKarti(tid) {
  const k = tid && S.kadrolar[tid];
  const haftalar = puanHaftalari();
  if (!k || asama() !== 'sezon' || !S.haftalarYuklendi || !haftalar.length) return '';
  const g = genelTablo().find(s => s.id === tid);
  if (!g) return '';
  const son = haftalar.at(-1);
  const hs = C.haftaSiralamasi(haftaTakimlari(son.hafta), son).find(s => s.id === tid);
  const surdu = !C.haftaDurumu(son).tamamlandi;
  const zorunlu = tid === benimTakimim() ? zorunluBekleyen(tid) : [];
  const menajer = S.takimlar[tid]?.menajer;
  const kutu = (deger, ad, ek = '') => `<div class="ozet-kutu"><b>${deger}</b><span>${ad}</span>${ek}</div>`;
  return `<div class="kart benim-ozet">
    <div class="baslik-satir"><h2>${esc(takimAdi(tid))}${menajer && tid !== benimTakimim() ? ` <span class="soluk kucuk">${esc(menajer)}</span>` : ''}</h2><a href="#/puan">Genel klasman ›</a></div>
    <div class="ozet-kutular">
      ${kutu(`${g.sira}.`, 'Genel sıra', degisimHtml(siraDegisimleri().get(tid) ?? 0))}
      ${kutu(g.puan, 'Puan', puanEsit(genelTablo(), g) ? `<small>eşitlik ${sayi(g.vp)} VP</small>` : '')}
      ${kutu(sayi(hs?.toplam ?? 0), `${hf(son.hafta)}. hafta VP`, hs ? `<small>${hs.sira}. sırada${surdu ? ' · sürüyor' : ''}</small>` : '')}
      ${faSinirsiz() ? ucuncuKutu(tid, g, kutu) : kutu(faKalan(k), ortakHak() ? 'Transfer hakkı' : 'Serbest oyuncu hakkı')}
    </div>
    ${zorunlu.length ? `<div class="hata-kutu kucuk" style="margin:12px 0 0">⚠️ ${zorunlu.map(p => esc(oyuncu(p).ad)).join(', ')} artık lisanslı görünmüyor. <a href="#/bostakiler">Yerine oyuncu al ›</a></div>` : ''}
  </div>`;
}

function gorunumPuan(tur, haftaNo = null) {
  if (asama() !== 'sezon') return `<div class="kart"><p class="bos">Puan durumu, yönetici sezonu başlatınca açılır (puanlama ${LIG.kisa} ${S.ayar.baslangicHaftasi}. haftasından başlar).</p></div>`;
  if (!S.haftalarYuklendi) { eksikHaftalariTamamla(); return '<p class="bos">Haftalık veriler yükleniyor…</p>'; }
  const haftalar = puanHaftalari();
  if (!haftalar.length) {
    return `<div class="kart"><p class="bos">${hf(S.ayar.baslangicHaftasi)}. hafta maçları başlayınca puanlar burada görünür.</p></div>`;
  }
  const secili = haftaNo && S.haftalar[haftaNo] ? haftaNo : haftalar.at(-1).hafta;
  return `<div class="dar">${tur === 'hafta' ? haftaKart(haftalar, secili) : genelKart(haftalar)}</div>`;
}

function genelKart(haftalar) {
  const tablo = genelTablo();
  const degisim = siraDegisimleri();
  const son = haftalar.at(-1);
  const devam = !C.haftaDurumu(son).tamamlandi;
  return `<div class="kart">
    <div class="baslik-satir"><h2>Genel klasman</h2>${paylasDugmeleri('genel')}</div>
    <p class="soluk kucuk">${hf(haftalar[0].hafta)}.–${hf(son.hafta)}. haftalar${devam ? ` · ${hf(son.hafta)}. hafta devam ediyor (puanlar kesin değil)` : ''} · Güncelleme: ${S.index?.guncelleme ? tarih(S.index.guncelleme) : '-'}</p>
    <div class="tablo-kap"><table>
      <thead><tr><th class="sayi">#</th><th>Takım</th><th class="sayi">Puan</th><th class="dar-gizle">Haftalar</th><th class="sayi dar-gizle">Son hafta</th></tr></thead>
      <tbody>${tablo.map(s => {
        const sh = s.haftalar.at(-1);
        return `<tr class="tikla ${s.id === benimTakimim() ? 'ben' : ''}" data-is="git" data-yol="#/takim/${s.id}">
          <td class="sayi"><span class="sira-hucre"><span class="madalya m${s.sira}">${s.sira}</span>${degisimHtml(degisim.get(s.id) ?? 0)}</span></td><td><b>${esc(s.ad)}</b> <span class="soluk kucuk">${esc(s.menajer ?? '')}</span></td>
          <td class="sayi"><b>${s.puan}</b>${puanEsit(tablo, s) ? `<div class="kucuk soluk" style="white-space:nowrap">${sayi(s.vp)} VP</div>` : ''}</td><td class="dar-gizle">${haftaCubuklari(s)}</td>
          <td class="sayi soluk dar-gizle" style="white-space:nowrap">${sh ? `${sh.sira}. · ${sayi(sh.vp)} VP` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>
  </div>`;
}

// ---------- Puan durumu görseli (WhatsApp / Instagram paylaşımı) ----------
// Paylaş / İndir yalnızca yöneticiye (kullanıcı kararı 2026-11-09)
const paylasDugmeleri = (tur, n = '') => !yonetici() ? '' : `<span class="satir" style="flex-wrap:nowrap">
    <button class="btn kucuk" data-is="paylas" data-tur="${tur}" data-id="${n}">📤 Paylaş</button>
    <button class="btn kucuk" data-is="paylas" data-tur="${tur}" data-id="${n}" data-islem="indir" title="Görseli indir">⬇</button></span>`;

// Görsel verisi (puan-gorsel.js, kullanıcı 2026-11-17 yeni tasarım): genelde puan, VP, sıra değişimi ve haftalık puanlar;
// haftalıkta VP, kazanılan puan ve takımın haftanın yıldızı (sayılan oyuncularından en yüksek VP)
async function gorselVerisi(tur, n) {
  if (tur === 'kupa' || tur === 'kupatablo' || tur === 'kupamac') return kupaGorselVerisi(tur, n);
  const enCokPuan = Math.max(...C.PUAN_TABLOSU);
  if (tur === 'genel') {
    const haftalar = puanHaftalari();
    const tablo = genelTablo();
    const degisim = siraDegisimleri();
    const son = haftalar.at(-1).hafta;
    const devam = !C.haftaDurumu(haftalar.at(-1)).tamamlandi;
    return {
      dosyaAdi: `pota-alti-${LIG.kod}-fantezi-genel-klasman.png`,
      bilgi: {
        lig: LIG.kod, tur, enCokPuan, baslik: 'GENEL KLASMAN', paylasimBaslik: S.ayar.ad,
        // Şerit yalnız hafta sürerken (kullanıcı 2026-11-17: hafta aralığı ve takım sayısı yazılmasın)
        serit: devam ? `${hf(son)}. HAFTA SÜRÜYOR` : '',
        notlar: tablo.some(s => puanEsit(tablo, s)) ? 'Eşit puanda toplam VP yüksek olan üstte' : '',
        satirlar: tablo.map(s => ({ sira: s.sira, ad: s.ad, menajer: s.menajer ?? '', puan: s.puan, vp: s.vp, esitlik: puanEsit(tablo, s),
          degisim: degisim.get(s.id) ?? 0, haftalar: s.haftalar.map(h => h.puan) })),
      },
    };
  }
  const h = S.haftalar[n];
  const hd = C.haftaDurumu(h);
  return {
    dosyaAdi: `pota-alti-${LIG.kod}-fantezi-${hf(n)}-hafta.png`,
    bilgi: {
      lig: LIG.kod, tur, enCokPuan, baslik: `${hf(n)}. HAFTA`, paylasimBaslik: S.ayar.ad,
      serit: hd.tamamlandi ? '' : `ARA SONUÇ · ${hd.bitti}/${hd.toplam} MAÇ BİTTİ`,
      satirlar: C.haftaSiralamasi(haftaTakimlari(n), h).map(s => {
        const y = [...s.aslar, ...s.yedekler].filter(o => o.sayildi).sort((a, b) => b.vp - a.vp)[0];
        return { sira: s.sira, ad: s.ad, menajer: s.menajer ?? '', vp: s.toplam, kazandi: s.puan,
          yildiz: y ? { ad: y.ad, vp: y.vp } : null };
      }),
    },
  };
}

// Kupa görselleri (kupa-gorsel.js, kullanıcı 2026-12-05): 'kupa' n haftasının eşleşmeleri (play-off'ta turun ilk haftası), 'kupatablo' puan durumu
function kupaGorselVerisi(tur, n) {
  const k = kupaDurumu();
  const ust = `${LIG.kupa.ad} · ${LIG.kisa} Fantezi`.toLocaleUpperCase('tr');
  const takim = id => (id ? { ad: takimAdi(id), menajer: S.takimlar[id]?.menajer ?? '' } : null);
  const durumSeridi = h => {
    const hd = S.haftalar[h] ? C.haftaDurumu(S.haftalar[h]) : null;
    return hd && !hd.tamamlandi ? `ARA SONUÇ · ${hd.bitti}/${hd.toplam} MAÇ BİTTİ` : '';
  };
  if (tur === 'kupamac') return kupaMacVerisi(k, n, ust, takim, durumSeridi);
  if (tur === 'kupatablo') {
    const son = k.sonuclar.at(-1)?.h;
    const surdu = son && durumSeridi(son);
    return {
      dosyaAdi: `pota-alti-${LIG.kod}-kupa-puan-durumu.png`,
      bilgi: {
        tur, lig: LIG.kod, ust, baslik: 'PUAN DURUMU', paylasimBaslik: LIG.kupa.ad, playoff: k.plan.tk.boyut,
        serit: son ? `${kh(son)}. HAFTA ${surdu ? 'SÜRÜYOR' : 'SONU'}` : '',
        not: 'Sıra: galibiyet, sonra beraberlik · Eşitlikte kazanılan kategori',
        satirlar: k.tablo.map(x => ({ sira: x.sira, ad: takimAdi(x.id), menajer: S.takimlar[x.id]?.menajer ?? '', g: x.g, b: x.b, m: x.m, mg: x.mg, son: x.son })),
      },
    };
  }
  const po = k.playoff.find(t => t.haftalar.includes(n));
  const oynandi = po || k.sonuclar.some(x => x.h === n);
  // Oynanmamış hafta (kullanıcı 2026-12-07, TBL kupası başlamadan): fikstür görseli, skor yerine VS
  const sonuc = po ? po.sonuc ?? [] : oynandi ? k.sonuclar.find(x => x.h === n).s
    : k.plan.eslesme(n).filter(([, b]) => b || !LIG.kupa.bay).map(([ev, dep]) => ({ ev, dep, a: null, b: null }));
  const bayId = !po && LIG.kupa.bay ? k.plan.eslesme(n).find(([, b]) => !b)?.[0] : null;
  const bayAdi = bayId ? takimAdi(bayId) : '';
  const hd = po ? po.oy.at(-1) : n;
  return {
    dosyaAdi: `pota-alti-${LIG.kod}-kupa-${po ? po.ad.toLocaleLowerCase('tr').replace(/\s+/g, '-') : `${kh(n)}-hafta`}.png`,
    bilgi: {
      tur, lig: LIG.kod, ust, baslik: po ? po.ad : `${kh(n)}. HAFTA`, paylasimBaslik: LIG.kupa.ad,
      serit: oynandi ? durumSeridi(hd) : 'FİKSTÜR',
      not: po && po.haftalar.length > 1 ? (po.oy.length > 1 ? 'İki haftanın toplamı · 9 kategori' : '1. hafta sonucu · iki haftanın toplamı sayılır')
        : bayAdi ? `Bay: ${bayAdi}` : '',
      maclar: sonuc.map(s => ({ ev: takim(s.ev), dep: takim(s.dep), a: s.a, b: s.b, berabere: s.berabere })),
    },
  };
}

// Kupa maçı görseli: n = '<hafta>-<eşleşme>' (maç sayfasının adresiyle aynı)
function kupaMacVerisi(k, n, ust, takim, durumSeridi) {
  const [h, i] = String(n).split('-').map(Number);
  const po = k.playoff.find(t => t.haftalar.includes(h));
  const s = po ? po.sonuc?.[i] : k.sonuclar.find(x => x.h === h)?.s?.[i];
  if (!s) throw new Error('Maç bulunamadı');
  const haftalar = po ? po.oy : [h];
  const kesir = (t, kt) => (kt.yuzde && t[kt.k]?.[1] ? ` (${t[kt.k].map(v => sayi(v)).join('/')})` : '');
  const atis = v => (v ? `${v[0]}/${v[1]}` : '–');
  const kutu = id => {
    const liste = kupaKutusu(id, haftalar);
    const durum = o => (o.macDurumu === 'canli' ? '● canlı' : o.macDurumu === 'oynanmadi' ? 'bekliyor' : o.macDurumu === 'bay' ? 'bay' : '');
    const t = id === s.ev ? s.ta : s.tb;
    return {
      ad: takimAdi(id), durum: '', toplamAd: `SAYILAN ${LIG.kupa.sayilan}`,
      oyuncular: liste.map(o => ({
        ad: kisaAd(oyuncu(o.id).ad), yedek: o.rol === 'yedek', sayildi: o.sayildi, durum: durum(o),
        d: [o.saniye ? Math.round(o.saniye / 60) : '–', ...KUTU_SAYI.map(a => (o.stat ? o.stat[a] : '–')), ...KUTU_ATIS.map(a => (o.stat ? atis(o.stat[a]) : '–')), o.stat || o.vp ? sayi(o.vp) : '–'],
      })),
      toplam: t ? ['', ...KUTU_SAYI.map(a => t[a]), ...KUTU_ATIS.map(a => atis(t[a])), ''] : [],
    };
  };
  const ad = id => takimAdi(id).toLocaleLowerCase('tr').replace(/[çğıöşü]/g, h => 'cgiosu'['çğıöşü'.indexOf(h)]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    dosyaAdi: `pota-alti-${LIG.kod}-kupa-${kh(h)}-hafta-${ad(s.ev)}${s.dep ? `-${ad(s.dep)}` : ''}.png`,
    bilgi: {
      tur: 'kupamac', lig: LIG.kod, ust, baslik: po ? po.ad : `${kh(h)}. HAFTA`, paylasimBaslik: LIG.kupa.ad,
      serit: durumSeridi(po ? po.oy.at(-1) : h),
      ev: takim(s.ev), dep: takim(s.dep), a: s.a, b: s.b, berabere: s.berabere,
      kategoriler: C.KUPA_KATEGORILERI.map((kt, j) => ({ ad: kt.ad, ev: kupaDeger(s.ta, kt) + kesir(s.ta, kt), dep: kupaDeger(s.tb, kt) + kesir(s.tb, kt), kazanan: Math.sign(s.sonuclar[j]) })),
      kutular: [s.ev, s.dep].filter(Boolean).map(kutu),
    },
  };
}

// Görseli indirmeden tam ekranda gösterir (kullanıcı 2026-12-07); dokununca ya da Esc ile kapanır, ⬇ indirir
function gorselGoster(dosya, indir) {
  const url = URL.createObjectURL(dosya);
  const perde = document.createElement('div');
  perde.className = 'gorsel-perde';
  perde.innerHTML = `<div class="gorsel-perde-ust"><button class="btn kucuk" data-p="indir">⬇ İndir</button><button class="btn kucuk" data-p="kapat" aria-label="Kapat">✕</button></div><img src="${url}" alt="">`;
  const kapat = () => { perde.remove(); URL.revokeObjectURL(url); document.removeEventListener('keydown', tus); };
  const tus = e => { if (e.key === 'Escape') kapat(); };
  perde.addEventListener('click', e => {
    const p = e.target.closest('[data-p]')?.dataset.p;
    if (p === 'indir') { e.stopPropagation(); indir(); return; }
    if (p === 'kapat' || e.target === perde) kapat();
  });
  document.addEventListener('keydown', tus);
  document.body.append(perde);
}

function gorseliIndir(dosya) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(dosya);
  a.download = dosya.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// Telefonlar paylaşım menüsünü ancak dokunuştan hemen sonra açtırır. Görsel hazırlanırken bu süre dolarsa
// (NotAllowedError) hazır görsel saklanır ve düğmeye ikinci dokunuşta hemen paylaşılır.
let hazirGorsel = null; // { anahtar, zaman, dosya, bilgi }
async function siralamayiPaylas(dugme, tur, n, islem = '') {
  const indir = islem === 'indir';
  const anahtar = `${tur}-${n}`;
  let hazir = hazirGorsel?.anahtar === anahtar && Date.now() - hazirGorsel.zaman < 60000 ? hazirGorsel : null;
  const ilkYazi = dugme.textContent;
  dugme.disabled = true;
  try {
    if (!hazir) {
      dugme.textContent = '…';
      const { bilgi, dosyaAdi } = await gorselVerisi(tur, n);
      const blob = await (bilgi.tur === 'kupa' ? kupaHaftaGorseli(bilgi) : bilgi.tur === 'kupatablo' ? kupaTabloGorseli(bilgi)
        : bilgi.tur === 'kupamac' ? kupaMacGorseli(bilgi) : puanGorseli(bilgi));
      hazir = hazirGorsel = { anahtar, zaman: Date.now(), dosya: new File([blob], dosyaAdi, { type: 'image/png' }), bilgi };
    }
    const { dosya, bilgi } = hazir;
    if (islem === 'goster') {
      gorselGoster(dosya, () => gorseliIndir(dosya));
    } else if (!indir && navigator.canShare?.({ files: [dosya] })) {
      try {
        await navigator.share({ files: [dosya], title: bilgi.paylasimBaslik, text: `${bilgi.paylasimBaslik} · ${bilgi.baslik}` });
        hazirGorsel = null;
      } catch (e) {
        if (e?.name === 'NotAllowedError') bildir('Görsel hazır: paylaşmak için Paylaş\'a tekrar dokun.');
        else if (e?.name === 'AbortError') hazirGorsel = null; // kullanıcı paylaşımı iptal etti
        else throw e;
      }
    } else {
      // İndir düğmesi ya da paylaşım menüsü yoksa (ör. bilgisayar) görsel indirilir
      gorseliIndir(dosya);
      hazirGorsel = null;
    }
  } catch (e) {
    hazirGorsel = null;
    bildir(`Paylaşılamadı: ${e?.message ?? e}`, true);
  } finally {
    dugme.disabled = false;
    dugme.textContent = ilkYazi;
  }
}

// Hafta sürerken: puanı sayılan oyunculardan kaçının maçı başladı/bitti ("4/5 oynadı · 1 canlı").
// Takımı bay geçen ya da süre almayıp yerine kimse giremeyen oyuncunun puanı da belli olduğu için oynamış sayılır.
function ilerlemeYazisi(s) {
  const sayilan = [...s.aslar, ...s.yedekler].filter(o => o.sayildi);
  const oynadi = sayilan.filter(o => o.macDurumu !== 'oynanmadi').length;
  const canli = sayilan.filter(o => o.macDurumu === 'canli').length;
  return `${oynadi}/${sayilan.length} oynadı${canli ? ` · <span class="canli-yazi">${canli} canlı</span>` : ''}`;
}

function haftaKart(haftalar, secili) {
  const h = S.haftalar[secili];
  const sonuc = C.haftaSiralamasi(haftaTakimlari(secili), h);
  const hd = C.haftaDurumu(h);
  // Hafta seçimi okla (kullanıcı 2026-12-21: düğmeler sezon ilerledikçe satır satır uzuyordu)
  const i = haftalar.findIndex(x => x.hafta === secili);
  const ok = (yon, h) => `<button class="hafta-ok" data-is="git" data-yol="#/haftalik/${h ?? ''}" ${h == null ? 'disabled' : ''} aria-label="${yon === '‹' ? 'Önceki' : 'Sonraki'} hafta">${yon}</button>`;
  const paylas = paylasDugmeleri('hafta', secili);
  return `<div class="kart">
    <div class="hafta-gezgin">${ok('‹', haftalar[i - 1]?.hafta)}
      <div><b>${hf(secili)}. hafta</b><small>${LIG.fanteziHaftasi ? `${LIG.kisa} ${secili}. hafta · ` : ''}${hd.bitti}/${hd.toplam} maç bitti${hd.canli ? ' · <span class="canli-yazi">canlı</span>' : ''}</small></div>
      ${ok('›', haftalar[i + 1]?.hafta)}</div>
    ${paylas ? `<div class="satir" style="justify-content:flex-end;margin-bottom:6px">${paylas}</div>` : ''}
    <div class="tablo-kap"><table>
      <thead><tr><th class="sayi">#</th><th>Takım</th><th class="sayi">VP</th><th class="sayi">Puan</th></tr></thead>
      <tbody>${sonuc.map(s => `<tr class="tikla ${s.id === benimTakimim() ? 'ben' : ''}" data-is="ac" data-id="${s.id}">
          <td class="sayi"><span class="madalya m${s.sira}">${s.sira}</span></td><td><b>${esc(s.ad)}</b> <span class="soluk kucuk">${esc(s.menajer ?? '')}</span>
          ${hd.tamamlandi ? '' : `<div class="kucuk soluk ilerleme">${ilerlemeYazisi(s)}</div>`}
          ${s.vpEsitligi ? `<div class="kucuk soluk">${s.enIyiTurk ? `Eşitlikte en iyi Türk: ${esc(s.enIyiTurk.ad)} (${sayi(s.enIyiTurk.vp)})` : 'Eşitlikte: sayılan oyuncularda Türk yok'}</div>` : ''}</td>
          <td class="sayi"><b>${sayi(s.toplam)}</b></td><td class="sayi">${s.puan}</td></tr>
        ${S.ui.acik === s.id ? `<tr class="detay"><td colspan="4">${haftaDetayi(s, h)}</td></tr>` : ''}`).join('')}</tbody>
    </table></div>
  </div>`;
}

// Haftalık sıralamada satıra dokununca açılan takım: As'lar ve yedekler; her oyuncunun maçı (gün-saat, canlı, oynadığı dakika
// ya da bay) ve o haftaki VP'si. Süre almayan As soluk ve yerine sayılan yazar; sayılmayan yedek soluk.
const kisaGun = iso => new Date(iso).toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
function haftaDetayi(s, h) {
  const macBilgisi = o => {
    const tk = oyuncu(o.id).takimId;
    const m = tk && h?.maclar?.find(x => x.evId === tk || x.depId === tk);
    if (o.macDurumu === 'bay' || !m) return 'Bu hafta maçı yok';
    if (o.macDurumu === 'oynanmadi') return `${kisaGun(m.tarih)} ${saatYazisi(m.tarih)}`;
    const dk = `${Math.floor(o.saniye / 60)} dk`;
    return o.macDurumu === 'canli' ? `<span class="canli-yazi">canlı</span> · ${dk}` : dk;
  };
  const satir = o => {
    const oynanmadi = ['oynanmadi', 'bay'].includes(o.macDurumu);
    const not = o.yerineGirdigi ? `<span class="detay-not yesil">${esc(o.yerineGirdigi)} yerine sayıldı</span>`
      : o.yerineGiren ? `<span class="detay-not">${o.turkKurali ? 'Türk kuralıyla çıktı' : 'süre almadı'} · yerine ${esc(o.yerineGiren)}</span>` : '';
    return `<div class="detay-satir ${o.sayildi ? '' : 'soluk-satir'}">
      <div class="detay-ad">${oyuncuLinki(o.id, o.ad)}${trRozeti(o)} ${not}
        <small>${takimLinki(o.takim, o.takimKod || o.takim)} · ${macBilgisi(o)}</small></div>
      <b class="detay-vp">${oynanmadi && !o.vp ? '–' : sayi(o.vp)}</b></div>`;
  };
  return `<div class="hafta-detay"><div class="detay-grup">As</div>${s.aslar.map(satir).join('')}
    <div class="detay-grup">Yedek</div>${s.yedekler.map(satir).join('')}
    <a class="detay-link" href="#/takim/${esc(s.id)}">Takım sayfası ›</a></div>`;
}

// ---------- Takımlar ----------
function gorunumTakimlar() {
  const sezon = asama() === 'sezon' && S.haftalarYuklendi;
  const tablo = sezon ? new Map(genelTablo().map(s => [s.id, s])) : new Map();
  const sirali = takimlar().sort((a, b) => (a.ad ?? '').localeCompare(b.ad ?? '', 'tr')); // isim sırası
  return `<div class="izgara">${sirali.map(t => {
    const g = tablo.get(t.id);
    const k = S.kadrolar[t.id];
    const ek = asama() === 'sezon'
      ? `<p class="kucuk soluk" style="margin:0 0 6px">${g ? `${g.sira}. sıra · ${g.puan} puan · ` : ''}${hakOzeti(k, true)}</p>` : '';
    return takimKarti(t.id, ek);
  }).join('')}</div>`;
}

function gorunumTakim(tid) {
  const t = S.takimlar[tid];
  if (!t) return '<p class="bos">Takım bulunamadı.</p>';
  const k = S.kadrolar[tid];
  let haftalik = '';
  if (asama() === 'sezon' && S.haftalarYuklendi) {
    const g = genelTablo().find(s => s.id === tid);
    haftalik = g ? `<div class="kart"><h3>Haftalar</h3><div class="tablo-kap"><table>
      <thead><tr><th>Hafta</th><th class="sayi">VP</th><th class="sayi">Sıra</th><th class="sayi">Puan</th></tr></thead>
      <tbody>${g.haftalar.map(h => `<tr class="tikla" data-is="git" data-yol="#/haftalik/${h.hafta}" data-acik="${tid}"><td>${hf(h.hafta)}. hafta</td><td class="sayi">${sayi(h.vp)}</td><td class="sayi">${h.sira}.</td><td class="sayi"><b>${h.puan}</b></td></tr>`).join('')}
      <tr><td><b>Toplam</b> (${g.sira}. sırada)</td><td></td><td></td><td class="sayi"><b>${g.puan}</b></td></tr></tbody></table></div></div>` : '';
  }
  const hareket = Object.values(S.hareketler).filter(h => h.takim === tid || h.veren === tid);
  const alt = `${haftalik}${hareket.length ? `<div class="kart"><h3>Hareketler</h3>${hareket.map(hareketSatiri).join('')}</div>` : ''}${yoneticiKadroPaneli(tid)}`; // yönetici paneli en altta
  if (asama() !== 'sezon' || !k) return `${takimKarti(tid)}${alt}`;
  const ozet = takimOzetKarti(tid) || `<div class="kart"><h2 style="margin:0">${esc(t.ad)}</h2><p class="kucuk soluk" style="margin:4px 0 0">${hakOzeti(k)}</p></div>`;
  return `<div class="kadrom-ust">${ozet}</div><div class="kadrom-duzen"><div>${sahaKarti(tid, k, false)}</div>
    <div>${haftaMaclariKarti(tid)}</div></div><div class="kadrom-ust">${alt}</div>`;
}

// Yönetici: takımın kadrosunu doğrudan düzenler (haklar, bekleme ve değişiklik kuralı aranmaz)
function yoneticiKadroPaneli(tid) {
  const k = S.kadrolar[tid];
  if (!yonetici() || !k || !['kadro', 'sezon'].includes(asama())) return '';
  const tum = [...k.as, ...k.yedek];
  if (!S.ui.yDizilis || S.ui.yDizilisTakim !== tid) { S.ui.yDizilis = new Set(k.as); S.ui.yDizilisTakim = tid; }
  const secili = S.ui.yDizilis;
  const dSorun = secili.size === S.ayar.asSayisi ? dizilisSorunu({ as: tum.filter(p => secili.has(p)), yedek: tum.filter(p => !secili.has(p)) }) : null;
  const sahip = sahipler();
  const ara = aramaNorm(S.ui.yAra.trim());
  const adaylar = ara.length >= 2 ? [...S.rehber.values()].filter(o => o.aktif && !sahip.has(o.id) && aramaNorm(o.ad).includes(ara))
    .sort((a, b) => b.vpOrt - a.vpOrt).slice(0, 10) : [];
  const birak = tum.includes(S.ui.yBirak) ? S.ui.yBirak : '';
  const sezon = asama() === 'sezon';
  return `<div class="kart yonetici-araclari"><h3>Yönetici: kadroyu düzenle</h3>
    <p class="kucuk soluk">Bu takımın kadrosunu doğrudan değiştirebilirsin; serbest oyuncu hakkı, bekleme süresi ve değişiklik hakkı aranmaz.${sezon ? ` Değişiklikler <b>${hf(etkinHafta())}. haftadan</b> itibaren geçerli olur ve Hareketler'de görünür.` : ''}</p>
    <h4>Oyuncu değiştir</h4>
    <div class="satir">
      <select id="y-birak" data-ui="yBirak"><option value="">Çıkacak oyuncu</option>${tum.map(p => `<option value="${p}" ${p === birak ? 'selected' : ''}>${esc(oyuncu(p).ad)} (${k.as.includes(p) ? 'As' : 'Yedek'})</option>`).join('')}</select>
      <input type="search" id="y-ara" data-ui="yAra" placeholder="Gelecek oyuncuyu ara (boştakiler)" value="${esc(S.ui.yAra)}" class="ara">
    </div>
    ${adaylar.length ? `<div class="tablo-kap"><table>${adaylar.map(o => {
      const kalan = beklemeKalani(o.id);
      return `<tr><td>${oyuncuAdi(o.id)}${kalan ? ` <span class="rozet uyari">⏳ ${sureYazisi(kalan)}</span>` : ''}</td><td class="sayi">${sayi(o.vpOrt)}</td>
        <td class="sayi"><button class="btn kucuk ana" data-is="y-degistir" data-id="${o.id}" ${birak ? '' : 'disabled title="Önce çıkacak oyuncuyu seç"'}>Bununla değiştir</button></td></tr>`;
    }).join('')}</table></div>` : ara.length >= 2 ? '<p class="soluk kucuk">Boştakilerde bu isimde oyuncu yok.</p>' : ''}
    <h4>As/Yedek dizilişi</h4>
    <div>${tum.map(p => `<button class="secim-chip ${secili.has(p) ? 'secili' : ''}" data-is="y-dizilis" data-id="${p}">${oyuncuAdi(p)}</button>`).join('')}</div>
    <p class="soluk kucuk">${secili.size}/${S.ayar.asSayisi} As seçili${dSorun ? ` · <span class="kirmizi-yazi">kural dışı: ${esc(dSorun)}</span>` : ''}</p>
    <button class="btn" data-is="y-dizilis-kaydet" ${secili.size === S.ayar.asSayisi ? '' : 'disabled'}>Dizilişi kaydet</button>
    ${sezon ? `<h4>Kullanılan haklar</h4><div class="satir">
      <label class="secenek">${ortakHak() ? 'Transfer hakkı' : 'Serbest oyuncu'} <input type="number" id="y-fa" min="0" max="${S.ayar.faHakki}" value="${k.fa}" style="width:56px"> / ${faSinirsiz() ? 'sınırsız' : S.ayar.faHakki}</label>
      ${ortakHak() ? `<input type="hidden" id="y-dg" value="${k.degisiklik ?? 0}">` : `<label class="secenek">As–Yedek <input type="number" id="y-dg" min="0" max="${S.ayar.degisiklikHakki}" value="${k.degisiklik}" style="width:56px"> / ${S.ayar.degisiklikHakki}</label>`}
      <button class="btn" data-is="y-haklar">Kaydet</button></div>` : ''}
  </div>`;
}

// ---------- Oyuncu sayfası ----------
// Oyuncunun maç kütüğü için bütün oynanmış haftalar yüklenir (puan durumu sadece başlangıç haftasından sonrasını kullanır)
async function tumHaftalariYukle() {
  if (S.tumHaftalarYukleniyor || S.tumHaftalarYuklendi || !S.index) return;
  S.tumHaftalarYukleniyor = true;
  const gerekli = S.index.haftalar.filter(h => !S.haftalar[h.hafta] && h.ilkMac && new Date(h.ilkMac).getTime() <= simdi());
  await Promise.all(gerekli.map(async h => {
    try { S.haftalar[h.hafta] = await VERI.hafta(h.hafta); } catch { /* henüz yazılmamış hafta */ }
  }));
  S.tumHaftalarYuklendi = true;
  S.tumHaftalarYukleniyor = false;
  ciz();
}

async function oyuncuMaclariniYukle(pid) {
  if (S.oyuncuMaclari[pid] !== undefined || S.oyuncuYukleniyor.has(pid)) return;
  S.oyuncuYukleniyor.add(pid);
  try {
    S.oyuncuMaclari[pid] = await VERI.oyuncuMaclari(pid);
  } catch {
    S.oyuncuMaclari[pid] = null; // dosya yoksa (hiç maç kadrosuna girmemiş) haftalık veriden gösterilir
  }
  S.oyuncuYukleniyor.delete(pid);
  ciz();
}

// Hafta hafta tablosunda VP'den sonraki hücreler: sayı, ribaund, asist, top çalma, blok, top kaybı, saha içi, üçlük, serbest atış
const macHucreleri = x => {
  const ia = a => (Array.isArray(a) ? `${a[0]}/${a[1]}` : '');
  return [x.sayi, x.rib, x.ast, x.tc, x.blk, x.tk].map(v => `<td class="sayi">${v ?? ''}</td>`).join('')
    + [x.sah, x.uc, x.sa].map(a => `<td class="sayi soluk">${ia(a)}</td>`).join('');
};

// Sitenin oyuncu sayfasındaki vitrin (kullanıcı 2026-12-21: fantezide de aynı arayüz): takım renklerinde zemin (logodan),
// forma numarası, ad/soyad, takım, maç · ilk 5 · dakika, doğum; sağda fotoğraf. Görseller sitenin oyuncu dosyasından (gorsel).
const takimRengiVitrin = (takim, logo) => {
  S.takimRenk ??= {};
  if (!(takim in S.takimRenk)) {
    S.takimRenk[takim] = null;
    takimRenkleri(takim, logo).then(r => { S.takimRenk[takim] = r; ciz(); }).catch(() => {});
  }
  return S.takimRenk[takim];
};
function dogumYazisi(d) {
  const [y, a, g] = String(d ?? '').split('-').map(Number);
  if (!y || !a || !g) return '';
  const b = new Date(), ay = b.getMonth() + 1;
  const yas = b.getFullYear() - y - (ay < a || (ay === a && b.getDate() < g) ? 1 : 0);
  const bugun = ay === a && b.getDate() === g;
  return `<small class="ov-dogum">${bugun ? '🎂 Bugün doğum günü · ' : ''}${new Date(y, a - 1, g).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} · ${yas} yaş</small>`;
}
function oyuncuVitrini(o, oz, g) {
  const kok = `../data/${LIG.kod}/`;
  const takimK = oz?.takim ?? takimKimligi(o.takim);
  const logo = g?.logo ? kok + g.logo : `${kok}logo-k/${takimK}.webp`;
  const renk = takimRengiVitrin(takimK, logo);
  const k = String(oz?.ad ?? o.ad).trim().split(/\s+/);
  const ek = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(k.at(-1) ?? '') && k.length > 2 ? 2 : 1;
  const [ad, soyad] = [k.slice(0, -ek).join(' '), k.slice(-ek).join(' ')];
  const no = String(oz?.no ?? formaNo(o.id) ?? '').trim();
  const fotoUrl = g?.foto ? kok + g.foto : o.foto || null;
  const foto = fotoUrl ? `<div class="ov-foto ${g?.foto ? (g.dekupe ? 'dekupe' : 'vesikalik') : 'vesikalik'}"><img src="${esc(fotoUrl)}" alt="${esc(o.ad)}" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>` : '';
  const mac = oz?.mac ?? o.mac ?? 0;
  return `<div class="kart oyuncu-vitrin${foto ? '' : ' fotosuz'}"${renk ? ` style="--t1:${renk[0]};--t2:${renk[1]}"` : ''}>
    ${no ? `<span class="ov-arka-no" aria-hidden="true">${esc(no)}</span>` : ''}
    <div class="ov-yazi">
      <div class="ov-ust"><span class="ov-lig">${LIG.kod.toUpperCase()}</span>${no ? `<span class="ov-no">#${esc(no)}</span>` : ''}</div>
      <h1>${ad ? `<span>${esc(ad)}</span>` : ''}${esc(soyad)}</h1>
      <a class="ov-takim" href="../#/takim/${LIG.kod}/${esc(takimK)}"><img src="${esc(logo)}" alt="" decoding="async" onerror="this.remove()">${esc(baslik(o.takim))}</a>
      <small>${mac} maç${oz ? ` · ${oz.ilk5} kez ilk 5` : ''}${mac && oz ? ` · ${sayi(oz.dk)} dk` : ''}</small>
      ${dogumYazisi(oz?.dogum)}
    </div>${foto}</div>`;
}

function gorunumOyuncu(pid) {
  const o = S.rehber.get(pid) ?? S.havuzMap.get(pid);
  if (!o) return '<div class="kart"><p class="bos">Oyuncu bulunamadı.</p></div>';
  tumHaftalariYukle();
  const sahip = sahipler().get(pid);
  const k = sahip && S.kadrolar[sahip];
  const kalan = beklemeKalani(pid);
  const td = talepDurumu(pid);
  const benimT = benimTakimim();
  const rol = sahip && `<span class="rozet ${k.as.includes(pid) ? 'as' : 'yedek'}">${k.as.includes(pid) ? 'As' : 'Yedek'}</span>`;
  const durum = sahip
    ? (sahip === benimT ? `<b>Senin takımında</b> ${rol}` : `<a href="#/takim/${sahip}"><b>${esc(takimAdi(sahip))}</b></a> ${rol}`)
    : o.haric ? '<span class="rozet uyari">Fantezi ligden çıkarıldı</span>' : o.veda ? '<span class="rozet uyari">Kulübü veda etti</span>'
    : o.aktif === false ? '<span class="rozet uyari">TBF\'de lisansı görünmüyor</span>'
      : td?.evre === 'kura' ? '<span class="rozet uyari">🎲 Talep süresi bitti, kura bekleniyor</span>'
        : kalan ? `<span class="rozet uyari">⏳ Talep süresinde · ${sureYazisi(kalan)} kaldı</span>` : '<b>Boşta</b>';
  const hakVar = benimT && S.kadrolar[benimT] && S.kadrolar[benimT].fa < S.ayar.faHakki;
  const talepKarti = !sahip && td ? `<div class="kart ${td.talepler[benimT] ? 'sira-sende' : ''}"><h3>Talepler <span class="soluk">(${td.talipler.length})</span></h3>
      <p class="kucuk soluk" style="margin-top:0">${td.evre === 'talep'
        ? `⏳ ${sureYazisi(td.kalan)} kaldı · süre bitince talipler arasında kura.`
        : 'Süre bitti, kura çekilecek.'}</p>
      ${td.talipler.length ? `<ul class="oyuncu-liste">${td.talipler.map(t => `<li><span><a href="#/takim/${t}"><b>${esc(takimAdi(t))}</b></a></span>${t === benimT ? `<span class="soluk kucuk">bırakacağın: ${esc(oyuncu(td.talepler[t]).ad)}</span>` : ''}</li>`).join('')}</ul>`
        : '<p class="soluk" style="margin:0">Henüz talip olan yok.</p>'}
      <div class="satir" style="margin-top:8px">
        ${td.evre === 'talep' && td.acik && benimT && !td.talepler[benimT] && !hakVar ? `<span class="soluk kucuk">${HakAdi()}n kalmadığı için talep edemezsin.</span>` : ''}
        ${td.evre === 'kura' && yonetici() ? `<button class="btn ana" data-is="talep-kura" data-id="${esc(pid)}">🎲 Kurayı şimdi çek</button>` : ''}
      </div></div>` : '';
  const secim = Object.values(S.secimler).find(s => s.oyuncu === pid);
  // Maç maç istatistikler (TBL Fantezi Ligi'nin yayınladığı BSL oyuncu dosyası + sitenin oyuncu dosyası); gelmezse haftalık veri
  if (S.oyuncuMaclari[pid] === undefined) oyuncuMaclariniYukle(pid);
  const macMac = S.oyuncuMaclari[pid];
  // Sezon ortalamaları: kupa kategorileri dahil (kullanıcı 2026-12-04); atış yüzdeleri sezon toplamından
  const oz = macMac?.ozet;
  // Sitenin oyuncu dosyası yoksa (hiç maçı yok ya da gelmedi): rehberdeki ortalamalar
  const istatistik = [['Maç', o.mac ?? 0], ['Süre', o.sureOrt ?? '-'], ['VP', sayi(o.vpOrt)], ['Sayı', sayi(o.sayiOrt)], ...(o.ribOrt != null ? [['Ribaund', sayi(o.ribOrt)], ['Asist', sayi(o.astOrt)]] : [])];
  const kutuk = macMac?.length ? [...macMac].sort((a, b) => b.hafta - a.hafta || String(b.tarih).localeCompare(String(a.tarih))).map(x => {
    const oynadi = sureSn(x.sure) > 0;
    const sonuc = x.durum === 'canli' ? '<span class="canli-yazi">canlı</span>' : x.skor != null
      ? `<span class="${Number(x.skor) > Number(x.rakipSkor) ? 'yesil-yazi' : 'kirmizi-yazi'}">${Number(x.skor) > Number(x.rakipSkor) ? 'G' : 'M'}</span> ${x.skor}-${x.rakipSkor}` : '';
    return `<tr class="tikla ${oynadi ? '' : 'oynamadi'}" data-is="git" data-yol="#/mac/${x.mac}"><td>${x.hafta}.</td>
      <td class="kucuk">${x.evde ? '' : '@ '}${esc(baslik(x.rakip))}<div class="soluk">${sonuc}</div></td>
      <td class="sayi">${oynadi ? x.sure.split(':')[0] : '—'}</td><td class="sayi"><b>${oynadi ? x.vp : ''}</b></td>${oynadi ? macHucreleri({ ...x, sah: x.iki && x.uc ? [x.iki[0] + x.uc[0], x.iki[1] + x.uc[1]] : null }) : '<td colspan="9"></td>'}</tr>`;
  }) : Object.values(S.haftalar).filter(h => h.oyuncular?.[pid]).sort((a, b) => b.hafta - a.hafta).map(h => {
    const v = h.oyuncular[pid];
    const m = h.maclar.find(x => x.evId === v.takimId || x.depId === v.takimId);
    const ev = m?.evId === v.takimId;
    const rakip = m ? (ev ? m.dep : m.ev) : '';
    const biz = m && Number(ev ? m.evSkor : m.depSkor);
    const onlar = m && Number(ev ? m.depSkor : m.evSkor);
    const sonuc = m && m.durum === 'bitti' ? `<span class="${biz > onlar ? 'yesil-yazi' : 'kirmizi-yazi'}">${biz > onlar ? 'G' : 'M'}</span> ${biz}-${onlar}` : m?.durum === 'canli' ? 'canlı' : '';
    return `<tr><td>${h.hafta}.</td><td class="kucuk">${ev ? '' : '@ '}${esc(baslik(rakip))}<div class="soluk">${sonuc}</div></td>
      <td class="sayi">${v.saniye ? Math.floor(v.saniye / 60) : '—'}</td><td class="sayi"><b>${sayi(v.vp)}</b></td>${v.saniye ? macHucreleri(v) : '<td colspan="9"></td>'}</tr>`;
  });
  const gelecek = Object.values(S.maclar).flat().filter(m => m && m.durum !== 'bitti' && (m.evId === o.takimId || m.depId === o.takimId))
    .sort((a, b) => String(a.tarih).localeCompare(String(b.tarih))).slice(0, 3);
  const ilgili = Object.values(S.hareketler).filter(h => [h.alinan, h.birakilan, h.asaGecen, h.yedegeGecen, h.verilen].flat().includes(pid))
    .sort((a, b) => (b.zaman?.toMillis?.() ?? 0) - (a.zaman?.toMillis?.() ?? 0));
  const izgara = liste => `<div class="istatistik oyuncu-ist">${liste
    .map(([ad, v, alt]) => `<div><b>${typeof v === 'number' ? sayi(v) : v}</b><span>${ad}</span>${alt ? `<small>${alt}</small>` : ''}</div>`).join('')}</div>`;
  const yzd = x => (x?.[1] ? `%${Math.round((100 * x[0]) / x[1])}` : '–');
  const mbAtis = (x, n) => { const f = v => (n ? v / n : 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 }); return x?.[1] ? `${f(x[0])}/${f(x[1])}` : ''; };
  const isr = v => (v == null ? '–' : `${v > 0 ? '+' : ''}${sayi(v)}`);
  const ab = x => (x ? `${x[0]}/${x[1]}` : '');
  const oyn = (macMac ?? []).filter(x => sureSn(x.sure) > 0);
  const top = k2 => oyn.reduce((t, x) => t + (Number(x[k2]) || 0), 0);
  const topA = k2 => oyn.reduce((t, x) => [t[0] + (x[k2]?.[0] ?? 0), t[1] + (x[k2]?.[1] ?? 0)], [0, 0]);
  const macBasi = oz?.mac ? izgara([['Dakika', oz.dk], ['Sayı', oz.sayi], ['Ribaund', oz.rib], ['Asist', oz.ast], ['VP', oz.vp], ['+/-', isr(oz.pm)],
      ['2S %', yzd(oz.iki), mbAtis(oz.iki, oz.mac)], ['3S %', yzd(oz.uc), mbAtis(oz.uc, oz.mac)], ['SA %', yzd(oz.sa), mbAtis(oz.sa, oz.mac)],
      ['Hücum rib.', oz.hr ?? '–'], ['Savunma rib.', oz.sr ?? '–'], ['Top çalma', oz.tc ?? '–'], ['Blok', oz.blk ?? '–'], ['Top kaybı', oz.tk ?? '–'], ['Faul', oz.faul ?? '–']])
    : `<div class="istatistik">${istatistik.map(([ad, d]) => `<div><b>${d}</b><span>${ad}</span></div>`).join('')}</div>`;
  const toplam = oz?.mac && oyn.length ? izgara([['Sayı', top('sayi')], ['Ribaund', top('rib')], ['Asist', top('ast')], ['Top çalma', top('tc')], ['Blok', top('blk')], ['Top kaybı', top('tk')],
    ['2 sayı', ab(topA('iki'))], ['3 sayı', ab(topA('uc'))], ['Serbest', ab(topA('sa'))]]) : '';
  return `${oyuncuVitrini(o, oz, macMac?.gorsel)}
    <div class="kart fantezi-kart">
      <div class="fantezi-durum"><span class="fd-etiket">⭐ Fantezi</span><span class="fd-deger">${durum}</span>${mevkiRozeti(mevki(pid))}${trRozeti(o)}${alDugmeleri(pid)}</div>
      ${secim ? `<div class="kucuk soluk" style="margin-top:6px">Draft: ${secim.no + 1}. seçim (${esc(takimAdi(secim.takim))})${secim.otomatik ? ' · otomatik' : ''}</div>` : ''}
      ${yonetici() && !sahip && kalan && S.bekleme[pid] ? `<button class="btn kucuk" data-is="bekleme-kaldir" data-id="${esc(pid)}" style="margin-top:6px">Beklemeyi kaldır</button>` : ''}
      ${yonetici() && asama() === 'sezon' && !sahip && !td && o.aktif !== false ? `<button class="btn kucuk" data-is="bekleme-baslat" data-id="${esc(pid)}" style="margin-top:6px">⏳ ${beklemeSaati()} saat talep süresi başlat</button>` : ''}
    </div>
    ${talepKarti}
    <div class="kart"><h3>Maç başı</h3>${macBasi}</div>
    ${toplam ? `<div class="kart"><h3>Toplam</h3>${toplam}</div>` : ''}
    <div class="kart"><h3>Hafta hafta</h3>${kutuk.length ? `<div class="tablo-kap"><table class="mac-mac genis">
      <thead><tr><th>Hf</th><th>Rakip</th><th class="sayi">Dk</th><th class="sayi">VP</th><th class="sayi">Sy</th><th class="sayi">Rb</th><th class="sayi">As</th><th class="sayi" title="Top çalma">TÇ</th><th class="sayi" title="Blok">Bl</th><th class="sayi" title="Top kaybı">TK</th><th class="sayi" title="Saha içi isabet/deneme">Sİ</th><th class="sayi" title="Üçlük isabet/deneme">3S</th><th class="sayi" title="Serbest atış isabet/deneme">SA</th></tr></thead>
      <tbody>${kutuk.join('')}</tbody></table></div>`
      : `<p class="soluk" style="margin:0">${S.tumHaftalarYuklendi && macMac !== undefined ? 'Bu sezon henüz maçı yok.' : 'Yükleniyor…'}</p>`}
      ${gelecek.length ? `<h4>Sıradaki maçlar</h4>${gelecek.map(m => `<div class="kucuk">${tarih(m.tarih)} · ${m.evId === o.takimId ? `${takimLinki(m.dep)} (iç saha)` : `@ ${takimLinki(m.ev)}`}</div>`).join('')}` : ''}</div>
    ${ilgili.length ? `<div class="kart"><h3>Fantezi hareketleri</h3>${ilgili.map(hareketSatiri).join('')}</div>` : ''}`;
}

// ---------- Kadrom ----------
// Süren hafta: maçları başlamış ama hepsi bitmemiş son puanlama haftası (yoksa null: kartlarda sezon ortalaması yazar)
// Gösterilen hafta başladıysa o haftanın verisi (bitmişse de, sıradaki haftaya geçilene kadar), yoksa null
function surenHafta() {
  const n = maclarVarsayilanHafta();
  const h = n && S.ayar && n >= S.ayar.baslangicHaftasi ? S.haftalar[n] : null;
  return h && h.maclar.some(m => m.durum !== 'oynanmadi') ? h : null;
}

// Sahada 5 As, altında yedek kulübesi. Hak varsa bir As'a ve bir Yedeğe dokunarak yer değiştirilir.
// Hafta başlamadan kartlarda sezon ortalaması; hafta başlayınca o haftanın VP'si (maçı oynanmamışsa "–", canlı maçta anlık),
// süre almayan As soluk, yerine sayılan yedekte "… yerine sayıldı". Hafta bitince bu değerler sıradaki haftaya geçilene kadar kalır.
// Sahada gösterilen hafta: seçilmediyse süren hafta (başlamadıysa null: ortalamalar). ‹ › ile başlamış haftalar arasında gezilir.
function sahaHaftasi() {
  const baslamis = puanHaftalari();
  const varsayilan = surenHafta();
  const secili = S.ui.sahaHafta != null && baslamis.find(h => h.hafta === S.ui.sahaHafta);
  const sira = baslamis.map(h => h.hafta);
  if (!varsayilan) sira.push('sonraki');
  const hafta = secili || varsayilan || null;
  const i = hafta ? sira.indexOf(hafta.hafta) : sira.length - 1;
  return { hafta, n: hafta?.hafta ?? maclarVarsayilanHafta(), onceki: sira[i - 1], sonraki: sira[i + 1] };
}

// Forma numarası (Takımım ve takım sayfasındaki saha kartları): ana uygulamanın oyuncu listesinden (data/<lig>/oyuncular.json,
// en son giydiği numara); bir kez yüklenir
function formaNo(pid) {
  if (S.formalar === undefined) {
    S.formalar = null;
    fetch(new URL(`../data/${LIG.kod}/oyuncular.json`, location.href)).then(r => (r.ok ? r.json() : [])).catch(() => [])
      .then(l => { S.formalar = new Map((Array.isArray(l) ? l : []).map(o => [String(o.id), String(o.no ?? '').trim()])); ciz(); });
  }
  return S.formalar?.get(String(pid)) ?? '';
}
function sahaKarti(tid, kGuncel, secilebilir) {
  const zorunlu = zorunluBekleyen(tid);
  const secimModu = secilebilir && S.ui.degisimModu;
  const gez = sahaHaftasi();
  // Değişiklik modunda şimdiki kadro; yoksa gösterilen haftanın kadrosu (hafta ortası değişiklikler sonraki haftadan sayılır)
  const hafta = secimModu ? surenHafta() : gez.hafta;
  const k = hafta && !secimModu ? C.haftaKadrosu(kGuncel, hafta.hafta) : kGuncel;
  const sonuc = hafta && C.haftaSiralamasi(haftaTakimlari(hafta.hafta), hafta).find(s => s.id === tid);
  const durum = new Map(sonuc ? [...sonuc.aslar, ...sonuc.yedekler].map(o => [o.id, o]) : []);
  const deger = p => {
    if (!hafta) return `${sayi(oyuncu(p).vpOrt)} <i>VP ort.</i>`;
    const d = durum.get(p);
    if (!d || ['oynanmadi', 'bay'].includes(d.macDurumu)) return '– <i>VP</i>';
    return `${sayi(d.vp)} <i>VP</i>`;
  };
  const not = p => {
    const d = hafta && durum.get(p);
    if (!d) return '';
    if (d.macDurumu === 'canli') return '<span class="saha-not canli-yazi">canlı</span>';
    if (d.rol === 'as' && !d.sayildi) return `<span class="saha-not">${d.turkKurali ? `Türk kuralı · yerine ${esc(d.yerineGiren)}` : d.macDurumu === 'bay' ? 'bu hafta maçı yok' : 'süre almadı'}</span>`;
    if (d.yerineGirdigi) return `<span class="saha-not yerine">${esc(d.yerineGirdigi)} yerine sayıldı</span>`;
    return '';
  };
  const kart = (p, rol) => {
    const o = oyuncu(p);
    const d = hafta && durum.get(p);
    const secili = rol === 'as' ? S.ui.secAs === p : S.ui.secYedek === p;
    const no = formaNo(p);
    const ic = `${no ? `<span class="saha-no">#${esc(no)}</span>` : ''}<b>${esc(o.ad)}</b><small>${esc(baslik(o.takimKod || o.takim || ''))}</small><span class="saha-vp">${deger(p)}</span>${not(p)}${mevkiRozeti(mevki(p))}`;
    const soluk = d && d.rol === 'as' && !d.sayildi;
    const sinif = `saha-oyuncu ${rol} ${secili ? 'secili' : ''} ${zorunlu.includes(p) ? 'uyari' : ''} ${soluk ? 'soluk-kart' : ''} ${d?.yerineGirdigi ? 'sayilan' : ''}`;
    return secimModu ? `<button class="${sinif}" data-is="sec-${rol}" data-id="${esc(p)}" aria-pressed="${secili}">${ic}</button>`
      : `<a class="${sinif}" href="#/oyuncu/${esc(p)}" data-is="oyuncu-panel" data-id="${esc(p)}">${ic}</a>`;
  };
  const yabanci = LIG.kural === 'tbl' ? [...k.as, ...k.yedek].filter(p => !turkMu(p)).length : null;
  let cubuk = '';
  if (secimModu) {
    const asP = k.as.includes(S.ui.secAs) ? S.ui.secAs : null;
    const yP = k.yedek.includes(S.ui.secYedek) ? S.ui.secYedek : null;
    const sorun = asP && yP ? dizilisSorunu({ as: k.as.map(p => (p === asP ? yP : p)), yedek: k.yedek.map(p => (p === yP ? asP : p)) }, k) : null;
    cubuk = `<div class="degisim-cubugu">
      <span>${asP ? `<b>${esc(oyuncu(asP).ad)}</b> yedeğe` : 'Yedeğe geçecek As\'ı seç'} ⇄ ${yP ? `<b>${esc(oyuncu(yP).ad)}</b> As'a` : 'As\'a geçecek Yedeği seç'}</span>
      ${sorun ? `<span class="kirmizi-yazi kucuk">Olmaz: ${esc(sorun)}</span>` : ''}
      <span class="satir"><button class="btn ana" data-is="degistir" ${asP && yP && !sorun ? '' : 'disabled'}>Değiştir${asama() === 'sezon' && ortakHak() && !faSinirsiz() ? ' (1 hak)' : ''}</button><button class="btn" data-is="sec-temizle">Vazgeç</button></span></div>`;
  }
  const hd = hafta && C.haftaDurumu(hafta);
  const ok = (yon, h) => `<button class="hafta-ok" data-is="saha-hafta" data-id="${h ?? ''}" ${h == null || secimModu ? 'disabled' : ''} aria-label="${yon === '‹' ? 'Önceki' : 'Sonraki'} hafta">${yon}</button>`;
  const gezgin = gez.n ? `<div class="hafta-gezgin">${ok('‹', gez.onceki)}
      <div><b>${hf(gez.n)}. hafta${sonuc ? ` · ${sayi(sonuc.toplam)} VP` : ''}</b>
        <small>${sonuc ? `${sonuc.sira}. sırada · ` : ''}${LIG.fanteziHaftasi ? `${LIG.kisa} ${gez.n}. hafta · ` : ''}${hd ? `${hd.bitti}/${hd.toplam} maç bitti${hd.canli ? ' · <span class="canli-yazi">canlı</span>' : ''}` : 'başlamadı · VP ortalamaları'}</small></div>
      ${ok('›', gez.sonraki)}</div>` : '';
  return `<div class="kart saha-kart">
    <div class="baslik-satir"><h2>Kadro</h2>${yabanci != null ? `<span class="rozet ${yabanci > kural().enFazlaYabanci ? 'uyari' : ''}">Yabancı: ${yabanci}/${kural().enFazlaYabanci}</span>` : ''}</div>
    ${secimModu ? '' : gezgin}
    ${(() => {
      // BSL: Ön oyuncular üst sırada (pota tarafı), Arka oyuncular alt sırada (kullanıcı 2026-12-04)
      const sirali = LIG.mevki ? [...k.as.filter(p => mevki(p) === 'on'), ...k.as.filter(p => mevki(p) !== 'on')] : k.as;
      const onSayisi = LIG.mevki ? sirali.filter(p => mevki(p) === 'on').length : 3;
      return `<div class="saha ${onSayisi === 2 && sirali.length === 5 ? 'on-2' : ''}"><div class="saha-cizgi"></div>${sirali.map(p => kart(p, 'as')).join('')}</div>`;
    })()}
    <div class="kulube" style="--yedek:${Math.max(1, k.yedek.length)}"><span class="kulube-ad">Yedek</span>${k.yedek.map(p => kart(p, 'yedek')).join('')}</div>
    ${secimModu ? cubuk : ''}
  </div>`;
}

// Kadrodaki oyuncuların bu haftaki maçları; maç başladıysa VP'leri
function haftaMaclariKarti(tid) {
  const gez = sahaHaftasi();
  const n = gez.n;
  const k = S.kadrolar[tid] && (gez.hafta ? C.haftaKadrosu(S.kadrolar[tid], n) : S.kadrolar[tid]);
  if (n && S.maclar[n] === undefined) maclariYukle(n);
  const maclar = n && S.maclar[n];
  if (!k || !maclar?.length) return '';
  const hv = S.haftalar[n];
  const satir = (p, rol) => {
    const o = oyuncu(p);
    const m = o.takimId && maclar.find(x => x.evId === o.takimId || x.depId === o.takimId);
    const ev = m && m.evId === o.takimId;
    const v = hv?.oyuncular?.[p];
    const almadi = m?.durum === 'bitti' && !(v?.saniye > 0);
    const durum = !m ? 'bu hafta maçı yok'
      : m.durum === 'oynanmadi' ? `${gunBasligi(m.tarih)} · ${saatYazisi(m.tarih)}`
        : m.durum === 'canli' ? '<span class="canli-yazi">canlı</span>' : `MS ${m.evSkor}-${m.depSkor}${almadi ? ' · süre almadı' : ''}`;
    const no = formaNo(p);
    return `<li><span><b>${no ? `<span class="liste-no">#${esc(no)}</span>` : ''}${oyuncuLinki(p, o.ad)}</b> <span class="rozet ${rol}">${rol === 'as' ? 'As' : 'Yedek'}</span>
      <small class="soluk" style="display:block">${m ? `${ev ? 'vs' : '@'} ${takimLinki(ev ? m.dep : m.ev)} · ` : ''}${durum}</small></span>
      <span class="sayi"><b>${m && m.durum !== 'oynanmadi' && v ? sayi(v.vp) : almadi ? '0' : '–'}</b></span></li>`;
  };
  return `<div class="kart"><div class="baslik-satir"><h3>${hf(n)}. hafta maçları</h3><a href="#/maclar/${n}">Fikstür ›</a></div>
    <ul class="oyuncu-liste hafta-maclari">${k.as.map(p => satir(p, 'as')).join('')}${k.yedek.map(p => satir(p, 'yedek')).join('')}</ul></div>`;
}

function gorunumKadrom() {
  const tid = benimTakimim();
  if (!tid) return '<div class="kart"><p class="bos">Bu sayfa için yöneticinin gönderdiği menajer linkinle girmelisin.</p></div>';
  const k = S.kadrolar[tid];
  if (!k) return '<p class="bos">Yükleniyor…</p>'; // sayfa yenilenince kadrolar bir an sonra gelir
  const t = S.takimlar[tid];
  let ana = '';
  // Draft bitti, sezon başlamadı: TBL'deki gibi saha görünümü; As–Yedek değişikliği sınırsız, hak harcanmaz (kullanıcı 2026-12-04)
  if (asama() === 'kadro') {
    const kutu = `<div class="kart"><h3>As–Yedek dizilişi</h3>${kadroKilitli() ? '' : dizilisDurumu(k)}
      <p style="margin:0 0 10px">${kadroKilitli() ? `<span class="kucuk soluk">${S.ayar.baslangicHaftasi}. hafta başladı; As–Yedek değişikliği sezon başlayınca açılır.</span>` : S.ui.degisimModu ? '<span class="kucuk soluk">Sahadan bir As’a ve kulübeden bir Yedeğe dokun.</span>'
        : '<button class="btn ana" data-is="degisim-modu">⇄ As–Yedek değişikliği yap</button>'}</p>
      <p class="kucuk" style="margin:0">${ilkHaftaMaci() ? `${gunSaat(ilkHaftaMaci())}'e (${S.ayar.baslangicHaftasi}. haftanın ilk maçı) kadar` : 'Sezon başlayana kadar'} istediğin kadar değiştirebilirsin, hak harcanmaz. ${kuralCumlesi()}.</p>
      <p class="kucuk" style="margin:10px 0 0"><a href="#/bostakiler">Boştaki oyuncular ›</a>${LIG.kupa ? ' · <a href="#/kupa">Kupa ›</a>' : ''}</p></div>`;
    return `<div class="kadrom-duzen"><div>${sahaKarti(tid, k, true)}</div><div>${kutu}${varsayilanAdMi(t?.ad) ? '' : takimAdiKarti(false)}</div></div>`;
  }
  if (asama() !== 'sezon') return `${takimKarti(tid)}${ana}${tid === benimTakimim() && !varsayilanAdMi(S.takimlar[tid]?.ad) ? takimAdiKarti(false) : ''}`;
  const hak = ortakHak() ? S.ayar.faHakki - k.fa : S.ayar.degisiklikHakki - k.degisiklik;
  const zorunlu = zorunluBekleyen(tid).length > 0;
  const aciklama = `<div class="kart"><h3>As–Yedek değişikliği</h3>${hak > 0 && !zorunlu ? dizilisDurumu(S.kadrolar[tid]) : ''}
    ${hak > 0 && !zorunlu ? `<p style="margin:0 0 10px">${S.ui.degisimModu
      ? '<span class="kucuk soluk">Sahadan bir As\'a ve kulübeden bir Yedeğe dokun.</span>'
      : '<button class="btn ana" data-is="degisim-modu">⇄ As–Yedek değişikliği yap</button>'}</p>` : ''}
    ${zorunlu ? '<p class="kirmizi-yazi" style="margin:0">Önce lisansı düşen oyuncunun yerine <a href="#/bostakiler">boştakilerden</a> oyuncu almalısın.</p>'
      : hak > 0 ? `<p class="kucuk" style="margin:0">${ortakHak() ? (faSinirsiz() ? '' : `Her değişiklik transfer hakkından 1 düşer (kalan <b>${hak}</b>). `)
        : `Sezon boyunca <b>${hakYazisi(S.ayar.degisiklikHakki)}</b> değiştirebilirsin. `}Değişiklik <b>${hf(etkinHafta())}. haftadan</b> geçerli.</p>
        <p class="ipucu">Sahadan bir As'a, kulübeden bir Yedeğe dokun; yer değiştirirler. ${kuralCumlesi()}.</p>`
        : `<p class="soluk" style="margin:0">${ortakHak() ? 'Transfer hakkın kalmadı.' : 'As–Yedek değişikliği hakkını kullandın.'}</p>`}
    <p class="kucuk" style="margin:10px 0 0">${HakAdi()}n: <b>${faKalan(k)}</b> · <a href="#/bostakiler">Boştaki oyuncular ›</a>${LIG.takas ? ' · <a href="#/takas">Takas ›</a>' : ''}</p></div>`;
  const fark = kadroFarki(tid);
  let farkKarti = '';
  if (fark > 0) {
    const son = fazlaSonu(tid);
    const gecti = !!son && son.ms <= simdi();
    const aday = fazlaAdayi(tid);
    const adayAdi = aday ? `<b>${esc(oyuncu(aday).ad)}</b>` : 'yedeklerden VP ortalaması en düşük olan';
    farkKarti = `<div class="kart sira-sende"><h3>Kadronda ${fark} fazla oyuncu var</h3>
      <p class="kucuk" style="margin:0 0 8px">${gecti ? `Süre doldu: ${adayAdi} otomatik bırakılacak.` : `${son ? `${gunSaat(son.iso)}'e kadar` : 'Haftanın ilk maçına kadar'} ${fark} oyuncu bırak; yoksa ${adayAdi} otomatik bırakılır.`}</p>
      ${gecti ? '' : `<div class="satir"><select id="fazla-birak"><option value="">Bırakılacak oyuncu</option>${[...k.as.map(p => [p, 'As']), ...k.yedek.map(p => [p, 'Yedek'])].map(([p, rol]) => `<option value="${p}" ${p === aday ? 'selected' : ''}>${esc(oyuncu(p).ad)} (${rol})</option>`).join('')}</select><button class="btn tehlike" data-is="fazla-birak">Bırak</button></div>`}</div>`;
  } else if (fark < 0) farkKarti = `<div class="kart sira-sende"><h3>Kadronda ${-fark} oyuncu eksik</h3><p class="kucuk" style="margin:0"><a href="#/bostakiler">Boştakilerden</a> kimseyi bırakmadan oyuncu ekle.</p></div>`;
  return `<div class="kadrom-ust">${benimOzetKarti()}${farkKarti}</div><div class="kadrom-duzen"><div>${sahaKarti(tid, k, hak > 0 && !zorunlu)}</div>
    <div>${haftaMaclariKarti(tid)}</div></div><div class="kadrom-ust">${aciklama}</div>`;
}

// ---------- Serbest oyuncular ----------
// Form (kullanıcı 2026-11-17): oyuncunun süre aldığı son 3 haftanın VP ortalaması; sezon ortalamasından 3 VP ve daha fazla
// yüksekse yükselen (▲), düşükse düşen (▼). Bir de değişikliğin sayılacağı haftada takımının maçı yoksa "bay".
function formBilgisi(pid) {
  const son = Object.values(S.haftalar).filter(h => h.oyuncular?.[pid]?.saniye > 0).sort((a, b) => b.hafta - a.hafta).slice(0, 3);
  if (!son.length) return null;
  const vpler = son.map(h => h.oyuncular[pid].vp ?? 0);
  const ort = vpler.reduce((t, v) => t + v, 0) / vpler.length;
  const fark = ort - (oyuncu(pid).vpOrt ?? 0);
  return { ort, vpler, haftalar: son.map(h => h.hafta), yon: fark >= 3 ? 1 : fark <= -3 ? -1 : 0 };
}
const formHtml = f => (!f ? '<span class="soluk">–</span>'
  : `<span class="form-deger" title="Son ${f.vpler.length} maç VP: ${f.vpler.map((v, i) => `${hf(f.haftalar[i])}. hf ${sayi(v)}`).join(', ')}">${sayi(f.ort)}${f.yon > 0 ? ' <i class="form-ok yukari">▲</i>' : f.yon < 0 ? ' <i class="form-ok asagi">▼</i>' : ''}</span>`);
// Değişikliğin sayılacağı haftada takımın maçı var mı (hafta verisi yoksa bilinmez: null)
function bayMi(o) {
  const n = etkinHafta();
  if (n && S.maclar[n] === undefined) maclariYukle(n);
  const maclar = S.haftalar[n]?.maclar?.length ? S.haftalar[n].maclar : S.maclar[n];
  const tk = o.takimId;
  if (!maclar?.length || !tk) return null;
  return !maclar.some(m => m.evId === tk || m.depId === tk);
}
const bayRozeti = o => (bayMi(o) ? ` <span class="rozet bay-rozet" title="${hf(etkinHafta())}. haftada takımının maçı yok">${hf(etkinHafta())}. hf bay</span>` : '');

// ---------- Fikstür: önümüzdeki haftaların rakipleri ve rakibin verdirdiği VP (draft havuzu) ----------
// Her BSL takımının maç başına rakip oyunculara verdirdiği toplam VP (oynanmış haftalardan). sira 1 = en çok verdiren (en kolay rakip)
let verilenOnbellek = null;
function verilenVp() {
  const haftalar = Object.values(S.haftalar);
  const anahtar = haftalar.map(h => `${h.hafta}:${Object.keys(h.oyuncular ?? {}).length}`).join(',');
  if (verilenOnbellek?.anahtar === anahtar) return verilenOnbellek;
  const top = new Map();
  for (const h of haftalar) {
    const takimVp = new Map();
    for (const o of Object.values(h.oyuncular ?? {})) if (o.takimId) takimVp.set(o.takimId, (takimVp.get(o.takimId) ?? 0) + (o.vp ?? 0));
    for (const m of h.maclar ?? []) {
      if (m.durum !== 'bitti') continue;
      for (const [k, rakip] of [[m.evId, m.depId], [m.depId, m.evId]]) {
        if (!takimVp.has(k)) continue;
        const x = top.get(rakip) ?? { t: 0, n: 0 };
        x.t += takimVp.get(k);
        x.n += 1;
        top.set(rakip, x);
      }
    }
  }
  const sirali = [...top].map(([id, x]) => [id, x.t / x.n]).sort((a, b) => b[1] - a[1]);
  const lig = sirali.length ? sirali.reduce((t, [, v]) => t + v, 0) / sirali.length : 0;
  verilenOnbellek = { anahtar, ort: new Map(sirali), sira: new Map(sirali.map(([id], i) => [id, i + 1])), lig, n: sirali.length };
  return verilenOnbellek;
}
// Henüz bitmemiş ilk 3 BSL haftası; maç listeleri yoksa yüklenir
const FIKSTUR_HAFTA = 3;
const fiksturYukleniyor = new Set();
function gelecekHaftalar() {
  const hs = (S.index?.haftalar ?? []).filter(h => !h.bitti).slice(0, FIKSTUR_HAFTA).map(h => h.hafta);
  for (const n of hs) {
    if (S.maclar[n] !== undefined || fiksturYukleniyor.has(n)) continue;
    fiksturYukleniyor.add(n);
    VERI.maclar(n).catch(() => []).then(m => { S.maclar[n] = m; fiksturYukleniyor.delete(n); ciz(); });
  }
  return hs;
}
let kodHaritasi = null;
function takimKodu(id) {
  if (kodHaritasi?.rehber !== S.rehber) {
    kodHaritasi = { rehber: S.rehber, m: new Map() };
    for (const o of S.rehber.values()) if (o.takimId && o.takimKod) kodHaritasi.m.set(o.takimId, o.takimKod);
  }
  return kodHaritasi.m.get(id) ?? '';
}
// Oyuncunun önümüzdeki haftalardaki maçları: [{ n, ev, rakip, kod, ad, sira, ort }] (bay: { n, bay }, yükleniyor: { n, yuk })
function fikstur(o) {
  const v = verilenVp();
  return gelecekHaftalar().map(n => {
    const maclar = S.maclar[n];
    if (!maclar) return { n, yuk: true };
    const m = maclar.find(x => x.evId === o.takimId || x.depId === o.takimId);
    if (!m) return { n, bay: true };
    const ev = m.evId === o.takimId;
    const rakip = ev ? m.depId : m.evId;
    const ad = baslik(ev ? m.dep : m.ev);
    return { n, ev, rakip, ad, kod: takimKodu(rakip) || ad.slice(0, 3).toLocaleUpperCase('tr'), sira: v.sira.get(rakip), ort: v.ort.get(rakip) };
  });
}
function fiksturHtml(f) {
  const v = verilenVp();
  const dilim = Math.ceil(v.n / 3);
  const sinif = x => (!x.sira ? '' : x.sira <= dilim ? 'fk-kolay' : x.sira > v.n - dilim ? 'fk-zor' : 'fk-orta');
  return `<span class="fikstur">${f.map(x => (x.yuk ? '<i class="fk">…</i>'
    : x.bay ? `<i class="fk fk-bay" title="${hf(x.n)}. haftada maçı yok">bay</i>`
      : `<i class="fk ${sinif(x)}" title="${hf(x.n)}. hafta: ${x.ev ? 'evde' : 'deplasmanda'} ${esc(x.ad)}${x.sira ? ` · rakip oyunculara maç başı ${sayi(x.ort)} VP verdiriyor (en çok verdiren ${x.sira}./${v.n})` : ''}">${x.ev ? '' : '@'}${esc(x.kod)}</i>`)).join('')}</span>`;
}
// Önümüzdeki 3 haftanın tahmini VP toplamı: oyuncunun seviyesi (sezon ortalaması %60 + son 3 maç %40) × rakibin verdirdiği VP'nin lig
// ortalamasına oranı (%85–115 arası). Bay haftası 0.
function beklenti(o, f = fikstur(o)) {
  const v = verilenVp();
  const form = formBilgisi(o.id);
  const seviye = form ? 0.6 * (o.vpOrt ?? 0) + 0.4 * form.ort : (o.vpOrt ?? 0);
  return f.reduce((t, x) => t + (x.bay || x.yuk ? 0 : seviye * (x.ort && v.lig ? Math.min(1.15, Math.max(0.85, x.ort / v.lig)) : 1)), 0);
}

// Boştakiler'de ve fazla oyuncu bırakmada ortalama ve maç: sitenin sezon verisi; yoksa rehber (yalnız şimdiki takımındaki maçlar).
const sezonu = o => { const x = S.sezon.get(String(o.id)); return x?.mac ? { mac: x.mac, vp: x.vp, sayi: x.sayi } : { mac: o.mac ?? 0, vp: o.vpOrt ?? 0, sayi: o.sayiOrt ?? 0 }; };
function gorunumSerbest() {
  if (!['kadro', 'sezon'].includes(asama())) return '<div class="kart"><p class="bos">Boştaki oyuncular draft bitince burada görünür.</p></div>';
  const alimAcik = transferAcik();
  const tid = benimTakimim();
  const k = tid && S.kadrolar[tid];
  const sahip = sahipler();
  const ara = aramaNorm(S.ui.ara);
  const bslTakimlar = [...new Set([...S.rehber.values()].filter(o => o.aktif).map(o => o.takim))].sort((a, b) => a.localeCompare(b, 'tr'));
  const toplu = topluTalepAcik();
  // Toplu talepte bütün liste talep süresinde: ayrı kartta sadece talip olunan oyuncular, ana listede herkes
  const talepte = talepteOyuncular().filter(x => !toplu || x.td.talipler.length || yeniLisansli(x.pid));
  const talepteIdler = toplu ? new Set() : new Set(talepte.map(x => x.pid));
  const liste = [...S.rehber.values()].filter(o => o.aktif && !sahip.has(o.id) && !talepteIdler.has(o.id)
    && (!S.ui.sadeceTurk || o.turk) && (!S.ui.bslTakim || o.takim === S.ui.bslTakim)
    && (!S.ui.mevkiFiltre || mevki(o.id) === S.ui.mevkiFiltre)
    && (!ara || aramaNorm(o.ad).includes(ara)));
  // Sıralama: VP ortalaması, son oynanan haftanın VP'si ya da sayı ortalaması
  const sonHafta = Object.values(S.haftalar).filter(h => h.maclar?.some(m => m.durum !== 'oynanmadi')).sort((a, b) => b.hafta - a.hafta)[0];
  const formlar = new Map(liste.map(o => [o.id, formBilgisi(o.id)]));
  const SIRALAR = { vp: ['VP ort.', o => sezonu(o).vp ?? 0], form: ['Form (son 3)', o => formlar.get(o.id)?.ort ?? -99],
    ...(sonHafta ? { hafta: [`${sonHafta.hafta}. hafta VP`, o => sonHafta.oyuncular[o.id]?.vp ?? -99] } : {}), sayi: ['Sayı ort.', o => sezonu(o).sayi ?? 0] };
  const sirala = SIRALAR[S.ui.faSirala] ? S.ui.faSirala : 'vp';
  liste.sort((a, b) => SIRALAR[sirala][1](b) - SIRALAR[sirala][1](a));
  const haftaSutunu = sirala === 'hafta';
  const hak = k && (alimAcik || toplu) ? S.ayar.faHakki - k.fa : 0;
  const zorunlu = tid ? zorunluBekleyen(tid) : [];
  const eksik = tid ? Math.max(0, -kadroFarki(tid)) : 0;
  const alabilir = alimAcik && (hak > 0 || zorunlu.length > 0 || eksik > 0);
  let panel = '';
  const td = S.ui.faAl && talepDurumu(S.ui.faAl);
  if (S.ui.faAl && k && td?.evre === 'talep') {
    const al = oyuncu(S.ui.faAl);
    const benim = td.talepler[tid];
    panel = `<div class="kart sira-sende"><h3>${esc(al.ad)} ${trRozeti(al)} <span class="soluk kucuk">${esc(al.takim)}</span></h3>
      <p>Bu oyuncu talep süresinde (<b>${sureYazisi(td.kalan)}</b> kaldı, şu an ${td.talipler.length} takım talip). Süre bitince talip olan takımlar arasında <b>kura</b> çekilir.
      Kazanırsan seçtiğin oyuncu bırakılır, ${al.ad} onun yerine (As ya da Yedek) geçer ve ${hakAdi()}ndan 1 düşer. ${kuralCumlesi()}.</p>
      <div class="satir"><select id="fa-birak"><option value="">Kazanırsam bırakacağım oyuncu</option>
        ${[...k.as.map(p => [p, 'As']), ...k.yedek.map(p => [p, 'Yedek'])].map(([p, rol]) => `<option value="${p}" ${benim === p ? 'selected' : ''}>${esc(oyuncu(p).ad)} (${rol})</option>`).join('')}</select>
      <button class="btn ana" data-is="talep-onayla">${benim ? 'Talebi güncelle' : 'Talep et'}</button><button class="btn" data-is="fa-vazgec">Vazgeç</button></div></div>`;
  } else if (S.ui.faAl && k) {
    const al = oyuncu(S.ui.faAl);
    // Hakkı bittiyse sadece lisansı düşen oyuncunun yerine alabilir
    const birakilabilir = [...k.as.map(p => [p, 'As']), ...k.yedek.map(p => [p, 'Yedek'])]
      .filter(([p]) => hak > 0 || zorunlu.includes(p))
      .sort(([a], [b]) => zorunlu.includes(b) - zorunlu.includes(a));
    panel = `<div class="kart sira-sende"><h3>${esc(al.ad)} ${trRozeti(al)} <span class="soluk kucuk">${esc(al.takim)}</span></h3>
      <p>Kimin yerine alıyorsun? <span class="soluk kucuk">${hf(etkinHafta())}. haftadan geçerli</span></p>
      <div class="satir"><select id="fa-birak">${eksik ? `<option value="__ekle" selected>Kimseyi bırakmadan ekle (kadron ${eksik} eksik)</option>` : ''}<option value="">Bırakılacak oyuncu</option>
        ${birakilabilir.map(([p, rol]) => `<option value="${p}" ${!eksik && zorunlu[0] === p ? 'selected' : ''}>${esc(oyuncu(p).ad)} (${rol})${zorunlu.includes(p) ? ' · lisansı düştü, hak kullanmaz' : ''}</option>`).join('')}</select>
      <button class="btn ana" data-is="fa-onayla">Onayla</button><button class="btn" data-is="fa-vazgec">Vazgeç</button></div></div>`;
  }
  const alHucresi = o => {
    const td = talepDurumu(o.id);
    return td ? talepHucresi(o.id, td, hak > 0) : alabilir ? `<button class="btn kucuk ana" data-is="fa-al" data-id="${o.id}">Al</button>` : '';
  };
  const adLinki = o => oyuncuLinki(o.id, o.ad);
  // Talip olan takımlar oyuncunun adının altında (kullanıcı 2026-12-05: "kimler olduğu görünsün")
  const talipSatiri = pid => { const t = talepDurumu(pid)?.talipler ?? []; return t.length ? `<small class="talipler">Talip: ${t.map(x => esc(takimAdi(x))).join(', ')}</small>` : ''; };
  const gosterilen = liste.slice(0, 300);
  const listeHtml = telefon()
    ? `<div class="fa-liste">${gosterilen.map(o => `<div class="fa-kart">
        <div class="ad">${adLinki(o)} ${mevkiRozeti(mevki(o.id))}${trRozeti(o)}${bayRozeti(o)}${talipSatiri(o.id)}<small>${takimLinki(o.takim)} · ${sezonu(o).mac} maç${sirala === 'form' ? ` · VP ort. ${sayi(sezonu(o).vp)}` : formlar.get(o.id) ? ` · form ${formHtml(formlar.get(o.id))}` : ''}</small></div>
        <div class="fa-vp"><b>${haftaSutunu ? (sonHafta.oyuncular[o.id] ? sayi(sonHafta.oyuncular[o.id].vp) : '–') : sirala === 'sayi' ? sayi(sezonu(o).sayi) : sirala === 'form' ? formHtml(formlar.get(o.id)) : sayi(sezonu(o).vp)}</b><small>${SIRALAR[sirala][0]}</small></div>
        <div class="fa-al">${alHucresi(o)}</div></div>`).join('') || '<p class="bos">Oyuncu bulunamadı</p>'}</div>`
    : `<div class="tablo-kap"><table>
        <thead><tr><th>Oyuncu</th><th>${LIG.kisa} takımı</th><th class="sayi ${haftaSutunu ? 'dar-gizle' : ''}">Maç</th><th class="sayi">VP ort.</th><th class="sayi" title="Süre aldığı son 3 haftanın VP ortalaması; ▲ ▼ sezon ortalamasına göre">Form</th>${haftaSutunu ? `<th class="sayi">${sonHafta.hafta}. hf</th>` : '<th class="sayi dar-gizle">Sayı</th>'}<th></th></tr></thead>
        <tbody>${gosterilen.map(o => `<tr class="${S.ui.panel === o.id ? 'ben' : ''}">
          <td>${adLinki(o)} ${mevkiRozeti(mevki(o.id))}${trRozeti(o)}${bayRozeti(o)}${talipSatiri(o.id)}</td><td class="kucuk">${bslTakimHucre(o)}</td>
          <td class="sayi ${haftaSutunu ? 'dar-gizle' : ''}">${sezonu(o).mac}</td><td class="sayi"><b>${sayi(sezonu(o).vp)}</b></td><td class="sayi">${formHtml(formlar.get(o.id))}</td>${haftaSutunu ? `<td class="sayi"><b>${sonHafta.oyuncular[o.id] ? sayi(sonHafta.oyuncular[o.id].vp) : '–'}</b></td>` : `<td class="sayi dar-gizle">${sayi(sezonu(o).sayi)}</td>`}
          <td class="sayi">${alHucresi(o)}</td></tr>`).join('')
          || '<tr><td colspan="7" class="bos">Oyuncu bulunamadı</td></tr>'}</tbody>
      </table></div>`;
  // Sezon boyunca hep görünür (boşsa da), menajerler yerini bilsin
  // Toplu talepte herkes talep süresinde: talip olunanlar üste çıkarılmaz (kullanıcı 2026-12-05: "insanlara fırsat çıkarma")
  const talepKarti = toplu ? '' : alimAcik ? `<div class="kart talep-kart"><h3>Talep süresindeki oyuncular <span class="soluk">(${talepte.length})</span></h3>
    ${talepte.length ? '' : '<p class="soluk kucuk" style="margin:0">Şu an talep süresinde oyuncu yok.</p>'}
    <div class="fa-liste">${talepte.map(({ pid, td }) => {
      const o = S.rehber.get(pid);
      return `<div class="fa-kart">
        <div class="ad">${adLinki(o)} ${mevkiRozeti(mevki(pid))}${trRozeti(o)}<small>${toplu && !yeniLisansli(pid) ? '' : `${esc(talepKaynagi(pid))} · `}${takimLinki(o.takim)}</small>${td.talipler.length ? `<small class="talipler">Talip: ${td.talipler.map(t => esc(takimAdi(t))).join(', ')}</small>` : ''}</div>
        <div class="fa-vp"><b>${sayi(sezonu(o).vp)}</b><small>VP ort.</small></div>
        <div class="fa-al">${talepHucresi(pid, td, hak > 0)}</div></div>`;
    }).join('')}</div></div>` : '';
  return `${zorunlu.length ? `<div class="kart hata-kutu"><b>Zorunlu değişiklik:</b> ${zorunlu.map(p => esc(oyuncu(p).ad)).join(', ')} artık TBF'de lisanslı görünmüyor. Aşağıdan kadro kuralına uygun bir oyuncu seçip <b>Al</b>'a bas; bu değişiklik ${hakAdi()}ndan düşmez.</div>` : ''}
    ${panel}
    ${talepKarti}
    <div class="kart">
      <div class="baslik-satir"><h2>Boştaki oyuncular</h2>${toplu ? `<span class="soluk kucuk">Talepler ${gunSaat(transferAcilis())}'da kurayla sonuçlanır</span>`
        : !alimAcik ? `<span class="soluk kucuk">${transferKapaliMetni()}</span>`
        : tid ? `<span class="rozet">${HakAdi()}: ${faKalan(k)}</span>` : ''}</div>
      <div class="satir" style="margin-bottom:10px">
        <input type="search" id="ara" data-ui="ara" placeholder="Oyuncu ara" value="${esc(S.ui.ara)}" class="ara">
        <select id="f-takim" data-ui="bslTakim"><option value="">Bütün ${LIG.kisa} takımları</option>${bslTakimlar.map(t => `<option ${t === S.ui.bslTakim ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        ${mevkilerHazir() ? `<select id="f-mevki" data-ui="mevkiFiltre"><option value="">Ön + Arka</option><option value="on" ${S.ui.mevkiFiltre === 'on' ? 'selected' : ''}>Sadece Ön</option><option value="arka" ${S.ui.mevkiFiltre === 'arka' ? 'selected' : ''}>Sadece Arka</option></select>` : ''}
        <label class="secenek"><input type="checkbox" id="f-turk" data-ui="sadeceTurk" ${S.ui.sadeceTurk ? 'checked' : ''}> Sadece Türkler</label>
      </div>
      <div class="secenekler">${Object.entries(SIRALAR).map(([k2, [ad]]) => `<button class="secenek ${k2 === sirala ? 'aktif' : ''}" data-is="fa-sirala" data-id="${k2}">${ad}</button>`).join('')}</div>
      ${listeHtml}
    </div>`;
}

// Talep süresindeki oyuncunun satırı: kalan süre, talip sayısı, talep et / geri çek
function talepHucresi(pid, td, hakVar) {
  const tid = benimTakimim();
  const talip = td.talipler.length ? `<a href="#/oyuncu/${pid}" class="rozet talip-sayisi" title="${esc(td.talipler.map(t => takimAdi(t)).join(', '))}">${td.talipler.length} talip</a>` : '';
  if (td.evre === 'kura') return `<div class="talep-hucre"><span class="rozet uyari" title="Talep süresi bitti, kura çekilecek">🎲 Kura</span>${talip}</div>`;
  const rozet = `<span class="rozet uyari" title="${topluTalepAcik() ? `${gunSaat(transferAcilis())}'a kadar` : `${beklemeSaati()} saat`} kimse alamaz; süre bitince talip olanlar arasında kura çekilir">⏳ ${sureYazisi(td.kalan)}</span>${talip}`;
  if (!tid || !td.acik) return `<div class="talep-hucre">${rozet}</div>`;
  if (td.talepler[tid]) return `<div class="talep-hucre">${rozet}<span class="rozet as">talip oldun</span><button class="btn kucuk" data-is="talep-geri" data-id="${pid}">Geri çek</button></div>`;
  return `<div class="talep-hucre">${rozet}${hakVar ? `<button class="btn kucuk ana" data-is="fa-al" data-id="${pid}">Talep et</button>` : ''}</div>`;
}

// ---------- Takas ----------
function takasSorunu(verenId, alanId, verenYeni, alanYeni, verenEski = S.kadrolar[verenId], alanEski = S.kadrolar[alanId]) {
  const v = dizilisSorunu(verenYeni, verenEski);
  if (v) return `Bu takas olmaz: ${takimAdi(verenId)} kadrosunda ${v}.`;
  const a = dizilisSorunu(alanYeni, alanEski);
  if (a) return `Bu takas olmaz: ${takimAdi(alanId)} kadrosunda ${a}.`;
  return null;
}

function teklifGecerliligi(t) {
  const v = S.kadrolar[t.veren];
  const a = S.kadrolar[t.alan];
  const vt = [...v.as, ...v.yedek];
  const at = [...a.as, ...a.yedek];
  if (!t.verilen.every(p => vt.includes(p)) || !t.alinan.every(p => at.includes(p))) return 'Oyunculardan biri artık o takımda değil.';
  const yeni = C.takasKadrolari(v, a, t.verilen, t.alinan);
  return takasSorunu(t.veren, t.alan, yeni.veren, yeni.alan);
}

function rolu(tid, pid) {
  return S.kadrolar[tid]?.as.includes(pid) ? 'As' : 'Yedek';
}

// Takası onaylayan/reddeden yönetici (2026-12-12'den sonraki takaslarda kayıtlı)
const onaylayanAdi = tid => (tid === 'admin' ? 'Yönetici' : `${takimAdi(tid)} menajeri`);
function teklifKarti(t, butonlar = '') {
  const durumlar = { bekliyor: 'Bekliyor', onay: 'Yönetici onayı bekleniyor', kabul: 'Tamamlandı', red: 'Reddedildi', iptal: 'İptal edildi', 'yonetici-red': 'Yönetici reddetti' };
  const acik = ['bekliyor', 'onay'].includes(t.durum);
  const sorun = acik ? teklifGecerliligi(t) : null;
  return `<div class="teklif">
    <div class="baslik-satir"><span class="kucuk soluk">${t.zaman ? tarih(t.zaman) : ''}</span><span class="rozet ${t.durum === 'kabul' ? 'as' : t.durum === 'onay' ? 'uyari' : ''}">${durumlar[t.durum] ?? t.durum}</span></div>
    <div class="yon">
      <div><b>${esc(takimAdi(t.veren))}</b> verir:<br>${t.verilen.map(p => `${oyuncuAdi(p, { link: true })}${acik ? ` <span class="soluk kucuk">(${rolu(t.veren, p)})</span>` : ''}`).join('<br>')}</div>
      <div class="ok">⇄</div>
      <div><b>${esc(takimAdi(t.alan))}</b> verir:<br>${t.alinan.map(p => `${oyuncuAdi(p, { link: true })}${acik ? ` <span class="soluk kucuk">(${rolu(t.alan, p)})</span>` : ''}`).join('<br>')}</div>
    </div>
    ${t.not ? `<p class="kucuk" style="margin:6px 0 0">“${esc(t.not)}”</p>` : ''}
    ${t.onaylayanTakim && ['kabul', 'yonetici-red'].includes(t.durum) ? `<p class="kucuk soluk" style="margin:6px 0 0">${t.durum === 'kabul' ? 'Onaylayan' : 'Reddeden'}: ${esc(onaylayanAdi(t.onaylayanTakim))}${t.onayZamani ? ` · ${tarih(t.onayZamani)}` : ''}</p>` : ''}
    ${sorun ? `<div class="hata-kutu kucuk">${esc(sorun)}</div>` : ''}
    ${butonlar ? `<div class="satir" style="margin-top:8px">${butonlar}</div>` : ''}
  </div>`;
}

function gorunumTakas() {
  if (!transferAcik()) return `<div class="kart"><p class="bos">${transferKapaliMetni()}</p></div>`;
  // Yeni sonuçlar bu ziyarette görünür, rozet hemen düşer
  if (!S.ui.takasYeni) {
    S.ui.takasYeni = takasSonuclari();
    try { if (benimTakimim()) localStorage.setItem(takasGorulduAnahtari(), String(Date.now())); } catch { /* gizli sekme */ }
    if (S.ui.takasYeni.length) setTimeout(ciz, 0); // menü rozeti
  }
  const sonucHtml = S.ui.takasYeni.length ? `<div class="kart sira-sende">${S.ui.takasYeni.map(x => `<p style="margin:4px 0">${x.ikon} ${esc(x.metin)} <span class="soluk kucuk">${x.t.verilen.map(p => esc(oyuncu(p).ad)).join(', ')} ⇄ ${x.t.alinan.map(p => esc(oyuncu(p).ad)).join(', ')}</span></p>`).join('')}</div>` : '';
  const tid = benimTakimim();
  const hepsi = Object.values(S.teklifler).sort((a, b) => (b.zaman?.toMillis?.() ?? 0) - (a.zaman?.toMillis?.() ?? 0));
  const gelen = hepsi.filter(t => t.durum === 'bekliyor' && t.alan === tid);
  const giden = hepsi.filter(t => t.durum === 'bekliyor' && t.veren === tid);
  const onayda = hepsi.filter(t => t.durum === 'onay' && (yonetici() || t.veren === tid || t.alan === tid));
  const biten = hepsi.filter(t => t.durum === 'kabul');
  let yeni = '';
  if (tid) {
    const k = S.kadrolar[tid];
    const karsi = S.ui.takasTakim && S.kadrolar[S.ui.takasTakim];
    const chip = (p, liste, isim) => {
      const i = liste.indexOf(p);
      return `<button class="secim-chip ${i >= 0 ? 'secili' : ''}" data-is="${isim}" data-id="${p}">${i >= 0 ? `<b>${i + 1}</b> ` : ''}${oyuncuAdi(p)} <span class="soluk kucuk">${rolu(isim === 'tk-ver' ? tid : S.ui.takasTakim, p)}</span></button>`;
    };
    const esitSayi = S.ui.verilen.length >= 1 && (esitsizTakas() ? S.ui.alinan.length >= 1 : S.ui.verilen.length === S.ui.alinan.length);
    let onizleme = '';
    if (karsi && esitSayi) {
      const y = C.takasKadrolari(k, karsi, S.ui.verilen, S.ui.alinan);
      const sorun = takasSorunu(tid, S.ui.takasTakim, y.veren, y.alan);
      const yer = p => (y.veren.as.includes(p) ? 'As' : 'Yedek');
      const fark = (kk, ad) => { const f = kadroSayisi(kk) - kadroBoyu(); return !f ? '' : `<br>${ad} ${kadroSayisi(kk)} kişi kalır: ${f < 0 ? 'boştakilerden ekleyerek tamamlar.' : `takasın geçtiği haftanın ilk maçına kadar ${f} oyuncu bırakır (bırakmazsa yedeklerden VP ortalaması en düşük olan otomatik gider).`}`; };
      onizleme = `<div class="uyari-kutu kucuk">${S.ui.verilen.length === S.ui.alinan.length
        ? S.ui.verilen.map((p, i) => `${esc(oyuncu(S.ui.alinan[i]).ad)}, senin kadronda ${esc(oyuncu(p).ad)} yerine ${rolu(tid, p)} olur.`).join('<br>')
        : `Kadrona: ${S.ui.alinan.map(p => `${esc(oyuncu(p).ad)} (${yer(p)})`).join(', ')}`}${fark(y.veren, 'Kadron')}${fark(y.alan, esc(takimAdi(S.ui.takasTakim)))}</div>
        ${sorun ? `<div class="hata-kutu kucuk">${esc(sorun)}</div>` : ''}`;
    }
    const kt = S.ui.karsiTeklif && S.teklifler[S.ui.karsiTeklif];
    yeni = `<div class="kart ${kt ? 'sira-sende' : ''}" id="takas-formu"><h3>${kt ? `Karşı teklif · ${esc(takimAdi(kt.veren))}` : 'Yeni takas teklifi'}</h3>
      ${kt ? `<p class="kucuk" style="margin:0 0 8px">Gönderince ${esc(takimAdi(kt.veren))}’in teklifi reddedilmiş olur. <a href="#" data-is="karsi-vazgec">Vazgeç</a></p>` : ''}
      <p class="kucuk soluk ipucu">${esitsizTakas() ? 'İki taraftan 1–3 oyuncu seç; sayılar farklı olabilir.' : 'İki taraftan aynı sayıda (1–3) oyuncu seç; 1. verdiğinin yerine 1. aldığın geçer.'} <a href="#/kurallar">Kurallar</a></p>
      <select id="takas-takim" data-ui="takasTakim"><option value="">Takım seç</option>${takimlar().filter(t => t.id !== tid).map(t => `<option value="${t.id}" ${t.id === S.ui.takasTakim ? 'selected' : ''}>${esc(t.ad)}</option>`).join('')}</select>
      ${karsi ? `<div class="iki-kolon" style="margin-top:10px">
        <div><b>Vereceklerin</b><div>${[...k.as, ...k.yedek].map(p => chip(p, S.ui.verilen, 'tk-ver')).join('')}</div></div>
        <div><b>Alacakların</b><div>${[...karsi.as, ...karsi.yedek].map(p => chip(p, S.ui.alinan, 'tk-al')).join('')}</div></div>
      </div>
      ${onizleme}
      <input type="text" id="takas-not" maxlength="200" placeholder="Not (isteğe bağlı)" style="width:100%;margin:8px 0">
      <button class="btn ana" data-is="teklif-gonder" ${esitSayi ? '' : 'disabled'}>Teklifi gönder</button>` : ''}
    </div>`;
  }
  const gelenHtml = gelen.length ? `<div class="kart"><h3>Sana gelen teklifler</h3>${gelen.map(t => teklifKarti(t, `<button class="btn ana" data-is="teklif-kabul" data-id="${t.id}" ${teklifGecerliligi(t) ? 'disabled' : ''}>Kabul et</button><button class="btn" data-is="karsi-teklif" data-id="${t.id}">Karşı teklif</button><button class="btn tehlike" data-is="teklif-red" data-id="${t.id}">Reddet</button>`)).join('')}</div>` : '';
  const onayHtml = onayda.length ? `<div class="kart ${yonetici() ? 'sira-sende' : ''}"><h3>${yonetici() ? 'Onayını bekleyen takaslar' : 'Yönetici onayı bekleyen takasların'}</h3>
    ${onayda.map(t => teklifKarti(t, [
      yonetici() && `<button class="btn ana" data-is="takas-onayla" data-id="${t.id}" ${teklifGecerliligi(t) ? 'disabled' : ''}>Onayla</button><button class="btn tehlike" data-is="takas-reddet" data-id="${t.id}">Reddet</button>`,
      t.veren === tid && `<button class="btn" data-is="teklif-iptal" data-id="${t.id}">Geri çek</button>`,
    ].filter(Boolean).join(''))).join('')}</div>` : '';
  const gidenHtml = giden.length ? `<div class="kart"><h3>Gönderdiğin teklifler</h3>${giden.map(t => teklifKarti(t, `<button class="btn" data-is="teklif-iptal" data-id="${t.id}">Geri çek</button>`)).join('')}</div>` : '';
  const ligHtml = `<div class="kart"><h3>Ligdeki takaslar</h3>${biten.length ? biten.map(t => teklifKarti(t)).join('') : '<p class="soluk" style="margin:0">Henüz takas yapılmadı.</p>'}</div>`;
  const giris = tid ? '' : '<div class="kart"><p style="margin:0">Takas teklif etmek için menajer linkinle gir.</p></div>';
  if (genis()) return `${giris}${sonucHtml}<div class="iki-sutun"><div>${yeni}${gidenHtml}</div><div>${onayHtml}${gelenHtml}${ligHtml}</div></div>`;
  return `${giris}${sonucHtml}${onayHtml}${gelenHtml}${yeni}${gidenHtml}${ligHtml}`;
}

// ---------- Hareketler ----------
function hareketSatiri(h) {
  let metin = '';
  const ad = p => oyuncuAdi(p, { link: true });
  if (h.tur === 'zorunlu') metin = `<b>${esc(takimAdi(h.takim))}</b> lisansı düşen ${ad(h.birakilan)} yerine ${ad(h.alinan)} aldı (zorunlu değişiklik).`;
  else if (h.tur === 'serbest') metin = `<b>${esc(takimAdi(h.takim))}</b> serbest oyuncu aldı: ${ad(h.alinan)} · Bıraktı: ${ad(h.birakilan)}`;
  else if (h.tur === 'degisiklik') metin = `<b>${esc(takimAdi(h.takim))}</b> As–Yedek değişikliği: As'a geçen ${ad(h.asaGecen)} · Yedeğe geçen ${ad(h.yedegeGecen)}`;
  else if (h.tur === 'takas') metin = `<b>${esc(takimAdi(h.veren))}</b> ⇄ <b>${esc(takimAdi(h.takim))}</b> takası (${esc(h.onaylayanTakim ? onaylayanAdi(h.onaylayanTakim) : 'yönetici')} onayladı): ${h.verilen.map(ad).join(', ')} ⇄ ${h.alinan.map(ad).join(', ')}`;
  else if (h.tur === 'talep') metin = `<b>${esc(takimAdi(h.takim))}</b> talep kurasını kazandı: ${ad(h.alinan)} · Bıraktı: ${ad(h.birakilan)}
    <div class="kucuk soluk">Talip olanlar (${h.talipler.length}): ${h.talipler.map(t => esc(takimAdi(t))).join(', ')}</div>`;
  else if (h.tur === 'talep-yok') metin = `${ad(h.alinan)} için talep eden takımların hiçbiri o an kurala uymadığı için oyuncu boştakilere düştü.`;
  else if (h.tur === 'otomatik') metin = `<b>${esc(takimAdi(h.takim))}</b>: lisansı düşen ${ad(h.birakilan)} yerine aynı ${LIG.kisa} takımına gelen ${ad(h.alinan)} otomatik geçti (hak kullanılmadı).`;
  else if (h.tur === 'ekleme') metin = `<b>${esc(takimAdi(h.takim))}</b> eksik kadrosuna boştakilerden ${ad(h.alinan)} ekledi.`;
  else if (h.tur === 'birakma') metin = `<b>${esc(takimAdi(h.takim))}</b> fazla oyuncusu ${ad(h.birakilan)} ${h.otomatik ? 'otomatik bırakıldı (süre doldu, yedeklerde VP ortalaması en düşük)' : 'bıraktı'}.`;
  else if (h.tur === 'yonetici') metin = `Yönetici, <b>${esc(takimAdi(h.takim))}</b> kadrosunda ${ad(h.birakilan)} yerine ${ad(h.alinan)} koydu.`;
  else if (h.tur === 'kura-duzelt') metin = `Kura düzeltmesi: ${ad(h.alinan)} <b>${esc(takimAdi(h.takim))}</b> takımına geçti (<b>${esc(takimAdi(h.onceki))}</b> talebini geri çekmişti; ${ad(h.geri)} oraya döndü).`;
  else if (h.tur === 'yonetici-birak') metin = `Yönetici, ${ad(h.birakilan)} oyuncusunu <b>${esc(takimAdi(h.takim))}</b> kadrosundan çıkardı.`;
  else if (h.tur === 'yonetici-dizilis') metin = `Yönetici, <b>${esc(takimAdi(h.takim))}</b> dizilişini değiştirdi. As: ${h.as.map(ad).join(', ')} · Yedek: ${h.yedek.map(ad).join(', ')}`;
  else metin = esc(h.metin ?? h.tur);
  return `<div class="teklif"><div class="kucuk soluk">${h.zaman ? tarih(h.zaman) : ''}${h.hafta ? ` · ${hf(h.hafta)}. haftadan geçerli` : ''}</div>${metin}</div>`;
}

// Yönetici: bütün takımların transfer hakları, süren talepler (kim kime talip, kimi bırakacak) ve hamlelerin tamamı
function gorunumTransferler() {
  const haklar = takimlar().sort((a, b) => (a.ad ?? '').localeCompare(b.ad ?? '', 'tr')).map(t => {
    const k = S.kadrolar[t.id] ?? {};
    const son = Object.values(S.hareketler).filter(h => h.takim === t.id || h.veren === t.id)
      .sort((a, b) => (b.zaman?.toMillis?.() ?? 0) - (a.zaman?.toMillis?.() ?? 0))[0];
    return `<tr><td><a href="#/takim/${t.id}"><b>${esc(t.ad)}</b></a></td>
      <td class="sayi">${hakSayaci(k.fa, S.ayar.faHakki)}</td>${ortakHak() ? '' : `<td class="sayi">${k.degisiklik ?? 0}</td>`}
      <td class="kucuk soluk">${son?.zaman ? tarih(son.zaman) : '—'}</td></tr>`;
  }).join('');
  const talepler = Object.entries(S.bekleme).filter(([, b]) => Object.keys(b.talepler ?? {}).length).map(([pid, b]) => {
    const kalan = D.beklemeKalan(b);
    return `<div class="teklif"><div class="baslik-satir"><b>${oyuncuAdi(pid, { link: true })}</b>
      <span class="kucuk ${kalan ? 'soluk' : 'kirmizi-yazi'}">${kalan ? `⏳ ${sureYazisi(kalan)} kaldı` : 'süre bitti · kura bekliyor'}</span></div>
      <ul class="kucuk" style="margin:4px 0 0;padding-left:18px">${Object.entries(b.talepler).map(([tid, birak]) =>
        `<li><b>${esc(takimAdi(tid))}</b> · kazanırsa bırakacak: ${oyuncuAdi(birak, { link: true })}</li>`).join('')}</ul></div>`;
  }).join('');
  const liste = Object.values(S.hareketler).sort((a, b) => (b.zaman?.toMillis?.() ?? 0) - (a.zaman?.toMillis?.() ?? 0));
  return `<div class="kart"><h2>Transferler</h2><p class="kucuk soluk" style="margin-top:0">Sadece yöneticiler görür.</p>
      <div class="tablo-kap"><table><thead><tr><th>Takım</th><th class="sayi">${ortakHak() ? 'Transfer hakkı' : 'Serbest'}</th>${ortakHak() ? '' : '<th class="sayi">As–Yedek</th>'}<th>Son hamle</th></tr></thead>
      <tbody>${haklar}</tbody></table></div></div>
    <div class="kart"><h3>Süren talepler</h3>${talepler || '<p class="soluk" style="margin:0">Şu an talep edilen oyuncu yok.</p>'}</div>
    <div class="kart"><h3>Bütün hamleler</h3>${liste.length ? liste.map(hareketSatiri).join('') : '<p class="soluk" style="margin:0">Henüz hamle yok.</p>'}</div>`;
}

function gorunumHareketler() {
  const liste = Object.values(S.hareketler).sort((a, b) => (b.zaman?.toMillis?.() ?? 0) - (a.zaman?.toMillis?.() ?? 0));
  return `<div class="kart"><h2>Hareketler</h2>${liste.length ? liste.map(hareketSatiri).join('') : '<p class="soluk">Henüz hareket yok.</p>'}</div>`;
}

// ---------- Kurallar ----------
function gorunumKurallar() {
  const a = S.ayar;
  const tbl = LIG.kural === 'tbl';
  const hakSayisi = n => (n >= 99 ? 'istediği kadar' : `${n} kez`);
  return `<div class="kart kurallar"><h2>Kurallar</h2>
    ${tbl ? `<h3>Kadrolar</h3><ul>
      <li>${a.takimSayisi} takım; her takımda ${a.asSayisi} As + ${a.yedekSayisi} Yedek. Kadrolar sezon başında belirlendi (draft yok).</li>
      <li>Kadroda (As ve Yedek birlikte) en fazla ${kural().enFazlaYabanci} yabancı oyuncu olabilir (TÜRKİYE ve KKTC oyuncuları Türk sayılır).</li>
    </ul>` : `<h3>Draft</h3><ul>
      <li>${a.takimSayisi} takım. Draft sırası sistemde kurayla belirlenir ve herkese canlı gösterilir.</li>
      <li>Yılan draft: 1. tur 1→${a.takimSayisi}, 2. tur ${a.takimSayisi}→1, 3. tur yine 1→${a.takimSayisi}…</li>
      <li>Her takım ${kadroBoyu()} oyuncu seçer: ${a.asSayisi} As + ${a.yedekSayisi} Yedek (toplam ${a.takimSayisi * kadroBoyu()} seçim). Bir oyuncu sadece bir takımda olabilir.</li>
      ${(a.hazirlikSuresi ?? 180) ? `<li>Draft başlatılınca önce ${sureMetni(a.hazirlikSuresi ?? 180)} hazırlık süresi işler: seçim yapılmaz, herkes istek listesini kurar.</li>` : ''}
      <li>Her seçim için süre ${sureMetni(a.secimSuresi)}. Süre dolarsa, takımın istek listesindeki müsait (ve kadro kuralına uyan) oyunculardan rastgele biri seçilir; listede uygun oyuncu yoksa müsait oyuncular içinden bu sezonun ${LIG.kisa} maç başı VP ortalamasına göre en iyi 15 oyuncudan rastgele biri otomatik seçilir. İstek listesini sadece takımın kendisi görür.</li>
      <li>Aynı ${LIG.kisa} takımından istediğin kadar oyuncu seçebilirsin.</li>
      <li>Her oyuncu <b>Ön</b> (uzun/forvet) ya da <b>Arka</b> (oyun kurucu/şutör) sahadır. As beşi <b>${kural().asOn} Ön + ${kural().asArka} Arka</b>; ${kural().yedek} Yedeğin mevkisi serbest.</li>
      <li>As'ta en az 1, Yedekte en az 1 Türk oyuncu (TÜRKİYE / KKTC) olmalı.</li>
      <li>Draftta bu kuralı imkânsız hale getirecek oyuncu seçilemez (ör. 4 yabancı Ön alan takım 5. seçimde yabancı Ön alamaz); site o an seçebileceğin oyuncu türlerini gösterir. Otomatik seçim de buna uyar.</li>
      <li>Seçilen oyuncular kadroya mevkilerine göre yerleşir; draft bitince sezon başlayana kadar dizilişini serbestçe değiştirebilirsin.</li>
    </ul>`}
    <h3>Sezon</h3><ul>
      ${LIG.takas ? `<li>Takaslar sınırsız; iki taraf da kabul etmeli ve yönetici onaylamalı (oyuncular yönetici onaylayınca yer değiştirir). ${esitsizTakas()
        ? `Her taraf 1–3 oyuncu verir, sayılar farklı olabilir; gelen oyuncu gidenin yerine (önce As) geçer, fazla gelen Yedeğe eklenir.</li>
      <li>Takasla <b>eksik</b> kalan takım boştakilerden kimseyi bırakmadan oyuncu ekler (hak kullanmaz, talep süresindeki oyuncu alınamaz). <b>Fazla</b> oyuncusu olan takım, takasın geçerli olduğu haftanın ilk maçına kadar kadrosunu ${kadroBoyu()} oyuncuya indirmeli; indirmezse takastan önce de kadrosunda olan yedeklerinden VP ortalaması (sezonun tamamı) en düşük olan otomatik bırakılır ve o hafta kadrosunda sayılmaz.`
        : 'İki taraftan aynı sayıda (1–3) oyuncu verilir; gelen oyuncu gidenin yerine (As/Yedek) geçer.'}</li>` : ''}
      ${ortakHak() && faSinirsiz() ? '<li><b>Transfer sınırı yok:</b> serbest oyuncu (hiçbir takımda olmayan oyuncu; alırken bir oyuncunu bırakırsın) ve As–Yedek değişikliği istediğin kadar yapılabilir, ceza puanı yoktur.</li>'
        : ortakHak() ? `<li>Her takımın sezon boyunca <b>${a.faHakki} transfer hakkı</b> var. As–Yedek değişikliği için ayrı bir hak yoktur: serbest oyuncu almak (hiçbir takımda olmayan oyuncu; alırken bir oyuncunu bırakırsın) da As–Yedek değişikliği de bu ${a.faHakki} transfer hakkından 1'er düşer.</li>`
        : `<li>Her takım sezon boyunca en fazla ${a.faHakki} serbest oyuncu (hiçbir takımda olmayan oyuncu) alabilir; alırken bir oyuncusunu bırakır.</li>`}
      <li><b>Boştakiler</b> sayfasında hiçbir fantezi takımında olmayan ${LIG.kisa} oyuncuları listelenir; serbest oyuncu oradan alınır.
        Talep süresindeki oyuncular sayfanın en üstünde ayrı görünür (kim bıraktı ya da lisansı yeni mi çıktı, kalan süre, talip sayısı).</li>
      <li>Bir takımın bıraktığı ya da ${LIG.kisa}'ye yeni katılan (lisansı yeni çıkan) oyuncuyu ${beklemeSaati()} saat kimse alamaz. Bu sürede takımlar oyuncuya talep eder (kazanırsa bırakacağı oyuncuyu seçer); süre bitince talip olanlar arasında kura çekilir${faSinirsiz() ? '' : ` ve kazanan takımın ${hakAdi()}ndan 1 düşer`}. Aynı anda süresi biten kuralardan önce en çok talibi olan çekilir; bir takım kazandığında, aynı oyuncusunu bırakarak başka oyuncuya yaptığı talep o kuradan çıkar (kazanamazsa diğer kurada devam eder). Talep eden olmazsa oyuncu boştakilere düşer ve isteyen alır. Kimlerin talip olduğu oyuncunun sayfasında görünür.</li>
      ${LIG.otomatikYerine ? `<li>Fantezi takımındaki yabancı bir oyuncunun lisansı düşer ve ${LIG.kisa} takımı yerine yabancı bir oyuncu alırsa, yeni oyuncu fantezi takımına <b>otomatik</b> geçer; ${hakAdi()}ndan düşmez. Yerine kimse gelmezse takım boştakilerden oyuncu almak zorundadır (bu da hakkından düşmez).</li>` : ''}
      <li>Yöneticiler gerektiğinde her takımın kadrosunu düzenleyebilir${LIG.hareketler ? "; yaptıkları değişiklikler Hareketler'de görünür" : ''}.</li>
      ${ortakHak() ? '' : `<li>Her takım sezon boyunca ${hakSayisi(a.degisiklikHakki)} As–Yedek değişikliği yapabilir.</li>`}
      <li>${tbl ? `As–Yedek değişikliği${LIG.takas ? ', takas' : ''} ve serbest oyuncu sonrasında da kadroda en fazla ${kural().enFazlaYabanci} yabancı kalmalı.`
        : `Diziliş, As–Yedek değişikliği, takas ve serbest oyuncu sonrasında da ${dizilisMetni()} ve As'ta en az 1, Yedekte en az 1 Türk kalmalı.`}</li>
      <li>Kadro değişiklikleri, ilk maçı henüz başlamamış ilk haftadan itibaren geçerlidir (hafta ortasında yapılan değişiklik bir sonraki haftadan sayılır). Geçmiş haftalar değişmez.</li>
    </ul>
    ${tbl ? '' : `<h3>Draft havuzundaki sütunlar</h3><ul>
      <li><b>Form:</b> oyuncunun süre aldığı son 3 maçın VP ortalaması; ▲ sezon ortalamasının 3 VP ve daha fazla üstünde, ▼ altında.</li>
      <li><b>Fikstür:</b> önümüzdeki 3 haftanın rakipleri (@ deplasman). Yeşil: rakip oyunculara maç başı en çok VP verdiren takımlar (kolay), kırmızı: en az verdirenler (zor).</li>
      <li><b>Beklenti:</b> bu 3 haftada tahmini toplam VP: sezon ortalaması %60 + form %40, rakibin verdirdiği VP'ye göre ayarlanır; bay haftası 0.</li>
    </ul>`}
    <h3>Puanlama</h3><ul>
      <li>Puanlama ${a.baslangicHaftasi}. ${LIG.kisa} haftasından itibaren başlar${LIG.fanteziHaftasi ? ` (fantezi ligin 1. haftası)` : ''}.</li>
      <li>Takımın haftalık puanı, ${a.asSayisi} As oyuncunun o hafta ${LIG.kisa}'de aldığı verimlilik (VP) puanlarının toplamıdır.</li>
      <li>Bir As hafta içinde hiç süre almazsa (0 dakika oynarsa ya da takımı bay geçerse), ${LIG.mevki ? 'yedeklerden o hafta en yüksek VP alan girer; ama giren yedekle As yine kurala uymalı (${kural().esnek ? `${kural().asOn} Ön + ${kural().asArka} Arka ya da ${kural().asArka} Ön + ${kural().asOn} Arka` : `${kural().asOn} Ön + ${kural().asArka} Arka`}, As’ta en az 1 Türk). Uyan yedek yoksa kimse girmez. As’ta Türk kalmalı: Türk As oynamazsa ve yedekteki Türk başka mevkideyse o Türk yine girer; mevki dengesi bozulmasın diye As’ta o mevkideki en düşük VP’li yabancı çıkar, yerine yedekteki (Türk As’ın mevkisinden) oyuncu girer.' : 'yedeklerden o hafta en yüksek VP alan onun yerine sayılır.'}</li>
      <li>Haftalık sıralamaya göre lig puanı: ${C.puanTablosuOlustur(takimlar().length).map((p, i) => `${i + 1}. ${p}`).join(', ')}.</li>
      <li>Haftalık eşitlikte, sayılan oyuncular içindeki en yüksek VP'li Türk oyuncusu daha yüksek olan takım üstte yer alır; bu da eşitse aynı sırayı ve puanı paylaşırlar.</li>
      <li>Genel klasman haftalık lig puanlarının toplamıdır; eşitlikte toplam VP yüksek olan üstte.</li>
    </ul>${LIG.kupa ? kupaKurallari() : ''}</div>`;
}

// ---------- Pota Altı Kupası (kullanıcı 2026-11-26 / 2026-12-04) ----------
// Hesap site/fantezi/core.js'te (kupa*): haftalık kafa kafaya 9 kategori, 7 oyuncu sayılır.
// Düzenli sezon herkesle bir kez (tekrar yok), sonra play-off: sığarsa ilk 8 çeyrek final, her tur iki haftanın toplamı (kullanıcı 2026-12-04).
// Fikstür takım sırasından (no) üretilir, veritabanına bir şey yazılmaz.
// Kupa eşleşmeleri yönetici "Draftı bitir"e basınca açılır (sezon başlamışsa her zaman açık)
const kupaAcik = () => asama() === 'sezon' || (asama() === 'kadro' && !!S.durum?.kupaAciklama);
const KUPA_ARALIK_MS = 1500; // yayın ekranında eşleşmeler bu aralıkla tek tek açılır
function kupaAcilan() {
  const t = S.durum?.kupaAciklama;
  if (!kupaAcik()) return 0;
  if (asama() === 'sezon' || !t?.toMillis) return 99;
  return Math.max(0, Math.floor((simdi() - t.toMillis()) / KUPA_ARALIK_MS) + 1);
}
// Kupa haftası 1'den sayılır (kullanıcı 2026-12-04): kupanın 1. haftası puanlamanın başladığı lig haftası
// Kupanın başladığı lig haftası: ligin ayarında yoksa puanlamanın başladığı hafta (TBL kupası 15. haftada başlar)
const kupaBaslangic = () => LIG.kupa?.baslangic ?? S.ayar?.baslangicHaftasi ?? 1;
const kh = n => n - kupaBaslangic() + 1;
const khEtiket = n => `${kh(n)}. hafta <span class="soluk kucuk">(${LIG.fanteziHaftasi ? `fantezi ${hf(n)}.` : `${LIG.kisa} ${n}.`} hafta)</span>`;
function kupaPlani() {
  // Fikstür kura sırasından kurulur (kullanıcı 2026-12-04: eşleşmeler önceden bilinmesin); kura yoksa takım sırası
  const tum = takimlar().map(t => t.id);
  // Draftı olmayan ligde (TBL) kura ayarda (LIG.kupa.kura)
  const kura = LIG.kupa?.kura ?? S.durum?.sira;
  const ids = kura?.length === tum.length && tum.every(id => kura.includes(id)) ? [...kura] : tum;
  const bas = kupaBaslangic();
  const son = Math.max(...(S.index?.haftalar ?? []).map(h => h.hafta), bas + 4);
  const turlar = C.kupaTurlari(ids);
  const tk = C.kupaTakvimi(bas, son, turlar.length, ids.length, { tekHafta: !!LIG.kupa?.tekHaftaPlayoff });
  return { ids, tk, turlar, eslesme: h => turlar[(h - tk.duzenli[0]) % turlar.length] ?? [] };
}
// Haftanın takım toplamları (o haftanın kadrolarıyla): Map(id -> { toplam, oyuncular })
function kupaHaftasi(h) {
  const hafta = S.haftalar[h];
  if (!hafta) return null;
  return new Map(haftaTakimlari(h).map(t => [t.id, C.kupaTakimHaftasi(t, hafta, LIG.kupa.sayilan)]));
}
const toplamHaritasi = m => new Map([...m].map(([id, x]) => [id, x.toplam]));
function kupaDurumu() {
  const plan = kupaPlani();
  const oynanan = new Set(puanHaftalari().map(h => h.hafta));
  const sonuclar = plan.tk.duzenli.filter(h => oynanan.has(h)).map(h => ({ h, s: C.kupaHaftaSonuclari(plan.eslesme(h), toplamHaritasi(kupaHaftasi(h)), { bay: !!LIG.kupa.bay }) }));
  const tablo = C.kupaTablosu(plan.ids, sonuclar.map(x => x.s));
  // Play-off: tohumlar 1-8, 4-5, 2-7, 3-6 (ilk 4'te 1-4, 2-3); her tur oynanan haftalarının toplamı. Eşitlikte sıralamada üstteki geçer.
  const sira = new Map(tablo.map(x => [x.id, x.sira]));
  const tohum = tablo.slice(0, plan.tk.boyut).map(x => x.id);
  let kalanlar = (C.PLAYOFF_AGACI[plan.tk.boyut] ?? []).map(i => tohum[i]).filter(Boolean);
  const playoff = [];
  for (const tur of plan.tk.playoff) {
    const eslesmeler = [];
    for (let i = 0; i + 1 < kalanlar.length; i += 2) eslesmeler.push([kalanlar[i], kalanlar[i + 1]].sort((x, y) => sira.get(x) - sira.get(y)));
    const oy = tur.haftalar.filter(h => oynanan.has(h));
    if (!oy.length) { playoff.push({ ...tur, eslesmeler, oy, sonuc: null }); break; }
    const t = id => C.toplamlariBirlestir(oy.map(h => kupaHaftasi(h)?.get(id)?.toplam).filter(Boolean));
    const sonuc = eslesmeler.map(([x, y]) => ({ ev: x, dep: y, ta: t(x), tb: t(y), ...C.kupaKarsilastir(t(x), t(y)) }));
    playoff.push({ ...tur, eslesmeler, oy, sonuc });
    kalanlar = sonuc.map(x => (x.b > x.a ? x.dep : x.ev));
  }
  return { plan, oynanan, sonuclar, tablo, playoff };
}
// "16.–17. hafta çeyrek final (1–8, 4–5, 2–7, 3–6), …" (kupa haftası)
const KUPA_TOHUM_METNI = { 8: '1–8, 4–5, 2–7, 3–6', 4: '1–4, 2–3', 2: '1–2' };
const haftaAraligi = hs => (hs.length > 1 ? `${kh(hs[0])}.–${kh(hs.at(-1))}.` : `${kh(hs[0])}.`);
function playoffMetni(tk) {
  return tk.playoff.map((t, i) => `${haftaAraligi(t.haftalar)} hafta ${t.ad.toLocaleLowerCase('tr')}${i ? '' : ` (${KUPA_TOHUM_METNI[tk.boyut]})`}`).join(', ');
}
const kupaDeger = (t, kat) => {
  const v = C.kategoriDegeri(t, kat);
  return v == null ? '–' : kat.yuzde ? `%${(Math.round(v * 1000) / 10).toLocaleString('tr-TR')}` : sayi(Math.round(v * 10) / 10);
};
// Eşleşme satırı; dokununca 9 kategorinin tablosu açılır
// Takım adı takımın sayfasına gider (kadrosu görünür); satırın geri kalanı kategorileri açar (kullanıcı 2026-12-04)
const kupaTakimAdi = id => (id ? `<a href="#/takim/${id}" data-is="git" data-yol="#/takim/${id}">${esc(takimAdi(id))}</a>` : '<i>Haftanın ortalaması</i>');
// Eşleşme satırı: dokununca maçın kendi sayfası (kategoriler ve iki takımın box score'u) açılır (kullanıcı 2026-12-05);
// takım adlarının altında o haftanın oynayan / canlı / bekleyen oyuncu sayısı
function kupaEslesme(s, yol, etiket = '', durumHaftasi = null) {
  const ad = kupaTakimAdi;
  const ben = [s.ev, s.dep].includes(benimTakimim());
  const durum = () => '';
  return `<tr class="tikla ${ben ? 'ben' : ''}" data-is="git" data-yol="${yol}">
      <td class="${s.a > s.b ? 'kazanan' : ''}">${ad(s.ev)}${durum(s.ev)}</td><td class="sayi" style="white-space:nowrap"><b>${s.a} – ${s.b}</b>${s.berabere ? `<div class="kucuk soluk">${s.berabere} berabere</div>` : ''}${etiket ? `<div class="kucuk soluk">${etiket}</div>` : ''}</td>
      <td class="${s.b > s.a ? 'kazanan' : ''}" style="text-align:right">${ad(s.dep)}${durum(s.dep)}</td></tr>`;
}
// Takımın haftalardaki oyuncuları (play-off'ta iki haftanın toplamı): { id, rol, sayildi, vp, saniye, macDurumu, stat }
const KUTU_SAYI = ['sayi', 'rib', 'ast', 'tc', 'blk', 'tk'], KUTU_ATIS = ['uc', 'sah', 'sa'];
function kupaKutusu(id, haftalar) {
  const m = new Map();
  if (haftalar.every(hh => !kupaHaftasi(hh)?.get(id))) {
    const kd = S.kadrolar[id];
    return kd ? [...kd.as.map(p => [p, 'as']), ...kd.yedek.map(p => [p, 'yedek'])]
      .map(([p, rol]) => ({ id: p, rol, sayildi: true, vp: 0, saniye: 0, macDurumu: null, stat: null })) : [];
  }
  for (const hh of haftalar) {
    for (const o of kupaHaftasi(hh)?.get(id)?.oyuncular ?? []) {
      let b = m.get(o.id);
      if (!b) m.set(o.id, b = { id: o.id, rol: o.rol, sayildi: false, vp: 0, saniye: 0, macDurumu: o.macDurumu, stat: null });
      b.sayildi ||= o.sayildi; b.vp += o.vp ?? 0; b.saniye += o.saniye ?? 0; b.macDurumu = o.macDurumu; b.rol = o.rol;
      if (o.stat) {
        b.stat ??= { sayi: 0, rib: 0, ast: 0, tc: 0, blk: 0, tk: 0, uc: [0, 0], sah: [0, 0], sa: [0, 0] };
        for (const a of KUTU_SAYI) b.stat[a] += o.stat[a] ?? 0;
        for (const a of KUTU_ATIS) { b.stat[a][0] += o.stat[a]?.[0] ?? 0; b.stat[a][1] += o.stat[a]?.[1] ?? 0; }
      }
    }
  }
  return [...m.values()].sort((a, b) => (a.rol === 'as' ? 0 : 1) - (b.rol === 'as' ? 0 : 1) || b.vp - a.vp);
}
// "5 oynadı · 1 canlı · 2 bekliyor"
function oyuncuDurumOzeti(liste) {
  const oynadi = liste.filter(o => o.macDurumu === 'bitti' && o.saniye > 0).length;
  const canli = liste.filter(o => o.macDurumu === 'canli').length;
  const bekliyor = liste.filter(o => o.macDurumu === 'oynanmadi').length;
  return [`${oynadi} oynadı`, canli && `<span class="canli-yazi">${canli} canlı</span>`, bekliyor && `${bekliyor} bekliyor`].filter(Boolean).join(' · ');
}
// Takımın box score'u: bütün oyuncular; sayılmayan (VP'si en düşük yedek, süre almayan) soluk; altta sayılanların toplamı
function kupaKutuTablosu(id, haftalar, toplam) {
  const liste = kupaKutusu(id, haftalar);
  const atis = v => (v ? `${v[0]}/${v[1]}` : '–');
  const deger = (o, a) => (o.stat ? (KUTU_ATIS.includes(a) ? atis(o.stat[a]) : o.stat[a]) : '–');
  const durumYazi = o => (o.macDurumu === 'canli' ? ' <span class="canli-yazi kucuk">●</span>' : o.macDurumu === 'oynanmadi' ? ' <span class="soluk kucuk">bekliyor</span>'
    : o.macDurumu === 'bay' ? ' <span class="soluk kucuk">bay</span>' : '');
  return `<div class="kart"><div class="baslik-satir"><h3>${kupaTakimAdi(id)}</h3></div>
    <div class="tablo-kap"><table class="kupa-kutu"><thead><tr><th>Oyuncu</th><th class="sayi">DK</th><th class="sayi">SY</th><th class="sayi">RB</th><th class="sayi">AS</th>
      <th class="sayi">TÇ</th><th class="sayi">BL</th><th class="sayi">TK</th><th class="sayi">3S</th><th class="sayi">SH</th><th class="sayi">SA</th><th class="sayi">VP</th></tr></thead>
    <tbody>${liste.map(o => `<tr class="${o.sayildi ? '' : 'sayilmadi'}"><td>${oyuncuLinki(o.id, kisaAd(oyuncu(o.id).ad))}${o.rol === 'yedek' ? ' <span class="rozet">Y</span>' : ''}${durumYazi(o)}</td>
      <td class="sayi">${o.saniye ? Math.round(o.saniye / 60) : '–'}</td>${KUTU_SAYI.filter(a => a !== 'tk').map(a => `<td class="sayi">${deger(o, a)}</td>`).join('')}
      <td class="sayi">${deger(o, 'tk')}</td>${KUTU_ATIS.map(a => `<td class="sayi">${deger(o, a)}</td>`).join('')}<td class="sayi"><b>${o.stat || o.vp ? sayi(o.vp) : '–'}</b></td></tr>`).join('')}
    ${toplam ? `<tr class="toplam"><td>Sayılan ${LIG.kupa.sayilan}</td><td></td>${['sayi', 'rib', 'ast', 'tc', 'blk', 'tk'].map(a => `<td class="sayi">${toplam[a]}</td>`).join('')}${KUTU_ATIS.map(a => `<td class="sayi">${atis(toplam[a])}</td>`).join('')}<td></td></tr>` : ''}</tbody></table></div></div>`;
}
// Kupa maçı sayfası (#/kupa/<hafta>/<eşleşme>): skor, 9 kategori, iki takımın box score'u
function gorunumKupaMac(h, i) {
  if (!S.ayar || !S.index || asama() !== 'sezon') return '<p class="bos">Yükleniyor…</p>';
  if (!S.haftalarYuklendi) { eksikHaftalariTamamla(); return '<p class="bos">Yükleniyor…</p>'; }
  const k = kupaDurumu();
  const po = k.playoff.find(t => t.haftalar.includes(h));
  const s = po ? po.sonuc?.[i] : k.sonuclar.find(x => x.h === h)?.s?.[i];
  const geri = `<a href="#/kupa/${h}" class="kucuk">‹ ${esc(LIG.kupa.ad)}</a>`;
  // Maçın görseli herkese açık: Paylaş + ⬇ (kullanıcı 2026-12-07)
  const dugmeler = `<span class="satir" style="flex-wrap:nowrap">
    <button class="btn kucuk" data-is="paylas" data-tur="kupamac" data-id="${h}-${i}" data-islem="goster" title="Görseli göster">🖼 Gör</button>
    <button class="btn kucuk" data-is="paylas" data-tur="kupamac" data-id="${h}-${i}">📤 Paylaş</button>
    <button class="btn kucuk" data-is="paylas" data-tur="kupamac" data-id="${h}-${i}" data-islem="indir" title="Görseli indir">⬇</button></span>`;
  if (!s) {
    // Oynanmamış hafta (kullanıcı 2026-12-07): oynanmış maçla aynı sayfa; skor, kategoriler ve istatistikler boş, kadrolar görünür
    const plan = k.plan;
    const [ev, dep] = (!po && plan.tk.duzenli.includes(h) ? plan.eslesme(h).filter(([, b]) => b || !LIG.kupa.bay)[i] : null) ?? [];
    if (!ev) return `<div class="dar">${geri}<div class="kart"><p class="bos">Bu maç henüz oynanmadı.</p></div></div>`;
    const kat = C.KUPA_KATEGORILERI.map(kt => `<tr><td class="sayi">–</td><td class="soluk kucuk" style="text-align:center">${kt.ad}</td><td>–</td></tr>`).join('');
    return `<div class="dar"><div class="baslik-satir">${geri}</div>
    <div class="kart kupa-mac-bas"><div class="soluk kucuk">${kh(h)}. hafta</div>
      <div class="kupa-skor"><span>${kupaTakimAdi(ev)}</span><b>– </b><span>${kupaTakimAdi(dep)}</span></div>
      <table class="kupa-kategori">${kat}</table></div>
    ${kupaKutuTablosu(ev, [h], null)}${dep ? kupaKutuTablosu(dep, [h], null) : ''}</div>`;
  }
  const haftalar = po ? po.oy : [h];
  // Yüzdelerin yanında parantez içinde isabet/deneme (kullanıcı 2026-12-07)
  const kesir = (t, kt) => (kt.yuzde && t[kt.k]?.[1] ? ` <span class="soluk kucuk">(${t[kt.k].map(v => sayi(v)).join('/')})</span>` : '');
  const kat = C.KUPA_KATEGORILERI.map((kt, j) => `<tr><td class="sayi ${s.sonuclar[j] > 0 ? 'kazanan' : ''}">${kupaDeger(s.ta, kt)}${kesir(s.ta, kt)}</td>
      <td class="soluk kucuk" style="text-align:center">${kt.ad}</td><td class="${s.sonuclar[j] < 0 ? 'kazanan' : ''}">${kupaDeger(s.tb, kt)}${kesir(s.tb, kt)}</td></tr>`).join('');
  return `<div class="dar"><div class="baslik-satir">${geri}${dugmeler}</div>
    <div class="kart kupa-mac-bas"><div class="soluk kucuk">${po ? `${po.ad}${po.oy.length > 1 ? ' · iki haftanın toplamı' : ''}` : `${kh(h)}. hafta`}</div>
      <div class="kupa-skor"><span class="${s.a > s.b ? 'kazanan' : ''}">${kupaTakimAdi(s.ev)}</span><b>${s.a} – ${s.b}</b><span class="${s.b > s.a ? 'kazanan' : ''}">${kupaTakimAdi(s.dep)}</span></div>
      ${s.berabere ? `<div class="soluk kucuk">${s.berabere} kategori berabere</div>` : ''}
      <table class="kupa-kategori">${kat}</table></div>
    ${kupaKutuTablosu(s.ev, haftalar, s.ta)}${s.dep ? kupaKutuTablosu(s.dep, haftalar, s.tb) : ''}</div>`;
}
// Kupa puan durumu (kullanıcı 2026-12-09): G/B/M kategori sayısı (puan = G), en sağda kazanılan maç; sezon başlamadan da sıfırlarla görünür
// Son 5 maç (kullanıcı 2026-12-13): skorda önde yeşil, berabere sarı, geride kırmızı; soldan sağa eskiden yeniye
function kupaSon5(k) {
  const son = new Map();
  for (const { h, s } of k.sonuclar) {
    const surer = !(S.haftalar[h] && C.haftaDurumu(S.haftalar[h]).tamamlandi);
    for (const x of s) {
      for (const [id, a, b] of [[x.ev, x.a, x.b], [x.dep, x.b, x.a]]) {
        if (!id) continue;
        if (!son.has(id)) son.set(id, []);
        son.get(id).push({ r: a > b ? 'g' : a < b ? 'm' : 'b', h, skor: `${a}-${b}`, surer });
      }
    }
  }
  return son;
}
const FORM_AD = { g: 'Galibiyet', b: 'Beraberlik', m: 'Mağlubiyet' };
const kupaFormHtml = liste => `<span class="kupa-form">${(liste ?? []).slice(-5).map(f => `<i class="form-${f.r}" title="${kh(f.h)}. hafta: ${f.skor} ${FORM_AD[f.r].toLocaleLowerCase('tr')}${f.surer ? ' (sürüyor)' : ''}">${f.r.toLocaleUpperCase('tr')}</i>`).join('')}</span>`;
// rakip: seçili haftada benim takımımın kupa rakibi; tabloda benimkiyle birlikte işaretli (kullanıcı 2026-12-14)
function kupaTabloHtml(tablo, tk, duzenliBitti, gorsel = false, son5 = null, rakip = null) {
  return `<div class="kart"><div class="baslik-satir"><h3>Puan durumu</h3>${gorsel ? paylasDugmeleri('kupatablo') : ''}</div><div class="tablo-kap"><table class="kupa-tablo">
    <thead><tr><th class="sayi">#</th><th>Takım</th><th class="sayi" title="Kazanılan kategori">G</th><th class="sayi" title="Berabere kategori">B</th><th class="sayi" title="Kaybedilen kategori">M</th><th class="sayi" title="Kazanılan maç">Galibiyet</th>${son5 ? '<th class="form-bas">Son 5</th>' : ''}</tr></thead>
    <tbody>${tablo.map(x => `<tr class="tikla ${x.id === benimTakimim() ? 'ben' : x.id === rakip ? 'rakip' : ''} ${x.sira === tk.boyut ? 'playoff-cizgi' : ''}" data-is="git" data-yol="#/takim/${x.id}">
      <td class="sayi"><span class="madalya m${x.sira}">${x.sira}</span></td><td><b>${esc(takimAdi(x.id))}</b>${x.id === rakip ? ' <span class="rakip-etiket">rakip</span>' : ''}</td>
      <td class="sayi"><b>${x.g}</b></td><td class="sayi">${x.b}</td><td class="sayi">${x.m}</td><td class="sayi soluk">${x.mg}</td>${son5 ? `<td class="form-hucre">${kupaFormHtml(son5.get(x.id))}</td>` : ''}</tr>`).join('')}</tbody></table></div>
    <p class="soluk kucuk ipucu">Sıra kazanılan kategoriye göre. İlk ${tk.boyut} play-off${duzenliBitti ? '' : ' (şu anki sıraya göre)'}.</p></div>`;
}
function gorunumKupa(secilen) {
  if (!S.ayar || !S.index) return '<p class="bos">Yükleniyor…</p>';
  // Kısa tut (kullanıcı 2026-12-07): kaçıncı lig haftası, kaç oyuncu sayılır gibi yazılar Kurallar'da
  const baslik = `<div class="baslik-satir"><h2>🥇 ${esc(LIG.kupa.ad)}</h2><a href="#/kurallar">Kurallar ›</a></div>`;
  if (!kupaAcik()) {
    return `<div class="kart">${baslik}<p class="bos">Eşleşmeler draft bitince açıklanır.</p></div>`;
  }
  const plan = kupaPlani();
  // Bütün haftalar sırayla sekme (kullanıcı 2026-12-04); oynanmamış haftada fikstür, play-off turu tek sekme
  const ben = benimTakimim();
  // Seçili haftadaki rakibim (düzenli sezon fikstüründen; play-off turunda eşleşmeden)
  const rakibim = x => {
    if (!ben) return null;
    const po = plan.tk.playoff.find(t => t.haftalar.includes(x));
    const e = po ? (kupaDurumuSon?.playoff.find(t => t.ad === po.ad)?.sonuc ?? []).map(s => [s.ev, s.dep]) : plan.eslesme(x);
    const p = e.find(c => c.includes(ben));
    return p ? (p[0] === ben ? p[1] : p[0]) ?? null : null;
  };
  let kupaDurumuSon = null;
  // Bay geçen takım eşleşme gibi yazılmaz, altta not (kullanıcı 2026-12-07)
  // Satıra dokununca maç sayfası (oynanmamış haftada da; kullanıcı 2026-12-07)
  const fikstur = x => `<div class="tablo-kap"><table class="kupa-tablo"><tbody>${plan.eslesme(x).filter(([, b]) => b || !LIG.kupa.bay).map((e, j) => [e, j]).sort(([p], [q]) => q.includes(ben) - p.includes(ben))
    .map(([[a, b], j]) => `<tr class="tikla ${[a, b].includes(ben) ? 'ben' : ''}" data-is="git" data-yol="#/kupa/${x}/${j}"><td>${kupaTakimAdi(a)}</td><td class="sayi soluk"><b>–</b></td><td style="text-align:right">${kupaTakimAdi(b)}</td></tr>`).join('')}</tbody></table></div>${bayYazi(x)}`;
  const bayTakim = x => (LIG.kupa.bay ? plan.eslesme(x).find(([, b]) => !b)?.[0] : null);
  const bayYazi = x => (bayTakim(x) && !poPlan(x) ? `<p class="soluk kucuk">Bay: ${kupaTakimAdi(bayTakim(x))}</p>` : '');
  const poBekliyor = t => `<p class="soluk kucuk">${t.ad}: ${LIG.kisa} ${t.haftalar.join('–')}. hafta. Eşleşmeler düzenli sezon bitince belli olur (${playoffMetni(plan.tk)}).</p>`;
  // Hafta geçişi ‹ › ve kaydırma (kullanıcı 2026-12-07); play-off turları şimdilik yok (lig bitince eşleşme ağacı)
  const gezgin = h => {
    const d = plan.tk.duzenli;
    const i = d.indexOf(h);
    const ok = (x, isaret) => (x === undefined ? `<span class="pasif">${isaret}</span>` : `<a href="#/kupa/${x}" aria-label="${kh(x)}. hafta">${isaret}</a>`);
    return `<div class="hafta-secici kupa-kaydir" data-onceki="${d[i - 1] ?? ''}" data-sonraki="${d[i + 1] ?? ''}">${ok(d[i - 1], '‹')}
      <div class="baslik"><strong>${kh(h)}. hafta</strong></div>${ok(d[i + 1], '›')}</div>`;
  };
  const tumHaftalar = plan.tk.duzenli;
  const poPlan = x => plan.tk.playoff.find(t => t.haftalar.includes(x));
  if (asama() !== 'sezon' || !puanHaftalari().some(x => x.hafta >= plan.tk.duzenli[0])) {
    if (asama() === 'sezon' && !S.haftalarYuklendi) eksikHaftalariTamamla();
    const h = tumHaftalar.includes(secilen) ? secilen : plan.tk.duzenli[0];
    const po = poPlan(h);
    return `<div class="kart">${baslik}${gezgin(h)}
      ${po ? poBekliyor(po) : `${yonetici() ? `<div class="baslik-satir"><span></span>${paylasDugmeleri('kupa', h)}</div>` : ''}${fikstur(h)}`}
</div>${kupaTabloHtml(C.kupaTablosu(plan.ids, []), plan.tk, false, false, null, rakibim(h))}`;
  }
  const k = kupaDurumu();
  kupaDurumuSon = k;
  // Play-off turu tek sekme (ilk haftasıyla); turun hangi haftası seçilirse seçilsin o tur açılır
  const poTur = x => k.playoff.find(t => t.haftalar.includes(x));
  const haftalar = [...k.plan.tk.duzenli.filter(h => k.oynanan.has(h)), ...k.playoff.filter(t => t.sonuc).map(t => t.haftalar[0])];
  const sec = poPlan(secilen)?.haftalar[0] ?? secilen;
  const h = tumHaftalar.includes(sec) ? sec : tumHaftalar.filter(x => k.oynanan.has(x)).at(-1) ?? tumHaftalar[0];
  let maclar;
  const po = poTur(h);
  const oynanmadi = !haftalar.includes(h);
  if (oynanmadi) {
    maclar = null;
  } else if (po) {
    const not = po.haftalar.length > 1 ? (po.oy.length > 1 ? 'iki haftanın toplamı' : '1. hafta') : '';
    maclar = (po.sonuc ?? []).map((s, i) => kupaEslesme(s, `#/kupa/${h}/${i}`, not, po.oy.at(-1))).join('');
  } else {
    const s = k.sonuclar.find(x => x.h === h)?.s ?? [];
    maclar = s.map((x, i) => [x, i]).sort(([x], [y]) => [y.ev, y.dep].includes(benimTakimim()) - [x.ev, x.dep].includes(benimTakimim()))
      .map(([x, i]) => kupaEslesme(x, `#/kupa/${h}/${i}`, '', h)).join('');
  }
  const hdH = po ? po.oy.at(-1) : h;
  const hd = S.haftalar[hdH] ? C.haftaDurumu(S.haftalar[hdH]) : null;
  // Şampiyon: finalin bütün haftaları bitince (eşitlikte düzenli sezonda üstteki; finalde ev her zaman üstteki)
  const fTur = k.playoff.find(t => t.ad === 'Final');
  const f = fTur?.sonuc?.[0];
  const finalBitti = f && fTur.haftalar.every(x => S.haftalar[x] && C.haftaDurumu(S.haftalar[x]).tamamlandi);
  const sampiyon = finalBitti ? (f.b > f.a ? f.dep : f.ev) : null;
  const duzenliBitti = k.plan.tk.duzenli.every(x => k.oynanan.has(x));
  const tablo = kupaTabloHtml(k.tablo, k.plan.tk, duzenliBitti, true, kupaSon5(k), rakibim(h));
  return `<div class="kart">${baslik}
    ${gezgin(h)}
    ${sampiyon ? `<div class="uyari-kutu">🏆 Şampiyon: <b>${esc(takimAdi(sampiyon))}</b></div>` : ''}
    ${yonetici() ? `<div class="baslik-satir"><span></span>${paylasDugmeleri('kupa', h)}</div>` : ''}
    ${oynanmadi ? (poPlan(h) ? poBekliyor(poPlan(h)) : fikstur(h)) : `${hd ? `<p class="soluk kucuk">${hd.bitti}/${hd.toplam} maç bitti${hd.canli ? ' · canlı maç var' : ''}</p>` : ''}
    <div class="tablo-kap"><table class="kupa-tablo"><tbody>${maclar || '<tr><td class="bos">Eşleşme yok</td></tr>'}</tbody></table></div>${bayYazi(h)}`}</div>${tablo}`;
}
function kupaKurallari() {
  const p = kupaPlani();
  return `<h3>${esc(LIG.kupa.ad)}</h3><ul>
      <li>Her hafta iki takım kafa kafaya oynar: ${C.KUPA_KATEGORILERI.map(k => k.ad).join(', ')}. Her kategoride üstün olan o kategoriyi alır (top kaybında az olan); skor aldıkları kategori sayısıdır (ör. 6-3).</li>
      <li>Takımın ${LIG.kupa.sayilan} oyuncusu sayılır: süre alan As'ların hepsi, kalan yerlere o hafta en çok VP alan (süre alan) yedekler.</li>
      <li>Saha içi % ve serbest atış %, sayılan oyuncuların haftalık toplam isabet ve denemesinden hesaplanır; hiç denemesi olmayan takım o kategoriyi kaybeder.</li>
      <li>Fikstürde herkes herkesle bir kez karşılaşır (${p.turlar.length} hafta)${p.tk.duzenli.length > p.turlar.length ? ', sonra fikstür baştan başlar' : ''}.${p.ids.length % 2 ? (LIG.kupa.bay ? ' Takım sayısı tek olduğu için her hafta bir takım bay geçer (maç yapmaz, puan durumunda G/B/M almaz).' : ' Takım sayısı tek olduğu için her hafta bir takım o haftanın ortalamasına karşı oynar.') : ''} Kupanın 1. haftası ${LIG.kisa}'nin ${p.tk.duzenli[0]}. haftasıdır; düzenli sezon ${kh(p.tk.duzenli[0])}.–${kh(p.tk.duzenli.at(-1))}. hafta (${LIG.kisa} ${p.tk.duzenli[0]}–${p.tk.duzenli.at(-1)}).</li>
      <li>Puan durumu maç sonuçlarına göre: galibiyeti (G) çok olan üstte, eşitse beraberliği (B) çok olan, sonra mağlubiyeti (M) az olan. Bunlar da eşitse toplam kazanılan kategori sayısı çok olan üstte.</li>
      <li>Düzenli sezonun ilk ${p.tk.boyut}'${p.tk.boyut === 8 ? 'i' : 'ü'} play-off oynar: ${playoffMetni(p.tk)} (${LIG.kisa} ${p.tk.playoff[0].haftalar[0]}–${p.tk.playoff.at(-1).haftalar.at(-1)}).${p.tk.playoff.some(t => t.haftalar.length > 1) ? ' İki haftalık turlarda iki haftanın toplamına bakılır.' : ''} Eşitlikte düzenli sezonda üstteki takım turu geçer.</li>
    </ul>`;
}

// ---------- Yönetici ----------
function gorunumYonetici() {
  const d = S.durum;
  const a = d.asama;
  if (!S.kodlar) {
    S.kodlar = {};
    davetleriYenile();
  }
  if (!S.havuzYuklendi) havuzuYukleIstemci();
  const adimlar = [];
  const asamaAdi = { kurulum: 'Kurulum (kura bekleniyor)', kura: 'Kura çekildi', draft: 'Draft devam ediyor', duraklatildi: 'Draft duraklatıldı', kadro: 'Draft bitti, dizilişler kuruluyor', sezon: 'Sezon devam ediyor' }[a];
  if (DRAFT_ASAMALARI.includes(a)) {
    const rehberHavuz = C.havuzSirala([...S.rehber.values()], o => mevki(o.id));
    adimlar.push(`<div class="kart"><h3>1. Oyuncu havuzu</h3>
      <p>Draftta seçilebilecek oyuncular ve otomatik seçim sıralaması (bu sezonun VP ortalaması). Önce <a href="#/mevkiler">Mevkiler</a> sayfasından oyuncuların Ön/Arka mevkilerini kontrol et. Havuz, draft başlatılırken son haliyle otomatik yeniden yüklenir.</p>
      <p class="soluk kucuk">Yüklü havuz: ${S.havuz.length} oyuncu · Sitedeki veri: ${rehberHavuz.length} aktif oyuncu (${rehberHavuz.filter(o => o.turk).length} Türk), güncelleme ${S.index?.guncelleme ? tarih(S.index.guncelleme) : '-'}</p>
      <button class="btn ${S.havuz.length ? '' : 'ana'}" data-is="havuz-yukle" ${['kurulum', 'kura'].includes(a) ? '' : 'disabled'}>Oyuncu havuzunu yükle</button></div>`);
  }
  const uyeler = S.uyeler ?? [];
  adimlar.push(`<div class="kart"><h3>Takımlar ve davetler</h3>
    <p class="kucuk soluk">Her menajere kendi davet linkini gönder. Menajer linki açıp Google hesabıyla girince hesabı takıma bağlanır ve
    link bir daha kullanılamaz. Sonra her cihazdan aynı Google hesabıyla girer. Bir takımı iki kişi yönetecekse "Ortak menajer davet et".
    Yanlış hesap bağlandıysa "Çıkar" de.</p>
    <div class="tablo-kap"><table><thead><tr><th>#</th><th>Takım adı</th><th>Menajer</th><th>Hesap / davet</th></tr></thead><tbody>
    ${takimlar().map(t => {
      const kod = S.kodlar?.[t.id];
      const link = kod ? girisLinki(kod) : '';
      const mesaj = `${S.ayar.ad} davetin (${t.ad}): linki aç ve Google hesabınla giriş yap. Link tek kullanımlık, kimseyle paylaşma: ${link}`;
      const bagli = uyeler.filter(u => u.takim === t.id);
      // Bağlı hesaplar (ortak menajerler dahil) ve varsa kullanılmamış davet linki
      const hesaplar = bagli.map(u => `<span class="kucuk">✓ ${esc(u.email)}</span> <button class="btn kucuk tehlike" data-is="uye-cikar" data-id="${u.uid}">Çıkar</button>`).join('<br>');
      const davet = kod ? `<span class="rozet">${bagli.length ? 'ortak menajer daveti bekliyor' : 'davet bekliyor'}</span>
          <button class="btn kucuk" data-is="kopyala" data-metin="${esc(link)}">Linki kopyala</button>
          <a class="btn kucuk" href="https://wa.me/?text=${encodeURIComponent(mesaj)}" target="_blank" rel="noopener">WhatsApp</a>
          <button class="btn kucuk tehlike" data-is="kod-yenile" data-id="${t.id}" title="Eski link iptal olur">${bagli.length ? 'Daveti iptal et' : 'Yeni link'}</button>`
        : !S.uyeler ? '<span class="soluk kucuk">yükleniyor…</span>'
          : bagli.length ? `<button class="btn kucuk" data-is="ortak-davet" data-id="${t.id}">+ Ortak menajer davet et</button>`
            : `<button class="btn kucuk" data-is="kod-yenile" data-id="${t.id}">Davet linki oluştur</button>`;
      const hesap = [hesaplar, davet].filter(Boolean).join('<br>');
      return `<tr><td>${t.no}</td>
        <td><input type="text" id="ta-${t.id}" value="${esc(t.ad)}" maxlength="30" style="width:150px"></td>
        <td><input type="text" id="tm-${t.id}" value="${esc(t.menajer)}" maxlength="40" style="width:130px"></td>
        <td><div class="satir"><button class="btn kucuk" data-is="takim-kaydet" data-id="${t.id}">Kaydet</button> ${hesap}</div></td></tr>`;
    }).join('')}</tbody></table></div>
    ${takimEkleCikar()}
    <p class="kucuk soluk" style="margin-bottom:0">Yönetici hesapları: ${uyeler.filter(u => u.takim === 'admin').map(u => esc(u.email)).join(', ') || '-'}
    (ve yönetici yetkisi verilen takımların menajerleri)</p>
    ${S.ben === 'admin' ? `<div class="uyari-kutu"><b>Sen de oynuyor musun?</b> Kendi takımını seç: Google hesabın o takıma bağlanır, takım yönetici takımı olur
      ve yöneticiliğin devam eder. (Kendi takımının davet linkini açman da aynı işi yapar.)
      <div class="satir" style="margin-top:8px"><select id="kendi-takim"><option value="">Takımını seç</option>
      ${takimlar().filter(t => S.kodlar?.[t.id]).map(t => `<option value="${t.id}">${esc(t.ad)}</option>`).join('')}</select>
      <button class="btn ana" data-is="kendi-takim">Takıma katıl</button></div></div>` : ''}</div>`);
  const yoneticiler = S.ayar.yoneticiTakimlar ?? [];
  adimlar.push(`<div class="kart"><h3>Yöneticiler</h3>
    <p class="kucuk soluk">Yönetici yetkisi verdiğin takımların menajerleri kendi takımlarıyla oynarken yönetici işlerini de yapar
    (draftı duraklatma, seçimi geri alma ya da değiştirme, mevkiler, bildirimler…). Yönetici linki her zaman yöneticidir.</p>
    <div>${takimlar().map(t => `<button class="secim-chip ${yoneticiler.includes(t.id) ? 'secili' : ''}" data-is="yonetici-takim" data-id="${t.id}">${yoneticiler.includes(t.id) ? '✓ ' : ''}${esc(t.ad)}${t.menajer ? ` <span class="kucuk">(${esc(t.menajer)})</span>` : ''}</button>`).join('')}</div></div>`);
  adimlar.push(`<div class="kart"><h3>Ayarlar</h3><div class="form-izgara">
      <label for="ay-sure">Seçim süresi (saniye)</label><input type="number" id="ay-sure" min="5" max="600" value="${S.ayar.secimSuresi}">
      ${LIG.draft ? `<label for="ay-hazirlik">Draft öncesi hazırlık (saniye, 0 = yok)</label><input type="number" id="ay-hazirlik" min="0" max="900" value="${hazirlikSuresi()}">` : ''}
      ${LIG.draft ? `<label for="ay-yedek">Yedek sayısı (As ${S.ayar.asSayisi})</label><input type="number" id="ay-yedek" min="1" max="5" value="${S.ayar.yedekSayisi}" ${a === 'kurulum' ? '' : 'disabled title="Kura çekildikten sonra değişmez"'}>` : ''}
      ${LIG.draft && LIG.mevki ? `<label for="ay-dizilis">As dizilişi</label><select id="ay-dizilis" ${['kadro', 'sezon'].includes(a) ? 'disabled title="Draft bitince değişmez"' : ''}>${[[3, 2], [2, 3]].map(([on, ar]) => `<option value="${on}-${ar}" ${(S.ayar.asOn ?? 3) === on ? 'selected' : ''}>${on} Ön + ${ar} Arka</option>`).join('')}</select>` : ''}
      <label for="ay-hafta">Puanlamanın başlayacağı ${LIG.kisa} haftası</label><input type="number" id="ay-hafta" min="1" max="40" value="${S.ayar.baslangicHaftasi}" ${a === 'sezon' ? 'disabled' : ''}>
    </div><p><button class="btn" data-is="ayar-kaydet">Ayarları kaydet</button></p></div>`);
  const akis = [];
  if (['kurulum', 'kura'].includes(a)) akis.push(`<button class="btn ${a === 'kurulum' ? 'ana' : ''}" data-is="kura" ${S.havuz.length ? '' : 'disabled'}>${a === 'kura' ? 'Kurayı yeniden çek' : 'Kurayı çek'}</button>`);
  if (a === 'kura') akis.push('<button class="btn ana" data-is="draft-baslat">Draftı başlat</button>');
  if (a === 'draft' && !hazirlikMs()) akis.push('<button class="btn" data-is="duraklat">Duraklat</button>');
  if (a === 'duraklatildi') akis.push('<button class="btn ana" data-is="devam">Devam ettir</button>');
  if (['draft', 'duraklatildi', 'kadro'].includes(a) && d.secimNo > 0) akis.push('<button class="btn tehlike" data-is="geri-al">Son seçimi geri al</button>');
  if (a === 'kadro' && LIG.kupa && !d.kupaAciklama) akis.push('<button class="btn ana" data-is="draft-bitir">🏁 Draftı bitir (kupa eşleşmeleri açılır)</button>');
  if (a === 'kadro') akis.push('<button class="btn ana" data-is="sezon-baslat">Sezonu başlat (dizilişleri kilitle)</button>');
  adimlar.push(`<div class="kart"><h3>Draft akışı</h3><p>Durum: <b>${asamaAdi}</b>${['draft', 'duraklatildi'].includes(a) ? ` · ${d.secimNo + 1}. seçim` : ''}</p>
    <div class="satir">${akis.join('') || '<span class="soluk">Bu aşamada yapılacak bir şey yok.</span>'}</div>
    ${!S.havuz.length && ['kurulum', 'kura'].includes(a) ? '<p class="kucuk soluk">Kura için önce oyuncu havuzunu yükle.</p>' : ''}
    ${a === 'sezon' ? `<p class="kucuk soluk">Kadro değişikliklerinin geçerli olabileceği en erken hafta: ${hf(d.aktifHafta)}. hafta (bu sayfa açılınca otomatik güncellenir).</p>` : ''}</div>`);
  if (LIG.draft) adimlar.push(`<div class="kart"><h3>Tehlikeli bölge</h3>
    <p class="kucuk">Deneme draftından sonra gerçek drafta temiz başlamak için: bütün seçimleri, kadroları, takasları ve hareketleri siler. Takım adları, menajerler ve giriş linkleri kalır.</p>
    <button class="btn tehlike" data-is="sifirla">Draftı sıfırla</button></div>`);
  return adimlar.join('');
}

// ---------- Yönetici: mevkiler ----------
// Yayın ekranı seçenekleri (yönetici): OBS'de Tarayıcı kaynağı olarak eklenecek adresler
function gorunumYayin() {
  const kok = location.origin + location.pathname;
  const secenekler = [[0, 'Kamerasız', 'Tahta tam ekran, son seçimler görünür'], [1, '1 kamera', 'Sol altta bir kamera yeri'], [2, '2 kamera', 'Sol altta iki kamera yeri']];
  return `<div class="kart"><h2>📺 Yayın ekranı</h2>
    <p class="soluk kucuk">OBS → Kaynak ekle → <b>Tarayıcı</b>, boyut 1920×1080, adresi yapıştır.</p>
    ${secenekler.map(([k, ad, alt]) => {
      const url = `${kok}?yayin=1${k ? `&kamera=${k}` : ''}#/draft`;
      return `<div class="yayin-secenek"><div><b>${ad}</b> <span class="soluk kucuk">${alt}</span><code>${esc(url)}</code></div>
        <div class="satir"><a class="btn kucuk ana" href="${esc(url)}" target="_blank" rel="noopener">Aç</a><button class="btn kucuk" data-is="kopyala" data-metin="${esc(url)}">Kopyala</button></div></div>`;
    }).join('')}</div>`;
}
function gorunumMevkiler() {
  const ara = aramaNorm(S.ui.ara);
  const tum = [...S.rehber.values()].filter(o => o.aktif);
  const belirsizMi = o => !S.mevkiler[o.id] && !S.mevkiListesi[o.id] && !o.mevkiTahmini;
  const bslTakimlar = [...new Set(tum.map(o => o.takim))].sort((a, b) => a.localeCompare(b, 'tr'));
  const liste = tum.filter(o => (!S.ui.bslTakim || o.takim === S.ui.bslTakim)
    && (!S.ui.belirsiz || belirsizMi(o)) && (!S.ui.mevkiFiltre || mevki(o.id) === S.ui.mevkiFiltre)
    && (!ara || aramaNorm(o.ad).includes(ara)));
  const sayim = m => tum.filter(o => mevki(o.id) === m).length;
  return `<div class="kart"><h2>Mevkiler</h2>
    <p><button class="btn ${mevkilerHazir() ? '' : 'ana'}" data-is="mevki-goster">${mevkilerHazir() ? 'Mevkileri herkesten gizle' : 'Mevkiler kesinleşti, herkese göster'}</button>
    <span class="soluk kucuk">${mevkilerHazir() ? 'Oyuncuların yanında Ön/Arka herkese görünüyor.' : 'Şu an oyuncuların yanında Ön/Arka yazmıyor (sadece bu sayfada görünür).'}</span></p>
    <p><b>Ön</b> = uzun/forvet, <b>Arka</b> = oyun kurucu/şutör. Mevkiler yöneticinin listesinden geliyor; listede olmayan yeni
    oyuncular istatistikten tahmin edilir (ribaund ve blok asistin iki katından fazlaysa Ön), hiç oynamamışsa <b>?</b> ile işaretlenir.
    Buradaki her tıklama hemen kaydedilir.</p>
    <p class="kucuk soluk">Ön: ${sayim('on')} · Arka: ${sayim('arka')} · Belirsiz: ${tum.filter(belirsizMi).length}.
    ${['draft', 'duraklatildi', 'kadro', 'sezon'].includes(asama()) ? 'Draft başladıktan sonra bir takımdaki oyuncunun mevkisini değiştirmek o takımın dizilişini kurala aykırı yapabilir.' : ''}</p>
    <div class="satir" style="margin-bottom:10px">
      <input type="search" id="ara" data-ui="ara" placeholder="Oyuncu ara" value="${esc(S.ui.ara)}" class="ara">
      <select id="f-takim" data-ui="bslTakim"><option value="">Bütün ${LIG.kisa} takımları</option>${bslTakimlar.map(t => `<option ${t === S.ui.bslTakim ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <select id="f-mevki" data-ui="mevkiFiltre"><option value="">Ön + Arka</option><option value="on" ${S.ui.mevkiFiltre === 'on' ? 'selected' : ''}>Sadece Ön</option><option value="arka" ${S.ui.mevkiFiltre === 'arka' ? 'selected' : ''}>Sadece Arka</option></select>
      <label class="secenek"><input type="checkbox" id="f-belirsiz" data-ui="belirsiz" ${S.ui.belirsiz ? 'checked' : ''}> Sadece belirsizler</label>
    </div>
    <div class="tablo-kap"><table>
      <thead><tr><th>Oyuncu</th><th>${LIG.kisa} takımı</th><th class="sayi">Maç</th><th class="sayi">VP</th><th class="sayi">Rib.</th><th class="sayi">Ast.</th><th>Mevki</th></tr></thead>
      <tbody>${liste.map(o => {
        const m = mevki(o.id);
        return `<tr><td>${esc(o.ad)}${trRozeti(o)}${belirsizMi(o) ? ' <span class="rozet uyari" title="Tahmin yok">?</span>' : ''}</td>
          <td class="kucuk">${bslTakimHucre(o)}</td><td class="sayi">${o.mac}</td><td class="sayi">${sayi(o.vpOrt)}</td>
          <td class="sayi">${sayi(o.ribOrt)}</td><td class="sayi">${sayi(o.astOrt)}</td>
          <td><div class="satir" style="flex-wrap:nowrap">${['on', 'arka'].map(x => `<button class="btn kucuk ${m === x ? 'ana' : ''}" data-is="mevki" data-id="${o.id}" data-mevki="${x}">${C.MEVKI_ADI[x]}</button>`).join('')}</div></td></tr>`;
      }).join('') || '<tr><td colspan="7" class="bos">Oyuncu bulunamadı</td></tr>'}</tbody>
    </table></div></div>`;
}

// ---------- Maçlar: BSL fikstürü ve sonuçlar (TBL fantezi ligindeki Maçlar sekmesi gibi) ----------
// BÜYÜK HARFLİ takım adlarını okunur yapar: "FENERBAHÇE TARFİN" -> "Fenerbahçe Tarfin" (kısaltmalar kalır)
const baslik = ad => String(ad ?? '').split(' ').map(k =>
  k !== k.toLocaleUpperCase('tr') || k.replace(/\./g, '').length <= 3 ? k
    : k.toLocaleLowerCase('tr').replace(/(^|[.\-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('tr'))
).join(' ').replace(/Technıc/u, 'Technic');
const gunBasligi = iso => new Date(iso).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
// Maç sayfasındaki tarih ve saat (ana uygulamadaki ortak.js gunSaat ile aynı)
const gunSaat = iso => (iso ? `${gunBasligi(iso)}${iso.endsWith('T00:00:00') ? '' : `, ${saatYazisi(iso)}`}` : '');
// TBF saati henüz belli olmayan maçları 00:00 olarak verir
const saatYazisi = iso => (iso.endsWith('T00:00:00') ? 'Saat belli değil'
  : new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
const kazananSinifi = (m, taraf) => {
  if (m.durum !== 'bitti') return '';
  const ev = Number(m.evSkor);
  const dep = Number(m.depSkor);
  return (taraf === 'ev' ? ev > dep : dep > ev) ? 'kazanan' : '';
};

// Varsayılan hafta: TBF'nin güncel haftası; o hafta bittiyse sıradaki
// Gösterilen hafta (fikstür, Takımım): son başlamış hafta; o hafta bittiyse sıradaki haftanın ilk maçına 2 gün kala sıradaki hafta
const HAFTA_GECISI_MS = 2 * 86400000;
function maclarVarsayilanHafta() {
  const hs = (S.index?.haftalar ?? []).filter(h => h.ilkMac);
  if (!hs.length) return S.index?.guncelHafta ?? null;
  const t = simdi();
  const baslamis = hs.filter(h => new Date(h.ilkMac).getTime() <= t);
  if (!baslamis.length) return hs[0].hafta;
  const guncel = baslamis.at(-1);
  const siradaki = hs.find(h => h.hafta > guncel.hafta);
  const maclar = S.maclar[guncel.hafta];
  const bitti = guncel.bitti || (maclar?.length > 0 && maclar.every(m => m.durum === 'bitti'));
  return siradaki && bitti && t >= new Date(siradaki.ilkMac).getTime() - HAFTA_GECISI_MS ? siradaki.hafta : guncel.hafta;
}

async function maclariYukle(n) {
  if (S.maclarYukleniyor === n) return;
  S.maclarYukleniyor = n;
  try {
    S.maclar[n] = await VERI.maclar(n);
  } catch {
    S.maclar[n] = [];
  }
  S.maclarYukleniyor = null;
  ciz();
}

async function haftaVerisiYukle(n) {
  if (S.haftalar[n] || S.haftaYukleniyor === n) return;
  S.haftaYukleniyor = n;
  try { S.haftalar[n] = await VERI.hafta(n); } catch { /* oynanmamış hafta */ }
  S.haftaYukleniyor = null;
  ciz();
}

function haftaCipiniOrtala() {
  const aktif = document.querySelector('.kaydir-ortala .aktif');
  if (!aktif) return;
  const satir = aktif.parentElement;
  satir.scrollLeft = aktif.offsetLeft - satir.offsetLeft - (satir.clientWidth - aktif.offsetWidth) / 2;
}

function gorunumMaclar(istenen) {
  const haftalar = (S.index?.haftalar ?? []).map(h => h.hafta);
  if (!haftalar.length) return '<p class="bos">Fikstür henüz yok.</p>';
  const n = haftalar.includes(istenen) ? istenen : maclarVarsayilanHafta();
  const cipler = `<div class="secenekler hafta-cipleri kaydir-ortala">${haftalar.map(k =>
    `<a class="secenek ${k === n ? 'aktif' : ''}" href="#/maclar/${k}">${k}. hafta</a>`).join('')}</div>`;
  const maclar = S.maclar[n];
  if (!maclar) {
    maclariYukle(n);
    return `${cipler}<p class="bos">Yükleniyor…</p>`;
  }
  const i = haftalar.indexOf(n);
  const bitti = maclar.filter(m => m.durum === 'bitti').length;
  const durum = !maclar.length ? 'Fikstür belli değil' : bitti === maclar.length ? 'Tamamlandı'
    : `${bitti}/${maclar.length} maç bitti${maclar.some(m => m.durum === 'canli') ? ' · canlı' : ''}`;
  const fantezi = S.ayar && n >= S.ayar.baslangicHaftasi ? 'Fantezi puanına sayılır · ' : '';
  const ok = (hedef, isaret) => (hedef === undefined ? `<span class="pasif">${isaret}</span>`
    : `<a href="#/maclar/${hedef}" aria-label="${hedef}. hafta">${isaret}</a>`);
  const secici = `<div class="hafta-secici">${ok(haftalar[i - 1], '‹')}
    <div class="baslik"><strong>${LIG.kisa} ${n}. Hafta</strong><small>${fantezi}${durum}</small></div>${ok(haftalar[i + 1], '›')}</div>`;
  const gunler = new Map();
  for (const m of maclar) gunler.set(m.tarih.slice(0, 10), [...(gunler.get(m.tarih.slice(0, 10)) ?? []), m]);
  const bloklar = [...gunler.values()].map(g => `<section class="kart mac-gun"><h2>${gunBasligi(g[0].tarih)}</h2>
    ${g.map(m => macSatiri(m, n)).join('')}</section>`).join('');
  // Bay geçen takımlar
  const oynayan = new Set(maclar.flatMap(m => [m.evId, m.depId]));
  const takimAdlari = new Map([...S.rehber.values()].filter(o => o.aktif).map(o => [o.takimId, o.takim]));
  const bay = [...takimAdlari].filter(([id]) => !oynayan.has(id)).map(([, ad]) => baslik(ad));
  return `${cipler}${secici}${bloklar || '<p class="bos">Bu haftanın maçları henüz belli değil.</p>'}
    ${maclar.length && bay.length ? `<p class="bay-yazisi">Bay: ${bay.map(esc).join(', ')}</p>` : ''}
    <p class="soluk kucuk">${S.tblVerisi && eksikHaftalar().includes(n)
      ? `Canlı skorlar TBL Fantezi Ligi'nin güncellemesinden, yarım dakikada bir yenilenir (son: ${S.tblVerisi.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}).`
      : `Son güncelleme: ${S.index?.guncelleme ? tarih(S.index.guncelleme) : '-'}.`}</p>`;
}

// Canlı maçın son güncellemedeki durumu: "3. Çeyrek · 04:12", "Devre arası", "Maç sonu · kesinleşiyor"
function canliYazisi(m) {
  const c = m.canliDurum;
  if (!c?.periyot) return 'Canlı';
  const ad = c.uzatma ? 'Uzatma' : `${c.periyot}. Çeyrek`;
  if (c.saat && c.saat !== '00:00') return `${ad} · ${c.saat}`;
  if (c.uzatma) return `${ad} sonu`;
  if (c.periyot === 2) return 'Devre arası';
  if (c.periyot >= 4) return Number(m.evSkor) !== Number(m.depSkor) ? 'Maç sonu · kesinleşiyor' : '4. Çeyrek sonu';
  return `${c.periyot}. Çeyrek sonu`;
}

function macSatiri(m, n) {
  const orta = m.durum === 'oynanmadi'
    ? `<strong>${saatYazisi(m.tarih)}</strong>${m.yayin ? `<small>${esc(m.yayin)}</small>` : ''}`
    : `<strong>${m.evSkor ?? 0} - ${m.depSkor ?? 0}</strong><small>${m.durum === 'canli' ? `<span class="canli-yazi">${canliYazisi(m)}</span>` : 'MS'}</small>`;
  return `<a class="mac" href="#/mac/${m.id}">
      <span class="${kazananSinifi(m, 'ev')}">${esc(baslik(m.ev))}</span>
      <span class="skor">${orta}</span>
      <span class="dep ${kazananSinifi(m, 'dep')}">${esc(baslik(m.dep))}</span>
    </a>`;
}

// ---------- Maç sayfası: kutu skor (TBL Fantezi Ligi'nin yayınladığı BSL kutu skorları) ----------
function macBul(id) {
  for (const [n, liste] of Object.entries(S.maclar)) {
    const m = (liste ?? []).find(x => x.id === id);
    if (m) return { m, n: Number(n) };
  }
  for (const h of Object.values(S.haftalar)) {
    const m = h.maclar?.find(x => x.id === id);
    if (m) return { m, n: h.hafta };
  }
  return null;
}

async function kutuYukle(id) {
  if (S.kutular[id] !== undefined || S.kutuYukleniyor.has(id)) return;
  S.kutuYukleniyor.add(id);
  try {
    S.kutular[id] = tblMacOnbellek.get(id) ?? await jsonGetir(`${TBL_VERI}/mac/${id}.json`);
  } catch {
    S.kutular[id] = null; // maç oynanmadıysa kutu skor yoktur
  }
  S.kutuYukleniyor.delete(id);
  ciz();
}

// Kutu skor, çeyrekler, grafik ve gelişmiş istatistikler ortak ../mac-ek.js'te: ana uygulamadaki box score ile AYNI olsun diye

// Takım istatistikleri ana uygulamanın verisinden (data/<lig>/takim-istatistik.json, saatte bir güncellenir); oturumda bir kez okunur
// TBL maç yayınları (ana uygulamanın data/tbl/yayin.json'u; TBF TV ve HT Spor YouTube): kutu skorda "Maçı izle" düğmesi
function macYayini(id) {
  if (LIG.kod !== 'tbl') return null;
  if (S.macYayin === undefined) {
    S.macYayin = null;
    fetch(new URL('../data/tbl/yayin.json', location.href)).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
      .then(v => { S.macYayin = v?.maclar ?? {}; ciz(); });
  }
  return S.macYayin?.[id] ?? null;
}

// Ligin ortalama temposu (gelişmiş istatistikteki tempo için): ana uygulamanın takimlar.json'u
function ligTempoOrt() {
  if (S.ligTakimlar === undefined) {
    S.ligTakimlar = null;
    fetch(new URL(`../data/${LIG.kod}/takimlar.json`, location.href)).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
      .then(v => { S.ligTakimlar = v?.takimlar ?? {}; ciz(); });
  }
  return S.ligTakimlar ? ME.ligTempoOrtalamasi(S.ligTakimlar) : null;
}
function takimIstatistigi(id) {
  if (S.takimIst === undefined) {
    S.takimIst = null;
    fetch(new URL(`../data/${LIG.kod}/takim-istatistik.json`, location.href)).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
      .then(v => { S.takimIst = v; ciz(); });
  }
  return S.takimIst?.[id];
}
// Gelişmiş istatistikler ve skor farkı grafiği (biten maçlar, ana uygulamanın verisinden; canlıda kutu skorun içinde gelir)
function ileriIstatistigi(id) {
  if (S.ileriIst === undefined) {
    S.ileriIst = null;
    fetch(new URL(`../data/${LIG.kod}/ileri-istatistik.json`, location.href)).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
      .then(v => { S.ileriIst = v; ciz(); });
  }
  return S.ileriIst?.[id];
}
function farkVerisi(id) {
  S.farklar ??= {};
  if (S.farklar[id] === undefined) {
    S.farklar[id] = null;
    fetch(new URL(`../data/${LIG.kod}/fark/${id}.json`, location.href)).then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(v => { if (v) { S.farklar[id] = v; ciz(); } });
  }
  return S.farklar[id];
}

function gorunumMac(id) {
  const bulunan = macBul(id);
  const kutu = S.kutular[id];
  if (kutu === undefined) kutuYukle(id);
  if (!bulunan && !kutu) return kutu === null ? '<p class="bos">Maç bulunamadı.</p>' : '<p class="bos">Yükleniyor…</p>';
  // Canlı maçta liste (dakikada bir yenilenir) kutu skordan daha güncel olabilir
  const m = bulunan?.m ?? { id, tarih: kutu.tarih, durum: kutu.durum, ev: kutu.ev.ad, dep: kutu.dep.ad, evSkor: kutu.evSkor, depSkor: kutu.depSkor, salon: kutu.salon, yayin: kutu.yayin };
  const n = bulunan?.n ?? kutu.hafta;
  const durum = m.durum === 'canli' ? `<span class="canli-yazi">Canlı · ${canliYazisi(m)}</span>` : m.durum === 'bitti' ? 'Maç sonu' : saatYazisi(m.tarih);
  const bilgi = [gunSaat(m.tarih), m.salon, m.yayin].filter(Boolean).map(esc).join(' · ');
  const ust = `<p style="margin:0 0 10px"><a href="#/maclar/${n}">‹ ${n}. hafta maçları</a></p>
    <div class="kart mac-baslik"><div class="mac-takimlar">
      <strong class="${kazananSinifi(m, 'ev')}">${takimLinki(m.ev)}</strong>
      <div class="mac-skor"><strong>${m.durum === 'oynanmadi' ? '–' : `${m.evSkor ?? 0} - ${m.depSkor ?? 0}`}</strong><small>${durum}</small></div>
      <strong class="${kazananSinifi(m, 'dep')}">${takimLinki(m.dep)}</strong></div>
      <p class="soluk kucuk" style="margin:8px 0 0;text-align:center">${LIG.kisa} ${n}. hafta · ${bilgi}</p></div>`;
  const fantezi = bulunan && m.evId ? `<div class="kart"><h3>Bu maçtaki fantezi oyuncuları</h3>${macDetayi(m, n)}</div>` : '';
  if (!kutu) {
    const y = macYayini(id);
    return `${ust}${y ? `<div class="oynat-satir">${Oynatici.dugme(y, `${baslik(m.ev)} - ${baslik(m.dep)}`)}</div>` : ''}${kutu === null || m.durum === 'oynanmadi' ? `<p class="bos">${m.durum === 'oynanmadi' ? 'Maç henüz oynanmadı.' : 'Kutu skor henüz gelmedi.'}</p>` : '<p class="bos">Kutu skor yükleniyor…</p>'}${fantezi}`;
  }
  // Gövde ana uygulamanın maç sayfasıyla ortak (mac-ek.js): sahadaki 5 (*), takım satırı, skor farkı grafiği, gelişmiş istatistikler
  const canli = m.durum === 'canli' && !canliYazisi(m).startsWith('Maç sonu');
  const sahip = sahipler();
  const benim = benimTakimim();
  return `${ust}${ME.macGovdesi(kutu, {
    yayin: macYayini(id),
    canli, sirala: S.ui.kutuSirala, donem: S.ui.kutuDonem, takimIst: takimIstatistigi(kutu.id), tempoOrt: ligTempoOrt(), takimlar: S.ligTakimlar,
    ileriDosya: kutu.ev.ileri ? null : ileriIstatistigi(kutu.id),
    fark: !kutu.fark && ME.farkVarMi(LIG.kod, kutu.hafta ?? n) ? farkVerisi(id) : null,
    oyuncuAdi: o => { const [once, sonra] = fanteziEtiketi(String(o.id), sahip, benim); return `${once}${oyuncuLinki(o.id, o.ad)}${sonra}`; },
    takimBasligi: t => takimLinki(t.ad),
    benimMi: pid => !!benim && sahip.get(pid) === benim,
    aciklamaEki: `${benim ? ' · Senin oyuncuların vurgulu' : ''}<span class="fz-acik"> · <i class="fz-nokta"></i>boşta</span>`,
  })}`;
}

// Kutu skorda: hangi fantezi takımında ya da boşta (kullanıcı 2026-12-21); kendi oyuncun satırı zaten vurgulu.
// [adın önü, adın arkası]: bilgisayarda adın arkasında yazı; telefonda ad kısaldığı için boştakilerde adın önünde yeşil nokta
function fanteziEtiketi(pid, sahip, benim) {
  const o = S.rehber.get(pid);
  if (!o || !['kadro', 'sezon'].includes(asama())) return ['', ''];
  const tid = sahip.get(pid);
  if (tid) return ['', tid === benim ? '' : `<small class="fz-sahip" title="Fantezi takımı: ${esc(takimAdi(tid))}">${esc(takimAdi(tid))}</small>`];
  return o.aktif === false ? ['', ''] : ['<i class="fz-nokta" title="Fantezi ligde boşta"></i>', '<small class="fz-sahip bos" title="Fantezi ligde boşta">boşta</small>'];
}

// Maçtaki fantezi oyuncuları: iki BSL takımında olup bir fantezi takımında olan oyuncular ve o haftaki VP'leri
function macDetayi(m, n) {
  const sahip = sahipler();
  const hafta = S.haftalar[n];
  if (!hafta && m.durum !== 'oynanmadi') haftaVerisiYukle(n);
  const taraf = id => [...sahip].map(([pid, tid]) => ({ o: oyuncu(pid), pid, tid }))
    .filter(x => (hafta?.oyuncular[x.pid]?.takimId ?? x.o.takimId) === id)
    .sort((a, b) => (hafta?.oyuncular[b.pid]?.vp ?? b.o.vpOrt) - (hafta?.oyuncular[a.pid]?.vp ?? a.o.vpOrt));
  const satir = x => {
    const st = hafta?.oyuncular[x.pid];
    const deger = m.durum === 'oynanmadi' ? `<span class="soluk">ort. ${sayi(x.o.vpOrt)}</span>`
      : st ? `<b>${sayi(st.vp)}</b> <span class="soluk">VP · ${Math.floor(st.saniye / 60)} dk</span>` : '<span class="soluk">oynamadı</span>';
    return `<li><span>${oyuncuAdi(x.pid, { takim: false })} <span class="soluk kucuk">${esc(takimAdi(x.tid))}</span></span><span class="kucuk">${deger}</span></li>`;
  };
  const blok = (ad, id) => {
    const liste = taraf(id);
    return `<div><b class="kucuk">${takimLinki(ad)}</b>${liste.length ? `<ul class="oyuncu-liste">${liste.map(satir).join('')}</ul>`
      : '<p class="soluk kucuk" style="margin:4px 0">Fantezi takımlarında oyuncusu yok.</p>'}</div>`;
  };
  return `<div class="iki-kolon">${blok(m.ev, m.evId)}${blok(m.dep, m.depId)}</div>`;
}

// ---------- Zorunlu değişiklik bandı (lisansı düşen oyuncusu olan takıma her sayfada) ----------
// Oyuncu neden takımından çıkıyor: fantezi ligden çıkarıldı, kulübü veda etti ya da TBF'de lisansı düştü
const cikisNedeni = p => (S.rehber.get(p)?.haric ? 'fantezi ligden çıkarıldı' : S.rehber.get(p)?.veda ? 'kulübü veda etti'
  : "TBF'de lisansı görünmüyor, ligden ayrıldı");
function zorunluBandi() {
  const tid = benimTakimim();
  const liste = tid ? zorunluBekleyen(tid) : [];
  if (!liste.length) return '';
  return `<div class="kart hata-kutu zorunlu-bant"><b>⚠️ Oyuncu ekle:</b> ${liste.map(p => `<b>${esc(oyuncu(p).ad)}</b> (${cikisNedeni(p)})`).join(', ')}
    takımından çıkarıldı. Yerine boştakilerden kurallara uygun bir oyuncu eklemelisin; bu ekleme ${hakAdi()}ndan düşmez.
    Ekleyene kadar ${LIG.takas ? 'takas ve ' : ''}As–Yedek değişikliği yapamazsın.
    <a class="btn kucuk ana" href="#/bostakiler">Oyuncu ekle</a></div>`;
}

// Kura çekilmeden takım sayısı serbestçe değişir; havuz bütün seçimlere yetmeli
function takimEkleCikar() {
  const n = takimlar().length;
  const secim = n * kadroBoyu();
  const yetersiz = S.havuz.length && S.havuz.length < secim;
  const son = takimlar().at(-1);
  const sonBagli = son && (S.uyeler ?? []).some(u => u.takim === son.id);
  if (asama() !== 'kurulum') return `<p class="kucuk soluk">${n} takım · draftta ${secim} seçim.</p>`;
  return `<div class="satir" style="margin:10px 0">
      <span><b>${n} takım</b> · draftta ${secim} seçim</span>
      <button class="btn kucuk" data-is="takim-ekle">+ Takım ekle</button>
      <button class="btn kucuk tehlike" data-is="takim-cikar" ${n <= 2 || sonBagli ? `disabled title="${sonBagli ? 'Son takıma hesap bağlı; önce Çıkar ile hesabı ayır' : 'En az 2 takım'}"` : ''}>Son takımı çıkar</button>
    </div>
    ${yetersiz ? `<div class="hata-kutu kucuk">Havuzda ${S.havuz.length} oyuncu var, ${n} takımın draftı için ${secim} oyuncu gerekiyor. Takım sayısını azalt.</div>` : ''}`;
}

// ---------- Yönetici: bildirimler ----------
function gorunumBildirimler() {
  const mevkisiz = mevkisizler().sort((a, b) => b.vpOrt - a.vpOrt);
  const dusen = lisansiDusenler();
  const goruldu = bildirimGoruldu();
  const sahip = sahipler();
  const turAdi = { yeni: '🆕 Lige katıldı', transfer: '🔁 Takım değiştirdi', ayrildi: '👋 Ligden ayrıldı' };
  const onay = onayBekleyen();
  return `${onay.length ? `<div class="kart sira-sende"><h2>Onayını bekleyen takaslar <span class="soluk">(${onay.length})</span></h2>
      ${onay.map(t => teklifKarti(t, `<button class="btn ana" data-is="takas-onayla" data-id="${t.id}" ${teklifGecerliligi(t) ? 'disabled' : ''}>Onayla</button><button class="btn tehlike" data-is="takas-reddet" data-id="${t.id}">Reddet</button>`)).join('')}</div>` : ''}
    ${!LIG.mevki ? '' : `<div class="kart"><h2>Mevkisi belirlenecek oyuncular <span class="soluk">(${mevkisiz.length})</span></h2>
      ${mevkisiz.length ? `<div class="tablo-kap"><table>${mevkisiz.map(o => `<tr>
        <td><a href="#/oyuncu/${o.id}" class="oyuncu-link">${esc(o.ad)}</a>${trRozeti(o)}<div class="kucuk soluk">${o.mac} maç · VP ${sayi(o.vpOrt)} · rib ${sayi(o.ribOrt)} · ast ${sayi(o.astOrt)}${o.mevkiTahmini ? ` · tahmin: ${C.MEVKI_ADI[o.mevkiTahmini]}` : ''}</div></td>
        <td class="kucuk">${bslTakimHucre(o)}</td>
        <td><div class="satir" style="flex-wrap:nowrap">${['on', 'arka'].map(x => `<button class="btn kucuk" data-is="mevki" data-id="${o.id}" data-mevki="${x}">${C.MEVKI_ADI[x]}</button>`).join('')}</div></td></tr>`).join('')}</table></div>`
        : '<p class="soluk" style="margin:0">Hepsi tamam ✓</p>'}</div>`}
    <div class="kart"><h2>Lisansı düşen oyuncular <span class="soluk">(${dusen.length})</span></h2>
      ${dusen.length ? dusen.map(({ pid, tid }) => `<div class="teklif"><b>${esc(oyuncu(pid).ad)}</b> <span class="soluk kucuk">${esc(oyuncu(pid).takim)}</span>
        → <b>${esc(takimAdi(tid))}</b> <span class="rozet ${S.lisanssiz.includes(pid) ? 'uyari' : ''}">${asama() === 'sezon' ? 'değişiklik bekleniyor' : 'sezon başlayınca'}</span></div>`).join('')
        : '<p class="soluk" style="margin:0">Yok ✓</p>'}</div>
    <div class="kart"><div class="baslik-satir"><h2>${LIG.kisa} kadro hareketleri</h2>
      ${gorulmemisHareketler().length ? '<button class="btn kucuk" data-is="bildirim-gordum">Hepsini gördüm</button>' : ''}</div>
      ${S.bslHareketleri.length ? S.bslHareketleri.map(h => `<div class="teklif ${h.zaman > goruldu ? 'yeni-bildirim' : ''}">
        <div class="kucuk soluk">${tarih(h.zaman)} · ${turAdi[h.tur] ?? h.tur}</div>
        <b>${esc(h.ad)}</b> ${h.tur === 'transfer' ? `${esc(h.eskiTakim)} → ${esc(h.yeniTakim)}` : esc(h.yeniTakim ?? h.eskiTakim ?? '')}
        ${sahip.has(h.id) ? ` · <span class="rozet">${esc(takimAdi(sahip.get(h.id)))}</span>` : ''}</div>`).join('')
        : '<p class="soluk" style="margin:0">Henüz hareket yok.</p>'}</div>`;
}

// ---------- Olaylar ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-is]');
  if (!el) return;
  const is = el.dataset.is;
  const id = el.dataset.id;
  if (el.tagName === 'A') e.preventDefault();
  try {
    await eylem(is, id, el);
  } catch (err) {
    hataGoster(err);
  }
});

document.addEventListener('input', e => {
  const anahtar = e.target.dataset?.ui;
  if (!anahtar) return;
  S.ui[anahtar] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (anahtar === 'takasTakim') { S.ui.alinan = []; S.ui.karsiTeklif = null; }
  ciz();
});

GENIS.addEventListener('change', () => ciz());
TELEFON.addEventListener('change', () => ciz());
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.ui.panel) { S.ui.panel = null; ciz(); } });

window.addEventListener('hashchange', () => {
  if (rota()[0] !== 'takas') S.ui.takasYeni = null;
  S.ui.panel = null;
  S.ui.kutuSirala = null;
  S.ui.kutuDonem = null;
  S.ui.faAl = S.ui.faAlSonraki ?? null;
  S.ui.faAlSonraki = null;
  S.ui.acik = S.ui.acikSonraki ?? null;
  S.ui.acikSonraki = null;
  ciz();
  window.scrollTo(0, 0);
});

const deger = id => document.getElementById(id)?.value?.trim() ?? '';

async function eylem(is, id, el) {
  switch (is) {
    case 'takip-aralik': S.ui.takipAralik = Number(id); ciz(); return;
    case 'takip-ac': S.ui.takipAcik = S.ui.takipAcik === id ? null : id; ciz(); return;
    case 'takip-yenile': S.takip = null; ciz(); return;
    case 'git':
      S.ui.acikSonraki = el.dataset.acik ?? null;
      location.hash = el.dataset.yol;
      return;
    case 'ac': S.ui.acik = S.ui.acik === id ? null : id; return ciz();
    case 'draft-sekme': S.ui.draftSekme = id; return ciz();
    case 'kopyala':
      await navigator.clipboard.writeText(el.dataset.metin);
      return bildir('Kopyalandı');
    case 'google-giris':
      await googleIleGir();
      return;
    case 'cikis':
      if (!confirm('Çıkış yapılsın mı? Tekrar girmek için Google ile giriş yapman yeterli.')) return;
      try { localStorage.removeItem(TAKIMIM_ANAHTARI); localStorage.removeItem('potaAltiYonetici'); } catch { /* gizli pencere */ }
      await signOut(auth);
      location.reload();
      return;
    case 'kendi-takim': {
      const tid = deger('kendi-takim');
      if (!tid) return bildir('Takımını seç.', true);
      if (!confirm(`${takimAdi(tid)} senin takımın olacak ve yönetici yetkisi alacak. Onaylıyor musun?`)) return;
      await yoneticiTakimaKatil(tid, S.kodlar[tid]);
      await davetleriYenile();
      return;
    }
    case 'uye-cikar': {
      if (id === S.uid) return bildir('Kendi hesabını çıkaramazsın; bunu diğer yönetici yapabilir.', true);
      const u = S.uyeler.find(x => x.uid === id);
      const kalan = S.uyeler.filter(x => x.takim === u.takim && x.uid !== id).length;
      if (!confirm(`${u.email} hesabı ${takimAdi(u.takim)} takımından çıkarılsın mı?${kalan ? '' : ' Takım için yeni davet linki oluşturulur.'}`)) return;
      await D.uyeyiCikar(id);
      // Takımda başka menajer kalmadıysa takım için yeni davet linki
      if (u.takim !== 'admin' && !kalan && !S.kodlar[u.takim]) S.kodlar[u.takim] = await D.koduYenile(u.takim, null);
      await davetleriYenile();
      return bildir(kalan ? 'Hesap takımdan çıkarıldı' : 'Hesap takımdan çıkarıldı, yeni davet linki oluştu');
    }
    case 'ortak-davet': {
      const yonetimde = (S.ayar.yoneticiTakimlar ?? []).includes(id);
      if (!confirm(`${takimAdi(id)} için ortak menajer davet linki oluşturulsun mu? Linki açıp Google ile giren kişi bu takımı da yönetir${yonetimde ? ' ve takım yönetici takımı olduğu için yönetici olur' : ''}.`)) return;
      S.kodlar[id] = await D.koduYenile(id, null);
      ciz();
      return bildir('Ortak menajer davet linki oluşturuldu; Linki kopyala ya da WhatsApp ile gönder');
    }
    case 'ligi-kur': {
      const hafta = Number(deger('k-hafta'));
      const sure = Number(deger('k-sure'));
      const takimSayisi = Number(deger('k-takim'));
      if (!hafta || !sure) return bildir('Hafta ve süreyi gir.', true);
      if (!Number.isInteger(takimSayisi) || takimSayisi < 2 || takimSayisi > 99) return bildir('Takım sayısı 2 ile 99 arasında olmalı.', true);
      el.disabled = true;
      const sonuc = await D.ligiKur(S.uid, hesapBilgisi(), {
        ad: deger('k-ad') || LIG.ad, secimSuresi: sure, baslangicHaftasi: hafta, takimSayisi,
      });
      S.ben = 'admin';
      S.kurulumSonucu = sonuc;
      return ciz();
    }
    case 'tbl-kur': {
      el.disabled = true;
      el.textContent = 'Kadrolar aktarılıyor…';
      const kaynak = S.tblKaynak ?? await tblKaynakKadrolar();
      await D.ligiKur(S.uid, hesapBilgisi(), {
        ad: deger('k-ad') || LIG.ad, secimSuresi: 90, baslangicHaftasi: kaynak.baslangic, takimSayisi: kaynak.takimlar.length,
      });
      await D.kadrolariIceAktar(kaynak.takimlar, { aktifHafta: C.etkinHafta(S.index, kaynak.baslangic), ayar: tblAktarimAyari() });
      // Kurulunca doğrudan takımlar, menajerler ve davet linklerinin olduğu Yönetici sayfası
      location.hash = '#/yonetici';
      location.reload();
      return;
    }
    case 'kurulum-bitti':
      location.hash = '#/yonetici';
      location.reload();
      return;
    case 'sec': {
      const o = S.havuzMap.get(id);
      const d = S.durum;
      const tid = d.secimSirasi[d.secimNo];
      if (hazirlikMs()) return bildir('Hazırlık süresi bitmeden seçim yapılamaz.', true);
      const kimin = tid === benimTakimim() ? '' : ` (${takimAdi(tid)} adına)`;
      if (!confirm(`${o.ad} – ${o.takim}${kimin} seçilsin mi?`)) return;
      await D.secimYap({ takim: tid, oyuncu: o, otomatik: false, beklenenNo: d.secimNo, dizilis: draftDizilisi });
      S.ui.ara = '';
      return bildir(`${o.ad} seçildi!`);
    }
    case 'dizilis': {
      const s = S.ui.dizilis;
      if (s.has(id)) s.delete(id); else if (s.size < S.ayar.asSayisi) s.add(id);
      return ciz();
    }
    case 'dizilis-kaydet': {
      const tid = benimTakimim();
      const k = S.kadrolar[tid];
      const tum = [...k.as, ...k.yedek];
      await D.dizilisKaydet(tid, tum.filter(p => S.ui.dizilis.has(p)), tum.filter(p => !S.ui.dizilis.has(p)));
      return bildir('Diziliş kaydedildi');
    }
    case 'dizilis-sec': {
      const kk = S.kadrolar[benimTakimim()];
      if (!kk) return;
      const d = dizilisDegisimi(kk, Number(id));
      if (!d) return bildir(`${id} Ön + ${kk.as.length - Number(id)} Arka'ya geçmek için yedekte uygun ${Number(id) > kk.as.filter(p => mevki(p) === 'on').length ? 'Ön' : 'Arka'} oyuncu yok (As'ta ve Yedekte 1'er Türk kalmalı).`, true);
      S.ui.secAs = d.a; S.ui.secYedek = d.y; S.ui.degisimModu = true;
      ciz();
      return bildir(`Öneri: ${oyuncu(d.y).ad} As'a, ${oyuncu(d.a).ad} yedeğe. Onaylamak için Değiştir'e bas; başka oyuncu seçebilirsin.`);
    }
    case 'degistir': {
      if (zorunluBekleyen(benimTakimim()).length) return bildir('Önce lisansı düşen oyuncunun yerine boştakilerden oyuncu almalısın.', true);
      const asP = deger('dg-as') || S.ui.secAs;
      const yP = deger('dg-yedek') || S.ui.secYedek;
      if (!asP || !yP) return bildir('Bir As ve bir Yedek seç.', true);
      const kk = S.kadrolar[benimTakimim()];
      const turkHata = dizilisSorunu({ as: kk.as.map(p => (p === asP ? yP : p)), yedek: kk.yedek.map(p => (p === yP ? asP : p)) }, kk);
      if (turkHata) return bildir(`Bu değişiklik olmaz: ${turkHata}.`, true);
      if (asama() === 'kadro') { // sezon öncesi: diziliş serbest, hak harcanmaz
        if (kadroKilitli()) return bildir(`${S.ayar.baslangicHaftasi}. hafta başladı; As–Yedek değişikliği sezon başlayınca açılır.`, true);
        await D.dizilisKaydet(benimTakimim(), kk.as.map(p => (p === asP ? yP : p)), kk.yedek.map(p => (p === yP ? asP : p)));
        S.ui.secAs = null; S.ui.secYedek = null; S.ui.degisimModu = false;
        return bildir('Diziliş kaydedildi');
      }
      const h = etkinHafta();
      if (!confirm(`${oyuncu(asP).ad} yedeğe, ${oyuncu(yP).ad} As'a geçecek (${hf(h)}. haftadan itibaren). ${ortakHak() ? (faSinirsiz() ? '' : 'Transfer hakkından 1 kullanılacak. ') : S.ayar.degisiklikHakki >= 99 ? '' : 'As–Yedek değişikliği hakkından 1 kullanılacak. '}Onaylıyor musun?`)) return;
      await D.asYedekDegistir(benimTakimim(), asP, yP, h);
      S.ui.secAs = null;
      S.ui.secYedek = null;
      S.ui.degisimModu = false;
      return bildir('Değişiklik yapıldı');
    }
    case 'oneri-agirlik':
      try { localStorage.setItem('potaAltiOneriAgirlik', id); } catch { /* gizli pencere */ }
      return ciz();
    case 'kupa-ac': S.ui.kupaAcik = S.ui.kupaAcik === id ? null : id; return ciz();
    case 'takim-adi': {
      const ad = deger('takim-adi');
      if (ad.length < 2) return bildir('Takım adı en az 2 harf olmalı.', true);
      if (varsayilanAdMi(ad)) return bildir('Takımına kendi adını ver.', true);
      if (takimlar().some(t => t.id !== benimTakimim() && t.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr'))) return bildir('Bu adda bir takım var.', true);
      await D.takimAdiKaydet(benimTakimim(), ad);
      S.ui.adTaslak = null;
      return bildir('Takım adı kaydedildi');
    }
    case 'fa-al':
      if (!transferAcik() && talepDurumu(id)?.evre !== 'talep') return bildir(transferKapaliMetni(), true);
      S.ui.panel = null;
      if (!['bostakiler', 'serbest'].includes(rota()[0])) { S.ui.faAlSonraki = id; location.hash = '#/bostakiler'; return; }
      S.ui.faAl = id; ciz(); window.scrollTo(0, 0); return;
    case 'sec-as': S.ui.secAs = S.ui.secAs === id ? null : id; return ciz();
    case 'sec-yedek': S.ui.secYedek = S.ui.secYedek === id ? null : id; return ciz();
    case 'sec-temizle': S.ui.secAs = null; S.ui.secYedek = null; S.ui.degisimModu = false; return ciz();
    case 'kutu-sirala': S.ui.kutuSirala = ME.kutuSiralamaDegistir(S.ui.kutuSirala, id); return ciz();
    case 'kutu-donem': S.ui.kutuDonem = id; return ciz();
    case 'saha-hafta': S.ui.sahaHafta = id === 'sonraki' ? null : Number(id); return ciz();
    case 'degisim-modu':
      // Düğme sayfanın altında: seçim sahada yapılır, oraya kaydır
      S.ui.degisimModu = true;
      ciz();
      requestAnimationFrame(() => document.querySelector('.saha-kart')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return;
    // Bilgisayarda oyuncu sağdan açılan panelde, telefonda kendi sayfasında
    case 'oyuncu-panel':
      if (!genis()) { location.hash = `#/oyuncu/${id}`; return; }
      S.ui.panel = id;
      return ciz();
    case 'panel-kapat': S.ui.panel = null; return ciz();
    case 'fa-sirala': S.ui.faSirala = id; return ciz();
    case 'menajer-gordum':
      try { localStorage.setItem(menajerGoruldAnahtari(), String(simdi())); } catch { /* gizli pencere */ }
      return ciz();
    // Kupa maçı görseli herkese açık (kullanıcı 2026-12-07); diğer görseller yönetici
    case 'paylas': if (!yonetici() && el.dataset.tur !== 'kupamac') return;
      return siralamayiPaylas(el, el.dataset.tur, el.dataset.tur === 'kupamac' ? id : Number(id), el.dataset.islem ?? '');
    case 'talep-git': S.ui.faAlSonraki = id; location.hash = '#/bostakiler'; return;
    case 'talep-onayla': {
      const birak = deger('fa-birak');
      if (!birak) return bildir('Kazanırsan bırakacağın oyuncuyu seç.', true);
      const tid = benimTakimim();
      const al = oyuncu(S.ui.faAl);
      const sorun = dizilisSorunu(C.yerineKoy(S.kadrolar[tid], birak, al.id), S.kadrolar[tid]);
      if (sorun) return bildir(`Bu değişiklik olmaz: ${sorun}.`, true);
      await D.talepEt(al.id, tid, birak);
      S.ui.faAl = null;
      ciz();
      return bildir(`${al.ad} için talebin alındı. ${topluTalepAcik() ? `${gunSaat(transferAcilis())}'da` : 'Süre bitince'} kura çekilecek.`);
    }
    case 'talep-geri': {
      if (!confirm(`${oyuncu(id).ad} için talebini geri çekiyor musun?`)) return;
      await D.talepGeriCek(id, benimTakimim());
      return bildir('Talebin geri çekildi');
    }
    case 'talep-kura': {
      const sonuc = await D.talepKurasi(id, etkinHafta(), dizilisSorunu);
      return bildir(sonuc ? `Kura çekildi: ${oyuncu(id).ad} → ${takimAdi(sonuc.kazanan)}` : `Uygun talep yoktu, ${oyuncu(id).ad} boştakilere düştü`);
    }
    case 'fa-vazgec': S.ui.faAl = null; return ciz();
    case 'fazla-birak': {
      const tid = benimTakimim();
      const pid = deger('fazla-birak');
      if (!pid) return bildir('Bırakacağın oyuncuyu seç.', true);
      const son = fazlaSonu(tid);
      if (son && son.ms <= simdi()) return bildir('Süre doldu; oyuncu otomatik bırakılacak.', true);
      const h = etkinHafta();
      if (!confirm(`${oyuncu(pid).ad} bırakılacak (${hf(h)}. haftadan itibaren). Onaylıyor musun?`)) return;
      await D.fazlaBirak(tid, pid, h, { kontrol: (y, o) => { const x = dizilisSorunu(y, o); return x && `Bu oyuncu bırakılamaz: ${x}.`; } });
      return bildir(`${oyuncu(pid).ad} bırakıldı`);
    }
    case 'fa-onayla': {
      if (!transferAcik()) return bildir(transferKapaliMetni(), true);
      const birak = deger('fa-birak');
      if (birak === '__ekle') {
        const tid = benimTakimim();
        const al = oyuncu(S.ui.faAl);
        if (talepDurumu(al.id)) return bildir(`${al.ad} talep süresinde; doğrudan alınamaz.`, true);
        const h = etkinHafta();
        if (!confirm(`${al.ad} kadrona eklenecek (${hf(h)}. haftadan itibaren, hak kullanılmaz). Onaylıyor musun?`)) return;
        await D.eksikTamamla(tid, al, h, (y, o) => { const x = dizilisSorunu(y, o); return x && `Bu ekleme olmaz: ${x}.`; });
        S.ui.faAl = null;
        return bildir(`${al.ad} takımına katıldı`);
      }
      if (!birak) return bildir('Bırakacağın oyuncuyu seç.', true);
      const tid = benimTakimim();
      const al = oyuncu(S.ui.faAl);
      if (talepDurumu(al.id)) return bildir(`${al.ad} talep süresinde; doğrudan alınamaz.`, true);
      const yeni = C.yerineKoy(S.kadrolar[tid], birak, al.id);
      const turkHata = dizilisSorunu(yeni, S.kadrolar[tid]);
      if (turkHata) return bildir(`Bu değişiklik olmaz: ${turkHata}.`, true);
      const h = etkinHafta();
      const zorunlu = zorunluBekleyen(tid).includes(birak);
      if (!confirm(`${al.ad} alınacak, ${oyuncu(birak).ad} bırakılacak (${hf(h)}. haftadan itibaren). ${zorunlu ? 'Lisansı düşen oyuncunun yerine alındığı için hakkından düşmez.' : `${HakAdi()}ndan 1 kullanılacak.`} Onaylıyor musun?`)) return;
      await D.serbestAl(tid, birak, al, h, zorunlu);
      S.ui.faAl = null;
      return bildir(`${al.ad} takımına katıldı`);
    }
    case 'tk-ver':
    case 'tk-al': {
      const liste = is === 'tk-ver' ? S.ui.verilen : S.ui.alinan;
      const i = liste.indexOf(id);
      if (i >= 0) liste.splice(i, 1); else if (liste.length < 3) liste.push(id);
      return ciz();
    }
    case 'teklif-gonder': {
      if (!transferAcik()) return bildir(transferKapaliMetni(), true);
      if (zorunluBekleyen(benimTakimim()).length) return bildir('Önce lisansı düşen oyuncunun yerine boştakilerden oyuncu almalısın.', true);
      const tid = benimTakimim();
      const y = C.takasKadrolari(S.kadrolar[tid], S.kadrolar[S.ui.takasTakim], S.ui.verilen, S.ui.alinan);
      const sorun = takasSorunu(tid, S.ui.takasTakim, y.veren, y.alan);
      if (sorun) return bildir(sorun, true);
      await D.teklifGonder({ veren: tid, alan: S.ui.takasTakim, verilen: [...S.ui.verilen], alinan: [...S.ui.alinan], not: deger('takas-not') });
      // Karşı teklif (kullanıcı 2026-12-07): gelen teklif reddedilir
      const eski = S.ui.karsiTeklif && S.teklifler[S.ui.karsiTeklif];
      if (eski?.durum === 'bekliyor' && eski.alan === tid) await D.teklifReddet(eski.id);
      S.ui.karsiTeklif = null;
      S.ui.verilen = [];
      S.ui.alinan = [];
      return bildir(eski ? 'Karşı teklif gönderildi' : 'Teklif gönderildi');
    }
    case 'teklif-kabul': {
      if (!transferAcik()) return bildir(transferKapaliMetni(), true);
      if (zorunluBekleyen(benimTakimim()).length) return bildir('Önce lisansı düşen oyuncunun yerine boştakilerden oyuncu almalısın.', true);
      if (!confirm('Takası kabul ediyor musun? Yönetici onaylayınca oyuncular yer değiştirecek.')) return;
      await D.teklifKabul(id);
      return bildir('Kabul ettin, takas yönetici onayına gitti');
    }
    case 'takas-onayla': {
      const t = S.teklifler[id];
      const h = etkinHafta();
      if (!confirm(`${takimAdi(t.veren)} ⇄ ${takimAdi(t.alan)} takasını onaylıyor musun? ${hf(h)}. haftadan itibaren geçerli olacak.`)) return;
      await D.takasOnayla(id, h, (v, a, vEski, aEski) => takasSorunu(t.veren, t.alan, v, a, vEski, aEski), { uid: S.uid, takim: S.ben });
      return bildir('Takas onaylandı, oyuncular yer değiştirdi');
    }
    case 'takas-reddet': {
      if (!confirm('Takası reddediyor musun? Oyuncular yer değiştirmeyecek.')) return;
      await D.takasReddet(id, { uid: S.uid, takim: S.ben });
      return bildir('Takas reddedildi');
    }
    case 'istek': {
      const liste = S.istek.includes(id) ? S.istek.filter(p => p !== id) : [...S.istek, id];
      if (liste.length > 150) return bildir('İstek listesine en fazla 150 oyuncu eklenebilir.', true);
      return istekKaydet(liste);
    }
    case 'istek-tasi': {
      const liste = [...S.istek];
      const i = liste.indexOf(id);
      const j = i + Number(el.dataset.yon);
      if (i < 0 || j < 0 || j >= liste.length) return;
      [liste[i], liste[j]] = [liste[j], liste[i]];
      return istekKaydet(liste);
    }
    case 'istek-temizle': {
      const sahip = sahipler();
      return istekKaydet(S.istek.filter(p => !sahip.has(p)));
    }
    case 'bekleme-baslat': {
      if (!confirm(`${oyuncu(id).ad} için ${beklemeSaati()} saatlik talep süresi başlasın mı? Bu sürede kimse doğrudan alamaz, talep edenler arasında kura çekilir.`)) return;
      await D.beklemeleriBaslat({ [id]: new Date(simdi()) });
      return bildir(`${oyuncu(id).ad} talep süresinde`);
    }
    case 'bekleme-kaldir': {
      if (!confirm(`${oyuncu(id).ad} için bekleme kaldırılsın mı? Varsa talepler de silinir ve oyuncu hemen alınabilir olur.`)) return;
      await D.beklemeyiKaldir(id);
      return bildir('Bekleme kaldırıldı');
    }
    case 'y-degistir': {
      const tid = rota()[1];
      const birak = S.ui.yBirak;
      const al = oyuncu(id);
      const yeni = C.yerineKoy(S.kadrolar[tid], birak, al.id);
      const sorun = dizilisSorunu(yeni);
      const h = asama() === 'sezon' ? etkinHafta() : null;
      if (!confirm(`${takimAdi(tid)}: ${oyuncu(birak).ad} çıkacak, ${al.ad} girecek${h ? ` (${hf(h)}. haftadan itibaren)` : ''}.${sorun ? `\n\nDikkat, kadro kural dışı olacak: ${sorun}.` : ''} Onaylıyor musun?`)) return;
      await D.yoneticiOyuncuDegistir(tid, birak, al, h);
      S.ui.yBirak = '';
      S.ui.yAra = '';
      S.ui.yDizilis = null;
      return bildir(`${al.ad} ${takimAdi(tid)} kadrosuna girdi`);
    }
    case 'y-dizilis': {
      const s = S.ui.yDizilis;
      if (s.has(id)) s.delete(id); else if (s.size < S.ayar.asSayisi) s.add(id);
      return ciz();
    }
    case 'y-dizilis-kaydet': {
      const tid = rota()[1];
      const k = S.kadrolar[tid];
      const tum = [...k.as, ...k.yedek];
      const as = tum.filter(p => S.ui.yDizilis.has(p));
      const yedek = tum.filter(p => !S.ui.yDizilis.has(p));
      const sorun = dizilisSorunu({ as, yedek });
      const h = asama() === 'sezon' ? etkinHafta() : null;
      if (!confirm(`${takimAdi(tid)} dizilişi kaydedilsin mi${h ? ` (${hf(h)}. haftadan itibaren)` : ''}?${sorun ? `\n\nDikkat, kural dışı: ${sorun}.` : ''}`)) return;
      await D.yoneticiDizilis(tid, as, yedek, h);
      S.ui.yDizilis = null;
      return bildir('Diziliş kaydedildi');
    }
    case 'y-haklar': {
      const tid = rota()[1];
      const fa = Number(deger('y-fa'));
      const degisiklik = Number(deger('y-dg'));
      if (![fa, degisiklik].every(n => Number.isInteger(n) && n >= 0)) return bildir('Geçerli bir sayı gir.', true);
      await D.yoneticiHaklar(tid, { fa, degisiklik });
      return bildir('Haklar güncellendi');
    }
    case 'teklif-red': await D.teklifReddet(id); return bildir('Teklif reddedildi');
    // Karşı teklif: gelen teklifin tersiyle form dolar, menajer oyuncuları değiştirip gönderir
    case 'karsi-teklif': {
      const t = S.teklifler[id];
      Object.assign(S.ui, { karsiTeklif: id, takasTakim: t.veren, verilen: [...t.alinan], alinan: [...t.verilen] });
      ciz();
      document.getElementById('takas-formu')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    case 'karsi-vazgec': Object.assign(S.ui, { karsiTeklif: null, verilen: [], alinan: [] }); return ciz();
    case 'teklif-iptal': await D.teklifIptal(id); return bildir('Teklif geri çekildi');
    // Yönetici
    case 'havuz-yukle': {
      const havuz = C.havuzSirala([...S.rehber.values()], o => mevki(o.id));
      if (!confirm(`${havuz.length} oyuncu draft havuzuna yüklensin mi?`)) return;
      el.disabled = true;
      await havuzuGuncelle();
      return bildir('Oyuncu havuzu yüklendi');
    }
    case 'saat-ekle': {
      const kalan = S.durum.asama === 'duraklatildi' ? (S.durum.kalanSure ?? 0) : Math.max(0, (kalanMs() ?? 0) / 1000);
      await D.saatEkle(S.durum, kalan, 30);
      return bildir('Süreye 30 saniye eklendi');
    }
    case 'saat-bastan':
      await D.devamEt(S.ayar.secimSuresi);
      return bildir('Saat baştan başladı');
    case 'duzelt':
      S.ui.duzeltNo = Number(id);
      S.ui.duzeltAra = '';
      ciz();
      window.scrollTo(0, 0);
      return;
    case 'duzelt-vazgec': S.ui.duzeltNo = null; return ciz();
    case 'duzelt-onay': {
      const s = S.secimler[S.ui.duzeltNo];
      const o = S.havuzMap.get(id);
      if (!confirm(`${S.ui.duzeltNo + 1}. seçim: ${s.ad} yerine ${o.ad} (${takimAdi(s.takim)}). Onaylıyor musun?`)) return;
      await D.secimDuzelt({ n: S.ui.duzeltNo, oyuncu: o, dizilis: draftDizilisi });
      S.ui.duzeltNo = null;
      return bildir(`Seçim değiştirildi: ${o.ad}`);
    }
    case 'yonetici-takim': {
      const liste = S.ayar.yoneticiTakimlar ?? [];
      const ver = !liste.includes(id);
      if (!confirm(`${takimAdi(id)} menajerine yönetici yetkisi ${ver ? 'verilsin' : 'alınsın'} mı?`)) return;
      await D.yoneticiTakimlariniKaydet(ver ? [...liste, id] : liste.filter(t => t !== id));
      return bildir(ver ? 'Yönetici yetkisi verildi' : 'Yönetici yetkisi alındı');
    }
    case 'bildirim-gordum':
      try { localStorage.setItem(GORULDU_ANAHTARI, S.bslHareketleri[0]?.zaman ?? new Date().toISOString()); } catch { /* tarayıcı izin vermiyorsa */ }
      return ciz();
    case 'mevki-goster':
      await D.ayarlariKaydet({ mevkilerHazir: !mevkilerHazir() });
      return bildir(mevkilerHazir() ? 'Mevkiler gizlendi' : 'Mevkiler herkese gösteriliyor');
    case 'mevki':
      await D.mevkiKaydet(id, el.dataset.mevki, S.havuzMap.has(id));
      if (S.havuzMap.has(id)) S.havuzMap.get(id).mevki = el.dataset.mevki;
      return;
    case 'takim-kaydet':
      await D.takimiKaydet(id, { ad: deger(`ta-${id}`) || S.takimlar[id].ad, menajer: deger(`tm-${id}`) });
      return bildir('Kaydedildi');
    case 'kod-yenile': {
      if (S.kodlar[id] && !confirm(`${takimAdi(id)} için yeni davet linki oluşturulsun mu? Eski link artık çalışmaz.`)) return;
      S.kodlar[id] = await D.koduYenile(id, S.kodlar[id]);
      ciz();
      return bildir('Yeni davet linki oluşturuldu');
    }
    case 'ayar-kaydet': {
      const secimSuresi = Number(deger('ay-sure'));
      const baslangicHaftasi = Number(deger('ay-hafta'));
      if (secimSuresi < 5) return bildir('Süre en az 5 saniye olmalı.', true);
      const hazirlik = LIG.draft ? Number(deger('ay-hazirlik')) : hazirlikSuresi();
      if (!(hazirlik >= 0 && hazirlik <= 900)) return bildir('Hazırlık 0 ile 900 saniye arasında olmalı.', true);
      const yedek = LIG.draft && asama() === 'kurulum' ? Number(deger('ay-yedek')) : S.ayar.yedekSayisi;
      if (!(yedek >= 1 && yedek <= 5)) return bildir('Yedek sayısı 1 ile 5 arasında olmalı.', true);
      if (yedek !== S.ayar.yedekSayisi && S.havuz.length < takimlar().length * (S.ayar.asSayisi + yedek)) return bildir('Havuzdaki oyuncu bu kadro boyuna yetmiyor.', true);
      if (yedek !== S.ayar.yedekSayisi) await D.yedekSayisiniKaydet(yedek);
      // As dizilişi (kullanıcı 2026-12-04: draft sürerken 3 Ön + 2 Arka → 2 Ön + 3 Arka)
      const dz = LIG.draft && LIG.mevki && !['kadro', 'sezon'].includes(asama()) ? deger('ay-dizilis') : '';
      if (dz) {
        const [on, arka] = dz.split('-').map(Number);
        if (on !== (S.ayar.asOn ?? 3)) {
          if (!confirm(`As dizilişi ${on} Ön + ${arka} Arka olacak. Herkesin kadrosu yeni kurala göre yeniden yerleşir. Devam edilsin mi?`)) return;
          const k = { ...kural(), asOn: on, asArka: arka };
          await D.mevkiDuzeniniKaydet(on, arka, ids => C.dizilisOner(ids.map(havuzBilgi), k));
        }
      }
      await D.ayarlariKaydet({ secimSuresi, hazirlikSuresi: hazirlik, ...(asama() === 'sezon' ? {} : { baslangicHaftasi }) });
      if (asama() !== 'sezon' && S.durum.aktifHafta !== baslangicHaftasi) await D.aktifHaftayiKaydet(baslangicHaftasi);
      return bildir('Ayarlar kaydedildi');
    }
    case 'takim-ekle': {
      await D.takimEkle();
      await davetleriYenile();
      return bildir('Takım eklendi, davet linki hazır');
    }
    case 'takim-cikar': {
      const son = takimlar().at(-1);
      if (!confirm(`${son.ad} ligden çıkarılsın mı? Davet linki de iptal olur.`)) return;
      await D.sonTakimiCikar(S.kodlar?.[son.id]);
      await davetleriYenile();
      return bildir(`${son.ad} çıkarıldı`);
    }
    case 'kura':
      if (S.havuz.length < takimlar().length * kadroBoyu()) return bildir(`Havuzdaki oyuncu sayısı ${takimlar().length} takımın draftına yetmiyor.`, true);
      if (!confirm(asama() === 'kura' ? 'Kura yeniden çekilsin mi? Herkes yeni sırayı görecek.' : 'Kura çekilsin mi? Sıra herkese canlı gösterilecek.')) return;
      await D.kuraCek(takimlar().map(t => t.id));
      location.hash = '#/draft';
      return;
    case 'draft-baslat':
      const hz = hazirlikSuresi();
      if (!confirm(hz ? `Draft başlasın mı? Önce ${sureMetni(hz)} hazırlık (istek listeleri), sonra ilk seçimin saati işler.` : 'Draft başlasın mı? İlk seçimin saati hemen işlemeye başlar.')) return;
      el.disabled = true;
      await havuzuGuncelle(); // son mevki düzeltmeleri ve otomatik seçim sıraları havuza işlensin
      await D.draftiBaslat(S.ayar.secimSuresi, hz ? simdi() + hz * 1000 : 0);
      location.hash = '#/draft';
      return;
    case 'hazirlik-bitir':
      if (!confirm('Hazırlık bitsin, ilk seçimin saati şimdi başlasın mı?')) return;
      await D.draftiBaslat(S.ayar.secimSuresi);
      return;
    case 'duraklat': await D.duraklat((kalanMs() ?? 0) / 1000); return;
    case 'devam': await D.devamEt(S.durum.kalanSure ?? S.ayar.secimSuresi); return;
    case 'geri-al': {
      const n = S.durum.secimNo - 1;
      const s = S.secimler[n];
      if (!confirm(`Son seçim (${n + 1}. seçim${s ? `: ${s.ad} – ${takimAdi(s.takim)}` : ''}) geri alınsın mı? Sıra o takıma döner.`)) return;
      await D.sonSecimiGeriAl();
      return bildir('Son seçim geri alındı');
    }
    case 'ekran':
      if (!confirm(id === 'lig' ? 'Herkesin ekranı lig ekranına (puan durumu, takımlar, boştakiler…) geçsin mi?' : 'Herkesin ekranı draft ekranına dönsün mü?')) return;
      await D.ekranDegistir(id);
      return;
    case 'draft-bitir':
      if (!confirm('Draft bitsin mi? Kupa eşleşmeleri herkese ve yayın ekranına açıklanır.')) return;
      await D.kupayiAcikla();
      return bildir('Kupa eşleşmeleri açıklandı');
    case 'sezon-baslat':
      if (!confirm(`Sezon başlasın mı? Dizilişler kilitlenir; puanlama ${S.ayar.baslangicHaftasi}. haftadan başlar.`)) return;
      await D.sezonuBaslat(S.kadrolar, S.ayar.baslangicHaftasi);
      location.hash = '#/puan';
      return;
    case 'sifirla':
      if (!confirm('Bütün seçimler, kadrolar, takaslar ve hareketler silinecek. Emin misin?')) return;
      if (prompt('Onaylamak için SIFIRLA yaz') !== 'SIFIRLA') return;
      await D.draftiSifirla(takimlar().map(t => t.id), S.ayar.secimSuresi);
      return bildir('Draft sıfırlandı');
    default:
  }
}

// ---------- Veri ----------
// Yönetici: sitedeki oyuncu listesini ve mevkileri draft havuzu olarak Firestore'a yazar
async function havuzuGuncelle() {
  const havuz = C.havuzSirala([...S.rehber.values()], o => mevki(o.id));
  await D.mevkileriYaz(Object.fromEntries([...S.rehber.values()].map(o => [o.id, mevki(o.id)])));
  await D.havuzuYukle(havuz);
  await havuzuYukleIstemci(true);
}

async function havuzuYukleIstemci(zorla = false) {
  if (S.havuzYukleniyor && !zorla) return;
  S.havuzYukleniyor = true;
  try {
    const liste = (await D.havuzuGetir()).sort((a, b) => a.sira - b.sira);
    S.havuz = liste;
    S.havuzMap = new Map(liste.map(o => [o.id, o]));
    S.havuzYuklendi = true;
    ciz();
  } finally {
    S.havuzYukleniyor = false;
  }
}

async function istekKaydet(liste) {
  const onceki = S.istek;
  S.istek = liste;
  ciz();
  try {
    await D.istekListesiKaydet(benimTakimim(), liste);
  } catch (e) {
    S.istek = onceki;
    throw e;
  }
}

let istekDinleyici = null;
function istekListesiniDinle() {
  const tid = benimTakimim();
  if (istekDinleyici || !tid) return;
  istekDinleyici = D.istekListesiDinle(tid, l => { S.istek = l; ciz(); }, e => console.warn('İstek listesi okunamadı', e));
}

// Yönetici ekranı: talep süresi biten oyuncular için talip olanlar arasında kura çeker (iki yönetici ekranı aynı anda
// denerse işlem sayesinde sadece biri çeker)
const kuraDenenen = new Map();
// Config'teki talep istisnası (talepIstisnalari): süresi kısaltılan talep, kurada istisnadaki haftadan geçerli olur
const talepIstisnasi = (pid, b) => {
  const ist = LIG.talepIstisnalari?.[pid];
  return ist && b?.zaman?.toMillis?.() === Date.parse(ist.bitis) - D.BEKLEME_MS ? ist : null;
};
// Süresi istisnaya göre henüz değiştirilmemiş talep (değiştirilene kadar kurası çekilmez)
const istisnaBekliyor = (pid, b) => [LIG.talepIstisnalari?.[pid]?.baslangic ?? []].flat().map(Date.parse).includes(b?.zaman?.toMillis?.());
// Aynı anda süresi biten kuralar: en çok talibi olan önce (eşitlikte süresi önce biten, o da eşitse kurayla), sırayla ve birbirini bekleyerek
// çekilir. Bir takım kurayı kazanınca bıraktığı oyuncu kadrosundan çıktığı için, aynı oyuncuyu bırakarak başka oyuncuya
// yaptığı talep sonraki kurada geçersiz sayılır (o kuradan çıkar); kazanamazsa diğer kurada aynen devam eder
// (talepKurasi işlem içinde kadronun o anki halini okur). Talepler silinmez, yalnızca kura sırası belirlenir.
let kuraSuruyor = false;
async function talepKuralariniCek() {
  if (!yonetici() || asama() !== 'sezon' || !S.beklemeYuklendi || kuraSuruyor) return;
  const bitis = b => b?.zaman?.toMillis?.() ?? 0;
  const hazir = Object.entries(S.bekleme).filter(([pid, b]) => Object.keys(b.talepler ?? {}).length && D.beklemeKalan(b) <= 0
    && !istisnaBekliyor(pid, b) && !LIG.haricOyuncular?.includes(pid) && Date.now() - (kuraDenenen.get(pid) ?? 0) >= 60000)
    .map(x => [...x, Math.random()])
    .sort(([, a, ra], [, c, rc]) => Object.keys(c.talepler).length - Object.keys(a.talepler).length || bitis(a) - bitis(c) || ra - rc);
  if (!hazir.length) return;
  kuraSuruyor = true;
  try {
    for (const [pid, b] of hazir) {
      kuraDenenen.set(pid, Date.now());
      try {
        const sonuc = await D.talepKurasi(pid, talepIstisnasi(pid, b)?.hafta ?? etkinHafta(), dizilisSorunu);
        bildir(sonuc ? `Talep kurası: ${oyuncu(pid).ad} → ${takimAdi(sonuc.kazanan)} (${sonuc.talipler.length} talip)` : `${oyuncu(pid).ad}: uygun talep yoktu, boştakilere düştü`);
      } catch (e) {
        if (!(e instanceof D.Hata)) console.warn('Talep kurası çekilemedi', e);
      }
    }
  } finally {
    kuraSuruyor = false;
  }
}
setInterval(() => { talepKuralariniCek(); beklemeleriEsitle(); }, 30000); // giriş/kadrolar sonradan gelirse

// Yönetici ekranı: lige yeni katılan oyuncular için beklemeyi Firestore'a yazar (kurallar buna bakar)
function beklemeleriEsitle() {
  if (!yonetici() || asama() !== 'sezon' || !S.beklemeYuklendi) return;
  const sahip = sahipler();
  const otomatik = new Set(otomatikYerineAdaylari().map(e => e.giren));
  const eksik = {};
  for (const h of S.bslHareketleri) {
    if (otomatik.has(h.id)) continue;
    const z = new Date(h.zaman);
    if (h.tur !== 'yeni' || S.rehber.get(h.id)?.haric || sahip.has(h.id) || S.beklemeYazilan.has(h.id) || z.getTime() + D.BEKLEME_MS <= simdi()) continue;
    if ((S.bekleme[h.id]?.zaman?.toMillis?.() ?? 0) >= z.getTime()) continue;
    eksik[h.id] = z;
    S.beklemeYazilan.add(h.id);
  }
  // Açılış talepleri (config: acilisTalepleri): kadrolar yüklendikten sonra bir kez; boşta ve beklemesi olmayanlar için
  let acilis = false;
  if (LIG.acilisTalepleri?.length && S.ayar && !S.ayar.acilisTalepleriBasladi && Object.keys(S.kadrolar).length && !S.beklemeYazilan.has('acilis')) {
    S.beklemeYazilan.add('acilis');
    acilis = true;
    for (const pid of LIG.acilisTalepleri) {
      if (!sahip.has(pid) && !S.bekleme[pid] && S.rehber.get(pid)?.aktif !== false) eksik[pid] = new Date(simdi());
    }
  }
  // Tek seferlik yönetici adımları (geriAl, birak, ekle, dizilis): 'son' verilmişse o zamandan sonra hiç çalışmaz
  // (uygulandıktan sonra durum yeniden uyarsa adım tekrar çalışmasın diye)
  const gecerli = x => !x.son || simdi() < Date.parse(x.son);
  // Geri alma (config: geriAl): takımın aldığı oyuncu (birak) çıkar, bıraktığı oyuncu (al) geri gelir; bir kez, durum hâlâ uyuyorsa
  const geriAlinan = new Set();
  for (const ga of LIG.geriAl ?? []) {
    const k = S.kadrolar[ga.takim];
    if (!gecerli(ga) || !k || ![...k.as, ...k.yedek].includes(ga.birak) || sahip.has(ga.al)) continue;
    geriAlinan.add(ga.al);
    if (S.beklemeYazilan.has(`geriAl-${ga.birak}`)) continue;
    S.beklemeYazilan.add(`geriAl-${ga.birak}`);
    D.yoneticiOyuncuDegistir(ga.takim, ga.birak, oyuncu(ga.al), etkinHafta())
      .then(() => (S.bekleme[ga.al] ? D.beklemeyiKaldir(ga.al) : null))
      .then(() => bildir(`Geri alındı: ${oyuncu(ga.al).ad} ${takimAdi(ga.takim)} takımına döndü, ${oyuncu(ga.birak).ad} boşa çıktı`))
      .catch(hataGoster);
  }
  // Kadrodan çıkarma (config: birak [{ takim, oyuncu }]): yerine kimse girmez, takım boştakilerden bırakmadan ekler; bir kez
  for (const b of LIG.birak ?? []) {
    const k = S.kadrolar[b.takim];
    if (!gecerli(b) || !k || ![...k.as, ...k.yedek].includes(b.oyuncu) || S.beklemeYazilan.has(`birak-${b.oyuncu}`)) continue;
    S.beklemeYazilan.add(`birak-${b.oyuncu}`);
    D.yoneticiBirak(b.takim, b.oyuncu, etkinHafta())
      .then(y => y && bildir(`${oyuncu(b.oyuncu).ad} ${takimAdi(b.takim)} kadrosundan çıkarıldı`)).catch(hataGoster);
  }
  // Kadroya ekleme (config: ekle [{ takim, oyuncu }]): kimse bırakılmadan, kadro eksikse; bir kez
  for (const e of LIG.ekle ?? []) {
    const k = S.kadrolar[e.takim];
    if (!gecerli(e) || !k || sahip.has(e.oyuncu) || kadroSayisi(k) >= kadroBoyu() || S.beklemeYazilan.has(`ekle-${e.oyuncu}`)) continue;
    S.beklemeYazilan.add(`ekle-${e.oyuncu}`);
    D.yoneticiEkle(e.takim, e.oyuncu, etkinHafta(), kadroBoyu())
      .then(y => y && bildir(`${oyuncu(e.oyuncu).ad} ${takimAdi(e.takim)} kadrosuna eklendi`)).catch(hataGoster);
  }
  // Hatalı yönetici değişikliğini geri alma (config: degisimGeriAl [{ takim, cikan, geri, hafta, alinan, son }]); bir kez
  for (const dg of LIG.degisimGeriAl ?? []) {
    const k = S.kadrolar[dg.takim], anahtar = `dga-${dg.takim}-${dg.geri}`;
    if (!gecerli(dg) || !k || S.beklemeYazilan.has(anahtar) || ![...k.as, ...k.yedek].includes(dg.cikan) || sahip.has(dg.geri)) continue;
    S.beklemeYazilan.add(anahtar);
    D.degisimGeriAl(dg)
      .then(y => y && bildir(`Düzeltildi: ${oyuncu(dg.geri).ad} ${takimAdi(dg.takim)} takımına döndü, ${oyuncu(dg.cikan).ad} boşa çıktı`))
      .catch(hataGoster);
  }
  // As–Yedek yer değiştirme (config: dizilis [{ takim, asa, yedege, son }]): hak kullanılmaz; oyuncular hâlâ eski yerindeyse, bir kez
  for (const dz of LIG.dizilis ?? []) {
    const k = S.kadrolar[dz.takim], anahtar = `diz-${dz.takim}-${[...dz.asa, ...dz.yedege].join('-')}`;
    if (!gecerli(dz) || !k || S.beklemeYazilan.has(anahtar)) continue;
    if (!dz.asa.every(p => k.yedek.includes(p)) || !dz.yedege.every(p => k.as.includes(p))) continue;
    S.beklemeYazilan.add(anahtar);
    D.yoneticiYerDegistir(dz.takim, dz.asa, dz.yedege, etkinHafta())
      .then(y => y && bildir(`${takimAdi(dz.takim)}: ${dz.asa.map(p => oyuncu(p).ad).join(', ')} As'a, ${dz.yedege.map(p => oyuncu(p).ad).join(', ')} Yedeğe geçti`))
      .catch(hataGoster);
  }
  for (const kd of LIG.kuraDuzelt ?? []) {
    if (!gecerli(kd) || S.beklemeYazilan.has(`kura-${kd.oyuncu}`)) continue;
    S.beklemeYazilan.add(`kura-${kd.oyuncu}`);
    D.kuraDuzelt(kd, etkinHafta())
      .then(y => y && bildir(`Kura düzeltildi: ${oyuncu(kd.oyuncu).ad} ${takimAdi(kd.yeni)} takımına geçti, ${oyuncu(kd.geri).ad} ${takimAdi(kd.eski)} takımına döndü`))
      .catch(hataGoster);
  }
  for (const kd of LIG.kayitDuzelt ?? []) {
    if (S.beklemeYazilan.has(`kd-${kd.yeni.id}`)) continue;
    S.beklemeYazilan.add(`kd-${kd.yeni.id}`);
    D.kayitDuzelt(kd).then(y => console.log('kayitDuzelt', kd.yeni.id, y)).catch(e => console.warn(e));
  }
  for (const id of LIG.hareketSil ?? []) {
    if (S.beklemeYazilan.has(`hs-${id}`)) continue;
    S.beklemeYazilan.add(`hs-${id}`);
    D.hareketSil(id).then(y => console.log('hareketSil', id, y)).catch(e => console.warn(e));
  }
  for (const kd of LIG.kadroDuzelt ?? []) {
    if (S.beklemeYazilan.has(`kad-${kd.takim}-${kd.hafta}`)) continue;
    S.beklemeYazilan.add(`kad-${kd.takim}-${kd.hafta}`);
    D.kadroDuzelt(kd).then(y => console.log('kadroDuzelt', kd.takim, y)).catch(e => console.warn(e));
  }
  // Toplu talep: boştaki her oyuncunun talep süresi transfer açılışında biter (talepler korunur; süre yalnızca uzatılır).
  // Lisansı yeni çıkan oyuncu kendi 24 saatini doldurur (TBL'deki gibi), sonra boştaysa o da toplu talebe girer
  if (topluTalepAcik() && S.ayar && Object.keys(S.kadrolar).length) {
    const bitis = new Date(transferAcilis()).getTime();
    for (const o of S.rehber.values()) {
      if (!o.aktif || o.haric || sahip.has(o.id) || otomatik.has(o.id) || geriAlinan.has(o.id) || yeniLisansli(o.id)
        || LIG.haricOyuncular?.includes(o.id) || S.beklemeYazilan.has(`toplu-${o.id}`)) continue;
      const b = S.bekleme[o.id];
      if ((b?.zaman?.toMillis?.() ?? 0) + D.BEKLEME_MS >= bitis) continue;
      S.beklemeYazilan.add(`toplu-${o.id}`);
      eksik[o.id] = new Date(bitis - D.BEKLEME_MS);
    }
  }
  // Lig ayarı değişikliği (config: ayarGuncelle, ör. sınırsız transfer, talep süresi): farklı olan alanlar bir kez yazılır
  const ayarFarki = Object.entries(LIG.ayarGuncelle ?? {}).filter(([a, v]) => S.ayar?.[a] !== v);
  if (ayarFarki.length && !S.beklemeYazilan.has('ayar')) {
    S.beklemeYazilan.add('ayar');
    D.ayarlariKaydet(Object.fromEntries(ayarFarki)).then(() => bildir('Lig ayarları güncellendi')).catch(hataGoster);
  }
  // Ligden çıkarılan oyuncunun beklemesi ve talepleri silinir (kura çekilmez)
  for (const pid of LIG.haricOyuncular ?? []) {
    if (!S.bekleme[pid] || S.beklemeYazilan.has(`haric-${pid}`)) continue;
    S.beklemeYazilan.add(`haric-${pid}`);
    D.beklemeyiKaldir(pid).then(() => bildir(`${oyuncu(pid)?.ad ?? pid} ligden çıkarıldı; talep süresi ve talepleri silindi`)).catch(hataGoster);
  }
  // Silinen talepleri geri yükleme (config: talepGeriYukle { oyuncu: { takım: bırakacağı oyuncu } }): talep süresi sürerken
  // listede olup kayıtta olmayan talepler bir kez eklenir (2026-11-09: eski önbellek yüzünden silinen Can Uğur talepleri)
  for (const [pid, liste] of Object.entries(LIG.talepGeriYukle ?? {})) {
    const b = S.bekleme[pid];
    if (!b || D.beklemeKalan(b) <= 0 || S.beklemeYazilan.has(`geri-${pid}`)) continue;
    const eksikTalep = Object.entries(liste).filter(([t]) => !(t in (b.talepler ?? {})));
    if (!eksikTalep.length) continue;
    S.beklemeYazilan.add(`geri-${pid}`);
    Promise.all(eksikTalep.map(([t, birak]) => D.talepEt(pid, t, birak)))
      .then(() => bildir(`${oyuncu(pid)?.ad ?? pid}: ${eksikTalep.length} talep geri yüklendi`)).catch(hataGoster);
  }
  // Talep istisnası: o tarihte başlamış talep süresi istisnadaki bitişe çekilir (bir kez)
  for (const [pid, ist] of Object.entries(LIG.talepIstisnalari ?? {})) {
    if (!istisnaBekliyor(pid, S.bekleme[pid]) || S.beklemeYazilan.has(`istisna-${pid}`)) continue;
    S.beklemeYazilan.add(`istisna-${pid}`);
    D.beklemeZamaniniDegistir(pid, new Date(Date.parse(ist.bitis) - D.BEKLEME_MS))
      .then(() => bildir(`${oyuncu(pid)?.ad ?? pid}: talep süresi ${new Date(ist.bitis).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}'te bitecek şekilde değiştirildi`))
      .catch(hataGoster);
  }
  if (Object.keys(eksik).length || acilis) {
    D.beklemeleriBaslat(eksik)
      .then(() => acilis && D.ayarlariKaydet({ acilisTalepleriBasladi: true }))
      .then(() => acilis && bildir(`Talep süresi başladı: ${LIG.acilisTalepleri.map(pid => oyuncu(pid)?.ad ?? pid).join(', ')}`))
      .catch(hataGoster);
  }
}

function secimleriDinle() {
  if (secimDinleyici) return;
  secimDinleyici = D.secimleriDinle(v => { S.secimler = v; ciz(); }, dinlemeHatasi);
}

async function haftalariYukle() {
  if (S.haftalarYukleniyor || !S.index || !S.ayar) return;
  S.haftalarYukleniyor = true;
  const gerekli = S.index.haftalar.filter(h => h.hafta >= S.ayar.baslangicHaftasi && h.hafta <= S.index.guncelHafta + 1
    && h.ilkMac && new Date(h.ilkMac).getTime() <= simdi());
  await Promise.all(gerekli.map(async h => {
    try { S.haftalar[h.hafta] = await VERI.hafta(h.hafta); } catch { /* henüz yazılmamış hafta */ }
  }));
  S.haftalarYuklendi = true;
  S.haftalarYukleniyor = false;
  ciz();
  canliYenile(); // dosyadaki haftalar TBL'nin daha yeni canlı verisinin üstüne yazılmasın
}

function veriGeldi(ad, v) {
  if (ad !== 'durum') {
    S[ad] = v;
    if (ad === 'ayar') { S.hazir = !!(S.ayar && S.durum); kadroTablosu = null; } // yedek sayısı değişmiş olabilir
    if (ad === 'ayar') D.beklemeSaatiniAyarla(S.ayar?.beklemeSaat);
    if (ad === 'ayar' && asama() === 'sezon' && !S.haftalarYuklendi) haftalariYukle();
    lisanssizlariEsitle();
    otomatikYerineCalistir(); // aday yoksa hemen döner
    fazlaKadrolariBirak();
    return ciz();
  }
  if (!v) { // lig silinmiş
    S.ligYok = true;
    S.hazir = true;
    return ciz();
  }
  const onceki = S.durum;
  S.durum = v;
  if (onceki && ligEkraniMi(onceki) !== ligEkraniMi(v)) location.hash = ligEkraniMi(v) ? '#/puan' : '#/draft';
  S.hazir = !!(S.ayar && S.durum);
  const a = v.asama;
  if (['kura', 'draft', 'duraklatildi', 'kadro'].includes(a) || (YAYIN && a === 'sezon')) secimleriDinle(); // yayın ekranı sezonda da tahtayı gösterir
  if (DRAFT_ASAMALARI.includes(a) && (!S.havuzYuklendi || (onceki && onceki.asama !== a && a === 'draft'))) havuzuYukleIstemci(true);
  if (a === 'kadro' && yonetici() && !S.havuzYuklendi) havuzuYukleIstemci(true); // seçim düzeltme için
  if (a === 'sezon' && !S.haftalarYuklendi) haftalariYukle();
  if (a === 'kurulum' && onceki && onceki.asama !== 'kurulum') S.secimler = {};
  if (a !== 'kadro') S.ui.dizilis = null;
  if (DRAFT_ASAMALARI.includes(a)) istekListesiniDinle();
  lisanssizlariEsitle();
  otomatikYerineCalistir();
  beklemeleriEsitle();
  // Sıra bana geldi: ses ve titreşim
  const tid = v.secimSirasi?.[v.secimNo];
  if (a === 'draft' && tid && tid === benimTakimim() && S.sonUyarilan !== v.secimNo) {
    S.sonUyarilan = v.secimNo;
    S.ui.draftSekme = 'oyuncular';
    bip();
    navigator.vibrate?.([200, 100, 200]);
  }
  // Yönetici açıkken: kadro değişikliklerinin geçerli olabileceği en erken haftayı ilerlet
  if (yonetici() && a === 'sezon' && S.index && S.ayar) {
    const h = C.etkinHafta(S.index, S.ayar.baslangicHaftasi, simdi());
    if (h > (v.aktifHafta ?? 0) && S.aktifHaftaYazilan !== h) {
      S.aktifHaftaYazilan = h;
      D.aktifHaftayiKaydet(h).catch(hataGoster);
    }
  }
  ciz();
}

// Yönetici ekranı: takımlarda olup lisansı düşen oyuncuların listesini Firestore'a yazar; ilgili takım
// zorunlu değişikliği bu listeyle yapar (kurallar serbest oyuncu hakkından düşmemesine bu listeyle izin verir)
function lisanssizlariEsitle() {
  if (!yonetici() || asama() !== 'sezon' || !S.rehber.size || !Object.keys(S.kadrolar).length) return;
  const liste = lisansiDusenler().map(x => x.pid).sort();
  const yazi = JSON.stringify(liste);
  if (yazi === JSON.stringify([...S.lisanssiz].sort()) || yazi === S.lisanssizYazilan) return;
  S.lisanssizYazilan = yazi;
  D.lisanssizlariKaydet(liste).catch(hataGoster);
}

function dinlemeHatasi(e) {
  console.error(e);
  bildir('Bağlantı hatası: sayfayı yenile.', true);
}

function bip() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach(t => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
  } catch { /* ses yoksa sorun değil */ }
}

// ---------- Otomatik seçim ----------
// Süre dolunca açık olan bütün menajer ekranları seçimi yapmaya çalışır; Firestore işlemi sayesinde
// sadece biri başarılı olur, diğerleri "zaten yapıldı" diye vazgeçer.
let otoMesgul = false;
let otoBekle = 0;
let otoGecikme = Math.random() * 2000;

async function otomatikKontrol() {
  const d = S.durum;
  if (!d || d.asama !== 'draft' || !S.ben || otoMesgul || !S.havuz.length) return;
  const kalan = kalanMs();
  if (kalan == null || kalan > -(1500 + otoGecikme) || Date.now() < otoBekle) return;
  otoMesgul = true;
  try {
    const n = d.secimNo;
    const tid = d.secimSirasi[n];
    // Süresi dolan takımın istek listesi (süre dolunca okunabilir): müsait ve kurala uyanlardan rastgele biri
    const uygunlar = istekUygunlar(tid, await D.istekListesiGetir(tid));
    const istenen = uygunlar.length ? C.rastgele(uygunlar) : null;
    const adaylar = C.otomatikAdaylar(S.havuz, new Set(sahipler().keys()), izinliTipler(tid));
    if (!istenen && !adaylar.length) throw new D.Hata('Otomatik seçim için uygun oyuncu yok.');
    await D.secimYap({ takim: tid, oyuncu: istenen ?? C.rastgele(adaylar), otomatik: true, beklenenNo: n, dizilis: draftDizilisi });
  } catch (e) {
    if (!(e instanceof D.Hata)) console.warn('Otomatik seçim yapılamadı', e);
    otoBekle = Date.now() + 2500;
  } finally {
    otoMesgul = false;
    otoGecikme = Math.random() * 2000;
  }
}

setInterval(() => {
  sayacGuncelle();
  const hz = hazirlikMs() > 0;
  if (hz !== hazirlikVar) { hazirlikVar = hz; ciz(); }
  if (asama() === 'kura') {
    const acilan = kuraAcilan();
    if (acilan !== S.kuraAcilan) { S.kuraAcilan = acilan; ciz(); }
  }
  if (asama() === 'kadro' && S.durum?.kupaAciklama) {
    const acilan = kupaAcilan();
    if (acilan !== S.kupaAcilan) { S.kupaAcilan = acilan; ciz(); }
  }
  otomatikKontrol();
}, 250);

// Sunucu saati farkını arada bir tazele (bilgisayarın saati kayabilir)
setInterval(() => { if (S.uid && !S.ligYok) D.saatFarki(S.uid).then(f => { S.saatFarki = f; D.saatFarkiniAyarla(f); }).catch(() => {}); }, 5 * 60 * 1000);

// ---------- Canlı maçlar: TBL Fantezi Ligi'nin yayınladığı BSL verisinden ----------
// TBL Fantezi Ligi'nin telefondaki güncellemesi maç saatlerinde 3 dakikada bir BSL'nin canlı skorlarını ve kutu
// skorlarını (oyuncu VP'leri) yayınlıyor. Bu ve sıradaki haftanın başlamış ama bizim verimizde henüz kesinleşmemiş
// maçları oradan okunur (dakikada bir); kesin sonuçlar günde 2 bizim güncellememizle gelir.

// ---------- Veri kaynağı ----------
// BSL: kendi data/ klasörü (bsl/veri_guncelle.py). TBL: eski TBL Fantezi Ligi sitesinin dosyaları (Termux günceller;
// puanlar onunla birebir aynı), motorun biçimine çevrilerek. TBL'nin data/ klasöründe sadece haftaların başlangıç
// saatleri ve kadro hareketleri vardır (veri/uret.py).
const takimKimligi = ad => String(ad ?? '').replace(/İ/g, 'I').replace(/ı/g, 'i').toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const TURK_ULKELER = new Set(['TÜRKİYE', 'KKTC']);
const macCevir = m => ({ ...m, evId: takimKimligi(m.ev), depId: takimKimligi(m.dep) });
const tblHaftaCevir = h => ({
  hafta: h.hafta, maclar: h.maclar.map(macCevir),
  oyuncular: Object.fromEntries(Object.entries(h.oyuncular).map(([id, o]) => [id, { ...o, takimId: takimKimligi(o.takim), mac: o.maclar?.length ?? 1 }])),
});
const VERI = LIG.kod !== 'tbl' ? {
  index: () => jsonGetir('data/index.json'),
  rehber: () => jsonGetir('data/oyuncular.json'),
  hafta: n => jsonGetir(`data/hafta/${n}.json`),
  maclar: async n => (await jsonGetir(`data/maclar/${n}.json`)).maclar,
  // Maçlar TBL kaynağından (canlıda en güncel); atış (2'lik/3'lük/SA), faul, +/- ve sezon özeti sitenin kendi oyuncu dosyasından eklenir
  oyuncuMaclari: async pid => {
    const [kaynak, ana] = await Promise.all([jsonGetir(`${TBL_VERI}/bsl-oyuncu/${pid}.json`).catch(() => null), jsonGetir(`../data/${LIG.kod}/oyuncu/${pid}.json`).catch(() => null)]);
    if (!kaynak && !ana) throw new Error('oyuncu dosyası yok');
    const tam = new Map((ana?.maclar ?? []).map(m => [String(m.mac), m]));
    const maclar = kaynak?.maclar ? kaynak.maclar.map(m => ({ ...tam.get(String(m.mac)), ...m })) : (ana.maclar ?? []);
    maclar.ozet = ana?.ozet ?? null;
    maclar.gorsel = ana?.gorsel ?? null;
    return maclar;
  },
  hareketler: () => jsonGetir('data/bsl_hareketleri.json'),
  mevkiler: () => jsonGetir('data/mevkiler.json'),
} : {
  index: async () => {
    const [h, kaynak] = await Promise.all([jsonGetir('data/index.json'), jsonGetir(`${TBL_VERI}/hafta/index.json`).catch(() => null)]);
    return { ...h, guncelleme: kaynak?.guncelleme ?? h.guncelleme };
  },
  rehber: async () => Object.entries(await jsonGetir(`${TBL_VERI}/oyuncular.json`))
    .map(([id, o]) => ({ id, ...o, takimId: takimKimligi(o.takim), turk: TURK_ULKELER.has(o.ulke) })),
  hafta: async n => tblHaftaCevir(await jsonGetir(`${TBL_VERI}/hafta/${n}.json`)),
  maclar: async n => (await jsonGetir(`${TBL_VERI}/maclar/tbl-${n}.json`)).maclar.map(macCevir),
  // Maçlar TBL kaynağından; atış, faul, +/- ve sezon özeti (bütün takımları) sitenin kendi oyuncu dosyasından (BSL'deki gibi)
  oyuncuMaclari: async pid => {
    const [kaynak, ana] = await Promise.all([jsonGetir(`${TBL_VERI}/oyuncu/${pid}.json`).catch(() => null), jsonGetir(`../data/tbl/oyuncu/${pid}.json`).catch(() => null)]);
    if (!kaynak && !ana) throw new Error('oyuncu dosyası yok');
    const liste = kaynak && (Array.isArray(kaynak) ? kaynak : kaynak.maclar ?? []);
    const tam = new Map((ana?.maclar ?? []).map(m => [String(m.mac), m]));
    const maclar = liste ? liste.map(m => ({ ...tam.get(String(m.mac)), ...m })) : (ana.maclar ?? []);
    maclar.ozet = ana?.ozet ?? null;
    maclar.gorsel = ana?.gorsel ?? null;
    return maclar;
  },
  hareketler: () => jsonGetir('data/hareketler.json'),
  mevkiler: async () => ({}),
};

// TBL: eski TBL Fantezi Ligi'nin takımları, menajerleri ve her haftanın kadrosu (kimliği olmayan oyuncu 'adsiz:<ad>')
async function tblKaynakKadrolar() {
  const [ayarlar, { haftalar }] = await Promise.all([jsonGetir(`${TBL_VERI}/ayarlar.json`), jsonGetir(`${TBL_VERI}/kadro/index.json`)]);
  const dosyalar = await Promise.all(haftalar.map(n => jsonGetir(`${TBL_VERI}/kadro/${n}.json`)));
  const pidOf = p => p.id || `adsiz:${p.ad}`;
  const takimlar = dosyalar.at(-1).map(t => ({
    ad: t.ad, menajer: t.sahibi ?? '',
    gecmis: haftalar.map((n, i) => {
      const x = dosyalar[i].find(y => y.ad === t.ad);
      return x && { hafta: n, as: x.as.map(pidOf), yedek: x.yedek.map(pidOf), tur: 'aktarim' };
    }).filter(Boolean),
  }));
  // Şimdiye kadarki kadro değişiklikleri: aynı oyuncu (kimlik düzeltmesi) sayılmaz; lisansı düşen oyuncunun yerine alınan
  // hak kullanmaz (aynı TBL takımına gelen yabancıysa otomatik kural); diğerleri serbest oyuncu hakkından 1 düşer.
  // Ortak hakta (TBL) kadroda kalıp Yedekten As'a geçen her oyuncu bir As–Yedek değişikliğidir, o da 1 hak kullanır.
  const transferler = [];
  for (let i = 1; i < haftalar.length; i++) {
    for (const t of dosyalar[i]) {
      const o = dosyalar[i - 1].find(y => y.ad === t.ad);
      if (!o) continue;
      const eski = [...o.as, ...o.yedek];
      const yeni = [...t.as, ...t.yedek];
      const cikan = eski.filter(p => !yeni.some(x => pidOf(x) === pidOf(p)));
      const giren = yeni.filter(p => !eski.some(x => pidOf(x) === pidOf(p)));
      cikan.forEach((c, j) => {
        const g = giren[j];
        if (!g || c.ad === g.ad) return;
        const rc = S.rehber.get(c.id);
        const rg = S.rehber.get(g.id);
        const lisansYok = !rc || rc.aktif === false;
        // Yabancının yerine aynı TBL takımının yabancısı: TBF verisi gecikse de (çıkan hâlâ lisanslı görünse, gelen henüz
        // listede olmasa) takımı oyuncuyu değiştirmiştir → otomatik kural, hak kullanmaz. Takım adı kadro dosyasından da okunur.
        const kulupC = c.tblTakim || rc?.takim;
        const ayniTakim = !!kulupC && kulupC === (g.tblTakim || rg?.takim) && !rc?.turk && !rg?.turk;
        transferler.push({
          hafta: haftalar[i], takim: t.ad, cikan: c.ad, giren: g.ad, hak: !lisansYok && !ayniTakim,
          neden: ayniTakim ? 'yabancının yerine takımı yabancı aldı (otomatik)' : !lisansYok ? 'serbest oyuncu' : 'lisansı düştü (zorunlu değişiklik)',
        });
      });
      if (LIG.ortakHak) {
        for (const p of t.as.filter(x => o.yedek.some(y => pidOf(y) === pidOf(x)))) {
          const inen = o.as.find(x => t.yedek.some(y => pidOf(y) === pidOf(x)));
          transferler.push({ hafta: haftalar[i], takim: t.ad, cikan: inen ? `${inen.ad} (Yedeğe)` : 'Yedek', giren: `${p.ad} (As'a)`, hak: true, neden: 'As–Yedek değişikliği' });
        }
      }
    }
  }
  for (const t of takimlar) t.fa = Math.min(2, transferler.filter(x => x.takim === t.ad && x.hak).length);
  return { baslangic: ayarlar.baslangicHaftasi, takimlar, transferler };
}

// TBL: lisansı düşen yabancının yerine aynı TBL takımına gelen yabancı (son 30 günde lige katılan ya da takıma gelen)
// fantezi takımına otomatik geçer. Takımda birden çok çıkan/gelen varsa sırayla eşleşir.
const OTOMATIK_GUN = 30;
function otomatikYerineAdaylari() {
  if (!LIG.otomatikYerine || asama() !== 'sezon') return [];
  const sahip = sahipler();
  const gelenler = new Map();
  for (const h of S.bslHareketleri) {
    if (!['yeni', 'transfer'].includes(h.tur) || simdi() - new Date(h.zaman).getTime() > OTOMATIK_GUN * 86400000) continue;
    const o = S.rehber.get(h.id);
    if (!o?.aktif || o.turk || sahip.has(h.id) || o.takim !== h.yeniTakim) continue;
    const liste = gelenler.get(o.takimId) ?? [];
    if (!liste.some(x => x.id === h.id)) liste.push({ id: h.id, zaman: h.zaman });
    gelenler.set(o.takimId, liste);
  }
  const eslesmeler = [];
  const cikanlar = new Map();
  for (const { pid, tid } of lisansiDusenler()) {
    const o = oyuncu(pid);
    if (o.turk || !o.takimId) continue;
    cikanlar.set(o.takimId, [...(cikanlar.get(o.takimId) ?? []), { pid, tid }]);
  }
  for (const [takim, cik] of cikanlar) {
    const gel = (gelenler.get(takim) ?? []).sort((a, b) => a.zaman.localeCompare(b.zaman));
    // Yabancı sınırını aşmış fantezi takımına yerine gelen yabancı otomatik geçmez (kullanıcı 2026-12-14)
    cik.forEach((c, i) => { if (gel[i] && !(LIG.kural === 'tbl' && S.kadrolar[c.tid] && yabancilar(S.kadrolar[c.tid]).length > kural().enFazlaYabanci)) eslesmeler.push({ ...c, giren: gel[i].id }); });
  }
  return eslesmeler;
}

// Kupa haftaları parmakla sağa/sola kaydırılarak geçilir (kullanıcı 2026-12-07); kart içinde yatay kaydırmada
const kupaKaydirma = { x: 0, y: 0 };
document.addEventListener('touchstart', e => { const t = e.touches[0]; kupaKaydirma.x = t.clientX; kupaKaydirma.y = t.clientY; }, { passive: true });
document.addEventListener('touchend', e => {
  const kap = e.target.closest?.('.kart');
  const g = kap?.querySelector('.kupa-kaydir');
  if (!g || e.target.closest('.tablo-kap')?.scrollWidth > e.target.closest('.tablo-kap')?.clientWidth) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - kupaKaydirma.x, dy = t.clientY - kupaKaydirma.y;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
  const hedef = dx < 0 ? g.dataset.sonraki : g.dataset.onceki;
  if (hedef) location.hash = `#/kupa/${hedef}`;
}, { passive: true });

// Takasla fazla oyuncusu kalan takım süre (takasın geçtiği haftanın ilk maçı) dolunca: yönetici ekranı en düşük VP'li yedeği bırakır
let fazlaCalisiyor = false;
async function fazlaKadrolariBirak() {
  if (!esitsizTakas() || !yonetici() || fazlaCalisiyor || asama() !== 'sezon' || !S.index || !S.sezonYuklendi) return;
  fazlaCalisiyor = true;
  try {
    for (const tid of Object.keys(S.kadrolar)) {
      const son = kadroFarki(tid) > 0 && fazlaSonu(tid);
      if (!son || simdi() < son.ms) continue;
      const pid = fazlaAdayi(tid);
      if (!pid) continue;
      try {
        await D.fazlaBirak(tid, pid, son.hafta, { otomatik: true });
        bildir(`${takimAdi(tid)}: fazla oyuncu ${oyuncu(pid).ad} otomatik bırakıldı`);
      } catch (err) {
        if (!(err instanceof D.Hata)) console.warn('Fazla oyuncu bırakılamadı', err);
      }
    }
  } finally { fazlaCalisiyor = false; }
}
setInterval(() => fazlaKadrolariBirak(), 60 * 1000);

let otomatikCalisiyor = false;
setInterval(() => otomatikYerineCalistir(), 60 * 1000);
async function otomatikYerineCalistir() {
  if (!yonetici() || otomatikCalisiyor) return;
  const liste = otomatikYerineAdaylari();
  if (!liste.length) return;
  otomatikCalisiyor = true;
  for (const e of liste) {
    try {
      await D.otomatikYerine(e.tid, e.pid, oyuncu(e.giren), etkinHafta());
      bildir(`${takimAdi(e.tid)}: ${oyuncu(e.pid).ad} yerine ${oyuncu(e.giren).ad} otomatik geçti`);
    } catch (err) {
      if (!(err instanceof D.Hata)) console.warn('Otomatik değişiklik yapılamadı', err);
    }
  }
  otomatikCalisiyor = false;
}
const tblMacOnbellek = new Map(); // biten maçların kutu skoru değişmez

// Saati gelmiş ama bizim verimizde henüz bitmemiş maçı olan haftalar
function eksikHaftalar() {
  const g = S.index?.guncelHafta;
  if (g == null) return [];
  const simdiMs = Date.now();
  return [g, g + 1].filter(n => (S.maclar[n] ?? []).some(m => m.durum !== 'bitti' && !m.tarih.endsWith('T00:00:00')
    && simdiMs >= new Date(m.tarih).getTime() - 10 * 60000));
}

const sureSn = sure => {
  const [dk, sn] = String(sure ?? '0:00').split(':').map(Number);
  return (dk || 0) * 60 + (sn || 0);
};

// TBL sitesindeki BSL haftası bizim hafta biçimimize: maçlar (takım kimlikleriyle) ve oyuncuların haftalık VP'si
async function tblHaftasi(n) {
  const liste = (await jsonGetir(`${TBL_VERI}/maclar/${LIG.kod}-${n}.json`)).maclar;
  const bizim = new Map((S.maclar[n] ?? []).map(m => [m.id, m]));
  const takimId = new Map([...S.rehber.values()].map(o => [o.takim, o.takimId]));
  const maclar = liste.map(m => ({
    id: m.id, tarih: m.tarih, durum: m.durum, ev: m.ev, dep: m.dep, evSkor: m.evSkor, depSkor: m.depSkor,
    salon: m.salon, yayin: m.yayin, canliDurum: m.canliDurum,
    evId: bizim.get(m.id)?.evId ?? takimId.get(m.ev), depId: bizim.get(m.id)?.depId ?? takimId.get(m.dep),
  }));
  const oyuncular = {};
  await Promise.all(maclar.filter(m => m.durum !== 'oynanmadi').map(async m => {
    let kutu = tblMacOnbellek.get(m.id);
    if (!kutu) {
      kutu = await jsonGetir(`${TBL_VERI}/mac/${m.id}.json`);
      if (m.durum === 'bitti') tblMacOnbellek.set(m.id, kutu);
    }
    S.kutular[m.id] = kutu; // maç sayfası canlı güncellensin
    for (const taraf of ['ev', 'dep']) {
      for (const o of kutu[taraf]?.oyuncular ?? []) {
        if (String(o.id).startsWith('fiba-')) continue; // TBF kimliği henüz bilinmeyen canlı oyuncu
        const x = (oyuncular[o.id] ??= { ad: o.ad, takim: m[taraf], takimId: m[`${taraf}Id`], vp: 0, saniye: 0, mac: 0 });
        x.vp += o.vp ?? 0;
        x.saniye += sureSn(o.sure);
        x.mac += 1;
        C.kategoriEkle(x, o); // Pota Altı Kupası
      }
    }
  }));
  return { hafta: n, maclar, oyuncular };
}

async function canliYenile() {
  if (!S.index || document.hidden || S.canliYenileniyor) return;
  const haftalar = eksikHaftalar();
  if (!haftalar.length) return;
  S.canliYenileniyor = true;
  await kaynakSec().catch(() => {});
  try {
    for (const n of haftalar) {
      const fantezi = S.haftalar[n] || (S.ayar && n >= S.ayar.baslangicHaftasi);
      if (LIG.kod === 'tbl') {
        // TBL: eski TBL Fantezi'nin hafta dosyası (Termux 3 dakikada bir yazar), puanlar onunla aynı kalsın
        S.maclar[n] = await VERI.maclar(n);
        if (fantezi) S.haftalar[n] = await VERI.hafta(n).catch(() => S.haftalar[n]);
        continue;
      }
      const h = await tblHaftasi(n);
      S.maclar[n] = h.maclar;
      if (fantezi) S.haftalar[n] = h;
    }
    S.tblVerisi = new Date();
    ciz();
  } catch (e) {
    console.warn('TBL Fantezi Ligi verisi okunamadı', e);
  }
  S.canliYenileniyor = false;
}
setInterval(canliYenile, 15 * 1000); // canlı skor: bilgisayar maç saatinde 30 sn'de bir gönderir, Pages ~35 sn sonra yayınlar; yalnız maç sürerken indirir

// Yönetici kendi takımına katılır: önce takıma yönetici yetkisi verilir (yöneticilik sürsün), sonra hesap takıma bağlanır
async function yoneticiTakimaKatil(tid, kod) {
  // Davet linkiyle açılışta lig ayarları henüz dinlenmeye başlamamış olabilir
  const ayar = S.ayar ?? (await F.getDoc(F.doc(fdb, 'lig', 'ayar'))).data();
  const liste = ayar.yoneticiTakimlar ?? [];
  if (!liste.includes(tid)) await D.yoneticiTakimlariniKaydet([...liste, tid]);
  await D.davetleKatil(S.uid, hesapBilgisi(), kod, tid);
  S.ben = tid;
  bildir('Takımına katıldın; yöneticiliğin devam ediyor 🎉');
  ciz();
}

// Yönetici sayfası: takımlara bağlı hesaplar ve kullanılmamış davet kodları
async function davetleriYenile() {
  try {
    [S.kodlar, S.uyeler] = await Promise.all([D.kodlariGetir(), D.uyeleriGetir()]);
    ciz();
  } catch (e) {
    hataGoster(e);
  }
}

// ---------- Başlangıç ----------
async function girisYap() {
  const u = googleMi() ? await D.uyelik(S.uid) : null;
  if (u) S.ben = u.takim;
  if (!S.davet) return;
  const tid = C.kodTakimi(S.davet);
  if (!tid || tid === 'admin') {
    davetiBirak();
    bildir('Davet linki hatalı.', true);
    return;
  }
  if (!googleMi()) return; // davet kartı Google ile girişi ister
  if (u && u.takim !== 'admin') {
    if (u.takim !== tid) bildir('Bu Google hesabı zaten başka bir takıma bağlı. Davet linkini takımın menajeri kendi Google hesabıyla açmalı.', true);
    davetiBirak();
    return;
  }
  if (u?.takim === 'admin') {
    // Yönetici kendi takımına katılıyor: yöneticiliği o takım üzerinden devam eder
    try {
      await yoneticiTakimaKatil(tid, S.davet);
    } catch (e) {
      hataGoster(e);
    }
    davetiBirak();
    return;
  }
  try {
    await D.davetleKatil(S.uid, hesapBilgisi(), S.davet, tid);
    S.ben = tid;
    bildir('Takımına katıldın 🎉');
  } catch (e) {
    console.warn(e);
    bildir('Bu davet linki kullanılmış ya da iptal edilmiş. Yöneticiden yeni davet iste.', true);
  }
  davetiBirak();
}

async function basla() {
  if (!YEREL && String(firebaseConfig.apiKey).startsWith('BURAYA')) {
    // Firebase projesi henüz bağlanmadı: ziyaretçiye teknik hata yerine "yakında" (kurucuya ne eksik olduğu)
    S.hazir = true;
    S.ligYok = true;
    S.ayarEksik = true;
    return ciz();
  }
  try {
    // Google ile girmiş kullanıcı tarayıcıda kayıtlıdır; yoksa izleyici olarak anonim girilir
    await auth.authStateReady();
    // Robot yönetici (GitHub Actions, veri/robot_yonetici.mjs): Firebase hizmet hesabının verdiği jetonla girer; yönetici
    // ekranının otomatik işleri (yeni oyuncunun talep süresi, talep kurası) kimse uygulamayı açmasa da yapılır
    if (window.robotJetonu) await signInWithCustomToken(auth, window.robotJetonu);
    if (!auth.currentUser) await signInAnonymously(auth);
    // Tarayıcıda kayıtlı kullanıcı geçersizse (silinmişse) yeniden anonim gir
    try {
      await auth.currentUser.getIdToken(true);
    } catch (e) {
      // Bağlantı yoksa oturum korunur (çevrim dışı açılış); hesap gerçekten geçersizse yeniden anonim girilir
      if (e?.code !== 'auth/network-request-failed') {
        await signOut(auth);
        await signInAnonymously(auth);
      }
    }
    S.uid = auth.currentUser.uid;
    const params = new URLSearchParams(location.search);
    const linkKodu = params.get('davet') ?? params.get('kod');
    if (linkKodu) {
      try { localStorage.setItem(DAVET_ANAHTARI, linkKodu); } catch { /* tarayıcı izin vermiyorsa sadece bu açılışta */ }
      params.delete('davet');
      params.delete('kod');
      history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash);
    }
    try { S.davet = linkKodu ?? localStorage.getItem(DAVET_ANAHTARI); } catch { S.davet = linkKodu; }
    const [index, rehber, mevkiListesi, bslHareketleri] = await Promise.all([VERI.index(), VERI.rehber(),
      VERI.mevkiler().catch(() => ({})), VERI.hareketler().catch(() => [])]);
    S.mevkiListesi = mevkiListesi;
    S.bslHareketleri = bslHareketleri;
    S.index = index;
    const haric = new Set(LIG.haricOyuncular ?? []);
    // Kulübün veda ettiği ama TBF'de lisansı henüz düşmeyen oyuncular ayrılmış sayılır (zorunlu/otomatik değişiklik çalışsın)
    const veda = new Set(LIG.vedaEdenler ?? []);
    // Sitenin sezon verisi (oyuncunun bütün takımlarındaki maçlar): Boştakiler'deki ortalama ve maç sayısı için
    jsonGetir(`../data/${LIG.kod}/oyuncular.json`).then(l => { S.sezon = new Map(l.map(x => [String(x.id), x])); ciz(); }).catch(() => {})
      .finally(() => { S.sezonYuklendi = true; });
    S.rehber = new Map(rehber.map(o => [o.id, haric.has(o.id) ? { ...o, aktif: false, haric: true } : veda.has(o.id) ? { ...o, aktif: false, veda: true } : o]));
    // Bu ve sıradaki haftanın maçları: başlamış ama bizim verimizde bitmemiş maç varsa TBL'nin canlı verisi okunur
    Promise.all([index.guncelHafta, index.guncelHafta + 1].map(n => VERI.maclar(n)
      .then(m => { S.maclar[n] = m; }).catch(() => {}))).then(() => { ciz(); canliYenile(); });
    if (!(await D.ligVarMi())) {
      S.ligYok = true;
      S.hazir = true;
      return ciz();
    }
    await girisYap();
    if (window.robotJetonu) window.robotDurumu = { ben: S.ben ?? null };
    D.dinle(veriGeldi, dinlemeHatasi);
    // Talep süreleri ve kura yalnızca sunucudan gelen güncel veriyle (önbellekteki eski veriyle değil) yazılır
    D.beklemeleriDinle((v, sunucudan) => { S.bekleme = v; if (sunucudan) S.beklemeYuklendi = true; beklemeleriEsitle(); talepKuralariniCek(); ciz(); }, dinlemeHatasi);
    // Sunucu saati farkı arka planda ölçülür; sayfanın açılmasını bekletmesin
    D.saatFarki(S.uid).then(f => { S.saatFarki = f; D.saatFarkiniAyarla(f); }).catch(e => console.warn('Sunucu saati alınamadı', e));
  } catch (e) {
    console.error(e);
    S.hataMesaji = `Bağlantı kurulamadı: ${esc(e.message)}. ${YEREL ? 'Firebase emülatörü çalışıyor mu?' : 'Firebase ayarlarını, Google ve Anonim girişin açık olduğunu kontrol edin.'}`;
    ciz();
  }
}

basla();

// Ana ekrana eklenen uygulama gibi çalışsın: sayfa dosyaları ve veriler önbellekte (yerel denemede kapalı)
// Pota Altı App'in ortak service worker'ı (davet linkiyle doğrudan bu sayfaya gelenler için de)
if ('serviceWorker' in navigator && !YEREL) navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {});
