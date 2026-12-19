// Firebase projesinin ayarları.
// Firebase konsolu > Proje ayarları (dişli simgesi) > Genel > "Uygulamalarınız" > Web uygulaması >
// "SDK setup and configuration" > "Config" kısmındaki değerleri aşağıya yapıştırın.
// Bu bilgiler gizli değildir; güvenliği firestore.rules sağlar.
export const firebaseConfig = {
  apiKey: 'AIzaSyA15VNi6UTnRZR5NyexEwMfKBDxWE0vcwk',
  authDomain: 'bsl-fantezi-lig.firebaseapp.com',
  projectId: 'bsl-fantezi-lig',
  storageBucket: 'bsl-fantezi-lig.firebasestorage.app',
  messagingSenderId: '857526411794',
  appId: '1:857526411794:web:6e728b8fe6f7cf6a602ecb',
};

// Lig ayarı (ortak motor): BSL draftla kurulur; As 3 Ön + 2 Arka, As'ta ve Yedekte en az 1'er Türk
export const lig = {
  kod: 'bsl', kisa: 'BSL', ad: 'Pota Altı BSL Fantezi Ligi', yerelProje: 'demo-bsl-draft', kural: 'bsl', draft: true, mevki: true,
  // Kullanıcı 2026-11-25: serbest oyuncu ve As–Yedek değişikliği sınırsız (99 ve üstü sınırsız sayılır), talep süresi 24 saat.
  // Kurulumda varsayılan; lig kurulduktan sonra yönetici uygulamayı açınca lig/ayar'a bir kez yazılır (Firestore kuralları buna bakar)
  degisiklikHakki: 999, beklemeSaat: 24,
  // Kullanıcı 2026-12-04: sezon 10. haftayla başlar ama transferler (serbest oyuncu, talep, takas) Pazartesi açılır
  // Kullanıcı 2026-12-05: Pazartesi 22.00'ye kadar doğrudan transfer/takas yok, sadece As–Yedek değişikliği. Bu sürede
  // boştaki her oyuncuya talep verilebilir (topluTalep); talepler 22.00'de kurayla sonuçlanır
  transferAcilis: '2026-12-07T22:00:00+03:00',
  topluTalep: true,
  // Kullanıcı 2026-12-05: kapalı dönemde (eski önbellekli uygulamadan) yapılan serbest alımlar geri alınır; yönetici ekranı bir kez yapar
  // (Titan Yıldızları: Alex Perez → Melih Mahmutoğlu, Enes Berkay Taşkıran → Melih Tunca). Ballo değişikliği kalır.
  // 'son': tek seferlik adım bu zamandan sonra çalışmaz. 2026-12-19: Perez takasla Titan Yıldızları'na dönünce bu geriAl yeniden
  // çalışıp onu boşa düşürdü; uygulanmış adımlar kapatıldı
  geriAl: [{ takim: 't06', birak: '441857', al: '27541', son: '2026-12-08T00:00:00+03:00' },
    { takim: 't06', birak: '160245', al: '351474', son: '2026-12-08T00:00:00+03:00' }],
  // Kullanıcı 2026-12-19: hatalı geriAl geri alınır; Alex Perez (takasla gelmişti, Brandon Boston Jr. karşılığı) Titan Yıldızları'na
  // döner, Melih Mahmutoğlu boşa çıkar (talep süresi açılmaz); 13. hafta kadro geçmişinde de Perez yazılır
  degisimGeriAl: [{ takim: 't06', cikan: '27541', geri: '441857', hafta: 13, alinan: { teklif: 'WYHSQWROwFT5y34pmPTp' },
    son: '2026-12-22T00:00:00+03:00' }],
  // Santi Yusta kurası (13 Ara 21.57; talipler Bilebilecek Miyim Altan ve Antalya.Net): Bilebilecek Miyim Altan talebini geri
  // çekmişti (kullanıcı 2026-12-14). Yusta Antalya.Net'e geçer (fazladan; ilk maça kadar birini bırakır), James Webb III geri döner
  kuraDuzelt: [{ oyuncu: '778403', eski: 't01', geri: '667498', yeni: 't03', son: '2026-12-15T00:00:00+03:00' }],
  // Kullanıcı 2026-12-14: Santi Yusta talep kurası ve kura düzeltmesi hareketleri listeden silinsin
  hareketSil: ['4xSeb2uhHcvUQOHhmNzr', '8KQb4WoXy392ok5XnsvY'],
  // Transfer dönemi duyurusu kaldırıldı (kullanıcı 2026-12-14)
  duyurular: [],
  // Kullanıcı 2026-12-04: As 2 Ön + 3 Arka ya da 3 Ön + 2 Arka olabilir (takım seçer); As'ta en az 1 Türk
  esnekDizilis: true,
  // transferAcilisMs: Firestore kurallarının transfer kapısı (transferAcilis'in milisaniyesi; ikisi birlikte değişmeli)
  ayarGuncelle: { faHakki: 999, degisiklikHakki: 999, beklemeSaat: 24, transferAcilisMs: 1796670000000, esitsizTakas: true },
  // Lisansı düşen yabancının yerine aynı takıma gelen yabancı fantezi takımına otomatik GEÇMEZ (TBL'de geçiyor)
  otomatikYerine: false,
  // Kulübün veda ettiği (TBF lisansı henüz düşmeyen) ve fantezi ligden çıkarılan oyuncular: takımlarından çıkarılmış sayılır,
  // menajere "yerine oyuncu ekle" uyarısı gider (hakkından düşmez); çıkarılanlar boştakilerde görünmez, alınamaz.
  // Oyuncu kimliği (TBF personId) ve açıklama: vedaEdenler: ['123456'], // Ad Soyad (takım)
  vedaEdenler: [],
  // Pota Altı Kupası (kullanıcı 2026-12-04): 9 kategoride haftalık kafa kafaya; takımın 7 oyuncusu sayılır; herkesle bir kez, sonra play-off (sığarsa ilk 8)
  kupa: { ad: 'Pota Altı Kupası', sayilan: 7 },
  // Haftalık lig puanı, 16 takımda (kullanıcı 2026-12-06): 4 puanı 3 takım alır → 1-3: 5, 4-6: 4, 7-10: 3, 11-13: 2, 14-16: 1
  puanTablosu: { 16: [5, 5, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 1, 1, 1] },
  // Kullanıcı 2026-12-07: takasta iki tarafın oyuncu sayısı farklı olabilir (1–3). Eksik kalan boştakilerden kimseyi bırakmadan
  // ekler; fazla kalan takasın geçtiği haftanın ilk maçına kadar 8'e iner, inmezse yönetici ekranı takastan önce de kadroda olan
  // yedeklerden VP ortalaması en düşüğünü bırakır. Takas her zaman yönetici onayıyla gerçekleşir.
  esitsizTakas: true,
  // Draftta önerilen seçim yalnız bu takıma (kullanıcı 2026-12-04: kurucunun takımı; diğer yönetici takımında yok)
  oneriTakimi: 't01',
  haricOyuncular: [],
};
