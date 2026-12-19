// TBL Fantezi Ligi'nin Firebase projesinin ayarları (BSL'ninkinden ayrı bir proje).
// Firebase konsolu > Proje ayarları (dişli simgesi) > Genel > "Uygulamalarınız" > Web uygulaması >
// "SDK setup and configuration" > "Config" kısmındaki değerleri aşağıya yapıştırın.
// Bu bilgiler gizli değildir; güvenliği firestore.rules sağlar.
export const firebaseConfig = {
  apiKey: 'AIzaSyBscz7xgCz_A8f0UcjPjYgxkNX5h3pri4w',
  authDomain: 'pota-alti-tbl-fantezi.firebaseapp.com',
  projectId: 'pota-alti-tbl-fantezi',
  storageBucket: 'pota-alti-tbl-fantezi.firebasestorage.app',
  messagingSenderId: '493370099196',
  appId: '1:493370099196:web:9f0d3af1defae497e41e79',
};

// Lig ayarı (ortak motor): draft yok, kadrolar eski TBL Fantezi Ligi'nden içe aktarılır; kadroda en fazla 2 yabancı.
// Hafta numaraları fantezi haftasıdır (TBL'nin başlangıç haftası 1. hafta). ortakHak: serbest oyuncu ve As–Yedek değişikliği aynı transfer hakkından düşer
export const lig = {
  kod: 'tbl', kisa: 'TBL', ad: 'Pota Altı TBL Fantezi Ligi', yerelProje: 'demo-tbl-fantezi',
  kural: 'tbl', draft: false, takas: false, hareketler: false, mevki: false, fanteziHaftasi: true, iceAktar: 'tbl', ortakHak: true, beklemeSaat: 24,
  // 6 Kasım 2026: transfer ve As–Yedek değişikliği sınırsız (faHakki 99 ve üstü sınırsız sayılır), talep süresi 36 saat.
  // Yönetici uygulamayı açınca lig/ayar'a bir kez yazılır (Firestore kuralları bu ayarlara bakar)
  // 25 Kasım 2026: talep süresi 36 saatten 24 saate (kullanıcı)
  ayarGuncelle: { faHakki: 999, beklemeSaat: 24 },
  // Lisansı düşen yabancının yerine aynı TBL takımına gelen yabancı fantezi takımına otomatik geçer (hak kullanmaz)
  otomatikYerine: true,
  // Pota Altı Kupası (kullanıcı 2026-12-07): TBL 15. haftada başlar; 17 haftalık fikstür (her hafta bir takım bay), sonra
  // çeyrek final, yarı final ve final birer hafta (TBL 32-34). Takımın 6 oyuncusu sayılır. Fikstür sırası kurayla (2026-12-07)
  kupa: { ad: 'Pota Altı Kupası', sayilan: 6, baslangic: 15, bay: true, tekHaftaPlayoff: true,
    kura: ['t07', 't01', 't08', 't13', 't12', 't03', 't16', 't15', 't05', 't14', 't06', 't04', 't10', 't09', 't02', 't11', 't17'] },
  // Yeni sisteme geçerken kadrolardan çıkmış ama talep süresi hiç başlamamış oyuncular (Alp Karahan, Troy Şav, Josh Nzeakor):
  // yönetici uygulamayı ilk açtığında 24 saatlik talep süreleri bir kez başlar (lig/ayar.acilisTalepleriBasladi)
  acilisTalepleri: ['123649', '225810', '778243'],
  // Fantezi ligden çıkarılan oyuncular: boştakilerde ve talepte görünmez, alınamaz; yönetici açınca beklemesi (talepleriyle) silinir
  haricOyuncular: ['778243', // Josh Nzeakor
    '776569'], // Karl Gamble (Finalspor'dan ayrıldı; Gaziantep basketbol'dan çıkar, kullanıcı 2026-12-14)
  // Yabancı sınırı düzeltmesi (kullanıcı 2026-12-14): Kervantep'in 12 Aralık'ta Erdem İlter'i bırakıp Emmanuel Akot'u alması
  // geri alınır; Ricky Tarrant (Kervantep) ve Scoochie Smith (Gaziantep basketbol) kadrodan çıkarılır, takımlar boştakilerden
  // bırakmadan takviye yapar
  // 'son': tek seferlik adım bu zamandan sonra çalışmaz (bunlar 2026-12-19'da uygulanmış görüldü; tekrar çalışmasın diye kapatıldı)
  geriAl: [{ takim: 't04', birak: '791000', al: '25674', son: '2026-12-19T00:00:00+03:00' }],
  birak: [{ takim: 't04', oyuncu: '442487', son: '2026-12-19T00:00:00+03:00' }, { takim: 't11', oyuncu: '736200', son: '2026-12-19T00:00:00+03:00' }],
  // Yönetici açınca bir kez: Ömer Utku Al Gaziantep basketbol'a kimse bırakılmadan eklenir (kullanıcı 2026-12-14);
  // Eray Büyükcangaz Kervantep'in Yedeğine kimse bırakılmadan eklenir (kullanıcı 2026-12-19)
  ekle: [{ takim: 't11', oyuncu: '153295', son: '2026-12-19T00:00:00+03:00' },
    { takim: 't04', oyuncu: '287583', son: '2026-12-22T00:00:00+03:00' }],
  // Yönetici açınca bir kez, hak kullanılmadan (kullanıcı 2026-12-19): Kervantep'te Kyle Cardaci Yedek'ten As'a, Erdem İlter As'tan Yedeğe
  dizilis: [{ takim: 't04', asa: ['791539'], yedege: ['25674'], son: '2026-12-22T00:00:00+03:00' }],
  // Kulübün veda ettiği, TBF lisansı henüz düşmeyen oyuncular (lisansı düşmüş sayılır; yabancıysa yerine gelen otomatik geçer)
  vedaEdenler: ['777504', // Christian Alexander Bradford (Balıkesir) -> yerine Tavian Dunn-Martin
    '777502'], // Isaiah Washington (Göztepe) -> yerine Tyrese Hunter (kullanıcı 2026-12-07)
  // Tek seferlik istisna: Alp Karahan'ın talep süresi 31 Ekim 17:35'te biter (önce 15:35'e indirildi, sonra 2 saat uzatıldı); kurayı
  // kazanan onu bu hafta (TBL 9. hafta) kullanır. Sadece talep süresi baslangic'taki zamanlardan biriyle duruyorsa uygulanır.
  talepIstisnalari: { 123649: { baslangic: ['2026-10-31T10:35:14.455Z', '2026-10-30T12:35:14.455Z'], bitis: '2026-10-31T14:35:14.455Z', hafta: 9 } },
};
