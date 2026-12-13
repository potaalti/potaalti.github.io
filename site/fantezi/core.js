// Pota Altı BSL Fantezi Ligi kuralları: draft sırası, otomatik seçim, Türk oyuncu kuralı ve puanlama.
// Saf fonksiyonlar (Firebase'e bağlı değil), tarayıcıda ve testlerde aynen kullanılır.

export const PUAN_TABLOSU = [5, 5, 5, 4, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 1, 1, 1];
// Takım sayısına göre haftalık puan tablosu: 17 takımdaki dağılımın oranıyla (3×5, 4×4, 4×3, 3×2, 3×1); 17'de aynı tablo.
// BSL Fantezi'de takım sayısı belirsiz (en az 16, 20 de olabilir): 18. ve sonrası 0 almasın (kullanıcı 2026-11-26)
// Ligin kendi tablosu (config.js puanTablosu: { takımSayısı: [puanlar] }); o takım sayısında hesaplanan tablonun yerine geçer
let OZEL_TABLOLAR = {};
export function puanTablosuAyarla(tablolar) { OZEL_TABLOLAR = tablolar || {}; }
export function puanTablosuOlustur(n) {
  if (n && Array.isArray(OZEL_TABLOLAR[n]) && OZEL_TABLOLAR[n].length === n) return OZEL_TABLOLAR[n];
  if (!n || n === PUAN_TABLOSU.length) return PUAN_TABLOSU;
  const sinir = [3, 7, 11, 14, 17].map(k => Math.round((k * n) / 17));
  return Array.from({ length: n }, (_, i) => 5 - sinir.findIndex(b => i < b));
}
export const OTOMATIK_ADAY = 15;

// Yılan (snake) draft: 1. tur 1→N, 2. tur N→1, ...
export function yilanSirasi(sira, turSayisi) {
  const sonuc = [];
  for (let tur = 0; tur < turSayisi; tur++) {
    sonuc.push(...(tur % 2 === 0 ? sira : [...sira].reverse()));
  }
  return sonuc;
}

// n: 0'dan başlayan seçim numarası -> { tur: 1.., turSecimi: 1.. }
export function secimBilgisi(n, takimSayisi) {
  return { tur: Math.floor(n / takimSayisi) + 1, turSecimi: (n % takimSayisi) + 1 };
}

// Draft havuzu sırası: bu sezonun maç başı VP ortalamasına göre (eşitlikte çok maç oynayan, sonra ada göre).
// tipSira: oyuncunun kendi tipi (Ön/Arka × Türk/yabancı) içindeki sırası (otomatik seçim kontrolü için)
export function havuzSirala(oyuncular, mevkiBul = o => o.mevki) {
  const liste = oyuncular.filter(o => o.aktif !== false)
    .sort((a, b) => b.vpOrt - a.vpOrt || b.mac - a.mac || a.ad.localeCompare(b.ad, 'tr'));
  const sayac = {};
  return liste.map((o, i) => {
    const mevki = mevkiBul(o);
    const t = tipi(mevki, o.turk);
    sayac[t] = (sayac[t] ?? 0) + 1;
    return { ...o, mevki, sira: i + 1, tipSira: sayac[t] };
  });
}

// ---------- Kadro kuralı: mevkiler ve Türk oyuncular ----------
// Kadro 7 oyuncu: As 3 Ön + 2 Arka, 2 Yedek (mevki serbest). As'ta en az 1, Yedekte en az 1 Türk.
// Oyuncu tipleri: oT (Ön, Türk), oY (Ön, yabancı), aT (Arka, Türk), aY (Arka, yabancı).
export const TIPLER = ['oT', 'oY', 'aT', 'aY'];
export const MEVKI_ADI = { on: 'Ön', arka: 'Arka' };
export const varsayilanKural = { asOn: 3, asArka: 2, yedek: 2 };

export function tipi(mevki, turk) {
  return (mevki === 'on' ? 'o' : 'a') + (turk ? 'T' : 'Y');
}

export const bosTip = () => ({ oT: 0, oY: 0, aT: 0, aY: 0 });
export const tipAnahtari = t => `${t.oT}${t.oY}${t.aT}${t.aY}`;
const tipEkle = (t, x) => ({ ...t, [x]: t[x] + 1 });

// Tam (7 kişilik) kadro, kurala uygun bir As/Yedek dizilişi kurulabiliyor mu?
function kadroKurulur({ oT, oY, aT, aY }, k) {
  const on = oT + oY;
  const arka = aT + aY;
  if (on < k.asOn || arka < k.asArka) return false;
  // Yedeğe bir Türk ayrılabilmeli ve As'ta da bir Türk kalabilmeli
  const yedekteOnTurk = on > k.asOn && oT >= 1 && (oT >= 2 || aT >= 1);
  const yedekteArkaTurk = arka > k.asArka && aT >= 1 && (aT >= 2 || oT >= 1);
  return yedekteOnTurk || yedekteArkaTurk;
}

// Draftta geçerli ara durumlar: kalan seçimlerle kurala uygun bir kadroya tamamlanabilen her tip sayımı.
// Anahtar "oT oY aT aY" rakamları; Firestore kuralları da seçimleri bu tabloyla denetler.
export function kadroTablosu(k = varsayilanKural) {
  const boy = k.asOn + k.asArka + k.yedek;
  const tamamlanir = new Map();
  const bak = t => {
    const anahtar = tipAnahtari(t);
    if (tamamlanir.has(anahtar)) return tamamlanir.get(anahtar);
    const toplam = t.oT + t.oY + t.aT + t.aY;
    // some() yerine map: bütün dallar gezilsin, tabloya hepsi girsin
    const sonuc = toplam === boy ? kadroKurulur(t, k) : TIPLER.map(x => bak(tipEkle(t, x))).some(Boolean);
    tamamlanir.set(anahtar, sonuc);
    return sonuc;
  };
  bak(bosTip());
  const tablo = {};
  for (const [anahtar, ok] of tamamlanir) if (ok) tablo[anahtar] = true;
  return tablo;
}

// Takımın sıradaki seçimde alabileceği oyuncu tipleri
export function izinliTipler(tip, tablo) {
  return TIPLER.filter(x => tablo[tipAnahtari(tipEkle(tip ?? bosTip(), x))]);
}

// İzinli tiplerin açıklaması: "Türk Ön ya da Türk Arka" gibi; hepsi serbestse null
export function kisitMetni(izinli) {
  if (izinli.length === TIPLER.length) return null;
  if (!izinli.length) return 'kadro tamamlandı';
  const turk = izinli.every(x => x[1] === 'T');
  const on = izinli.every(x => x[0] === 'o');
  const arka = izinli.every(x => x[0] === 'a');
  if (on) return turk ? 'sadece Türk Ön oyuncu' : 'sadece Ön oyuncu';
  if (arka) return turk ? 'sadece Türk Arka oyuncu' : 'sadece Arka oyuncu';
  if (turk) return 'sadece Türk oyuncu';
  return izinli.map(x => `${x[1] === 'T' ? 'Türk ' : 'yabancı '}${x[0] === 'o' ? 'Ön' : 'Arka'}`).join(' ya da ');
}

// Süre dolunca: müsait ve kadroya girebilecek en iyi 15 oyuncudan rastgele biri
export function otomatikAdaylar(havuz, alinanlar, izinli) {
  return havuz.filter(o => !alinanlar.has(o.id) && izinli.includes(tipi(o.mevki, o.turk))).slice(0, OTOMATIK_ADAY);
}

export function rastgele(liste, rnd = Math.random) {
  return liste[Math.floor(rnd() * liste.length)];
}

// Draft sırasında kadroya yerleşim. oyuncular: [{ id, mevki, turk, vpOrt }] seçim sırasıyla.
// Kadro dolunca kurala uyan en güçlü (As'ların VP ortalaması en yüksek) diziliş seçilir; o zamana kadar
// oyuncu, As'ta mevkisine yer varsa As'a, yoksa Yedeğe girer. Draft sonrası diziliş serbestçe değişebilir.
export function dizilisOner(oyuncular, k = varsayilanKural) {
  const boy = k.asOn + k.asArka + k.yedek;
  if (oyuncular.length === boy) {
    let enIyi = null;
    const n = oyuncular.length;
    for (let maske = 0; maske < (1 << n); maske++) {
      const as = oyuncular.filter((_, i) => maske & (1 << i));
      if (as.length !== k.asOn + k.asArka) continue;
      const yedek = oyuncular.filter((_, i) => !(maske & (1 << i)));
      if (dizilisHatasi(as, yedek, k)) continue;
      const guc = as.reduce((t, o) => t + (o.vpOrt ?? 0), 0);
      if (!enIyi || guc > enIyi.guc) enIyi = { guc, as, yedek };
    }
    if (enIyi) return { as: enIyi.as.map(o => o.id), yedek: enIyi.yedek.map(o => o.id) };
  }
  const as = [];
  const yedek = [];
  for (const o of oyuncular) {
    const yer = o.mevki === 'on' ? k.asOn : k.asArka;
    if (as.filter(x => x.mevki === o.mevki).length < yer) as.push(o); else yedek.push(o);
  }
  return { as: as.map(o => o.id), yedek: yedek.map(o => o.id) };
}

// Diziliş kurala uyuyor mu? as/yedek: [{ mevki, turk }]. Uymuyorsa hata metni döner.
// k.tur 'tbl': kadroda (As + Yedek) en fazla k.enFazlaYabanci yabancı, mevki serbest (kullanıcı 2026-12-14; önceden yalnız As sayılıyordu)
export function dizilisHatasi(as, yedek, k = varsayilanKural) {
  if (k.tur === 'tbl') {
    const yabanci = [...as, ...yedek].filter(o => !o.turk).length;
    return yabanci > (k.enFazlaYabanci ?? 2) ? `Kadroda en fazla ${k.enFazlaYabanci ?? 2} yabancı oyuncu olabilir (şu an ${yabanci})` : null;
  }
  const on = as.filter(o => o.mevki === 'on').length;
  // k.esnek (BSL, kullanıcı 2026-12-04): As 2 Ön + 3 Arka da olabilir 3 Ön + 2 Arka da (asOn/asArka ikisi)
  if (k.esnek) {
    if (as.length !== k.asOn + k.asArka || ![k.asOn, k.asArka].includes(on)) return `As'ta ${k.asOn} Ön + ${k.asArka} Arka ya da ${k.asArka} Ön + ${k.asOn} Arka olmalı`;
  } else if (as.length !== k.asOn + k.asArka || on !== k.asOn) return `As'ta ${k.asOn} Ön ve ${k.asArka} Arka oyuncu olmalı`;
  if (!as.some(o => o.turk)) return "As'ta en az 1 Türk oyuncu olmalı";
  if (!yedek.some(o => o.turk)) return 'Yedekte en az 1 Türk oyuncu olmalı';
  return null;
}

// Bir oyuncunun yerine başkasını aynı yuvaya (As ya da Yedek) koyar
export function yerineKoy(kadro, cikan, giren) {
  return {
    as: kadro.as.map(p => (p === cikan ? giren : p)),
    yedek: kadro.yedek.map(p => (p === cikan ? giren : p)),
  };
}

// Takas: veren takımın i. oyuncusu alan takımın i. oyuncusunun yerine geçer (ve tersi).
// Sayılar eşit değilse (BSL, kullanıcı 2026-12-07): gelenler önce gidenlerin As'taki yerlerine, sonra Yedekteki yerlerine
// geçer; fazla gelen Yedeğin sonuna eklenir, karşılığı gelmeyen gidenin yeri boşalır (kadro eksik kalır).
export function takasKadrolari(verenKadro, alanKadro, verilen, alinan) {
  const tasi = (k, giden, gelenler, diger) => {
    const esit = giden.length === gelenler.length;
    const asOnce = (l, kk) => [...l].sort((x, y) => kk.yedek.includes(x) - kk.yedek.includes(y));
    // Eşit değilse: gidenlerin As yerleri önce dolar, gelenlerden eski takımında As olanlar önce yerleşir
    const sira = esit ? giden : asOnce(giden, k);
    const gelen = esit ? gelenler : asOnce(gelenler, diger);
    let y = { as: k.as, yedek: k.yedek };
    sira.forEach((p, i) => {
      y = i < gelen.length ? yerineKoy(y, p, gelen[i]) : { as: y.as.filter(x => x !== p), yedek: y.yedek.filter(x => x !== p) };
    });
    return { as: y.as, yedek: [...y.yedek, ...gelen.slice(sira.length)] };
  };
  return { veren: tasi(verenKadro, verilen, alinan, alanKadro), alan: tasi(alanKadro, alinan, verilen, verenKadro) };
}

// Takasla fazla oyuncusu olan takımın süre dolunca bırakılacak oyuncusu (kullanıcı 2026-12-07: "5-6-7'den birini"):
// takastan önce de kadroda olan Yedeklerden (gelenler: takasla gelen oyuncular, onlara dokunulmaz) VP ortalaması en düşük olan;
// kontrol(yeniKadro) kural hatası verirse sıradaki. Hiçbiri uymazsa yine en düşük VP'li.
export function fazlaBirakilacak(kadro, gelenler, vpOrt, kontrol = () => null) {
  const sirala = l => l.sort((a, b) => vpOrt(a) - vpOrt(b));
  const ilk = sirala(kadro.yedek.filter(p => !gelenler.includes(p)));
  const kalan = sirala(kadro.yedek.filter(p => gelenler.includes(p)));
  const uyan = [...ilk, ...kalan].find(p => !kontrol({ as: kadro.as, yedek: kadro.yedek.filter(x => x !== p) }));
  return uyan ?? ilk[0] ?? kalan[0] ?? null;
}


// ---------- Haftalar ----------

// Bir değişiklik hangi haftadan geçerli olur: başlangıç haftasından itibaren, ilk maçı henüz
// başlamamış ilk hafta (hafta ortasında yapılan değişiklik bir sonraki haftadan geçerlidir).
export function etkinHafta(index, baslangic, simdi = Date.now()) {
  const haftalar = (index?.haftalar ?? []).filter(h => h.hafta >= baslangic);
  const h = haftalar.find(x => !x.ilkMac || new Date(x.ilkMac).getTime() > simdi);
  if (h) return h.hafta;
  return (haftalar.at(-1)?.hafta ?? baslangic) + 1;
}

// Takımın o haftaki kadrosu: o haftaya kadar yapılmış son değişiklik (değişiklikler geçmişi etkilemez)
export function haftaKadrosu(kadro, hafta) {
  const gecmis = kadro.gecmis ?? [];
  let secilen = null;
  for (const g of gecmis) if (g.hafta <= hafta) secilen = g;
  if (!secilen) secilen = gecmis[0] ?? kadro;
  return { as: secilen.as, yedek: secilen.yedek };
}

// ---------- Puanlama (TBL fantezi ligiyle aynı) ----------
// - Takım puanı 5 As oyuncunun haftalık VP toplamıdır.
// - Bir As hafta içinde hiç süre almazsa (maçı bitti ve 0 dk oynadı ya da takımı bay geçti),
//   yedeklerden o hafta en yüksek VP alan onun yerine sayılır. İki As süre almazsa iki yedek de girer.
//   takim.ayniMevki (BSL, kullanıcı 2026-12-04): giren yedekle As yine kurala uymalı: Ön sayısı takim.onSayilari'ndan
//   biri (2 Ön + 3 Arka ya da 3 Ön + 2 Arka; yoksa As'taki gibi) ve As'ta Türk kalmalı. Uyan yedeklerden o hafta
//   en yüksek VP alan girer; uyan yedek yoksa kimse girmez.
//   As'ta Türk kalmalı (kullanıcı 2026-12-04): süre almayan Türk As'ın mevkisinden Türk yedek yoksa, başka mevkideki
//   (süre almış) Türk yedek girer; mevki dengesi bozulmasın diye As'ta o mevkideki en düşük VP'li yabancı çıkar ve
//   yerine yedekte Türk As'ın mevkisinden oyuncu girer. Bunlardan biri yoksa kimse girmez.
// - Haftalık sıralamadaki yer puan tablosuna göre lig puanı verir. Eşit VP'de sayılan oyuncular içindeki
//   en yüksek VP'li Türk oyuncusu daha yüksek olan üstte; bu da eşitse aynı sıra ve aynı puan.
// - Genel klasmanda eşit puanda toplam VP yüksek olan üstte.

// oyuncu: { id, ad, takimId, ... } (rehberden), hafta: hafta/<n>.json
function oyuncuDurumu(oyuncu, hafta) {
  const stat = hafta.oyuncular[oyuncu.id];
  const takimId = stat?.takimId ?? oyuncu.takimId;
  const maclar = hafta.maclar.filter(m => m.evId === takimId || m.depId === takimId);
  let macDurumu;
  if (maclar.length === 0) macDurumu = 'bay';
  else if (maclar.some(m => m.durum === 'canli')) macDurumu = 'canli';
  else if (maclar.every(m => m.durum === 'bitti')) macDurumu = 'bitti';
  else if (maclar.some(m => m.durum === 'bitti')) macDurumu = 'canli'; // haftada 2 maç, biri bitti
  else macDurumu = 'oynanmadi';
  const saniye = stat?.saniye ?? 0;
  return {
    ...oyuncu, takimId, vp: stat?.vp ?? 0, saniye, macDurumu,
    sureAlmadi: macDurumu === 'bay' || (macDurumu === 'bitti' && saniye === 0),
    mac: maclar[0] ?? null,
  };
}

// takim: { id, ad, as: [oyuncu], yedek: [oyuncu] }
export function takimHaftaPuani(takim, hafta) {
  const aslar = takim.as.map(o => ({ ...oyuncuDurumu(o, hafta), rol: 'as', sayildi: true }));
  const yedekler = takim.yedek
    .map(o => ({ ...oyuncuDurumu(o, hafta), rol: 'yedek', sayildi: false }))
    .sort((a, b) => b.vp - a.vp);
  const bosYedekler = [...yedekler];
  // Sahadaki diziliş (giren yedek, çıkanın yerini alır): BSL'de sonuç izinli Ön sayısında olmalı ve As'ta Türk kalmalı
  const dizi = [...aslar];
  const izinli = takim.onSayilari ?? [aslar.filter(o => o.mevki === 'on').length];
  const turkVardi = aslar.some(o => o.turk);
  const uyar = (cikan, giren) => {
    const d = dizi.map(o => (o === cikan ? giren : o));
    return izinli.includes(d.filter(o => o.mevki === 'on').length) && (!turkVardi || d.some(o => o.turk));
  };
  const gir = (as, ayni) => {
    if (!as.sureAlmadi || as.yerineGiren) return;
    const i = bosYedekler.findIndex(y => !ayni || uyar(as, y));
    if (i < 0) return;
    dizi[dizi.indexOf(as)] = bosYedekler[i];
    const [yedek] = bosYedekler.splice(i, 1);
    as.sayildi = false;
    as.yerineGiren = yedek.ad;
    yedek.sayildi = true;
    yedek.yerineGirdigi = as.ad;
  };
  for (const as of aslar) gir(as, !!takim.ayniMevki);
  if (takim.ayniMevki) {
    for (const x of aslar) {
      if (!x.turk || !x.sureAlmadi || x.yerineGiren) continue;
      const t = bosYedekler.find(y => y.turk && !y.sureAlmadi && y.mevki !== x.mevki);
      const yi = t && bosYedekler.find(y => y !== t && y.mevki === x.mevki);
      const z = t && yi && aslar.filter(a => a !== x && a.sayildi && !a.turk && a.mevki === t.mevki).sort((a, b) => a.vp - b.vp)[0];
      if (!z) continue;
      dizi[dizi.indexOf(x)] = t; dizi[dizi.indexOf(z)] = yi;
      for (const y of [t, yi]) bosYedekler.splice(bosYedekler.indexOf(y), 1);
      Object.assign(x, { sayildi: false, yerineGiren: t.ad });
      Object.assign(t, { sayildi: true, yerineGirdigi: x.ad });
      Object.assign(z, { sayildi: false, yerineGiren: yi.ad, turkKurali: true });
      Object.assign(yi, { sayildi: true, yerineGirdigi: z.ad });
    }
  }
  const toplam = [...aslar, ...yedekler].filter(o => o.sayildi).reduce((t, o) => t + o.vp, 0);
  return { ...takim, toplam, aslar, yedekler };
}

export function haftaSiralamasi(takimlar, hafta, puanTablosu = puanTablosuOlustur(takimlar.length)) {
  const sonuclar = takimlar.map(t => {
    const s = takimHaftaPuani(t, hafta);
    const turkler = [...s.aslar, ...s.yedekler].filter(o => o.sayildi && o.turk).sort((a, b) => b.vp - a.vp);
    s.enIyiTurk = turkler[0] ?? null;
    s.turkVp = s.enIyiTurk ? s.enIyiTurk.vp : -Infinity;
    return s;
  // turkVp -Infinity olabilir; çıkarma yerine karşılaştırma (iki -Infinity farkı NaN olur)
  }).sort((a, b) => b.toplam - a.toplam || (b.turkVp > a.turkVp) - (b.turkVp < a.turkVp));
  sonuclar.forEach((s, i) => {
    const onceki = sonuclar[i - 1];
    const tamEsit = onceki && s.toplam === onceki.toplam && s.turkVp === onceki.turkVp;
    s.sira = tamEsit ? onceki.sira : i + 1;
    s.puan = puanTablosu[s.sira - 1] ?? 0;
  });
  sonuclar.forEach((s, i) => {
    s.vpEsitligi = [sonuclar[i - 1], sonuclar[i + 1]].some(k => k && k.toplam === s.toplam);
  });
  return sonuclar;
}

export function haftaDurumu(hafta) {
  const bitti = hafta.maclar.filter(m => m.durum === 'bitti').length;
  const canli = hafta.maclar.some(m => m.durum === 'canli');
  return { bitti, toplam: hafta.maclar.length, canli, tamamlandi: hafta.maclar.length > 0 && bitti === hafta.maclar.length };
}

// kadroBul(haftaNo) o hafta geçerli olan takımları döndürür
export function genelKlasman(kadroBul, haftalar, puanTablosu = undefined) {
  const tablo = new Map();
  for (const hafta of haftalar) {
    for (const s of haftaSiralamasi(kadroBul(hafta.hafta), hafta, puanTablosu)) {
      if (!tablo.has(s.id)) tablo.set(s.id, { id: s.id, ad: s.ad, menajer: s.menajer, puan: 0, vp: 0, haftalar: [] });
      const k = tablo.get(s.id);
      k.puan += s.puan;
      k.vp += s.toplam;
      k.haftalar.push({ hafta: hafta.hafta, sira: s.sira, puan: s.puan, vp: s.toplam });
    }
  }
  const sonuc = [...tablo.values()].sort((a, b) => b.puan - a.puan || b.vp - a.vp || a.ad.localeCompare(b.ad, 'tr'));
  sonuc.forEach((s, i) => {
    const onceki = sonuc[i - 1];
    s.sira = onceki && onceki.puan === s.puan && onceki.vp === s.vp ? onceki.sira : i + 1;
  });
  return sonuc;
}

// ---------- Pota Altı Kupası (BSL, kullanıcı 2026-11-26 / 2026-12-04) ----------
// Her hafta iki takım 9 kategoride kafa kafaya: hangi kategoride üstünse onu alır (6-3, 5-4…); top kaybında az olan alır.
// Takımın 7 oyuncusu sayılır: süre alan As'lar her zaman, kalan yerler o hafta en çok VP alan (süre alan) yedeklerle dolar.
export const KUPA_KATEGORILERI = [
  { k: 'sayi', ad: 'Sayı', kisa: 'SY' }, { k: 'rib', ad: 'Ribaund', kisa: 'RB' }, { k: 'ast', ad: 'Asist', kisa: 'AS' },
  { k: 'tc', ad: 'Top çalma', kisa: 'TÇ' }, { k: 'blk', ad: 'Blok', kisa: 'BL' }, { k: 'uc', ad: 'Üçlük', kisa: '3S' },
  { k: 'sah', ad: 'Saha içi %', kisa: 'SH%', yuzde: true }, { k: 'sa', ad: 'Serbest atış %', kisa: 'SA%', yuzde: true },
  { k: 'tk', ad: 'Top kaybı', kisa: 'TK', az: true },
];
const SAYILAR = ['sayi', 'rib', 'ast', 'tc', 'blk', 'tk'];
const ATISLAR = ['uc', 'sah', 'sa'];
const bosToplam = () => ({ sayi: 0, rib: 0, ast: 0, tc: 0, blk: 0, tk: 0, uc: [0, 0], sah: [0, 0], sa: [0, 0] });

// Kutu skordaki oyuncunun (TBL sitesi biçimi: sayi, rib, ast, tc, blk, tk, iki/uc/sa [isabet, deneme]) değerlerini haftalık kayda ekler
export function kategoriEkle(x, o) {
  for (const a of SAYILAR) x[a] = (x[a] ?? 0) + (Number(o[a]) || 0);
  const at = a => [Number(o[a]?.[0]) || 0, Number(o[a]?.[1]) || 0];
  const [iki, uc, sa] = [at('iki'), at('uc'), at('sa')];
  for (const [a, v] of [['uc', uc], ['sah', [iki[0] + uc[0], iki[1] + uc[1]]], ['sa', sa]]) {
    x[a] = [(x[a]?.[0] ?? 0) + v[0], (x[a]?.[1] ?? 0) + v[1]];
  }
}

// Toplamları birleştirir (iki haftalık final, haftanın ortalaması)
export function toplamlariBirlestir(liste) {
  const t = bosToplam();
  for (const x of liste) {
    for (const a of SAYILAR) t[a] += x[a] ?? 0;
    for (const a of ATISLAR) { t[a][0] += x[a]?.[0] ?? 0; t[a][1] += x[a]?.[1] ?? 0; }
  }
  return t;
}

// Takımın haftası: sayılan 7 oyuncu ve kategori toplamları
export function kupaTakimHaftasi(takim, hafta, sayilan = 7) {
  const aslar = takim.as.map(o => ({ ...oyuncuDurumu(o, hafta), rol: 'as' }));
  const yedekler = takim.yedek.map(o => ({ ...oyuncuDurumu(o, hafta), rol: 'yedek' })).sort((a, b) => b.vp - a.vp);
  const sayilanlar = aslar.filter(o => !o.sureAlmadi);
  for (const y of yedekler) if (sayilanlar.length < sayilan && !y.sureAlmadi) sayilanlar.push(y);
  const kim = new Set(sayilanlar.map(o => o.id));
  const oyuncular = [...aslar, ...yedekler].map(o => ({ ...o, sayildi: kim.has(o.id), stat: hafta.oyuncular[o.id] ?? null }));
  const t = bosToplam();
  for (const o of oyuncular) {
    if (!o.sayildi || !o.stat) continue;
    for (const a of SAYILAR) t[a] += o.stat[a] ?? 0;
    for (const a of ATISLAR) { t[a][0] += o.stat[a]?.[0] ?? 0; t[a][1] += o.stat[a]?.[1] ?? 0; }
  }
  return { id: takim.id, ad: takim.ad, toplam: t, oyuncular };
}

// Kategorinin değeri: sayı ya da isabet oranı (deneme yoksa null); üçlükte isabet sayısı
export const kategoriDegeri = (t, kat) => (kat.yuzde ? (t[kat.k][1] ? t[kat.k][0] / t[kat.k][1] : null) : kat.k === 'uc' ? t.uc[0] : t[kat.k]);

// İki takımın karşılaştırması: { a, b, berabere, sonuclar: [1 (a aldı) | -1 (b aldı) | 0] }. Yüzdelerde denemesi olmayan kaybeder.
export function kupaKarsilastir(ta, tb) {
  const sonuclar = KUPA_KATEGORILERI.map(kat => {
    let f;
    if (kat.yuzde) {
      const [ia, da] = ta[kat.k], [ib, db] = tb[kat.k];
      if (!da && !db) f = 0;
      else if (!da) f = -1;
      else if (!db) f = 1;
      else f = ia * db - ib * da;  // kesirler çapraz çarpımla (yuvarlama farkı olmasın)
    } else {
      f = kategoriDegeri(ta, kat) - kategoriDegeri(tb, kat);
      if (kat.az) f = -f;
    }
    return Math.sign(f);
  });
  return { a: sonuclar.filter(x => x > 0).length, b: sonuclar.filter(x => x < 0).length, berabere: sonuclar.filter(x => x === 0).length, sonuclar };
}

// Tek devreli fikstür turları (çember yöntemi). Tek sayıda takımda null: o hafta "haftanın ortalaması"na karşı oynar.
export function kupaTurlari(idler) {
  const t = [...idler];
  if (t.length % 2) t.push(null);
  const n = t.length, turlar = [];
  for (let r = 0; r < n - 1; r++) {
    const eslesme = [];
    for (let i = 0; i < n / 2; i++) {
      const [a, b] = [t[i], t[n - 1 - i]];
      eslesme.push(r % 2 && i === 0 ? [b, a] : [a, b]);
    }
    turlar.push(eslesme.map(e => (e[0] === null ? [e[1], null] : e)));
    t.splice(1, 0, t.pop());
  }
  return turlar;
}

// Kupa takvimi (kullanıcı 2026-12-04): düzenli sezon herkesle bir kez (fikstür tekrar etmez), kalan haftalar play-off.
// Sığarsa çeyrek final (ilk 8); her tur en çok iki hafta, haftalar önce finale, sonra yarı finale verilir.
// Sezon tek devreye yetmiyorsa düzenli sezon kısalır; fazla hafta kalırsa fikstür baştan başlar.
export const PLAYOFF_ADLARI = ['Final', 'Yarı final', 'Çeyrek final'];
// tekHafta: her play-off turu tek hafta (TBL, kullanıcı 2026-12-07: çeyrek, yarı final ve final birer hafta)
export function kupaTakvimi(baslangic, sonHafta, turSayisi = Infinity, takimSayisi = 4, { tekHafta = false } = {}) {
  const toplam = sonHafta - baslangic + 1;
  let tur = takimSayisi >= 8 ? 3 : takimSayisi >= 4 ? 2 : 1;
  const kalan = toplam - turSayisi;
  let p, sure;
  if (tekHafta) {
    while (tur > 1 && kalan < tur) tur--;
    p = Math.max(1, Math.min(tur, toplam - 1));
    sure = Array(tur).fill(1);
  } else {
    while (tur > 2 && kalan < tur + 1) tur--;  // çeyrek final ancak final iki hafta kalabiliyorsa
    p = Math.max(1, Math.min(Math.max(kalan, tur + 1), 2 * tur, toplam - 1));
    sure = Array(tur).fill(1);
    for (let i = 0, fazla = p - tur; fazla > 0; i = (i + 1) % tur) { if (sure[i] < 2) { sure[i]++; fazla--; } }  // [final, yarı, çeyrek]
  }
  const duzenli = [];
  for (let h = baslangic; h <= sonHafta - p; h++) duzenli.push(h);
  const playoff = [];
  let h = sonHafta - p + 1;
  for (let i = tur - 1; i >= 0; i--) {
    playoff.push({ ad: PLAYOFF_ADLARI[i], haftalar: Array.from({ length: sure[i] }, () => h++) });
  }
  return { duzenli, playoff, boyut: 2 ** tur };
}
// Play-off eşleşme sırası (tohum indeksleri): 1-8, 4-5, 2-7, 3-6 → yarı finalde 1/8–4/5, 2/7–3/6
export const PLAYOFF_AGACI = { 8: [0, 7, 3, 4, 1, 6, 2, 5], 4: [0, 3, 1, 2], 2: [0, 1] };

// Haftanın eşleşmeleri ve sonuçları ({ ev, dep, ta, tb, a, b, berabere, sonuclar }). toplamlar: Map(id -> toplam). Rakipsiz takım haftanın ortalamasına karşı oynar.
// bay: rakipsiz takım o hafta oynamaz (TBL, kullanıcı 2026-12-07), eşleşmesi sonuçlara girmez
export function kupaHaftaSonuclari(eslesmeler, toplamlar, { bay = false } = {}) {
  if (bay) eslesmeler = eslesmeler.filter(([, b]) => b);
  const hepsi = [...toplamlar.values()];
  const ort = (() => {
    const t = toplamlariBirlestir(hepsi), n = hepsi.length || 1;
    for (const a of SAYILAR) t[a] /= n;
    for (const a of ATISLAR) t[a] = [t[a][0] / n, t[a][1] / n];
    return t;
  })();
  return eslesmeler.map(([a, b]) => {
    const ta = toplamlar.get(a) ?? bosToplam(), tb = b ? (toplamlar.get(b) ?? bosToplam()) : ort;
    return { ev: a, dep: b, ta, tb, ...kupaKarsilastir(ta, tb) };  // a, b: aldıkları kategori sayısı
  });
}

// Düzenli sezon tablosu (kullanıcı 2026-12-09): G/B/M kategori sayısıdır, maç değil — 6-3 kazanan 6 G, 0 B, 3 M ve 6 puan alır.
// mg/mb/mm: maç sonuçları (son: maç maç G/B/M, form için)
export function kupaTablosu(idler, haftaSonuclari) {
  const t = new Map(idler.map(id => [id, { id, g: 0, b: 0, m: 0, o: 0, mg: 0, mb: 0, mm: 0, son: [] }]));
  for (const sonuclar of haftaSonuclari) {
    for (const s of sonuclar) {
      const x = t.get(s.ev), y = s.dep ? t.get(s.dep) : null;
      if (x) { x.g += s.a; x.m += s.b; x.b += s.berabere; x.o++; }
      if (y) { y.g += s.b; y.m += s.a; y.b += s.berabere; y.o++; }
      const fark = s.a - s.b;
      if (x) { x[fark > 0 ? 'mg' : fark < 0 ? 'mm' : 'mb'] += 1; x.son.push(fark > 0 ? 'G' : fark < 0 ? 'M' : 'B'); }
      if (y) { y[fark < 0 ? 'mg' : fark > 0 ? 'mm' : 'mb'] += 1; y.son.push(fark < 0 ? 'G' : fark > 0 ? 'M' : 'B'); }
    }
  }
  // Sıralama kategori galibiyetine (puana) göre; eşitlikte çok beraberlik, az mağlubiyet, sonra kazanılan maç
  const liste = [...t.values()].sort((x, y) => y.g - x.g || y.b - x.b || x.m - y.m || y.mg - x.mg);
  liste.forEach((x, i) => { x.puan = x.g; x.sira = i + 1; });
  return liste;
}

// ---------- Giriş kodları ----------
const KOD_HARFLERI = 'abcdefghjkmnpqrstuvwxyz23456789';

export function yeniKod(takim) {
  const rnd = new Uint32Array(12);
  globalThis.crypto.getRandomValues(rnd);
  return `${takim}-${[...rnd].map(x => KOD_HARFLERI[x % KOD_HARFLERI.length]).join('')}`;
}

// 't05-abc...' -> 't05', 'admin-...' -> 'admin'
export function kodTakimi(kod) {
  const m = /^(admin|t\d{2})-[a-z0-9]{8,}$/.exec(kod ?? '');
  return m ? m[1] : null;
}

export function takimId(i) {
  return `t${String(i + 1).padStart(2, '0')}`;
}

// Kura: kriptografik rastgele karıştırma
export function karistir(liste) {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) {
    const r = new Uint32Array(1);
    globalThis.crypto.getRandomValues(r);
    const j = r[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
