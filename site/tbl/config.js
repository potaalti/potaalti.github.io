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

// Lig ayarı (ortak motor): draft yok, kadrolar eski TBL Fantezi Ligi'nden içe aktarılır; As'ta en fazla 2 yabancı.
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
  // Yeni sisteme geçerken kadrolardan çıkmış ama talep süresi hiç başlamamış oyuncular (Alp Karahan, Troy Şav, Josh Nzeakor):
  // yönetici uygulamayı ilk açtığında 24 saatlik talep süreleri bir kez başlar (lig/ayar.acilisTalepleriBasladi)
  acilisTalepleri: ['123649', '225810', '778243'],
  // Fantezi ligden çıkarılan oyuncular: boştakilerde ve talepte görünmez, alınamaz; yönetici açınca beklemesi (talepleriyle) silinir
  haricOyuncular: ['778243'], // Josh Nzeakor
  // Kulübün veda ettiği, TBF lisansı henüz düşmeyen oyuncular (lisansı düşmüş sayılır; yabancıysa yerine gelen otomatik geçer)
  vedaEdenler: ['777504'], // Christian Alexander Bradford (Balıkesir) -> yerine Tavian Dunn-Martin
  // Tek seferlik istisna: Alp Karahan'ın talep süresi 31 Ekim 17:35'te biter (önce 15:35'e indirildi, sonra 2 saat uzatıldı); kurayı
  // kazanan onu bu hafta (TBL 9. hafta) kullanır. Sadece talep süresi baslangic'taki zamanlardan biriyle duruyorsa uygulanır.
  kadroDuzelt: [{ takim: 't03', hafta: 14, eski: { as: ['665900', '510615', '214552', '117624', '196982'], yedek: ['222696', '55533'] },
    yeni: { as: ['665900', '510615', '214552', '117624', '222696'], yedek: ['196982', '55533'] } }],
  talepIstisnalari: { 123649: { baslangic: ['2026-10-31T10:35:14.455Z', '2026-10-30T12:35:14.455Z'], bitis: '2026-10-31T14:35:14.455Z', hafta: 9 } },
};
