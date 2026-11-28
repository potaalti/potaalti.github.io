#!/data/data/com.termux/files/usr/bin/bash
# Acil elle güncelleme (Termux): sistem durduysa her şeyi kontrol eder, günceller ve canlı döngüyü yeniden başlatır.
# Termux'a yazılacak tek satır (ya da kısaca: pota):
#   cd ~/pota-alti-app && git rebase --abort 2>/dev/null; git fetch -q origin && git reset -q --hard origin/main && bash telefon/simdi.sh
# (Önce bu depoyu GitHub'daki son hale getirir: takılı kalmış güncelleme de çözülür.)
# Sırayla: 0) kontroller (internet, GitHub izni, TBF) ✓/✗  1) TBL ve BSL canlı skorlar, TBL verileri (eski TBL deposu)
# 2) BSL Fantezi, puan tablosu, istatistikler (bu depo)  3) Avrupa  4) zamanlanmış görevler ve maç günü canlı döngüsü.
# 2026-11-28: telefon 22 Kasım'dan beri TBL verisi gönderemiyordu ve komut bunu göstermiyordu; artık her adım ✓/✗ yazar.
TBL="$HOME/tbl-fantezi"
APP="$HOME/pota-alti-app"
iyi() { echo "  ✓ $1"; }
kotu() { echo "  ✗ $1"; HATA=1; }
HATA=0

# Kısayol: bundan sonra Termux'ta sadece "pota" yazmak yeter
if ! grep -q "alias pota=" "$HOME/.bashrc" 2>/dev/null; then
  echo "alias pota='cd ~/pota-alti-app && git rebase --abort 2>/dev/null; git fetch -q origin && git reset -q --hard origin/main && bash telefon/simdi.sh'" >> "$HOME/.bashrc"
fi
termux-wake-lock 2>/dev/null  # güncelleme sürerken telefon uyumasın (maç döngüsü kendi kilidini ayrıca tutar)

echo "0/4 Kontroller…"
# Yarıda kalmış git işlemlerinin kilitleri (2026-11-28: TBL deposunda .git/index.lock 6 gün kaldı, hiçbir şey gönderilemedi)
for d in "$TBL" "$APP"; do
  for k in $(find "$d/.git" -maxdepth 3 -name '*.lock' -mmin +1 2>/dev/null); do rm -f "$k" && iyi "Eski git kilidi silindi: ${k#$HOME/}"; done
done
if timeout 20 curl -fsS -o /dev/null https://github.com; then iyi "İnternet"; else kotu "İnternet yok (Wi-Fi / mobil veri açık mı?)"; fi
if [ -d "$TBL/.git" ]; then
  (cd "$TBL" && git rebase --abort 2>/dev/null; git config core.fileMode false; timeout 120 git fetch -q origin && git reset -q --hard origin/main) \
    && iyi "TBL deposu güncel" || kotu "TBL deposu GitHub'dan alınamadı"
  if (cd "$TBL" && timeout 60 git push --dry-run -q origin HEAD:main 2>"$HOME/.pota-push.txt"); then iyi "GitHub'a gönderme izni (TBL)"
  else kotu "GitHub'a gönderme izni yok (TBL): $(tail -n 1 "$HOME/.pota-push.txt")"; fi
  if (cd "$TBL" && timeout 60 python -c "import fetch_tbf as f, sys; sys.exit(0 if f.api('/Team/get-teams-by-leauge?leaugeId=22215') else 1)" 2>/dev/null); then iyi "TBF'ye ulaşılıyor"
  else kotu "TBF'ye ulaşılamıyor (TBF telefonun internetini engelliyor olabilir; Wi-Fi ↔ mobil veri değiştirip tekrar dene)"; fi
else
  kotu "~/tbl-fantezi yok (telefon kurulumu eksik)"
fi
if (cd "$APP" && timeout 60 git push --dry-run -q origin HEAD:main 2>/dev/null); then iyi "GitHub'a gönderme izni (uygulama)"; else kotu "GitHub'a gönderme izni yok (uygulama)"; fi

echo "1/4 TBL ve BSL canlı skorlar, TBL verileri…"
if [ -d "$TBL" ]; then
  bash "$TBL/telefon/guncelle.sh" tam
  if tail -n 6 "$HOME/tbl-guncelle.log" | grep -q "HATA\|fatal\|Gönderilemedi\|Traceback\|Error"; then kotu "TBL güncellemesi başarısız"
  elif tail -n 6 "$HOME/tbl-guncelle.log" | grep -q "GitHub'a gönderildi"; then iyi "TBL verileri gönderildi"
  else iyi "TBL verileri güncel (değişiklik yok)"; fi
  tail -n 4 "$HOME/tbl-guncelle.log" | sed 's/^/     /'
fi
echo "2/4 BSL Fantezi, puan tablosu, istatistikler… (birkaç dakika sürebilir)"
bash "$APP/telefon/guncelle.sh" tam
if tail -n 3 "$HOME/pota-alti-guncelle.log" | grep -q "gönderilemedi\|alınamadı\|üretilemedi"; then kotu "Uygulama verileri: sorun var"; else iyi "Uygulama verileri"; fi
tail -n 3 "$HOME/pota-alti-guncelle.log" | sed 's/^/     /'
echo "3/4 Avrupa…"
python "$APP/veri/avrupa_dongu.py" tek --ad telefon --hep 2>&1 | tail -n 1 | sed 's/^/     /'

echo "4/4 Zamanlanmış görevler ve canlı döngü…"
# Görevler yeniden kurulur (Android uyuturken düşürmüş olabilir; aynı numarayla kurmak eskisinin yerine geçer)
if command -v termux-job-scheduler >/dev/null; then
  [ -f "$TBL/telefon/guncelle.sh" ] && termux-job-scheduler --job-id 1 --script "$TBL/telefon/guncelle.sh" \
    --period-ms 900000 --network any --persisted true >/dev/null 2>&1
  termux-job-scheduler --job-id 2 --script "$APP/telefon/guncelle.sh" --period-ms 900000 --network any --persisted true >/dev/null 2>&1
  n=$(termux-job-scheduler --pending 2>/dev/null | grep -c 'Job')
  if [ "$n" -ge 2 ]; then iyi "Zamanlanmış görevler ($n)"; else kotu "Zamanlanmış görevler kurulamadı (Termux:API uygulaması kurulu mu?)"; fi
else
  kotu "termux-job-scheduler yok (Termux:API kurulu değil: pkg install termux-api)"
fi
# Takılı kalmış eski döngü varsa durdurulur, maç günüyse yenisi arka planda başlar (telefon maçlar bitene kadar uyanık kalır)
if [ -f "$HOME/.tbl-mac-dongusu.pid" ]; then
  pkill -P "$(cat "$HOME/.tbl-mac-dongusu.pid")" 2>/dev/null; kill "$(cat "$HOME/.tbl-mac-dongusu.pid")" 2>/dev/null
  rm -f "$HOME/.tbl-mac-dongusu.pid"
fi
if [ -f "$TBL/telefon/guncelle.sh" ]; then
  nohup bash "$TBL/telefon/guncelle.sh" > /dev/null 2>&1 &
  sleep 5
  if [ -f "$HOME/.tbl-mac-dongusu.pid" ]; then iyi "Maç günü: canlı döngü çalışıyor (dakikada bir)"; else echo "  · Şu an maç penceresi yok; maç gününde kendiliğinden başlar"; fi
fi
termux-wake-unlock 2>/dev/null
echo
if [ $HATA = 0 ]; then echo "BİTTİ ✓ Her şey çalışıyor. 1-2 dakika içinde uygulamada görünür."
else echo "BİTTİ ama ✗ olan satırlar var. Bu ekranın görüntüsünü Claude'a gönder."; fi
echo "Termux'u kapatma (Exit'e basma); arka planda açık kalsın."
