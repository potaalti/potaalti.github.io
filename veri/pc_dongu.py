"""Bilgisayar veri döngüsü (Windows Görev Zamanlayıcı): telefonun işlerinin bilgisayardaki karşılığı. Bilgisayar açıkken asıl
kaynak budur; telefon ve GitHub yedektir. Telefon, son 2 dakikada '(pc)' etiketli gönderim görünce canlı turunu atlar; görmezse (bilgisayar
kapalı, uykuda ya da internetsiz) kendisi günceller.

Üst üste basmaz: her iş kendi kopyasında GitHub'daki son hali alır (git reset), veriyi üretir, değişiklik varsa '(pc)'
etiketiyle gönderir; o arada başkası (telefon, GitHub) göndermişse son hali alıp yeniden üretir.

  python veri/pc_dongu.py canli    dakikada bir: TBL ve BSL canlı skor ve VP (maç saatinde dakikada iki tur; değilse
                                   internete çıkmadan biter), Avrupa (Türkiye saatiyle 18:00–02:00), TBL maç günü YouTube maç yayınları (20
                                   dakikada bir ve her maçtan 1-2 dakika önce)
  python veri/pc_dongu.py gunluk   15 dakikada bir, zamanı gelen işler (Türkiye saati; o saat kaçtıysa açılınca bir kez):
      TBL ve BSL verilerinin tamamı (TBL takım kadroları dahil), istatistik liderleri, seyirci, oyuncu fotoğrafı ve
      takım logoları: 08, 13, 18, 23
      puan tablosu, takım ve oyuncu istatistikleri: saat başı
      YouTube canlı yayın ve video listesi, TBL maç yayınları (TBF TV, HT Spor): 07'den 23'e iki saatte bir
      TB2L fikstürü, puan durumu, liderleri: sorulacak hafta ya da maç varsa (veri/tb2l.py)
  --is ad1,ad2   zamanına bakmadan yalnızca bu işler (tbl, bsl, avrupa, yayin | veri, istatistik, gunluk, youtube, tb2l, tb2lcanli)
  --kuru         üretir ama göndermez       --kok KLASÖR   kopyaların yeri (varsayılan ~/pota-pc)
Kayıt: ~/pota-pc.log. Kopyalar: ~/pota-pc/<canli|gunluk>/{app,tbl} (çalışma klasörlerine dokunmaz).
"""
import argparse
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

APP_URL = "https://github.com/potaalti/potaalti.github.io.git"
TBL_URL = "https://github.com/potaalti/tbl_fantezi_lig.git"
APP_SEYREK = ["/veri/", "/bsl/", "/site/data/", "/site/bsl/data/", "/site/tbl/data/"]
AVRUPA_SAATLERI = {18, 19, 20, 21, 22, 23, 0, 1}
VERI_SAATLERI = [8, 13, 18, 23]
YOUTUBE_SAATLERI = [7, 9, 11, 13, 15, 17, 19, 21, 23]
PENCERESIZ = 0x08000000 if os.name == "nt" else 0  # Windows'ta git/python penceresi açılmasın
KAYIT = Path.home() / "pota-pc.log"


def tr_simdi():
    return datetime.now(timezone.utc) + timedelta(hours=3)


def log(*x):
    satir = f"{tr_simdi():%Y-%m-%d %H:%M:%S} " + " ".join(str(a) for a in x)
    print(satir)
    with open(KAYIT, "a", encoding="utf-8") as f:
        f.write(satir + "\n")


def kirp():
    try:
        satirlar = KAYIT.read_text(encoding="utf-8").splitlines()[-800:]
        KAYIT.write_text("\n".join(satirlar) + "\n", encoding="utf-8")
    except OSError:
        pass


def calistir(komut, cwd, sure=180):
    return subprocess.run(komut, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                          timeout=sure, creationflags=PENCERESIZ, env={**os.environ, "PYTHONIOENCODING": "utf-8"})


def git(depo, *args, sure=300):
    r = calistir(["git", *args], depo, sure)
    if r.returncode:
        raise RuntimeError(f"git {args[0]}: {(r.stderr or r.stdout).strip()[-300:]}")
    return r.stdout


def hazirla(depo, url, seyrek=None):
    if (depo / ".git").exists():
        return
    log("kopya hazırlanıyor:", depo)
    depo.parent.mkdir(parents=True, exist_ok=True)
    git(depo.parent, "clone", "-q", "--depth", "1", "--filter=blob:none", "--no-checkout", url, str(depo), sure=900)
    if seyrek:
        git(depo, "sparse-checkout", "set", "--no-cone", *seyrek)
    git(depo, "checkout", "-q", "main", sure=900)
    for k, v in (("user.name", "pota-alti-pc"), ("user.email", "pota-alti-pc@users.noreply.github.com"), ("core.fileMode", "false")):
        git(depo, "config", k, v)


def son_hal(depo):
    git(depo, "rebase", "--abort") if (depo / ".git" / "rebase-merge").exists() else None
    git(depo, "fetch", "-q", "--depth", "1", "origin", "main")
    git(depo, "reset", "-q", "--hard", "FETCH_HEAD")


def is_yap(ad, depo, komutlar, ekle, mesaj, kuru):
    """Son hali al, komutları çalıştır, değişiklik varsa gönder; gönderilemezse (başkası araya girdi) baştan, en çok 3 kez."""
    for deneme in range(3):
        son_hal(depo)
        for komut, klasor, sure in komutlar:
            r = calistir([sys.executable, *komut], depo / klasor, sure)
            if r.returncode:
                log(f"{ad}: {' '.join(komut)} hata verdi:", (r.stderr or r.stdout).strip()[-400:])
                return False
        git(depo, "add", "-A", *ekle)
        if calistir(["git", "diff", "--cached", "--quiet"], depo).returncode == 0:
            return True
        if kuru:
            log(f"{ad}: değişiklik var (deneme: gönderilmedi)")
            return True
        git(depo, "commit", "-q", "-m", mesaj)
        r = calistir(["git", "push", "-q", "origin", "HEAD:main"], depo, 180)
        if r.returncode == 0:
            log(f"{ad}: gönderildi")
            return True
        log(f"{ad}: gönderilemedi (deneme {deneme + 1}), başkası göndermiş olabilir: son hal alınıp yeniden üretiliyor")
    log(f"{ad}: gönderilemedi")
    return False


def mac_saatinde(tbl):
    """TBL ya da BSL maç saatinde miyiz (TBL kopyasındaki son veriden; fetch_tbf.py --akilli ile aynı pencere: başlamadan
    10 dakika önceden maç TBF'de kesinleşene kadar, en çok 4 saat)."""
    try:
        maclar = json.loads((tbl / "site" / "data" / "hafta" / "index.json").read_text(encoding="utf-8")).get("macSaatleri", [])
    except (OSError, ValueError):
        return False
    simdi = tr_simdi().replace(tzinfo=None)
    return any(not m.get("bitti") and not m["tarih"].endswith("T00:00:00")
               and datetime.fromisoformat(m["tarih"]) - timedelta(minutes=10) <= simdi <= datetime.fromisoformat(m["tarih"]) + timedelta(hours=4)
               for m in maclar)


def canli(kok, secili, kuru):
    tbl, app = kok / "canli" / "tbl", kok / "canli" / "app"
    hazirla(tbl, TBL_URL)
    hazirla(app, APP_URL, APP_SEYREK)
    bas = time.monotonic()

    def canli_skor():
        if not secili or "tbl" in secili:  # TBL (ve ana uygulamanın BSL maç listesi) canlı skor ve VP; maç saatinde değilse hemen biter
            is_yap("TBL canlı", tbl, [(["fetch_tbf.py", "--akilli"], ".", 300)], ["."], "Veriler güncellendi (pc)", kuru)
        if not secili or "bsl" in secili:  # BSL Fantezi canlı VP
            is_yap("BSL canlı", app, [(["veri_guncelle.py", "--akilli"], "bsl", 300)], ["site/bsl/data"], "BSL canlı veriler güncellendi (pc)", kuru)

    canli_skor()
    if (not secili and tr_simdi().hour in AVRUPA_SAATLERI) or "avrupa" in secili:
        is_yap("Avrupa", app, [(["veri/avrupa.py"], ".", 600)], ["site/data/avrupa"], "Avrupa verileri güncellendi (pc)", kuru)
    if (not secili and yayin_zamani(kok, app)) or "yayin" in secili:
        is_yap("TBL maç yayınları", app, [(["veri/uret.py", "--youtube", "yayin", "--yayin-sayfa", "1"], ".", 120)],
               ["site/data/tbl/yayin.json"], "TBL maç yayınları güncellendi (pc)", kuru)
    # Maç saatinde dakikada iki tur (2026-11-21, kullanıcı: her alanda en hızlısı): ilk tur 25 sn'den kısa sürdüyse dakikanın
    # yarısında canlı skorlar bir kez daha. Görev Zamanlayıcı en sık dakikada bir başlatır; ikinci tur bir sonraki başlatmaya
    # taşmasın diye uzun turda atlanır. GitHub'ın yayın sırası yalnızca en son bekleyeni tuttuğundan yayınlar birikmez.
    if not secili and mac_saatinde(tbl):
        gecen = time.monotonic() - bas
        if gecen < 25:
            time.sleep(30 - gecen)
            canli_skor()


def yayin_zamani(kok, app):
    """TBL maç günü YouTube'da maç yayınları aranır mı: ilk maçtan 3 saat önceden son maçtan 2,5 saat sonrasına kadar 20 dakikada
    bir, ayrıca her maçın başlamasından 1-2 dakika önce (TBF TV ve HT Spor yayını son anda açabiliyor). Yapılanlar kok/yayin.json'da."""
    try:
        maclar = json.loads((app / "site" / "data" / "tbl" / "takimlar.json").read_text(encoding="utf-8"))["maclar"]
    except (OSError, ValueError, KeyError):
        return False
    simdi = tr_simdi().replace(tzinfo=None)
    bugun = [datetime.fromisoformat(m["tarih"]) for m in maclar
             if m["tarih"].startswith(f"{simdi:%Y-%m-%d}") and not m["tarih"].endswith("T00:00:00")]
    if not bugun:
        return False
    anahtar = None
    if any(timedelta(0) < b - simdi <= timedelta(minutes=2, seconds=30) for b in bugun):
        anahtar = f"once-{min(b for b in bugun if b > simdi):%Y-%m-%d-%H%M}"
    elif min(bugun) - timedelta(hours=3) <= simdi <= max(bugun) + timedelta(hours=2, minutes=30):
        anahtar = f"{simdi:%Y-%m-%d-%H}-{simdi.minute // 20}"
    yol = kok / "yayin.json"
    try:
        yapilan = json.loads(yol.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        yapilan = []
    if not anahtar or anahtar in yapilan:
        return False
    yol.write_text(json.dumps((yapilan + [anahtar])[-60:]), encoding="utf-8")
    return True


def zamani_gelen(durum, ad, saatler):
    """Bugünün o ana kadarki son dilimi yapılmadıysa dilim anahtarı (ör. '2026-11-13-18'), yoksa None."""
    simdi = tr_simdi()
    if saatler == "saatlik":
        dilim = f"{simdi:%Y-%m-%d-%H}"
    else:
        gecen = [s for s in saatler if s <= simdi.hour]
        if not gecen:
            return None
        dilim = f"{simdi:%Y-%m-%d}-{gecen[-1]:02d}"
    return None if durum.get(ad) == dilim else dilim


def tb2l_gerekli(app):
    """TB2L'de sorulacak hafta var mı ve TBF açık mı (internete çıkmadan: veri/tb2l.py gerekli, veri/tbf_fren.py)."""
    try:
        r = calistir([sys.executable, "-c", "import sys, time; sys.path.insert(0, 'veri'); import tb2l, tbf_fren as f; "
                      "k = f._oku(f.KLASOR / 'durum.json', {}).get('kapali', 0) > time.time(); "
                      "sys.exit(0 if not k and tb2l.gerekli() else 1)"], app, 60)
        return r.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def tb2l_canli(app, bitis, kuru):
    """TB2L canlı skoru (kullanıcı 2026-12-30, ikinci planda): BSL/TBL'nin dakikalık görevini bekletmesin diye 15 dakikalık görevin
    sonunda, sıradaki tetiklemeye kadar döner. Dakikada bir; BSL maçı varken 3 dakikada bir (aynı depoya BSL canlısı da gönderiliyor)."""
    sor = ("import sys; sys.path.insert(0, 'veri'); import tb2l; "
           "sys.exit(0 if not tb2l.canli_maclar(tb2l.oku()) else 13 if tb2l.buyukler_oynuyor(ligler=('bsl',)) else 11)")
    while True:
        dakika = {11: 1, 13: 3}.get(calistir([sys.executable, "-c", sor], app, 60).returncode)
        if not dakika:  # izlenecek maç yok (ya da betik hata verdi)
            return
        tur = time.monotonic()
        is_yap("TB2L canlı", app, [(["veri/tb2l.py", "--canli"], ".", 120)], ["site/data/tb2l.json"], "TB2L canlı skor (pc)", kuru)
        bekle = max(5, dakika * 60 - (time.monotonic() - tur))
        if time.monotonic() + bekle > bitis:
            return
        time.sleep(bekle)


def gunluk(kok, secili, kuru):
    basladi = time.monotonic()
    tbl, app = kok / "gunluk" / "tbl", kok / "gunluk" / "app"
    hazirla(tbl, TBL_URL)
    hazirla(app, APP_URL, APP_SEYREK)
    durum_yol = kok / "durum.json"
    try:
        durum = json.loads(durum_yol.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        durum = {}
    dilim = {"veri": zamani_gelen(durum, "veri", VERI_SAATLERI), "gunluk": zamani_gelen(durum, "gunluk", VERI_SAATLERI),
             "istatistik": zamani_gelen(durum, "istatistik", "saatlik"), "youtube": zamani_gelen(durum, "youtube", YOUTUBE_SAATLERI)}
    yap = {ad: (ad in secili) if secili else bool(d) for ad, d in dilim.items()}
    kaynak = str(tbl / "site" / "data")  # puan tablosu ve istatistikler bilgisayardaki TBL kopyasından (sitenin yayınını beklemeden)

    def bitti(ad, tamam):
        if tamam and dilim[ad] and not secili:
            durum[ad] = dilim[ad]
            durum_yol.write_text(json.dumps(durum, indent=1), encoding="utf-8")

    if yap["veri"]:
        log("TBL ve BSL verilerinin tamamı güncelleniyor")
        # --kadrolar: TBF takım kadroları da her seferinde (transferler aynı gün görünsün; telefonun 2026-11-14 12:12'de
        # çektiği eski kadrolar transferleri geri almıştı)
        t1 = is_yap("TBL tam", tbl, [(["fetch_tbf.py", "--kadrolar"], ".", 1500)], ["."], "Veriler güncellendi (pc)", kuru)
        t2 = is_yap("BSL tam", app, [(["veri_guncelle.py"], "bsl", 1800)], ["site/bsl/data"], "BSL verileri güncellendi (pc)", kuru)
        bitti("veri", t1 and t2)
    if yap["gunluk"] or yap["istatistik"]:
        son_hal(tbl)
        ek = ["--gunluk"] if yap["gunluk"] else []
        tamam = is_yap("İstatistikler" + (" (liderler, seyirci, fotoğraflar)" if ek else ""), app,
                       [(["veri/uret.py", "--kaynak", kaynak, "--youtube", "hayir", *ek], ".", 1800)],
                       ["site/data", "site/tbl/data"], "İstatistikler güncellendi (pc)", kuru)
        bitti("istatistik", tamam)
        if ek:
            bitti("gunluk", tamam)
    if (not secili and tb2l_gerekli(app)) or "tb2l" in secili:
        is_yap("TB2L", app, [(["veri/tb2l.py"], ".", 300)], ["site/data", "veri"], "TB2L güncellendi (pc)", kuru)
    if yap["youtube"]:
        bitti("youtube", is_yap("YouTube", app, [(["veri/uret.py", "--youtube", "sadece"], ".", 300)],
                                ["site/data/youtube.json", "site/data/tbl/yayin.json"], "YouTube listesi güncellendi (pc)", kuru))
    if not secili or "tb2lcanli" in secili:
        tb2l_canli(app, basladi + 14 * 60, kuru)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mod", choices=["canli", "gunluk"])
    ap.add_argument("--kok", default=str(Path.home() / "pota-pc"))
    ap.add_argument("--is", dest="isler", default="")
    ap.add_argument("--kuru", action="store_true")
    a = ap.parse_args()
    secili = {x for x in a.isler.split(",") if x}
    kok = Path(a.kok)
    try:
        (canli if a.mod == "canli" else gunluk)(kok, secili, a.kuru)
    except Exception as e:  # noqa: BLE001 - bir tur başarısız olursa sonraki tetiklemede yeniden denenir
        log(f"{a.mod}: hata:", e)
    finally:
        kirp()


if __name__ == "__main__":
    main()
