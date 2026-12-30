"""Pota Altı App veri üreticisi.

TBL Fantezi Ligi sitesinin yayınladığı TBL ve BSL verisinden (maç listeleri ve kutu skorlar) uygulamanın
herkese açık bölümü için özet dosyaları üretir:

  site/data/meta.json                ligler, güncel haftalar, güncelleme zamanı
  site/data/<lig>/tablo.json         takım puan tablosu (G/M, sayı averajı, son 5 maç)
  site/data/<lig>/oyuncu-ileri.json  oyuncuların FIBA istatistikleri (boyalı alan, basket faul, clutch, asist ikilileri…; maç başına bir kez)
  site/data/<lig>/dizilis.json       takımların sahadaki 5'lileri: süre, atılan, yenilen (takım sayfasında en verimli 2'li–5'liler)
  site/data/<lig>/liderler.json      istatistik liderleri (maç başı ortalamalar, toplam +/-; --gunluk ile, günde 2 kez)
  site/data/<lig>/oyuncular.json     bütün oyuncuların sezon ortalamaları
  site/data/<lig>/takimlar.json      takımların maç başı istatistikleri, kadroları ve maçları
  site/data/<lig>/oyuncu/<id>.json   oyuncunun maç maç istatistikleri
  site/data/<lig>/takim-istatistik.json  biten maçlarda oyuncuya yazılmayan takım istatistikleri (TBF'den)
  site/data/<lig>/gorsel.json, foto/, logo/  oyuncu fotoğrafları ve takım logoları (TBF'den; --gunluk ile, haftanın ödülleri için)
  site/data/<lig>/rekorlar.json      sezon rekorları (tek maç, double-double, takım rekorları); rekorlar50.json: aramada ilk 50;
                                     rekorlaryerli.json: yerli oyuncularınki
  site/data/<lig>/seyirci.json       biten maçların seyirci sayıları (TBF'den; --gunluk ile, Cumartesi–Salı)
                                     (salon doluluğu için kapasiteler elle: site/data/salonlar.json, maç salonu takimlar.json'da)
  site/data/youtube.json             Pota Altı YouTube kanalının son canlı yayınları ve son videoları

Kaynak dosyalar internetten okunur; biten maçların kutu skorları cache/ klasöründe saklanır (bir daha indirilmez).
  python veri/uret.py            # kaynak: https://potaalti.github.io/tbl_fantezi_lig/data
  python veri/uret.py --kaynak C:/.../tbl-fantezi/site/data   # yerel kopyadan
"""
import argparse
import gzip
import json
import math
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import tbf_fren

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "site" / "data"
CACHE = KOK / "cache"
VARSAYILAN_KAYNAK = "https://potaalti.github.io/tbl_fantezi_lig/data"
LIGLER = {"tbl": "Türkiye Basketbol Ligi", "bsl": "Basketbol Süper Ligi"}
# Pota Altı YouTube kanalı (youtube.com/@potaaltitv)
YOUTUBE = {"id": "UCIkf6xlbhB23cSYr57ltiPA", "kullanici": "potaaltitv", "ad": "Pota Altı"}
TARAYICI = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"


def ad_kucult(ad, turk):
    """'HALİL İBRAHİM ATEŞ' -> 'Halil İbrahim Ateş', 'DESHON DAVION TAYLOR' -> 'Deshon Davion Taylor'."""
    def kelime(k):
        if turk:
            k = k.replace("I", "ı").replace("İ", "i")
        k = k.lower()
        return "-".join((x[:1].replace("i", "İ").upper() if turk else x[:1].upper()) + x[1:] for x in k.split("-"))
    return " ".join(kelime(k) for k in ad.split())


def ikili_sirala(lig, tablo, biten):
    """Eşitlik (kullanıcı 2026-12-04): eşit takımlar kendi aralarındaki iki maçı da oynadıysa ikili sıralama (aralarındaki
    galibiyet, sonra aralarındaki averaj ve atılan), oynamadıysa genel averaj. site/app.js ikiliSirala ile aynı."""
    def ana(x):
        return (x["g"] / x["o"] if x["o"] else 0) if lig == "tbl" else (x["g"], -x["m"])

    sonuc, i = [], 0
    while i < len(tablo):
        j = i
        while j < len(tablo) and ana(tablo[j]) == ana(tablo[i]):
            j += 1
        grup = tablo[i:j]
        if len(grup) > 1:
            ids = {t["id"] for t in grup}
            ara = [m for m in biten if m["ev"] in ids and m["dep"] in ids]
            ciftler = {}
            for m in ara:
                ciftler[frozenset((m["ev"], m["dep"]))] = ciftler.get(frozenset((m["ev"], m["dep"])), 0) + 1
            if all(ciftler.get(frozenset((a["id"], b["id"])), 0) >= 2 for k, a in enumerate(grup) for b in grup[k + 1:]):
                ic = {t: [0, 0, 0] for t in ids}  # galibiyet, averaj, atılan
                for m in ara:
                    es, ds = sayi(m["evSkor"]), sayi(m["depSkor"])
                    ic[m["ev" if es > ds else "dep"]][0] += 1
                    ic[m["ev"]][1] += es - ds
                    ic[m["dep"]][1] += ds - es
                    ic[m["ev"]][2] += es
                    ic[m["dep"]][2] += ds
                grup = sorted(grup, key=lambda x: (-ic[x["id"]][0], -ic[x["id"]][1], -ic[x["id"]][2], -x["averaj"], -x["atilan"]))
        sonuc += grup
        i = j
    return sonuc

def kutu_tam(kutu):
    """Biten maçın kutu skoru eksiksiz mi; eksikse cache'te tutulmaz, sonraki turda yeniden okunur (2026-12-28):
    - iki takımda da oyuncuların sayıları toplamı takımın skoru olmalı: TBF bir takımın istatistiklerini geç girebiliyor
      (12 Aralık iLab - TED: TED'in bütün oyuncuları 0 kalmıştı)
    - TBF kimliği henüz gelmemiş oyuncu ("fiba-...") olmamalı: kimliği gelince istatistiği oyuncuya yazılsın"""
    for taraf in ("ev", "dep"):
        t = kutu.get(taraf) or {}
        liste = t.get("oyuncular") or []
        if not liste or sum(sayi(o.get("sayi")) for o in liste) != sayi(t.get("skor")) or any(str(o["id"]).startswith("fiba-") for o in liste):
            return False
    return True


def oku(kaynak, yol, kalici=False, tam=None):
    """Kaynaktan JSON okur. kalici: değişmeyecek dosya (biten maçın kutu skoru), cache'ten okunur. tam(veri) False ise (eksik dosya)
    cache'teki kullanılmaz ve cache'e yazılmaz: tamamlanana kadar her seferinde kaynaktan okunur."""
    cache_yol = CACHE / yol
    if kalici and cache_yol.exists():
        veri = json.loads(cache_yol.read_text(encoding="utf-8"))
        if tam is None or tam(veri):
            return veri
    if kaynak.startswith("http"):
        for deneme in range(3):
            try:
                istek = urllib.request.Request(f"{kaynak}/{yol}?t={int(time.time())}", headers={"User-Agent": "PotaAltiApp"})
                with urllib.request.urlopen(istek, timeout=30) as y:
                    veri = json.loads(y.read().decode("utf-8"))
                break
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return None
                if deneme == 2:
                    raise
                time.sleep(2)
            except OSError:
                if deneme == 2:
                    raise
                time.sleep(2)
    else:
        dosya = Path(kaynak) / yol
        if not dosya.exists():
            return None
        veri = json.loads(dosya.read_text(encoding="utf-8"))
    if kalici and (tam is None or tam(veri)):
        cache_yol.parent.mkdir(parents=True, exist_ok=True)
        cache_yol.write_text(json.dumps(veri, ensure_ascii=False), encoding="utf-8")
    return veri


def yaz(yol, veri):
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(json.dumps(veri, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


# Takım istatistikleri (takım ribaundu, takım top kaybı, takım faulü) kaynak kutu skorlarda yok: TBF'nin maç istatistiğinden
TBF_API = "https://www.tbf.org.tr/api"
TURKIYE = timezone(timedelta(hours=3))
TBF_SAYFA = {"tbl": "https://www.tbf.org.tr/ligler/tbl-2026-2027/maclar", "bsl": "https://www.tbf.org.tr/ligler/bsl-2026-2027/maclar"}
TAKIM_ALANLARI = {"hr": "offensiveRebounds", "sr": "defensiveRebounds", "rib": "totalRebounds", "tk": "turnovers", "faul": "fouls"}
TAKIM_FIBA = {"hr": "tot_sReboundsTeamOffensive", "sr": "tot_sReboundsTeamDefensive", "rib": "tot_sReboundsTeam",
              "tk": "tot_sTurnoversTeam", "faul": "tot_sFoulsTeam"}


def takim_istatistik_uret(lig, maclar, en_fazla=80):
    """Biten maçların takım istatistiklerini çıktı dosyasına ekler; dosyadaki maçlar bir daha çekilmez. TBF istatistiği
    henüz yayınlamadıysa maç atlanır, sonraki çalışmada yeniden denenir. Bir çalışmada en fazla en_fazla maç çekilir."""
    yol = CIKTI / lig / "takim-istatistik.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    eksik = [m for m in maclar if m["durum"] == "bitti" and str(m["id"]) not in kayit][:en_fazla]
    kalan = []
    for i, m in enumerate(eksik):
        try:
            veri = tbf_getir(lig, f"/Match/mac-istatistik?matchId={m['id']}")
        except Exception as e:  # noqa: BLE001 - TBF'ye ulaşılamazsa FIBA'dan
            print(f"{lig}: takım istatistiği TBF'den alınamadı ({m['id']}):", e)
            kalan += eksik[i:]
            break
        ev, dep = veri.get("homeTeamStats"), veri.get("awayTeamStats")
        if not ev or not dep:
            kalan.append(m)
            continue
        kayit[str(m["id"])] = {t: {k: sayi(d.get(a)) for k, a in TAKIM_ALANLARI.items()} for t, d in (("ev", ev), ("dep", dep))}
    # FIBA aynı sayıları veriyor (2026-12-28: 128 TBL maçında 1280 değerin hepsi aynı)
    fiba_no = fiba_numaralari(lig, kalan) if kalan else {}
    for m in kalan:
        k = str(m["id"])
        if not fiba_no.get(k):
            continue
        try:
            tm = fiba_veri(fiba_no[k]).get("tm") or {}
        except Exception as e:  # noqa: BLE001 - sonraki çalışmada yeniden denenir
            print(f"{lig}: takım istatistiği FIBA'dan alınamadı ({k}):", e)
            break
        if "1" in tm and "2" in tm:
            kayit[k] = {t: {a: sayi(tm[n].get(f)) for a, f in TAKIM_FIBA.items()} for t, n in (("ev", "1"), ("dep", "2"))}
    if eksik or not yol.exists():
        yaz(yol, kayit)


FIBA_URL = "https://fibalivestats.dcd.shared.geniussports.com/data/{}/data.json"

_fiba_bellek = {}


def fiba_veri(no):
    """Maçın FIBA dosyası; bir çalışmada aynı maç bir kez indirilir (gelişmiş istatistik, şut bölgesi, skor farkı, seyirci... ortak)."""
    if no not in _fiba_bellek:
        if len(_fiba_bellek) >= 30:  # telefonun belleği dolmasın
            _fiba_bellek.clear()
        req = urllib.request.Request(FIBA_URL.format(no), headers={"User-Agent": TARAYICI, "Accept-Encoding": "gzip"})
        with urllib.request.urlopen(req, timeout=30) as yanit:
            ham = yanit.read()
            _fiba_bellek[no] = json.loads(gzip.decompress(ham) if yanit.headers.get("Content-Encoding") == "gzip" else ham)
        time.sleep(0.3)
    return _fiba_bellek[no]


KAYNAK = None  # main'de --kaynak


def yedek_maclar(lig, h):
    """Haftanın maçları {maç: FIBA numarası}, TBF'ye gitmeden: BSL'de sitedeki maç listesi, TBL'de eski TBL deposunun TBF yedeği."""
    try:
        if lig == "bsl":
            liste = json.loads((KOK / "site" / "bsl" / "data" / "maclar" / f"{h}.json").read_text(encoding="utf-8"))["maclar"]
            return {str(m["id"]): m.get("fiba") for m in liste}
        ad = f"cache/tbf-yedek/Match_get_all_matches_for_filter_ActivityId_{TBF_LIG[lig]}_WeekFilter_{h}_Page_1_PageSize_1.json"
        if KAYNAK and not KAYNAK.startswith("http"):
            liste = json.loads((Path(KAYNAK).resolve().parents[1] / ad).read_text(encoding="utf-8"))
        else:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/potaalti/tbl_fantezi_lig/main/{ad}", timeout=30) as yanit:
                liste = json.load(yanit)
        return {str(m["matchId"]): m.get("genuisId") for m in liste}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def fiba_numaralari(lig, maclar):
    """Maçların FIBA numaraları {maç: no}; bulunan fiba-no.json'da saklanır. Sıra: dosya, depodaki yedek listeler, TBF. TBF maçı
    numarasız veriyorsa değer None (FIBA verisi yok). 2026-12-28: numara yalnız TBF'den soruluyordu; TBF 403 verince son haftanın
    gelişmiş istatistikleri, şut bölgeleri ve skor farkı grafikleri boş kaldı."""
    yol = CIKTI / lig / "fiba-no.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    bos, degisti = {}, False
    for h in sorted({m["hafta"] for m in maclar if str(m["id"]) not in kayit}):
        for k, no in yedek_maclar(lig, h).items():
            if no and k not in kayit:
                kayit[k], degisti = no, True
        if all(str(m["id"]) in kayit for m in maclar if m["hafta"] == h):
            continue
        try:
            for x in tbf_getir(lig, f"/Match/get-all-matches-for-filter?ActivityId={TBF_LIG[lig]}&WeekFilter={h}&Page=1&PageSize=-1") or []:
                if x.get("genuisId"):
                    kayit[str(x["matchId"])], degisti = x["genuisId"], True
                else:
                    bos[str(x["matchId"])] = None
        except Exception as e:  # noqa: BLE001 - TBF'ye ulaşılamazsa sonraki çalışmada
            print(f"{lig}: {h}. hafta maç listesi alınamadı:", e)
    if degisti:
        yaz(yol, kayit)
    return {**bos, **kayit}



def fiba_ileri(tm):
    """Maç sayfasındaki gelişmiş takım istatistikleri (FIBA takım toplamlarından). Canlı maçta aynısını eski TBL sitesinin
    fetch_tbf.py'si kutu skora yazar (fiba_ileri): alanlar ikisinde aynı kalmalı. lider: önde geçen süre (saniye)."""
    s = lambda k: int(round(float(tm.get(k) or 0)))  # noqa: E731
    return {"tks": s("tot_sPointsFromTurnovers"), "hh": s("tot_sPointsFastBreak"), "is": s("tot_sPointsSecondChance"),
            "ba": s("tot_sPointsInThePaint"), "benc": s("tot_sBenchPoints"), "fark": s("tot_sBiggestLead"),
            "seri": s("tot_sBiggestScoringRun"), "lider": int(round(float(tm.get("tot_sTimeLeading") or 0) * 60)),
            "degisim": s("tot_sLeadChanges"), "esitlik": s("tot_sTimesScoresLevel")}


def ileri_istatistik_uret(lig, maclar, en_fazla=60):
    """Biten maçların gelişmiş takım istatistikleri (FIBA LiveStats, maç başına bir kez; dosyadaki maç bir daha çekilmez).
    FIBA maç numarası TBF'nin haftalık maç listesinden (genuisId) alınır; numarası olmayan maç null yazılır, tekrar sorulmaz.
    Şut haritası ve sayı sayı akış kullanıcı isteğiyle alınmaz (tahmin için yalnız şut bölgesi özeti: sut_bolge_uret)."""
    yol = CIKTI / lig / "ileri-istatistik.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    # Koç sonradan eklendi (2026-11-12): koçu olmayan eski kayıtlar da bir kez yeniden çekilir
    eksik = [m for m in maclar if m["durum"] == "bitti" and (str(m["id"]) not in kayit
                                                            or (kayit[str(m["id"])] and "koc" not in kayit[str(m["id"])]["ev"]))][:en_fazla]
    fiba_no = fiba_numaralari(lig, eksik)
    degisti = False
    for m in eksik:
        k = str(m["id"])
        if k not in fiba_no:
            continue
        if not fiba_no[k]:
            kayit[k], degisti = None, True
            continue
        try:
            d = fiba_veri(fiba_no[k])
        except Exception as e:  # noqa: BLE001 - sonraki çalışmada yeniden denenir
            print(f"{lig}: gelişmiş istatistik alınamadı ({k}):", e)
            break
        tm = d.get("tm") or {}
        if "1" not in tm or "2" not in tm:
            continue
        kayit[k], degisti = {"ev": {**fiba_ileri(tm["1"]), "koc": tm["1"].get("coach") or None},
                             "dep": {**fiba_ileri(tm["2"]), "koc": tm["2"].get("coach") or None}}, True
    if degisti or not yol.exists():
        yaz(yol, kayit)


# Şut bölgeleri (maç tahmininin zaaf eşleşmesi için, kullanıcı 2026-12-19: "en çok kısadan sayı yiyordur, karşısı kısa
# ağırlıklıdır"). Şut haritasının kendisi tutulmaz: maç başına forma numarası → bölge → [isabet, deneme].
# FIBA koordinatı: x saha boyu, y eni (0-100); pota x 5,625 / 94,375, y 50. Sınırlar 209 maçın dağılımından:
# k kısa (2,5 m içi ya da turnike/smaç/tip-in), o orta (diğer ikilik), kc köşe üçlük, u diğer üçlük
YAKIN_SUT = {"layup", "drivinglayup", "reverselayup", "dunk", "alleyoop", "alleyoopdunk", "tipin", "tipinlayup", "tipindunk",
             "putback", "putbackdunk", "putbacklayup", "eurostep"}


def sut_bolgesi(s):
    x, y = float(s.get("x") or 0), float(s.get("y") or 0)
    dx = abs(x - (94.375 if x > 50 else 5.625)) / 100 * 28
    dy = abs(y - 50) / 100 * 15
    if s.get("actionType") == "3pt":
        return "kc" if dy >= 6.0 and dx < 2.5 else "u"
    return "k" if math.hypot(dx, dy) < 2.5 or s.get("subType") in YAKIN_SUT else "o"


def sut_bolge_ozeti(d):
    """FIBA data.json → {"ev": {formaNo: {bölge: [isabet, deneme]}}, "dep": {...}} (tm 1 ev sahibi)."""
    tm = d.get("tm") or {}
    if "1" not in tm or "2" not in tm:
        return None
    sonuc = {}
    for t, yan in (("1", "ev"), ("2", "dep")):
        oy = {str(p.get("pno")): str(p.get("shirtNumber") or "") for p in (tm[t].get("pl") or {}).values()}
        ozet = {}
        for s in tm[t].get("shot") or []:
            if s.get("actionType") not in ("2pt", "3pt"):
                continue
            no = oy.get(str(s.get("p"))) or str(s.get("shirtNumber") or "")
            b = ozet.setdefault(no, {}).setdefault(sut_bolgesi(s), [0, 0])
            b[0] += 1 if s.get("r") else 0
            b[1] += 1
        sonuc[yan] = ozet
    return sonuc


def sut_bolge_uret(lig, maclar, en_fazla=60):
    """Biten maçların şut bölgesi özeti (data/<lig>/sut-bolge.json), maç başına bir kez; FIBA numarası yoksa null."""
    yol = CIKTI / lig / "sut-bolge.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    eksik = [m for m in maclar if m["durum"] == "bitti" and str(m["id"]) not in kayit][:en_fazla]
    fiba_no = fiba_numaralari(lig, eksik)
    degisti = False
    for m in eksik:
        k = str(m["id"])
        if k not in fiba_no:
            continue
        if not fiba_no[k]:
            kayit[k], degisti = None, True
            continue
        try:
            ozet = sut_bolge_ozeti(fiba_veri(fiba_no[k]))
        except Exception as e:  # noqa: BLE001 - sonraki çalışmada yeniden denenir
            print(f"{lig}: şut bölgeleri alınamadı ({k}):", e)
            break
        if ozet and (ozet["ev"] or ozet["dep"]):
            kayit[k], degisti = ozet, True
    if degisti or not yol.exists():
        yaz(yol, kayit)


# Oyuncuların FIBA istatistikleri (Liderler; kullanıcı 2026-12-23: "en çok basket faul yapan, en çok boyalı alandan sayı bulan",
# sonra "hepsini ekle": clutch, hücum faulü aldırma, asistsiz basket, asist ikilileri, teknik, 4. çeyrek; takım sayfasında en verimli
# 2'li–5'liler). Maç başına bir kez: data/<lig>/oyuncu-ileri-mac.json {maç: özet} (null: FIBA verisi yok; s: özet sürümü, eskiyse
# yeniden çekilir). Sezon: oyuncu-ileri.json (oyuncular, şut bölgeleri, asist ikilileri, takımlar) ve dizilis.json (takımların 5'lileri).
# TBF kimliği kutu skordaki forma numarasıyla eşlenir.
# ba boyalı alan, hh hızlı hücum, is ikinci şans, tks top kaybından sayı, and1 basket faul (isabetli şut + şut faulü + tek serbest
# atış; aynı saniyede), and1v basket faul veren (o faulü yapan savunmacı), smac smaç, fy faul yaptırma, bly blok yeme,
# cs clutch sayı (4. çeyrek ya da uzatmada son 5 dakika, fark 5 ve altıyken), csi/csd clutch isabetli/denenen şut (2+3),
# ch hücum faulü aldırma, asl/asz asistli/asistsiz isabetli şut, tf teknik faul, c4 4. çeyrek sayısı
OYUNCU_ILERI = ["ba", "hh", "is", "tks", "and1", "and1v", "smac", "fy", "bly", "cs", "csi", "csd", "ch", "asl", "asz", "tf", "c4"]
OYUNCU_ILERI_SURUM = 2
SMAC = {"dunk", "alleyoopdunk", "tipindunk", "putbackdunk"}
TAKIM_TEKNIK = {"technical", "coachTechnical", "benchTechnical"}


def forma_no(x):
    x = str(x or "").strip()
    return str(int(x)) if x.isdigit() else x


def fiba_saniye(e, normal=600, uzatma=300):
    """Olayın maç başından saniyesi (FIBA clock: periyotta kalan süre "MM:SS:cc")."""
    try:
        per = int(e.get("period") or 1)
        dk, sn = (int(float(x)) for x in str(e.get("clock") or "0:0").split(":")[:2])
    except ValueError:
        return None
    kalan = dk * 60 + sn
    if e.get("periodType") == "OVERTIME":
        n = per - 4 if per > 4 else per
        return 4 * normal + n * uzatma - kalan, kalan
    return (per - 1) * normal + normal - kalan, kalan


def oyuncu_ileri_ozeti(d):
    """FIBA data.json → {"s", "ev": {formaNo: [...]}, "dep", "asist": {ev|dep: {asistçi: {atan: n}}}, "takim": {ev|dep: {...}},
    "dizilis": {ev|dep: [[5 forma], saniye, atılan, yenilen]}} (tm 1 ev sahibi); maç bitmemişse ya da akış eksikse None."""
    # Akış eskiden yeniye: FIBA'nın sırası ters çevrilip zamana göre (dönem, geçen süre) kararlı sıralanır (2026-12-23: bazı
    # maçlarda akışın parçaları karışık sırada geliyor; düzgün maçlarda sıra değişmez)
    def sira(e):
        per = int(e.get("period") or 0) + (4 if e.get("periodType") == "OVERTIME" and int(e.get("period") or 0) <= 4 else 0)
        try:
            dk, sn, cs = (int(x) for x in str(e.get("clock") or "0:0:0").split(":"))
        except ValueError:
            dk = sn = cs = 0
        return per, -(dk * 6000 + sn * 100 + cs)
    tm, akis = d.get("tm") or {}, sorted(reversed(d.get("pbp") or []), key=sira)
    if "1" not in tm or "2" not in tm or not akis:
        return None
    # Maç sonu kaydı olmayan maçlar (FIBA akışı "game end"siz kalmış): 4. çeyrek (ya da uzatma) sonu var ve son skor maçın skoruysa
    bitti = any(e.get("actionType") == "game" and e.get("subType") == "end" for e in akis) or (
        any(e.get("actionType") == "period" and e.get("subType") == "end" and int(e.get("period") or 0) >= 4 for e in akis)
        and (str(akis[-1].get("s1")), str(akis[-1].get("s2"))) == (str(tm["1"].get("score")), str(tm["2"].get("score"))))
    if not bitti:
        return None
    normal, uzatma = int(d.get("periodLengthREGULAR") or 10) * 60, int(d.get("periodLengthOVERTIME") or 5) * 60
    yan, no, sonuc = {1: "ev", 2: "dep"}, {}, {"s": OYUNCU_ILERI_SURUM, "ev": {}, "dep": {}}
    asist = {"ev": {}, "dep": {}}
    takim = {y: {"c4": 0, "tf": 0, "ch": 0, "geri": 0} for y in ("ev", "dep")}
    sira = {k: i for i, k in enumerate(OYUNCU_ILERI)}

    def ekle(tno, pno, alan, n=1):
        f = no.get((tno, pno))
        if f:
            sonuc[yan[tno]].setdefault(f, [0] * len(OYUNCU_ILERI))[sira[alan]] += n

    sahada = {1: set(), 2: set()}
    for t in (1, 2):
        for k, p in (tm[str(t)].get("pl") or {}).items():
            f, pno = forma_no(p.get("shirtNumber")), int(p.get("pno") or k)
            if not f:
                continue
            no[(t, pno)] = f
            if p.get("starter"):
                sahada[t].add(pno)
            if str(p.get("sMinutes") or "0:00").strip("0:") == "":
                continue  # süre almadı
            for alan, fiba in (("ba", "sPointsInThePaint"), ("hh", "sPointsFastBreak"), ("is", "sPointsSecondChance"),
                               ("fy", "sFoulsOn"), ("bly", "sBlocksReceived")):
                ekle(t, pno, alan, int(p.get(fiba) or 0))
    asistli = {}  # şutun actionNumber'ı -> (tno, asist yapan pno)
    olay = {str(e.get("actionNumber")): e for e in akis}
    for e in akis:
        if e.get("actionType") == "assist" and e.get("previousAction"):
            try:
                a = (int(e.get("tno") or 0), int(e.get("pno") or 0))
                asistli[int(e["previousAction"])] = a
                atan = olay.get(str(e["previousAction"]))  # asist ikilisi: serbest atışa giden asistler de (FIBA asist sayısıyla aynı)
                b = atan and (int(atan.get("tno") or 0), int(atan.get("pno") or 0))
                if b and b[0] == a[0] and no.get(a) and no.get(b):
                    ad = asist[yan[a[0]]].setdefault(no[a], {})
                    ad[no[b]] = ad.get(no[b], 0) + 1
            except (ValueError, KeyError):
                pass
    dizilis = {1: {}, 2: {}}
    skor, son_t = {1: 0, 2: 0}, 0
    for i, e in enumerate(akis):
        tip, q = e.get("actionType"), set(e.get("qualifier") or [])
        zaman = fiba_saniye(e, normal, uzatma)
        if zaman is not None:
            t_, kalan = zaman
            if t_ > son_t:
                for t in (1, 2):
                    if len(sahada[t]) == 5:
                        x = dizilis[t].setdefault(frozenset(sahada[t]), [0, 0, 0])
                        x[0] += t_ - son_t
                son_t = t_
        else:
            kalan = 999
        try:
            tno, pno = int(e.get("tno") or 0), int(e.get("pno") or 0)
        except ValueError:
            continue
        if tno not in yan:
            continue
        if tip == "substitution":
            (sahada[tno].add if e.get("subType") == "in" else sahada[tno].discard)(pno)
            continue
        if tip in ("2pt", "3pt", "freethrow"):
            puan = {"2pt": 2, "3pt": 3}.get(tip, 1)
            try:
                ger = (e.get("periodType") == "OVERTIME" or int(e.get("period") or 0) >= 4) and kalan <= 300 and abs(skor[1] - skor[2]) <= 5  # şuttan önceki fark
            except ValueError:
                ger = False
            if tip != "freethrow" and ger:
                ekle(tno, pno, "csd")
            if e.get("success"):
                skor[tno] += puan
                rakip = 2 if tno == 1 else 1
                for t, sut_atan in ((tno, True), (rakip, False)):
                    if len(sahada[t]) == 5:
                        x = dizilis[t].setdefault(frozenset(sahada[t]), [0, 0, 0])
                        x[1 if sut_atan else 2] += puan
                takim[yan[rakip]]["geri"] = max(takim[yan[rakip]]["geri"], skor[tno] - skor[rakip])
                if ger:
                    ekle(tno, pno, "cs", puan)
                    if tip != "freethrow":
                        ekle(tno, pno, "csi")
                if e.get("periodType") != "OVERTIME" and str(e.get("period")) == "4":
                    ekle(tno, pno, "c4", puan)
                    takim[yan[tno]]["c4"] += puan
                if "fromturnover" in q:
                    ekle(tno, pno, "tks", puan)
                if tip == "2pt" and e.get("subType") in SMAC:
                    ekle(tno, pno, "smac")
                if tip != "freethrow":
                    a = asistli.get(int(e.get("actionNumber") or -1))
                    if a and a[0] == tno:
                        ekle(tno, pno, "asl")
                    else:
                        ekle(tno, pno, "asz")
        if tip == "foul":
            st = e.get("subType")
            if st in TAKIM_TEKNIK:
                takim[yan[tno]]["tf"] += 1
                if st == "technical" and pno:
                    ekle(tno, pno, "tf")
            if st == "personal" and {"shooting", "1freethrow"} <= q:
                sut = [x for x in akis[max(0, i - 8):i + 8] if x.get("period") == e.get("period") and x.get("clock") == e.get("clock")
                       and x.get("actionType") in ("2pt", "3pt") and x.get("success") and x.get("tno") not in (e.get("tno"), None)]
                if sut:
                    try:
                        ekle(int(sut[0]["tno"]), int(sut[0]["pno"]), "and1")
                    except (KeyError, ValueError):
                        pass
                    ekle(tno, pno, "and1v")
            if st == "offensive":  # faulü aldıran: aynı saniyede rakibin "foulon" kaydı
                for x in akis[max(0, i - 3):i + 4]:
                    if x.get("actionType") == "foulon" and x.get("clock") == e.get("clock") and x.get("tno") not in (e.get("tno"), None):
                        try:
                            ekle(int(x["tno"]), int(x["pno"]), "ch")
                            takim[yan[int(x["tno"])]]["ch"] += 1
                        except (KeyError, ValueError):
                            pass
                        break
    sonuc["asist"], sonuc["takim"] = asist, takim
    sonuc["dizilis"] = {yan[t]: [[sorted(no[(t, p)] for p in k), *v] for k, v in dz.items() if all((t, p) in no for p in k)]
                        for t, dz in dizilis.items()}
    return sonuc


def oyuncu_ileri_uret(lig, maclar, forma, en_fazla=260):
    """Biten maçların oyuncu FIBA istatistikleri (maç başına bir kez) ve sezon toplamları."""
    yol = CIKTI / lig / "oyuncu-ileri-mac.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    eksik = [m for m in maclar if m["durum"] == "bitti" and (str(m["id"]) not in kayit or (
        kayit[str(m["id"])] and kayit[str(m["id"])].get("s") != OYUNCU_ILERI_SURUM))][:en_fazla]
    fiba_no = fiba_numaralari(lig, eksik)
    degisti, hata = False, 0
    for m in eksik:
        k = str(m["id"])
        if not fiba_no.get(k):
            continue
        ozet = None
        for deneme in range(3):  # FIBA arada zaman aşımı veriyor (2026-12-23): maç başına 3 deneme
            try:
                ozet = oyuncu_ileri_ozeti(fiba_veri(fiba_no[k]))
                break
            except Exception as e:  # noqa: BLE001 - sonraki çalışmada yeniden denenir
                if deneme == 2:
                    print(f"{lig}: oyuncu FIBA istatistikleri alınamadı ({k}):", e)
                time.sleep(2)
        time.sleep(0.3)
        if ozet is None:
            hata += 1
            if hata >= 5:
                break  # FIBA'ya ulaşılamıyor: kalanı sonraki çalışmada
            continue
        if ozet and (ozet["ev"] or ozet["dep"]):
            kayit[k], degisti = ozet, True
    if degisti:
        yaz(yol, kayit)
    oyuncu_ileri_topla(lig, maclar, forma, kayit)


def oyuncu_ileri_topla(lig, maclar, forma, kayit):
    """oyuncu-ileri-mac.json'dan sezon toplamları: oyuncu-ileri.json ve dizilis.json."""
    takim_id = {str(m["id"]): {"ev": anahtar(m["ev"]), "dep": anahtar(m["dep"])} for m in maclar}
    toplam, bolge, ikili, takim, dizilis, eslesmeyen = {}, {}, {}, {}, {}, 0
    for mac, ozet in kayit.items():
        if not ozet or mac not in takim_id:
            continue
        for taraf in ("ev", "dep"):
            tid = takim_id[mac][taraf]
            for f, v in (ozet.get(taraf) or {}).items():
                pid = forma.get((mac, taraf, f))
                if not pid:
                    eslesmeyen += 1
                    continue
                t = toplam.setdefault(pid, [0] * (len(OYUNCU_ILERI) + 1))
                t[0] += 1
                for i, x in enumerate(v):
                    t[i + 1] += x
            for a, atanlar in ((ozet.get("asist") or {}).get(taraf) or {}).items():
                for b, n in atanlar.items():
                    pa, pb = forma.get((mac, taraf, a)), forma.get((mac, taraf, b))
                    if pa and pb:
                        ikili[(pa, pb, tid)] = ikili.get((pa, pb, tid), 0) + n
            tk = (ozet.get("takim") or {}).get(taraf)
            rk = (ozet.get("takim") or {}).get("dep" if taraf == "ev" else "ev")
            if tk and rk:
                x = takim.setdefault(tid, {"mac": 0, "c4": 0, "c4y": 0, "tf": 0, "ch": 0, "geri10": 0})
                x["mac"] += 1
                x["c4"] += tk["c4"]
                x["c4y"] += rk["c4"]
                x["tf"] += tk["tf"]
                x["ch"] += tk["ch"]
                m = next((m for m in maclar if str(m["id"]) == mac), None)
                if m and tk["geri"] >= 10:
                    a, b = sayi(m.get("evSkor")), sayi(m.get("depSkor"))
                    if (a > b) == (taraf == "ev"):
                        x["geri10"] += 1  # 10+ sayı geriden gelip kazandı
            for besli, sn, atilan, yenilen in (ozet.get("dizilis") or {}).get(taraf) or []:
                pids = [forma.get((mac, taraf, f)) for f in besli]
                if not all(pids):
                    continue
                x = dizilis.setdefault(tid, {}).setdefault(",".join(sorted(pids)), [0, 0, 0, 0])
                x[0] += sn
                x[1] += atilan
                x[2] += yenilen
                x[3] += 1
    # Şut bölgeleri (sut-bolge.json, aynı forma eşlemesi): {id: {k|o|kc|u: [isabet, deneme]}}
    sb_yol = CIKTI / lig / "sut-bolge.json"
    for mac, ozet in (json.loads(sb_yol.read_text(encoding="utf-8")) if sb_yol.exists() else {}).items():
        for taraf, oy in (ozet or {}).items():
            for f, bolgeler in oy.items():
                pid = forma.get((mac, taraf, forma_no(f)))
                if pid:
                    for b, (i, dd) in bolgeler.items():
                        x = bolge.setdefault(pid, {}).setdefault(b, [0, 0])
                        x[0] += i
                        x[1] += dd
    if eslesmeyen:
        print(f"{lig}: oyuncu FIBA istatistiklerinde forma numarası eşleşmeyen {eslesmeyen} satır")
    # kapsam: [FIBA verisi işlenen maç, biten maç] — sitede kartın notunda "N maçın verisi yok" (kullanıcı 2026-12-23)
    biten = [str(m["id"]) for m in maclar if m["durum"] == "bitti"]
    kapsam = [sum(1 for k in biten if kayit.get(k)), len(biten)]
    yaz(CIKTI / lig / "oyuncu-ileri.json", {
        "alanlar": ["mac", *OYUNCU_ILERI], "kapsam": kapsam, "oyuncular": toplam, "bolge": bolge, "takimlar": takim,
        "ikili": sorted(([a, b, t, n] for (a, b, t), n in ikili.items() if n >= 3), key=lambda x: -x[3])})
    yaz(CIKTI / lig / "dizilis.json", {"kapsam": kapsam, "takimlar": {t: [[k.split(","), *v] for k, v in d.items()] for t, d in dizilis.items()}})


def fiba_fark(d):
    """Skor farkı grafiği: maç başından geçen saniye, skor farkı (ev - deplasman) ve ev sahibinin
    sayısı (kullanıcı 2026-12-28: "skor da yazsın"), sadece skor değişince. sure: toplam
    süre (uzatmalar dahil), simdi: son olayın saniyesi. Canlıda aynısını eski TBL sitesinin fetch_tbf.py'si (fiba_fark)
    kutu skora "fark" olarak yazar: ikisi aynı kalmalı."""
    normal = int(d.get("periodLengthREGULAR") or 10) * 60
    uzatma = int(d.get("periodLengthOVERTIME") or 5) * 60
    noktalar, son, simdi, uzatmalar = [[0, 0, 0]], (0, 0), 0, set()
    for e in reversed(d.get("pbp") or []):
        try:
            per = int(e.get("period") or 1)
            dk, sn = (int(x) for x in str(e.get("clock") or "0:0").split(":")[:2])
            skor = int(e.get("s1") or 0), int(e.get("s2") or 0)
        except ValueError:
            continue
        if e.get("periodType") == "OVERTIME":
            n = per - 4 if per > 4 else per
            uzatmalar.add(n)
            t = 4 * normal + n * uzatma - (dk * 60 + sn)
        else:
            t = per * normal - (dk * 60 + sn)
        simdi = max(simdi, t)
        if skor != son:
            noktalar.append([t, skor[0] - skor[1], skor[0]])
            son = skor
    return {"sure": 4 * normal + len(uzatmalar) * uzatma, "simdi": simdi, "d": noktalar}


# Skor farkı grafiği bu haftalardan itibaren (kullanıcı: geçmiş haftalara gerek yok); site/app.js FARK_ILK_HAFTA ile aynı
FARK_ILK_HAFTA = {"bsl": 7, "tbl": 10}


def fark_akisi_uret(lig, maclar, en_fazla=40):
    """Biten maçların skor farkı grafiği verisi: maç başına bir dosya (data/<lig>/fark/<id>.json), bir kez yazılır."""
    klasor = CIKTI / lig / "fark"

    def skorlu(yol):  # skoru olmayan eski dosyalar (2026-12-28 öncesi) da bir kez yeniden yazılır
        if not yol.exists():
            return False
        eski = json.loads(yol.read_text(encoding="utf-8"))
        return len(eski["d"][-1]) == 3 or eski.get("skorsuz", False)

    eksik = [m for m in maclar if m["durum"] == "bitti" and m["hafta"] >= FARK_ILK_HAFTA[lig]
             and not skorlu(klasor / f"{m['id']}.json")][:en_fazla]
    fiba_no = fiba_numaralari(lig, eksik)
    for m in eksik:
        no = fiba_no.get(str(m["id"]))
        if not no:
            continue
        try:
            d = fiba_veri(no)
        except Exception as e:  # noqa: BLE001 - sonraki çalışmada yeniden denenir
            print(f"{lig}: skor farkı alınamadı ({m['id']}):", e)
            break
        if d.get("pbp"):
            klasor.mkdir(parents=True, exist_ok=True)
            yol, yeni = klasor / f"{m['id']}.json", fiba_fark(d)
            eski = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else None
            # FIBA'nın akışı sonradan yarım kalabiliyor (346325 Trabzonspor–Aliağa): eski tam grafik bozulmaz, skoru yazmaz
            yaz(yol, {**eski, "skorsuz": True} if eski and len(eski["d"]) > len(yeni["d"]) else yeni)


def anahtar(ad):
    """Takım adından adres dostu kimlik: 'FENERBAHÇE BEKO' -> 'fenerbahce-beko'"""
    s = ad.replace("İ", "I").replace("ı", "i").lower()
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def saniye(sure):
    try:
        dk, sn = str(sure or "0:00").split(":")
        return int(dk) * 60 + int(sn)
    except ValueError:
        return 0


def sayi(x):
    try:
        return int(x)
    except (TypeError, ValueError):
        return 0


ALANLAR = ["sayi", "rib", "hr", "sr", "ast", "tc", "blk", "tk", "faul", "vp"]


def tbf_getir(lig, yol):
    return tbf_fren.getir(f"{TBF_API}{yol}", {"User-Agent": TARAYICI, "Accept": "application/json", "Referer": TBF_SAYFA[lig]}).get("data") or {}


def seyirci_uret(lig, maclar, en_fazla=150):
    """Biten maçların seyirci sayısı (TBF maç başlığı, matchSpectatorCount). Sadece --gunluk ile (telefonun günde 2 kezlik
    tam güncellemesi) ve federasyon sayıyı maçtan sonraki gün işlediği için Cumartesi, Pazar, Pazartesi ve Salı (Türkiye saati)
    çalışır: sayısı olmayan maçlar ve son 3 günün maçları yeniden sorulur.
    Dosya yoksa (ilk çalışma) gün beklemeden bütün sezon çekilir. 0 = sayı girilmemiş (ya da seyircisiz)."""
    yol = CIKTI / lig / "seyirci.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {"maclar": {}}
    simdi = datetime.now(TURKIYE)
    if yol.exists() and simdi.weekday() not in (5, 6, 0, 1):
        return
    sinir = (simdi - timedelta(days=3)).replace(tzinfo=None).isoformat()
    fibadan = set(kayit.get("fiba") or [])  # sayısı FIBA'dan gelen maçlar: TBF açılınca onun sayısı geçer
    eksik = [m for m in maclar if m["durum"] == "bitti" and (not kayit["maclar"].get(str(m["id"])) or str(m["id"]) in fibadan
                                                             or m["tarih"] >= sinir)][:en_fazla]
    degisti = not yol.exists()
    for m in eksik:
        k = str(m["id"])
        try:
            sayi_ = tbf_getir(lig, f"/Match/mac-header?matchId={m['id']}").get("matchSpectatorCount")
            time.sleep(0.2)
        except Exception as e:  # noqa: BLE001 - TBF'ye ulaşılamazsa sonraki çalışmada devam edilir
            print(f"{lig}: seyirci alınamadı ({m['id']}):", e)
            break
        if sayi_ is not None and (sayi_ or k not in fibadan) and (kayit["maclar"].get(k) != sayi_ or k in fibadan):
            kayit["maclar"][k] = sayi_
            fibadan.discard(k)
            degisti = True
    # TBF'den gelmeyenler FIBA'dan (attendance; sayı girilmiş 113 TBL maçının 103'ünde TBF ile aynı, ötekilerde yakın). 0: girilmemiş
    kalan = [m for m in eksik if str(m["id"]) not in kayit["maclar"]]
    fiba_no = fiba_numaralari(lig, kalan) if kalan else {}
    for m in kalan:
        k = str(m["id"])
        if not fiba_no.get(k):
            continue
        try:
            sayi_ = sayi(fiba_veri(fiba_no[k]).get("attendance"))
        except Exception as e:  # noqa: BLE001 - sonraki çalışmada yeniden denenir
            print(f"{lig}: seyirci FIBA'dan alınamadı ({k}):", e)
            break
        if sayi_:
            kayit["maclar"][k], degisti = sayi_, True
            fibadan.add(k)
    if fibadan or "fiba" in kayit:
        kayit["fiba"] = sorted(fibadan)
    if degisti:
        kayit["guncelleme"] = simdi.isoformat(timespec="seconds")
        yaz(yol, kayit)


TBF_LIG = {"tbl": 22215, "bsl": 22214}
TBF_SEZON = 174


def tbf_resim(url, yol):
    """TBF'nin resim sunucusu sadece tarayıcı gibi (Referer ile) istenince veriyor."""
    url = urllib.parse.quote(url, safe=":/?&=%")
    req = urllib.request.Request(url, headers={"User-Agent": TARAYICI, "Referer": "https://www.tbf.org.tr/", "Accept": "image/*"})
    with urllib.request.urlopen(req, timeout=30) as yanit:
        veri = yanit.read()
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_bytes(veri)


def uzanti(url):
    return Path(urllib.parse.urlparse(url).path).suffix.lower() or ".png"


def gorsel_uret(lig):
    """Haftanın ödülleri görselleri için oyuncu fotoğrafları ve takım logoları (TBF'den, sitenin kendi dosyalarına; TBF'nin
    resimleri başka siteden çizilemiyor). Sadece yeni ya da adresi değişenler indirilir.
      site/data/<lig>/gorsel.json   {"foto": {oyuncu id: TBF adresi}, "logo": {takım adı: TBF adresi},
                                     "dogum": {oyuncu id: "YYYY-AA-GG"}}  (doğum tarihi: oyuncu sayfasında yaş; ayrılanlar kalır)
      site/data/<lig>/foto/<id>.<uzantı>, site/data/<lig>/logo/<takım anahtarı>.<uzantı> (uzantı TBF adresindeki)"""
    yol = CIKTI / lig / "gorsel.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {"foto": {}, "logo": {}}
    kayit.setdefault("dogum", {})
    degisti = False
    try:
        takimlar = tbf_getir(lig, f"/Team/get-teams-by-leauge?leaugeId={TBF_LIG[lig]}") or []
        for t in takimlar:
            url = t.get("teamLogoUrl")
            if url and kayit["logo"].get(t["teamName"]) != url:
                tbf_resim(url, CIKTI / lig / "logo" / f"{anahtar(t['teamName'])}{uzanti(url)}")
                kayit["logo"][t["teamName"]] = url
                degisti = True
            kadro = tbf_getir(lig, f"/Team/get-team-active-player-list-by-season-and-league?LeagueId={TBF_LIG[lig]}"
                                   f"&SeasonId={TBF_SEZON}&TeamProcessId={t['teamProcessId']}&prefix={lig}") or []
            for o in kadro:
                pid, url = str(o["personId"]), o.get("playerPhoto")
                dogum = (o.get("birthDay") or "")[:10]
                if dogum and kayit["dogum"].get(pid) != dogum:
                    kayit["dogum"][pid] = dogum
                    degisti = True
                if url and kayit["foto"].get(pid) != url:
                    tbf_resim(url, CIKTI / lig / "foto" / f"{pid}{uzanti(url)}")
                    kayit["foto"][pid] = url
                    degisti = True
                    time.sleep(0.1)
    except Exception as e:  # noqa: BLE001 - kalanlar sonraki çalışmada indirilir
        print(f"{lig}: oyuncu fotoğrafları alınamadı:", e)
    if degisti:
        yaz(yol, kayit)


def lisansli_oyuncular(kaynak, lig):
    """TBF'de şu an lisansı olan oyuncuların kimlikleri (boş küme: bilinmiyor)."""
    try:
        if lig == "bsl":
            rehber = json.loads((KOK / "site" / "bsl" / "data" / "oyuncular.json").read_text(encoding="utf-8"))
            return {str(o["id"]) for o in rehber if o.get("aktif")}
        rehber = oku(kaynak, "oyuncular.json") or {}
        return {str(pid) for pid, o in rehber.items() if o.get("aktif")}
    except Exception as e:  # noqa: BLE001
        print(f"{lig}: lisans listesi okunamadı:", e)
        return set()


def turk_oyuncular(kaynak, lig):
    """Türk oyuncuların kimlikleri (sitedeki turkBulucu ile aynı kural; boş küme: bilinmiyor)."""
    try:
        if lig == "bsl":
            rehber = json.loads((KOK / "site" / "bsl" / "data" / "oyuncular.json").read_text(encoding="utf-8"))
            kayitlar = [(str(o["id"]), o) for o in rehber]
        else:
            kayitlar = [(str(pid), o) for pid, o in (oku(kaynak, "oyuncular.json") or {}).items()]
        return {pid for pid, o in kayitlar
                if (o["turk"] if isinstance(o.get("turk"), bool) else o.get("ulke") in ("TÜRKİYE", "KKTC"))}
    except Exception as e:  # noqa: BLE001
        print(f"{lig}: oyuncu rehberi okunamadı:", e)
        return set()


def lig_uret(kaynak, lig, bilgi, gunluk=False):
    haftalar = bilgi["haftalar"]
    hafta_ozet = []  # TBL Fantezi için: haftaların ilk maç saati ve maç sayısı
    takimlar = {}  # anahtar -> kayıt
    oyuncular = {}  # id -> kayıt
    maclar_hepsi = []
    forma = {}  # (maç, ev/dep, forma no) -> oyuncu id: FIBA'nın oyuncu istatistiklerini eşlemek için (oyuncu_ileri_uret)

    def takim(ad):
        k = anahtar(ad)
        return takimlar.setdefault(k, {
            "id": k, "ad": ad, "o": 0, "g": 0, "m": 0, "atilan": 0, "yenilen": 0, "seri": [], "maclar": [],
            "toplam": {a: 0 for a in ALANLAR} | {"iki": [0, 0], "uc": [0, 0], "sa": [0, 0]}, "kutuMac": 0, "oyuncular": set(),
        })

    for h in haftalar:
        liste = oku(kaynak, f"maclar/{lig}-{h}.json")
        if not liste:
            continue
        saatli = sorted(m["tarih"] for m in liste["maclar"] if not m["tarih"].endswith("T00:00:00"))
        hafta_ozet.append({"hafta": h, "ilkMac": f"{saatli[0]}+03:00" if saatli else None, "macSayisi": len(liste["maclar"]),
                           "bitti": bool(liste["maclar"]) and all(m["durum"] == "bitti" for m in liste["maclar"])})
        for m in liste["maclar"]:
            # Kaynakta saati belli olmayan ileri tarihli maçlar skorsuz "canli" gelebiliyor: oynanmadı sayılır
            if m["durum"] == "canli" and m.get("evSkor") is None and m["tarih"] > datetime.now().isoformat():
                m["durum"] = "oynanmadi"
            ev, dep = takim(m["ev"]), takim(m["dep"])
            ozet = {"id": m["id"], "hafta": h, "tarih": m["tarih"], "durum": m["durum"], "ev": ev["id"], "dep": dep["id"],
                    "evSkor": m.get("evSkor"), "depSkor": m.get("depSkor"), "salon": m.get("salon")}
            maclar_hepsi.append(ozet)
            ev["maclar"].append(m["id"])
            dep["maclar"].append(m["id"])
            if m["durum"] == "oynanmadi":
                continue
            kutu = oku(kaynak, f"mac/{m['id']}.json", kalici=m["durum"] == "bitti", tam=kutu_tam)
            if m["durum"] == "bitti":
                es, ds = sayi(m.get("evSkor")), sayi(m.get("depSkor"))
                for t, a, y, evde in ((ev, es, ds, True), (dep, ds, es, False)):
                    t["o"] += 1
                    t["atilan"] += a
                    t["yenilen"] += y
                    kazandi = a > y
                    t["g" if kazandi else "m"] += 1
                    t["seri"].append({"id": m["id"], "s": "G" if kazandi else "M", "tarih": m["tarih"], "evde": evde})
            if not kutu:
                continue
            for taraf, t, rakip in (("ev", ev, dep), ("dep", dep, ev)):
                kt = kutu.get(taraf) or {}
                skor, rakip_skor = sayi(kt.get("skor")), sayi((kutu.get("dep" if taraf == "ev" else "ev") or {}).get("skor"))
                if m["durum"] == "bitti":
                    t["kutuMac"] += 1
                for o in kt.get("oyuncular", []):
                    pid = str(o["id"])
                    if pid.startswith("fiba-"):
                        continue  # TBF kimliği henüz belli olmayan canlı oyuncu
                    sn = saniye(o.get("sure"))
                    if m["durum"] == "bitti":
                        for a in ALANLAR:
                            t["toplam"][a] += sayi(o.get(a))
                        for a in ("iki", "uc", "sa"):
                            t["toplam"][a][0] += sayi((o.get(a) or [0, 0])[0])
                            t["toplam"][a][1] += sayi((o.get(a) or [0, 0])[1])
                    t["oyuncular"].add(pid)
                    if m["durum"] == "bitti" and forma_no(o.get("no")):
                        forma[(str(m["id"]), taraf, forma_no(o.get("no")))] = pid
                    p = oyuncular.setdefault(pid, {"id": pid, "ad": o["ad"], "takim": t["id"], "maclar": []})
                    p["ad"] = o["ad"]
                    p["takim"] = t["id"]  # en son oynadığı takım
                    p["no"] = str(o.get("no") or "").strip() or p.get("no", "")  # en son giydiği forma numarası
                    p["maclar"].append({
                        "mac": m["id"], "hafta": h, "tarih": m["tarih"], "durum": m["durum"], "takim": t["id"], "rakip": rakip["id"],
                        "evde": taraf == "ev", "skor": skor, "rakipSkor": rakip_skor, "ilk5": bool(o.get("ilk5")), "sure": o.get("sure") or "0:00",
                        "sn": sn, **{a: sayi(o.get(a)) for a in ALANLAR}, "pm": sayi(o.get("pm")),
                        "iki": o.get("iki") or [0, 0], "uc": o.get("uc") or [0, 0], "sa": o.get("sa") or [0, 0],
                    })

    # TBF'de bazı adlar BÜYÜK HARF geliyor ("HALİL İBRAHİM ATEŞ"): Türk oyuncuda Türkçe (I -> ı), yabancıda İngilizce küçültülür
    turkler = turk_oyuncular(kaynak, lig)
    for p in oyuncular.values():
        if p["ad"] == p["ad"].upper() and any(c.isalpha() for c in p["ad"]):
            p["ad"] = ad_kucult(p["ad"], turk=p["id"] in turkler or any(c in p["ad"] for c in "İŞĞÇÖÜ"))

    # ---------- Oyuncu sezon ortalamaları (biten maçlar, süre aldığı maçlar) ----------
    def ort(t, n):
        return round(t / n, 1) if n else 0

    # Oyuncu sayfasının fotoğrafı ve takım logosu (data/<lig>/ altına göre): küçük kopya (veri/foto_kucult.mjs) yoksa TBF'nin aslı
    kucuk = CIKTI / lig / "foto-k" / "liste.json"
    kucuk = json.loads(kucuk.read_text(encoding="utf-8")) if kucuk.exists() else {}
    asil = {f.stem: f.name for f in (CIKTI / lig / "foto").glob("*.*")} if (CIKTI / lig / "foto").exists() else {}
    # Logo: küçük kopyası (logo-k/, veri/foto_kucult.mjs) varsa o, yoksa TBF'nin aslı
    logolar = {f.stem: f"logo/{f.name}" for f in (CIKTI / lig / "logo").glob("*.*")} if (CIKTI / lig / "logo").exists() else {}
    logolar |= {f.stem: f"logo-k/{f.name}" for f in (CIKTI / lig / "logo-k").glob("*.webp")} if (CIKTI / lig / "logo-k").exists() else {}

    def gorsel(p):
        g = {}
        if p["id"] in kucuk:
            g = {"foto": f"foto-k/{p['id']}.webp", "dekupe": bool(kucuk[p["id"]])}
        elif p["id"] in asil:
            g = {"foto": f"foto/{asil[p['id']]}"}
        if p["takim"] in logolar:
            g["logo"] = logolar[p["takim"]]
        return g

    # Doğum tarihleri (gorsel_uret'in günlük kadro taramasından)
    gorsel_yol = CIKTI / lig / "gorsel.json"
    dogumlar = json.loads(gorsel_yol.read_text(encoding="utf-8")).get("dogum", {}) if gorsel_yol.exists() else {}

    oyuncu_ozet = []
    # En değerli +/- (kullanıcı 2026-12-13): oyuncu sahadayken takımın farkı (+/-) − kenardayken farkı (maç farkı − +/-).
    # Sezon: oyuncular.json top.etki = [sahada toplam, kenarda toplam]; hafta: etki-hafta.json {hafta: {id: [+/-, maç farkı, sn, maç, takım]}}
    mac_farki = lambda x: int(x["skor"]) - int(x["rakipSkor"]) if x.get("skor") not in (None, "") and x.get("rakipSkor") not in (None, "") else None  # noqa: E731
    etki_hafta = {}
    for p in oyuncular.values():
        biten = [x for x in p["maclar"] if x["durum"] == "bitti" and x["sn"] > 0]
        farkli = [x for x in biten if mac_farki(x) is not None]
        etki = [sum(x["pm"] for x in farkli), sum(mac_farki(x) - x["pm"] for x in farkli)]
        for x in farkli:
            e = etki_hafta.setdefault(str(x["hafta"]), {}).setdefault(p["id"], [0, 0, 0, 0, x["takim"]])
            e[0] += x["pm"]; e[1] += mac_farki(x); e[2] += x["sn"]; e[3] += 1
        n = len(biten)
        top = {a: sum(x[a] for x in biten) for a in ALANLAR + ["pm", "sn"]}
        atis = {a: [sum(x[a][0] for x in biten), sum(x[a][1] for x in biten)] for a in ("iki", "uc", "sa")}
        p["ozet"] = {
            "id": p["id"], "ad": p["ad"], "no": p.get("no", ""), "takim": p["takim"], "mac": n,
            # kadro: kutu skorda adı olan biten maçlar (süre almasa da); Oyuncular sekmesinde maç yüzdesi şartı için
            "kadro": sum(1 for x in p["maclar"] if x["durum"] == "bitti"),
            "ilk5": sum(1 for x in biten if x["ilk5"]),
            "dk": ort(top["sn"] / 60, n), **{a: ort(top[a], n) for a in ALANLAR}, "pm": top["pm"], "pmOrt": ort(top["pm"], n),
            "iki": atis["iki"], "uc": atis["uc"], "sa": atis["sa"],
            **({"dogum": dogumlar[p["id"]]} if p["id"] in dogumlar else {}),
        }
        # top: yuvarlanmamış toplamlar (liderlerde Gelişmiş: oranlar ve 30 dakika değerleri). yedek: [yedekten girdiği maç, o maçlarda
        # sayı]; takimSayi: oynadığı maçlarda takımının sayısı (Gelişmiş: en skorer yedek, takımın sayı payı; kullanıcı 2026-12-14)
        yedekten = [x for x in biten if not x["ilk5"]]
        takim_sayi = sum(int(x["skor"]) for x in biten if x.get("skor") not in (None, ""))
        oyuncu_ozet.append({**p["ozet"], "top": {**{a: top[a] for a in ["sn", *ALANLAR]}, "etki": etki,
                                                 # 20+ sayılık maç ve double-double sayısı (Liderler > Diğer; kullanıcı 2026-12-23)
                                                 "y20": sum(1 for x in biten if x["sayi"] >= 20),
                                                 "dd": sum(1 for x in biten if sum(x[a] >= 10 for a in ("sayi", "rib", "ast", "tc", "blk")) >= 2),
                                                 "yedek": [len(yedekten), sum(x["sayi"] for x in yedekten)], "takimSayi": takim_sayi}})
        yaz(CIKTI / lig / "oyuncu" / f"{p['id']}.json", {"ozet": p["ozet"], "gorsel": gorsel(p), "maclar": sorted(p["maclar"], key=lambda x: x["tarih"])})

    # ---------- Puan tablosu: galibiyet, eşitlikte sayı averajı ----------
    tablo = []
    for t in takimlar.values():
        t["seri"].sort(key=lambda x: x["tarih"])
        tablo.append({"id": t["id"], "ad": t["ad"], "o": t["o"], "g": t["g"], "m": t["m"], "atilan": t["atilan"], "yenilen": t["yenilen"],
                      "averaj": t["atilan"] - t["yenilen"], "puan": t["g"] * 2 + t["m"], "son5": [x["s"] for x in t["seri"][-5:]],
                      # tabloya giren maçlar: uygulama bundan sonra biten maçları canlı ekler
                      "sayilan": [x["id"] for x in t["seri"]]})
    # TBL sıralaması galibiyet yüzdesine göre (bay yüzünden takımların maç sayısı farklı; kullanıcı 2026-11-09), eşitlikte genel
    # averaj; BSL galibiyet sayısına göre. site/app.js canliTablo da aynı sıralamayı kullanır
    if lig == "tbl":
        tablo.sort(key=lambda x: (-(x["g"] / x["o"] if x["o"] else 0), -x["averaj"], -x["atilan"]))
    else:
        tablo.sort(key=lambda x: (-x["g"], x["m"], -x["averaj"], -x["atilan"]))
    tablo = ikili_sirala(lig, tablo, [m for m in maclar_hepsi if m["durum"] == "bitti" and m["evSkor"] is not None])
    for i, s in enumerate(tablo):
        s["sira"] = i + 1

    # ---------- Liderler: maç başı ortalama (en az takımın oynadığı maçların yarısı kadar maç) ----------
    en_cok = max((t["o"] for t in takimlar.values()), default=0)
    esik = max(1, math.ceil(en_cok / 2))
    uygun = [o for o in oyuncu_ozet if o["mac"] >= esik]
    # Lisansı düşen (artık ligde olmayan) oyuncular liderlerde yok (kullanıcı 2026-11-27, ör. Freeman-Liberty).
    # BSL: sitenin oyuncu rehberi (bsl/veri_guncelle.py), TBL: eski TBL Fantezi'nin rehberi; okunamazsa süzülmez
    aktifler = lisansli_oyuncular(kaynak, lig)
    if aktifler:
        uygun = [o for o in uygun if o["id"] in aktifler]
    kategoriler = [
        ("sayi", "Sayı", "ort"), ("rib", "Ribaund", "ort"), ("hr", "Hücum ribaundu", "ort"), ("ast", "Asist", "ort"), ("vp", "Verimlilik (VP)", "ort"),
        ("tc", "Top çalma", "ort"), ("blk", "Blok", "ort"), ("pm", "+/- (toplam)", "toplam"), ("dk", "Süre (dk)", "ort"),
        ("uc", "3 sayılık (isabet)", "atis"),
        # kullanıcı 2026-12-14: top kaybı, faul (en çok yapan), blok + top çalma
        ("tk", "Top kaybı", "ort"), ("faul", "Faul", "ort"), ("tcblk", "Blok + top çalma", "ort"),
    ]
    liderler = {"esik": esik, "kategoriler": []}
    for anah, ad, tur in kategoriler:
        if tur == "atis":
            sirali = sorted(uygun, key=lambda o: (-o[anah][0], o[anah][1]))
            deger = lambda o: o[anah][0]
        elif anah == "tcblk":
            deger = lambda o: ort(o["top"]["tc"] + o["top"]["blk"], o["mac"])  # noqa: E731
            sirali = sorted(uygun, key=lambda o: (-deger(o), -o["mac"], o["ad"]))
        else:
            # Eşitlikte çok maç oynayan, +/-'de takımının farkı kötü olan üstte (kullanıcı 2026-12-30; sitede app.js esitlikli)
            sirali = sorted(uygun, key=lambda o: (-o[anah], sum(o["top"]["etki"]) if anah == "pm" else -o["mac"], -o["top"].get(anah, 0), o["ad"]))
            deger = lambda o: o[anah]
        liderler["kategoriler"].append({"id": anah, "ad": ad, "tur": tur, "liste": [
            {"id": o["id"], "ad": o["ad"], "takim": o["takim"], "mac": o["mac"], "deger": deger(o),
             **({"atis": o[anah]} if tur == "atis" else {})} for o in sirali[:15]]})

    # ---------- Takımlar ----------
    # Rakibe verilenler (kullanıcı 2026-11-27): her takımın rakiplerinin o maçlardaki toplamı (oyuncular + takım ribaundu)
    tist_yol = CIKTI / lig / "takim-istatistik.json"
    tist = json.loads(tist_yol.read_text(encoding="utf-8")) if tist_yol.exists() else {}
    mac_takim = {}
    takim_sure = {}
    for p in oyuncular.values():
        for x in p["maclar"]:
            if x["durum"] != "bitti":
                continue
            v = mac_takim.setdefault((x["mac"], x["takim"]), {**{a: 0 for a in ALANLAR}, "iki": [0, 0], "uc": [0, 0], "sa": [0, 0],
                                                               "rakip": x["rakip"], "taraf": "ev" if x["evde"] else "dep"})
            for a in ALANLAR:
                v[a] += x[a]
            for a in ("iki", "uc", "sa"):
                v[a][0] += x[a][0]
                v[a][1] += x[a][1]
            # Yerli sayı ve süre (takım liderleri, Gelişmiş; kullanıcı 2026-12-12): Türk oyuncuların takımdaki toplamı;
            # devşirmeler takımda yerli sayılır, oyuncu listelerinde site süzer (ortak.js devsirmeMi), o yüzden adıyla
            ts = takim_sure.setdefault(x["takim"], {"sn": 0, "yedekSn": 0, "yerli": {}})
            ts["sn"] += x["sn"]
            if not x["ilk5"]:
                ts["yedekSn"] += x["sn"]  # yedeklerin süre payı (takım Gelişmiş; kullanıcı 2026-12-14)
            if p["id"] in turkler:
                y = ts["yerli"].setdefault(p["id"], [0, 0, p["ad"]])
                y[0] += x["sayi"]
                y[1] += x["sn"]
    rakip_toplam = {}
    for (mac, _), v in mac_takim.items():
        r = rakip_toplam.setdefault(v["rakip"], {**{a: 0 for a in ALANLAR}, "iki": [0, 0], "uc": [0, 0], "sa": [0, 0]})
        ek = (tist.get(str(mac)) or {}).get(v["taraf"]) or {}
        for a in ALANLAR:
            r[a] += v[a] + (ek.get(a) or 0 if a in ("rib", "hr", "sr", "tk") else 0)
        for a in ("iki", "uc", "sa"):
            r[a][0] += v[a][0]
            r[a][1] += v[a][1]

    takim_ozet = []
    for t in takimlar.values():
        n = t["kutuMac"]
        takim_ozet.append({
            "id": t["id"], "ad": t["ad"], "o": t["o"], "g": t["g"], "m": t["m"],
            "ort": {a: ort(t["toplam"][a], n) for a in ALANLAR}, "atis": {a: t["toplam"][a] for a in ("iki", "uc", "sa")},
            # Takım liderleri (toplam): oyuncuların kutu skor toplamı ve kutu skoru olan maç sayısı
            "toplam": {a: t["toplam"][a] for a in ALANLAR}, "kutuMac": n, "rakipToplam": rakip_toplam.get(t["id"]),
            # {sn: oyuncuların toplam süresi, yerli: {id: [sayı, saniye, ad]}}
            "sure": takim_sure.get(t["id"]) if turkler else None,
            "kadro": sorted((o for o in oyuncu_ozet if o["takim"] == t["id"]), key=lambda o: -o["dk"]),
            "maclar": t["maclar"],
        })
    takim_ozet.sort(key=lambda x: x["ad"])

    yaz(CIKTI / lig / "tablo.json", tablo)
    # Liderler günde 2 kez (telefonun tam güncellemesi, --gunluk); dosya yoksa hemen
    if gunluk or not (CIKTI / lig / "liderler.json").exists():
        yaz(CIKTI / lig / "liderler.json", liderler)
    yaz(CIKTI / lig / "oyuncular.json", sorted(oyuncu_ozet, key=lambda o: o["ad"]))
    yaz(CIKTI / lig / "takimlar.json", {"takimlar": takim_ozet, "maclar": maclar_hepsi})
    yaz(CIKTI / lig / "etki-hafta.json", {"haftalar": etki_hafta})
    takim_istatistik_uret(lig, maclar_hepsi)
    ileri_istatistik_uret(lig, maclar_hepsi)
    try:
        sut_bolge_uret(lig, maclar_hepsi)
    except Exception as e:  # noqa: BLE001 - tahmin sayfasının ek verisi; hata öteki çıktıları durdurmasın
        print(f"{lig}: şut bölgeleri üretilemedi:", e)
    try:
        oyuncu_ileri_uret(lig, maclar_hepsi, forma)
    except Exception as e:  # noqa: BLE001 - liderlerin ek verisi; hata öteki çıktıları durdurmasın
        print(f"{lig}: oyuncu FIBA istatistikleri üretilemedi:", e)
    rekor_uret(lig, oyuncular, takimlar, maclar_hepsi, turkler, forma)
    fark_akisi_uret(lig, maclar_hepsi)
    if gunluk or not (CIKTI / lig / "seyirci.json").exists():
        seyirci_uret(lig, maclar_hepsi)
    if gunluk or not (CIKTI / lig / "gorsel.json").exists():
        gorsel_uret(lig)
    return {"ad": LIGLER[lig], "haftalar": haftalar, "guncel": bilgi.get("guncel"), "takimSayisi": len(takimlar),
            "oyuncuSayisi": len(oyuncular), "_haftaOzet": hafta_ozet}


REKOR_KAC = 50  # aramada görünen sıra sınırı (kullanıcı 2026-12-03)


def normal_sure_skorlari(lig, maclar):
    """Uzatmaya giden maçların 40. dakikadaki skoru (Rekorlar > Maçlar > Uzatmasız; kullanıcı 2026-12-11): data/<lig>/normal-sure.json
    {maç: [ev, dep]}, FIBA sayı sayı akışından bir kez alınır. TBF'nin çeyrek skorları bazı uzatmalı maçlarda tutmuyor
    (ör. Yukatel–Glint 81–75 görünüyor, maç 40. dakikada 81–81)."""
    yol = CIKTI / lig / "normal-sure.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    eksik = [m for m in maclar if str(m["id"]) not in kayit]
    fiba_no = fiba_numaralari(lig, eksik)
    degisti = False
    for m in eksik:
        no = fiba_no.get(str(m["id"]))
        if not no:
            continue
        try:
            d = fiba_veri(no)
        except Exception as e:  # noqa: BLE001
            print(f"{lig}: normal süre skoru alınamadı ({m['id']}):", e)
            continue
        ev = dep = None
        for e in d.get("pbp") or []:
            try:
                if e.get("periodType") != "OVERTIME" and int(e.get("period") or 0) <= 4:
                    ev, dep = max(ev or 0, int(e.get("s1") or 0)), max(dep or 0, int(e.get("s2") or 0))
            except ValueError:
                continue
        if ev is not None and ev == dep:  # uzatmaya giden maç 40. dakikada berabere biter
            kayit[str(m["id"])] = [ev, dep]
            degisti = True
    if degisti:
        yaz(yol, kayit)
    return kayit


def rekor_uret(lig, oyuncular, takimlar, maclar, turkler=frozenset(), forma=None):
    """Sezon rekorları (site/data/<lig>/rekorlar.json): oyuncuların tek maç rekorları (biten maçlar), double-double ve
    triple-double sayıları (listeler ilk 10) (sayı, ribaund, asist, top çalma, blok'tan en az ikisi/üçü 10+), takımların en yüksek skoru,
    en farklı galibiyeti ve en uzun galibiyet serisi."""
    satirlar = [(p, x) for p in oyuncular.values() for x in p["maclar"] if x["durum"] == "bitti" and x["sn"] > 0]
    # Oyuncuların ve takımların maçtaki FIBA istatistikleri (oyuncu-ileri-mac.json; kullanıcı 2026-12-23: Liderler'deki yeni
    # istatistiklerin tek maç rekorları). fiba_oy: (maç, oyuncu) -> {alan: değer}; fiba_tk: (maç, ev|dep) -> {c4, tf, ch, geri}
    fiba_oy, fiba_tk = {}, {}
    fy_yol = CIKTI / lig / "oyuncu-ileri-mac.json"
    for mac, ozet in (json.loads(fy_yol.read_text(encoding="utf-8")) if fy_yol.exists() else {}).items():
        if not ozet or ozet.get("s") != OYUNCU_ILERI_SURUM:
            continue
        for taraf in ("ev", "dep"):
            for f, v in (ozet.get(taraf) or {}).items():
                pid = (forma or {}).get((mac, taraf, f))
                if pid:
                    fiba_oy[(mac, str(pid))] = dict(zip(OYUNCU_ILERI, v))
            if (ozet.get("takim") or {}).get(taraf):
                fiba_tk[(mac, taraf)] = ozet["takim"][taraf]
    def oyuncu_rekorlari(satirlar, kac):
        """(kategoriler, double-double yapanlar) — verilen oyuncu maçlarından."""
        # Bütün tekli istatistikler (kullanıcı 2026-11-27). Süre: sıralama saniyeyle, değer "38:12"
        KATEGORI = [("sayi", "Sayı", lambda x: x["sayi"]), ("rib", "Ribaund", lambda x: x["rib"]), ("hr", "Hücum ribaundu", lambda x: x["hr"]),
                    ("sr", "Savunma ribaundu", lambda x: x["sr"]), ("ast", "Asist", lambda x: x["ast"]), ("tc", "Top çalma", lambda x: x["tc"]),
                    ("blk", "Blok", lambda x: x["blk"]), ("tk", "Top kaybı", lambda x: x["tk"]), ("faul", "Faul", lambda x: x["faul"]),
                    ("vp", "Verimlilik (VP)", lambda x: x["vp"]), ("pm", "+/-", lambda x: x["pm"]), ("dk", "Süre", lambda x: x["sn"]),
                    ("iki", "2 sayılık isabet", lambda x: x["iki"][0]), ("uc", "3 sayılık isabet", lambda x: x["uc"][0]),
                    ("sa", "Serbest atış isabeti", lambda x: x["sa"][0])]
        oyuncu = []
        for anah, ad, f in KATEGORI:
            sirali = sorted(satirlar, key=lambda px: (-f(px[1]), px[1]["tarih"]))[:kac]
            oyuncu.append({"id": anah, "ad": ad, "liste": [{"oyuncu": p["id"], "ad": p["ad"], "takim": x["takim"], "rakip": x["rakip"], "mac": x["mac"],
                                                           "hafta": x["hafta"], "evde": x["evde"], "deger": x["sure"] if anah == "dk" else f(x),
                                                           **({"deneme": x[anah][1]} if anah in ("iki", "uc", "sa") else {})} for p, x in sirali]})
        def rekor_listesi(sirali, deger, ek=lambda x: {}):
            return [{"oyuncu": p["id"], "ad": p["ad"], "takim": x["takim"], "rakip": x["rakip"], "mac": x["mac"], "hafta": x["hafta"],
                     "evde": x["evde"], "deger": deger(x), **ek(x)} for p, x in sirali[:kac]]
        yedek = sorted([px for px in satirlar if not px[1]["ilk5"]], key=lambda px: (-px[1]["sayi"], px[1]["tarih"]))
        oyuncu.append({"id": "yedek", "ad": "Yedekten gelip sayı", "liste": rekor_listesi(yedek, lambda x: x["sayi"])})
        isabet = lambda x: (x["iki"][0] + x["uc"][0], x["iki"][1] + x["uc"][1])
        yuksek = sorted([px for px in satirlar if isabet(px[1])[1] >= 10],
                        key=lambda px: (-isabet(px[1])[0] / isabet(px[1])[1], -isabet(px[1])[1], px[1]["tarih"]))
        oyuncu.append({"id": "fg", "ad": "En yüksek isabet (en az 10 atış)", "liste": rekor_listesi(
            yuksek, lambda x: round(100 * isabet(x)[0] / isabet(x)[1]), lambda x: {"isabet": isabet(x)[0], "deneme": isabet(x)[1]})})
        ucd = sorted(satirlar, key=lambda px: (-px[1]["uc"][1], -px[1]["uc"][0], px[1]["tarih"]))
        oyuncu.append({"id": "ucd", "ad": "3 sayılık deneme", "liste": rekor_listesi(
            ucd, lambda x: x["uc"][1], lambda x: {"isabet": x["uc"][0], "deneme": x["uc"][1]})})
        # Kullanıcı 2026-12-14: tek maçta en değerli +/- (sahadayken takımın farkı − kenardayken farkı = 2 × +/- − maç farkı;
        # en az 15 dakika), sayı + ribaund + asist, art arda çift hane sayı serisi, 20+ sayı atan en genç / en yaşlı
        mfark = lambda x: int(x["skor"]) - int(x["rakipSkor"]) if x.get("skor") not in (None, "") and x.get("rakipSkor") not in (None, "") else None  # noqa: E731
        etkili = [px for px in satirlar if px[1]["sn"] >= 900 and mfark(px[1]) is not None]
        etki = lambda x: 2 * x["pm"] - mfark(x)  # noqa: E731
        oyuncu.append({"id": "etki", "ad": "En değerli +/-", "liste": rekor_listesi(
            sorted(etkili, key=lambda px: (-etki(px[1]), px[1]["tarih"])), etki, lambda x: {"pm": x["pm"], "fark": mfark(x)})})
        sra = lambda x: x["sayi"] + x["rib"] + x["ast"]  # noqa: E731
        oyuncu.append({"id": "sra", "ad": "Sayı + ribaund + asist", "liste": rekor_listesi(
            sorted(satirlar, key=lambda px: (-sra(px[1]), px[1]["tarih"])), sra, lambda x: {"sra": [x["sayi"], x["rib"], x["ast"]]})})
        maclari = {}
        for p, x in satirlar:
            maclari.setdefault(p["id"], (p, []))[1].append(x)
        seriler = []
        for p, xs in maclari.values():
            xs.sort(key=lambda x: x["tarih"])
            en = su = 0
            for x in xs:
                su = su + 1 if x["sayi"] >= 10 else 0
                en = max(en, su)
            if en >= 2:
                seriler.append({"oyuncu": p["id"], "ad": p["ad"], "takim": xs[-1]["takim"], "deger": en, "suruyor": su == en})
        oyuncu.append({"id": "cseri", "ad": "Art arda çift hane sayı", "liste": sorted(seriler, key=lambda k: (-k["deger"], not k["suruyor"], k["ad"]))[:kac]})
        def yas(p, x):
            d = (p.get("ozet") or {}).get("dogum")
            if not d:
                return None
            try:
                g, t = datetime.strptime(d[:10], "%Y-%m-%d"), datetime.strptime(x["tarih"][:10], "%Y-%m-%d")
            except ValueError:
                return None
            yil = t.year - g.year - ((t.month, t.day) < (g.month, g.day))
            ay = (t.month - g.month - (t.day < g.day)) % 12
            return (t - g).days, yil, ay
        yirmi = [(p, x, yas(p, x)) for p, x in satirlar if x["sayi"] >= 20 and yas(p, x)]
        for anah, ad, yon in (("genc", "20+ sayı atan en genç", 1), ("yasli", "20+ sayı atan en yaşlı", -1)):
            birer, liste = set(), []
            for p, x, (gun, yil, ay) in sorted(yirmi, key=lambda pxy: (yon * pxy[2][0], pxy[1]["tarih"])):
                if p["id"] in birer:
                    continue  # oyuncu bir kez: en genç/en yaşlı olduğu maçla
                birer.add(p["id"])
                liste.append((p, x, yil, ay))
            oyuncu.append({"id": anah, "ad": ad, "liste": [{"oyuncu": p["id"], "ad": p["ad"], "takim": x["takim"], "rakip": x["rakip"],
                                                           "mac": x["mac"], "hafta": x["hafta"], "evde": x["evde"], "deger": yil, "ay": ay,
                                                           "sayi": x["sayi"]} for p, x, yil, ay in liste[:kac]]})
        # FIBA'dan tek maç rekorları (Liderler'deki yeni istatistikler); 0 olanlar listeye girmez
        for anah, ad in (("ba", "Boyalı alandan sayı"), ("and1", "Basket faul"), ("smac", "Smaç"), ("hh", "Hızlı hücum sayısı"),
                         ("fy", "Faul yaptırma"), ("ch", "Hücum faulü aldırma"), ("cs", "Clutch sayı"), ("c4", "4. çeyrek sayısı")):
            f = lambda px, a=anah: (fiba_oy.get((str(px[1]["mac"]), str(px[0]["id"]))) or {}).get(a) or 0  # noqa: E731
            sirali = sorted([px for px in satirlar if f(px)], key=lambda px: (-f(px), px[1]["tarih"]))[:kac]
            oyuncu.append({"id": anah, "ad": ad, "liste": [{"oyuncu": p["id"], "ad": p["ad"], "takim": x["takim"], "rakip": x["rakip"],
                                                           "mac": x["mac"], "hafta": x["hafta"], "evde": x["evde"], "deger": f((p, x))}
                                                          for p, x in sirali]})
        cift = {}
        for p, x in satirlar:
            on = sum(1 for a in ("sayi", "rib", "ast", "tc", "blk") if x[a] >= 10)
            if on >= 2:
                k = cift.setdefault(p["id"], {"oyuncu": p["id"], "ad": p["ad"], "takim": p["takim"], "dd": 0, "td": 0})
                k["dd"] += 1
                k["td"] += on >= 3
        dd = sorted(cift.values(), key=lambda k: (-k["td"], -k["dd"], k["ad"]))
        return oyuncu, dd

    oyuncu, dd = oyuncu_rekorlari(satirlar, REKOR_KAC)
    cift_toplam, uclu_toplam = sum(k["dd"] for k in dd), sum(k["td"] for k in dd)
    biten = [m for m in maclar if m["durum"] == "bitti"]
    skorlar = [{"takim": t, "rakip": r_, "mac": m["id"], "hafta": m["hafta"], "skor": sayi(a), "rakipSkor": sayi(b)}
               for m in biten for t, r_, a, b in ((m["ev"], m["dep"], m["evSkor"], m["depSkor"]), (m["dep"], m["ev"], m["depSkor"], m["evSkor"]))]
    # Seriler: galibiyet, mağlubiyet, evde ve deplasmanda galibiyet (kullanıcı 2026-12-14)
    def takim_serileri(sonuc, yer=None):
        liste = []
        for t in takimlar.values():
            en, su = 0, 0
            for x in sorted(t["seri"], key=lambda x: x["tarih"]):
                if yer is not None and x.get("evde") is not yer:
                    continue
                su = su + 1 if x["s"] == sonuc else 0
                en = max(en, su)
            if en:
                liste.append({"takim": t["id"], "deger": en, "suruyor": su == en})
        return sorted(liste, key=lambda x: (-x["deger"], not x["suruyor"]))[:REKOR_KAC]
    seriler = takim_serileri("G")
    # Takımın bir maçta attığı üçlük (oyuncuların toplamı) ve sezonun en kalabalık maçları (seyirci.json, ev sahibine yazılır)
    ucluk = {}
    for p, x in satirlar:
        u = ucluk.setdefault((x["takim"], x["mac"]), {"takim": x["takim"], "rakip": x["rakip"], "mac": x["mac"], "hafta": x["hafta"],
                                                      "skor": x["skor"], "rakipSkor": x["rakipSkor"], "deger": 0, "deneme": 0})
        u["deger"] += x["uc"][0]
        u["deneme"] += x["uc"][1]
    sy_yol = CIKTI / lig / "seyirci.json"
    sy = json.loads(sy_yol.read_text(encoding="utf-8")).get("maclar", {}) if sy_yol.exists() else {}
    kalabalik = [{"takim": m["ev"], "rakip": m["dep"], "mac": m["id"], "hafta": m["hafta"], "skor": sayi(m["evSkor"]), "rakipSkor": sayi(m["depSkor"]),
                  "deger": sy[str(m["id"])]} for m in biten if sy.get(str(m["id"]))]
    # Takımın bir maçtaki istatistikleri: oyuncuların toplamı + takım ribaundu / takım top kaybı (takim-istatistik.json),
    # boyalı alan, hızlı hücum, ikinci şans, top kaybından ve yedeklerden sayı (ileri-istatistik.json)
    def oku_json(ad):
        yol = CIKTI / lig / ad
        return json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    tist, iist = oku_json("takim-istatistik.json"), oku_json("ileri-istatistik.json")
    tmac = {}
    for p, x in satirlar:
        t = tmac.setdefault((x["takim"], x["mac"]), {"takim": x["takim"], "rakip": x["rakip"], "mac": x["mac"], "hafta": x["hafta"],
                                                      "skor": x["skor"], "rakipSkor": x["rakipSkor"], "evde": x["evde"],
                                                      **{a: 0 for a in ALANLAR}, "iki": [0, 0], "uc": [0, 0], "sa": [0, 0], "sn": 0})
        for a in ALANLAR:
            t[a] += x[a]
        t["sn"] += x["sn"]
        for a in ("iki", "uc", "sa"):
            t[a][0] += x[a][0]
            t[a][1] += x[a][1]
    for t in tmac.values():
        taraf = "ev" if t["evde"] else "dep"
        e = (tist.get(str(t["mac"])) or {}).get(taraf) or {}
        for a in ("rib", "hr", "sr", "tk"):
            t[a] += e.get(a) or 0
        d = (iist.get(str(t["mac"])) or {}).get(taraf)
        t["ileri"] = d or None

    def tek_mac(anah, ad, f, az=False, deneme=None):
        uygun = [t for t in tmac.values() if f(t) is not None]
        sirali = sorted(uygun, key=lambda t: ((f(t) if az else -f(t)), t["mac"]))[:REKOR_KAC]
        return {"id": anah, "ad": ad, "liste": [{k: t[k] for k in ("takim", "rakip", "mac", "hafta", "skor", "rakipSkor")}
                                                | {"deger": f(t), **({"deneme": deneme(t)} if deneme else {})} for t in sirali]}
    ileri = lambda k: (lambda t: (t["ileri"] or {}).get(k) if t["ileri"] else None)
    fiba = lambda k: (lambda t: (fiba_tk.get((str(t["mac"]), "ev" if t["evde"] else "dep")) or {}).get(k))  # noqa: E731
    tek_mac_kategori = [
        tek_mac("rib", "Bir maçta en çok ribaund", lambda t: t["rib"]),
        tek_mac("hr", "Bir maçta en çok hücum ribaundu", lambda t: t["hr"]),
        tek_mac("sr", "Bir maçta en çok savunma ribaundu", lambda t: t["sr"]),
        tek_mac("ast", "Bir maçta en çok asist", lambda t: t["ast"]),
        tek_mac("tc", "Bir maçta en çok top çalma", lambda t: t["tc"]),
        tek_mac("blk", "Bir maçta en çok blok", lambda t: t["blk"]),
        tek_mac("tk", "Bir maçta en çok top kaybı", lambda t: t["tk"]),
        tek_mac("tkaz", "Bir maçta en az top kaybı", lambda t: t["tk"], az=True),
        tek_mac("faul", "Bir maçta en çok faul", lambda t: t["faul"]),
        tek_mac("vp", "Bir maçta en yüksek verimlilik", lambda t: t["vp"]),
        tek_mac("iki", "Bir maçta en çok 2 sayılık", lambda t: t["iki"][0], deneme=lambda t: t["iki"][1]),
        tek_mac("sa", "Bir maçta en çok serbest atış", lambda t: t["sa"][0], deneme=lambda t: t["sa"][1]),
        tek_mac("ba", "Bir maçta en çok boyalı alan sayısı", ileri("ba")),
        tek_mac("hh", "Bir maçta en çok hızlı hücum sayısı", ileri("hh")),
        tek_mac("is", "Bir maçta en çok ikinci şans sayısı", ileri("is")),
        tek_mac("tks", "Bir maçta en çok top kaybından sayı", ileri("tks")),
        tek_mac("benc", "Bir maçta en çok yedeklerden sayı", ileri("benc")),
        tek_mac("iseri", "Bir maçta en büyük sayı serisi", ileri("seri")),
        # FIBA oyun akışından (oyuncu-ileri-mac.json; kullanıcı 2026-12-23)
        tek_mac("c4", "Bir maçta 4. çeyrekte en çok sayı", fiba("c4")),
        # Geri dönüş: kazandığı maçta rakibin en büyük önü (ileri-istatistik.json; Maçlar'daki "En büyük geri dönüş" ile aynı)
        tek_mac("donus", "En büyük geri dönüş", lambda t: ((tmac.get((t["rakip"], t["mac"])) or {}).get("ileri") or {}).get("fark") or None
                if (sayi(t["skor"]) or 0) > (sayi(t["rakipSkor"]) or 0) else None),
        tek_mac("tf", "Bir maçta en çok teknik faul", lambda t: fiba("tf")(t) or None),
    ]
    # Maç rekorları (kullanıcı 2026-12-11: "en çok sayı olan, en az sayı, en çok üçlük..."; çekişmeli, uzatma, ribaund, asist, top
    # çalma, blok, verimlilik kartları "gerek yok" diye çıktı; üstünlük değişikliği Temel'de): iki takımın toplamı. Uzatma, oyuncu
    # sürelerinin toplamından (5 oyuncu x 40 dk; her uzatma 5 dk); lider değişikliği, eşitlik ve geri dönüş ileri-istatistik.json'dan
    macs = []
    for m in biten:
        e, d_ = tmac.get((m["ev"], m["id"])), tmac.get((m["dep"], m["id"]))
        es, ds = sayi(m["evSkor"]), sayi(m["depSkor"])
        if not e or not d_ or es is None or ds is None:
            continue
        i_ = (iist.get(str(m["id"])) or {})
        ie, idp = i_.get("ev") or {}, i_.get("dep") or {}
        sure = max(e["sn"], d_["sn"]) / 5
        kaybeden = ie if es < ds else idp
        macs.append({"x": {"ev": m["ev"], "dep": m["dep"], "evSkor": es, "depSkor": ds, "mac": m["id"], "hafta": m["hafta"]},
                     "e": e, "d": d_, "uzatma": max(0, round((sure - 2400) / 300)), "seyirci": sy.get(str(m["id"])),
                     "degisim": ie.get("degisim"), "esitlik": ie.get("esitlik"),
                     # Kazananın düştüğü en büyük fark = kaybedenin en büyük önü (berabere biten maç yok)
                     "donus": kaybeden.get("fark") if i_ else None,
                     "c4": (fiba_tk[(str(m["id"]), "ev")]["c4"] + fiba_tk[(str(m["id"]), "dep")]["c4"])
                     if (str(m["id"]), "ev") in fiba_tk and (str(m["id"]), "dep") in fiba_tk else None})
    # Uzatmasız: uzatmalı maçlarda skor kartları 40. dakika skoruyla; istatistik kartlarına uzatmalı maçlar girmez (uzatmadakini ayıramayız)
    normal = normal_sure_skorlari(lig, [m["x"] | {"id": m["x"]["mac"]} for m in macs if m["uzatma"]])
    secili = [macs]  # mac_kategorileri hangi maç listesiyle çağrıldıysa
    def mac_rekor(anah, ad, f, az=False, deneme=None, ikinci=None, isabet=None):
        uygun = [m for m in secili[0] if f(m) is not None]
        sirali = sorted(uygun, key=lambda m: ((f(m) if az else -f(m)), (ikinci(m) if ikinci else 0), -m["x"]["hafta"], m["x"]["mac"]))[:REKOR_KAC]
        return {"id": anah, "ad": ad, "liste": [{**m["x"], "deger": f(m), **({"deneme": deneme(m)} if deneme else {}),
                                               **({"isabet": isabet(m)} if isabet else {})} for m in sirali]}
    top = lambda a: (lambda m: m["e"][a] + m["d"][a])
    top2 = lambda a, i: (lambda m: m["e"][a][i] + m["d"][a][i])
    toplam_skor = lambda m: m["x"]["evSkor"] + m["x"]["depSkor"]
    fark = lambda m: abs(m["x"]["evSkor"] - m["x"]["depSkor"])
    # Berabere (uzatmasız skorda uzatmalı maç): kazanan/kaybeden yok
    kaybeden_skor = lambda m: None if m["x"]["evSkor"] == m["x"]["depSkor"] else min(m["x"]["evSkor"], m["x"]["depSkor"])
    kazanan_skor = lambda m: None if m["x"]["evSkor"] == m["x"]["depSkor"] else max(m["x"]["evSkor"], m["x"]["depSkor"])
    def mac_kategorileri(liste):
        secili[0] = liste
        return [
        mac_rekor("skor", "En çok sayılı maç", toplam_skor),
        mac_rekor("azskor", "En az sayılı maç", toplam_skor, az=True),
        mac_rekor("fark", "En farklı maç", fark),
        mac_rekor("degisim", "Üstünlüğün en çok değiştiği maç", lambda m: m["degisim"]),
        mac_rekor("kaybeden", "Kaybedenin en yüksek skoru", kaybeden_skor),
        mac_rekor("kazanan", "Kazananın en düşük skoru", kazanan_skor, az=True),
        mac_rekor("ucluk", "En çok üçlük", top2("uc", 0), deneme=top2("uc", 1)),
        mac_rekor("azucluk", "En az üçlük", top2("uc", 0), az=True, deneme=top2("uc", 1)),
        mac_rekor("ucd", "En çok üçlük denemesi", top2("uc", 1)),
        # Serbest atış denemeye göre, isabeti yanında (kullanıcı 2026-12-14); eşitlikte isabeti çok olan üstte
        mac_rekor("sa", "En çok serbest atış", top2("sa", 1), ikinci=lambda m: -top2("sa", 0)(m), isabet=top2("sa", 0)),
        mac_rekor("tk", "En çok top kaybı", top("tk")),
        mac_rekor("tkaz", "En az top kaybı", top("tk"), az=True),
        mac_rekor("faul", "En çok faul", top("faul")),
        mac_rekor("seyirci", "En kalabalık maç", lambda m: m["seyirci"]),
        mac_rekor("esitlik", "En çok eşitlik", lambda m: m["esitlik"]),
        mac_rekor("donus", "En büyük geri dönüş", lambda m: m["donus"]),
        mac_rekor("c4", "En çok sayılı 4. çeyrek", lambda m: m["c4"]),
        ]
    mac = mac_kategorileri(macs)
    SKOR_KART = {"skor", "azskor", "fark", "kaybeden", "kazanan"}
    uzsiz = []
    for m in macs:
        if not m["uzatma"]:
            uzsiz.append(m)
        elif str(m["x"]["mac"]) in normal:
            ev, dep = normal[str(m["x"]["mac"])]
            uzsiz.append({**m, "x": {**m["x"], "evSkor": ev, "depSkor": dep, "son": [m["x"]["evSkor"], m["x"]["depSkor"]]}, "uzSkor": True})
    skorlu = {k["id"]: k for k in mac_kategorileri(uzsiz)}
    uzatmasiz = {k["id"]: k for k in mac_kategorileri([m for m in macs if not m["uzatma"]])}
    mac_uz = [skorlu[k["id"]] if k["id"] in SKOR_KART else k if k["id"] == "seyirci" else uzatmasiz[k["id"]] for k in mac]
    takim = [
        {"id": "skor", "ad": "En yüksek skor", "liste": [{**x, "deger": x["skor"]} for x in sorted(skorlar, key=lambda x: (-x["skor"], x["mac"]))[:REKOR_KAC]]},
        {"id": "fark", "ad": "En farklı galibiyet", "liste": [{**x, "deger": x["skor"] - x["rakipSkor"]}
                                                             for x in sorted(skorlar, key=lambda x: (-(x["skor"] - x["rakipSkor"]), x["mac"]))[:REKOR_KAC]]},
        {"id": "ucluk", "ad": "Bir maçta en çok üçlük", "liste": sorted(ucluk.values(), key=lambda x: (-x["deger"], x["deneme"], x["mac"]))[:REKOR_KAC]},
        {"id": "seyirci", "ad": "En kalabalık maç", "liste": sorted(kalabalik, key=lambda x: (-x["deger"], x["mac"]))[:REKOR_KAC]},
        {"id": "seri", "ad": "En uzun galibiyet serisi", "liste": seriler},
        {"id": "mseri", "ad": "En uzun mağlubiyet serisi", "liste": takim_serileri("M")},
        {"id": "evseri", "ad": "Evde en uzun galibiyet serisi", "liste": takim_serileri("G", True)},
        {"id": "depseri", "ad": "Deplasmanda en uzun galibiyet serisi", "liste": takim_serileri("G", False)},
        {"id": "dusuk", "ad": "En düşük skor", "liste": [{**x, "deger": x["skor"]} for x in sorted(skorlar, key=lambda x: (x["skor"], x["mac"]))[:REKOR_KAC]]},
        {"id": "yenilen", "ad": "En az sayı yenen", "liste": [{**x, "deger": x["rakipSkor"]}
                                                           for x in sorted(skorlar, key=lambda x: (x["rakipSkor"], x["mac"]))[:REKOR_KAC]]},
        *tek_mac_kategori,
    ]
    # rekorlar.json ilk 10 (herkese açılır); rekorlar50.json ilk 50 (yalnız arama yapılınca yüklenir)
    ilk = lambda kategoriler, n: [{**k, "liste": k["liste"][:n]} for k in kategoriler]
    toplam = {"ddToplam": cift_toplam, "tdToplam": uclu_toplam}
    yaz(CIKTI / lig / "rekorlar.json", {"oyuncu": ilk(oyuncu, 10), "dd": dd[:15], **toplam, "takim": ilk(takim, 10), "mac": ilk(mac, 10), "macUz": ilk(mac_uz, 10)})
    yaz(CIKTI / lig / "rekorlar50.json", {"oyuncu": oyuncu, "dd": dd[:REKOR_KAC], "takim": takim, "mac": mac, "macUz": mac_uz})
    # Yerli (kartlardaki Genel | Yerli düğmesi). Devşirmeleri site süzer (ortak.js devsirmeMi); yerleri boş kalmasın diye fazladan satır
    if turkler:
        y_oyuncu, y_dd = oyuncu_rekorlari([px for px in satirlar if str(px[0]["id"]) in turkler], REKOR_KAC + 30)
        yaz(CIKTI / lig / "rekorlaryerli.json", {"oyuncu": y_oyuncu, "dd": y_dd[:REKOR_KAC + 30]})


def tbl_fantezi_uret(kaynak, bilgi, hafta_ozet):
    """TBL Fantezi Ligi (ortak motor, site/tbl/) için: haftaların ilk maç saatleri (değişikliğin geçerli olacağı hafta)
    ve TBL kadro hareketleri (lige katılan / takım değiştiren / ayrılan; yeni katılana 36 saat bekleme başlar)."""
    hedef = KOK / "site" / "tbl" / "data"
    yaz(hedef / "index.json", {"guncelHafta": bilgi.get("guncel"), "haftalar": hafta_ozet,
                               "guncelleme": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    rehber = oku(kaynak, "oyuncular.json") or {}
    # Karşılaştırılan önceki liste depoda (site/tbl/data/rehber-onceki.json), hareketlerle birlikte gönderilir. Önceden her cihazın
    # cache/ klasöründeydi: gönderim çakışıp yeniden üretilince önbellek çoktan güncellenmiş olduğundan hareket kayboluyordu
    # (Emmanuel Ayok Akot, 7 Ara; kullanıcı 2026-12-11 lisansları güncelletirken bulundu)
    onceki_yol = hedef / "rehber-onceki.json"
    if not onceki_yol.exists() and (CACHE / "tbl_rehber.json").exists():
        onceki_yol = CACHE / "tbl_rehber.json"
    hareket_yol = hedef / "hareketler.json"
    hareketler = json.loads(hareket_yol.read_text(encoding="utf-8")) if hareket_yol.exists() else []
    if onceki_yol.exists():
        onceki = json.loads(onceki_yol.read_text(encoding="utf-8"))
        zaman = datetime.now(timezone.utc).isoformat(timespec="seconds")
        yeni = []
        for pid, o in rehber.items():
            e = onceki.get(pid)
            if o.get("aktif") and (not e or not e.get("aktif")):
                yeni.append({"zaman": zaman, "id": pid, "ad": o["ad"], "tur": "yeni", "yeniTakim": o.get("takim")})
            elif o.get("aktif") and e.get("takim") != o.get("takim"):
                yeni.append({"zaman": zaman, "id": pid, "ad": o["ad"], "tur": "transfer", "eskiTakim": e.get("takim"), "yeniTakim": o.get("takim")})
        for pid, e in onceki.items():
            if e.get("aktif") and not (rehber.get(pid) or {}).get("aktif"):
                yeni.append({"zaman": zaman, "id": pid, "ad": e["ad"], "tur": "ayrildi", "eskiTakim": e.get("takim")})
        # Oyuncunun son hareketiyle aynıysa yazılmaz: veri başka yerden (bilgisayar/telefon) önce işlendiyse yeni katılanın
        # 36 saatlik talep süresi yeniden başlamasın
        son = {}
        for h in hareketler:
            son.setdefault(h["id"], (h["tur"], h.get("eskiTakim"), h.get("yeniTakim")))
        yeni = [h for h in yeni if son.get(h["id"]) != (h["tur"], h.get("eskiTakim"), h.get("yeniTakim"))]
        sinir = (datetime.now(timezone.utc).timestamp() - 90 * 86400)
        hareketler = [h for h in yeni + hareketler if datetime.fromisoformat(h["zaman"]).timestamp() >= sinir]
    yaz(hareket_yol, hareketler)
    if rehber:  # kaynak okunamadıysa önceki liste korunur
        (hedef / "rehber-onceki.json").write_text(json.dumps({pid: {"ad": o["ad"], "takim": o.get("takim"), "aktif": o.get("aktif")}
                                                             for pid, o in rehber.items()}, ensure_ascii=False), encoding="utf-8")


def youtube_uret():
    """Kanalın video akışından (RSS) son videolar, Canlı sekmesinden son canlı yayınlar. API anahtarı gerekmez."""
    import xml.etree.ElementTree as ET

    def indir(url):
        istek = urllib.request.Request(url, headers={"User-Agent": TARAYICI, "Accept-Language": "tr-TR"})
        with urllib.request.urlopen(istek, timeout=30) as y:
            return y.read()

    ns = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015", "m": "http://search.yahoo.com/mrss/"}
    kok = ET.fromstring(indir(f"https://www.youtube.com/feeds/videos.xml?channel_id={YOUTUBE['id']}"))
    videolar = []
    for e in kok.findall("a:entry", ns):
        ist = e.find("m:group/m:community/m:statistics", ns)
        videolar.append({
            "id": e.find("yt:videoId", ns).text, "baslik": e.find("a:title", ns).text, "tarih": e.find("a:published", ns).text,
            "kisa": "/shorts/" in (e.find("a:link", ns).get("href") or ""), "izlenme": int(ist.get("views")) if ist is not None else None,
        })
    # Canlı sekmesi: sayfadaki ilk veri (ytInitialData) içindeki yayın kartları, en yenisi başta
    sayfa = indir(f"https://www.youtube.com/@{YOUTUBE['kullanici']}/streams").decode("utf-8", "replace")
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", sayfa)
    yayinlar = []

    def gez(o):
        if isinstance(o, dict):
            if "lockupViewModel" in o:
                v = o["lockupViewModel"]
                md = v.get("metadata", {}).get("lockupMetadataViewModel", {})
                satirlar = [p.get("text", {}).get("content", "") for r in md.get("metadata", {}).get("contentMetadataViewModel", {}).get("metadataRows", [])
                            for p in r.get("metadataParts", [])]
                metin = " ".join(satirlar).lower()
                yayinlar.append({"id": v.get("contentId"), "baslik": md.get("title", {}).get("content", ""), "bilgi": " · ".join(x for x in satirlar if x),
                                 "canli": "izliyor" in metin or "watching" in metin, "planli": "planlan" in metin or "scheduled" in metin})
            for x in o.values():
                gez(x)
        elif isinstance(o, list):
            for x in o:
                gez(x)

    if m:
        gez(json.loads(m.group(1)))
    yayinlar = [y for y in yayinlar if y["id"]][:12]
    yaz(CIKTI / "youtube.json", {"kanal": YOUTUBE, "guncelleme": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                                 "yayinlar": yayinlar, "videolar": videolar})
    return len(yayinlar), len(videolar)


# ---------- TBL maç yayınları (YouTube) ----------
# TBF TV ve HT Spor TBL maçlarını kendi YouTube kanallarında yayınlıyor (ikisi de gömmeye izin veriyor). Kanalların Canlı
# sekmesindeki yayınlar başlıktan maça eşlenir: "Ev - Deplasman Türkiye Sigorta Türkiye Basketbol Ligi 12.Hafta" (TBF),
# "Ev - Deplasman | Türkiye Sigorta TBL" (HT Spor). Planlanan yayının adresi önceden belli; maç başlayınca aynı adres canlı
# yayına, bitince kayda döner. Bulunanlar site/data/tbl/yayin.json'da birikir (eskiler silinmez). API anahtarı gerekmez.
YAYIN_KANALLARI = [{"ad": "TBF TV", "kullanici": "TBF"}, {"ad": "HT Spor", "kullanici": "htspor"}]
# Başlıklarda kısaltılan adlar ve takımların kanallarda geçen diğer adları
YAYIN_KISALTMA = {"bsb": "buyuksehir belediye spor", "bb": "buyuksehir belediye", "bbsk": "buyuksehir belediye spor", "kbb": "k b b",
                  "klj": "kolejliler", "bld": "belediye", "bel": "belediye"}
YAYIN_DIGER_AD = {"kipas-k-b-b": ["Kahramanmaraş Büyükşehir Belediye Spor", "Kipaş İstiklal"], "mersin-spor": ["Mersin Basketbol"]}


def yt_indir(url, veri=None):
    istek = urllib.request.Request(url, data=veri, headers={"User-Agent": TARAYICI, "Accept-Language": "tr-TR",
                                                            **({"Content-Type": "application/json"} if veri else {})})
    with urllib.request.urlopen(istek, timeout=30) as y:
        return y.read()


def yt_kartlar(o, kartlar, devam):
    """YouTube sayfa verisindeki video kartları (kimlik, başlık, alt satırlar) ve sonraki sayfanın anahtarı."""
    if isinstance(o, dict):
        if "lockupViewModel" in o:
            v = o["lockupViewModel"]
            md = v.get("metadata", {}).get("lockupMetadataViewModel", {})
            satirlar = [p.get("text", {}).get("content", "") for r in md.get("metadata", {}).get("contentMetadataViewModel", {}).get("metadataRows", [])
                        for p in r.get("metadataParts", [])]
            if v.get("contentId"):
                kartlar.append({"id": v["contentId"], "baslik": md.get("title", {}).get("content", ""), "satirlar": satirlar})
        if "continuationItemRenderer" in o:
            t = o["continuationItemRenderer"].get("continuationEndpoint", {}).get("continuationCommand", {}).get("token")
            if t:
                devam.append(t)
        for x in o.values():
            yt_kartlar(x, kartlar, devam)
    elif isinstance(o, list):
        for x in o:
            yt_kartlar(x, kartlar, devam)


def yt_canli_sekmesi(kullanici, sayfa):
    """Kanalın Canlı sekmesindeki yayınlar, en yenisi başta; sayfa başına ~30 yayın."""
    html = yt_indir(f"https://www.youtube.com/@{kullanici}/streams").decode("utf-8", "replace")
    veri = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
    surum = re.search(r'"INNERTUBE_CLIENT_VERSION":"([^"]+)"', html)
    kartlar, devam = [], []
    if veri:
        yt_kartlar(json.loads(veri.group(1)), kartlar, devam)
    for _ in range(sayfa - 1):
        if not devam or not surum:
            break
        istek = json.dumps({"context": {"client": {"clientName": "WEB", "clientVersion": surum.group(1), "hl": "tr", "gl": "TR"}},
                            "continuation": devam[0]}).encode()
        yeni, devam = [], []
        yt_kartlar(json.loads(yt_indir("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", istek)), yeni, devam)
        if not yeni:
            break
        kartlar += yeni
        time.sleep(0.5)
    return kartlar


def _jetonlar(ad):
    out = []
    for t in anahtar(ad).split("-"):
        out += YAYIN_KISALTMA.get(t, t).split()
    birlesik, tek = [], ""  # tek harfler birleşir: k b b -> kbb
    for t in out:
        if len(t) == 1:
            tek += t
            continue
        if tek:
            birlesik.append(tek)
            tek = ""
        birlesik.append(t)
    return birlesik + ([tek] if tek else [])


def _benzer(a, b):
    import difflib
    return a == b or (len(a) >= 3 and len(b) >= 3 and (a.startswith(b) or b.startswith(a))) \
        or (len(a) >= 5 and len(b) >= 5 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.8)


def yayin_takimi(yazi, takimlar):
    """Başlıktaki takım adının bu sezonki takımı (en iyi eşleşen; emin değilse None)."""
    bt = _jetonlar(yazi)
    if not bt:
        return None

    def puan(ad):
        tt = _jetonlar(ad)
        if tt and "".join(bt) == "".join(tt):  # "Final Spor" = "FİNALSPOR"
            return 1.5
        return sum(any(_benzer(x, y) for y in tt) for x in bt) / len(bt) + (0.5 if tt and _benzer(bt[0], tt[0]) else 0)

    # Başlıktaki kelimelerin çoğu (en az %80) takımın adında olmalı: "Fenerbahçe Koleji" Fenerbahçe Gelişim değildir
    s = sorted(((max(puan(a) for a in [ad, *YAYIN_DIGER_AD.get(tid, [])]), tid) for tid, ad in takimlar.items()), reverse=True)
    return s[0][1] if s and s[0][0] >= 1.3 and (len(s) < 2 or s[0][0] > s[1][0]) else None


YAYIN_DESEN = re.compile(r"^(?:#CANLI\s*\|?\s*)?(.+?)\s+(?:\d+\s*)?[-–]\s*(?:\d+\s+)?(.+?)\s*(?:\||Türkiye Sigorta|$)")


def yayin_tarihi(satirlar, simdi):
    """Kart satırlarından yayının yaklaşık tarihi ve hata payı (gün): planlanan tarih, canlı, 'N gün önce' vb."""
    metin = " ".join(satirlar)
    m = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", metin)
    if m:
        return datetime(int(m.group(3)), int(m.group(2)), int(m.group(1)), tzinfo=timezone.utc), 1.5
    if "izliyor" in metin or "watching" in metin:
        return simdi, 1
    m = re.search(r"(\d+)\s*(dakika|dk|saat|sa|gün|hafta|hf|ay|yıl)\b", metin)
    if not m:
        return None, None
    n, birim = int(m.group(1)), {"dakika": "dk", "saat": "sa", "hafta": "hf"}.get(m.group(2), m.group(2))
    gun, pay = {"dk": (0, 1), "sa": (n / 24, 1), "gün": (n, 1.5), "hf": (7 * n + 3, 5), "ay": (30 * n + 15, 20), "yıl": (365 * n, 0)}[birim]
    return simdi - timedelta(days=gun), pay


def tbl_yayin_uret(sayfa=3):
    """TBL maçlarının YouTube yayınları -> site/data/tbl/yayin.json {maç id: {v: video, kanal}}."""
    tk = json.loads((CIKTI / "tbl" / "takimlar.json").read_text(encoding="utf-8"))
    takimlar = {t["id"]: t["ad"] for t in tk["takimlar"]}
    ciftler = {(m["ev"], m["dep"]): m for m in tk["maclar"]}  # çift devreli lig: her ev-deplasman sırası sezonda bir kez
    sezon_basi = datetime.fromisoformat(min(m["tarih"] for m in tk["maclar"])).replace(tzinfo=timezone.utc) - timedelta(days=10)
    yol = CIKTI / "tbl" / "yayin.json"
    onceki = json.loads(yol.read_text(encoding="utf-8")).get("maclar", {}) if yol.exists() else {}
    bulunan, simdi = {}, datetime.now(timezone.utc)
    for kanal in YAYIN_KANALLARI:
        try:
            kartlar = yt_canli_sekmesi(kanal["kullanici"], sayfa)
        except Exception as e:  # bir kanal okunamazsa diğeri ve önceki eşleşmeler kalır
            print(f"{kanal['ad']} okunamadı:", e)
            continue
        for k in kartlar:
            b = k["baslik"]
            if not re.search(r"Türkiye Basketbol Ligi|TBL\b", b) \
                    or re.search(r"2\.\s*Lig|Kadın|Gençler|Bölgesel|Play-?Off|Play-?In|Yarı Final|Çeyrek Final|Final Serisi|Kura", b, re.I):
                continue
            p = YAYIN_DESEN.match(b)
            if not p:
                continue
            ev = yayin_takimi(re.sub(r"\s+\d+$", "", p.group(1).strip()), takimlar)
            dep = yayin_takimi(re.sub(r"^\d+\s+", "", p.group(2).strip()), takimlar)
            m = ciftler.get((ev, dep))
            if not m:
                continue
            h = re.search(r"(\d+)\.\s*Hafta", b)
            if h and int(h.group(1)) != m["hafta"]:
                continue
            # Geçen sezonun aynı eşleşmesi karışmasın: yayın tarihi (YouTube'un "3 hf. önce" gibi kaba yazısından) sezon içinde
            # ve maç gününe yakın olmalı
            tarih, pay = yayin_tarihi(k["satirlar"], simdi)
            mac_tarihi = datetime.fromisoformat(m["tarih"]).replace(tzinfo=timezone(timedelta(hours=3)))
            if tarih is None or tarih < sezon_basi or abs((tarih - mac_tarihi).total_seconds()) > (pay + 10) * 86400:
                continue
            bulunan.setdefault(str(m["id"]), {"v": k["id"], "kanal": kanal["ad"]})  # en yenisi başta
    maclar = {**onceki, **bulunan}
    if maclar != onceki or not yol.exists():  # değişiklik yoksa dosyaya dokunulmaz (maç günü sık aramalar boş gönderim yapmasın)
        yaz(yol, {"guncelleme": simdi.isoformat(timespec="seconds"), "kanallar": YAYIN_KANALLARI,
                  "maclar": dict(sorted(maclar.items(), key=lambda x: int(x[0])))})
    return len(bulunan), len(maclar)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kaynak", default=VARSAYILAN_KAYNAK)
    ap.add_argument("--gunluk", action="store_true", help="günde 2 kezlik güncelleme: liderler ve (Cumartesi–Salı) seyirci sayıları")
    # Bilgisayar döngüsü (veri/pc_dongu.py) YouTube listesini ayrı saatlerde yeniler: hayir = ligler, sadece = yalnızca YouTube,
    # yayin = yalnızca TBL maç yayınları (maç günleri sık sık ve maçtan hemen önce)
    ap.add_argument("--youtube", choices=["evet", "hayir", "sadece", "yayin"], default="evet")
    # TBL maç yayınları: kanalların Canlı sekmesinde kaç sayfa geriye bakılır (~30 yayın/sayfa; sezon başı için 40)
    ap.add_argument("--yayin-sayfa", type=int, default=3)
    global KAYNAK
    args = ap.parse_args()
    KAYNAK = args.kaynak
    if args.youtube == "yayin":
        b, t = tbl_yayin_uret(args.yayin_sayfa)
        print(f"tbl yayınları: {b} bulundu, toplam {t} maç")
        return 0
    if args.youtube == "sadece":
        y, v = youtube_uret()
        print(f"youtube: {y} canlı yayın, {v} video")
        try:
            b, t = tbl_yayin_uret(args.yayin_sayfa)
            print(f"tbl yayınları: {b} bulundu, toplam {t} maç")
        except Exception as e:
            print("tbl yayınları okunamadı:", e)
        return 0
    index = oku(args.kaynak, "hafta/index.json")
    meta = {"guncelleme": datetime.now(timezone.utc).isoformat(timespec="seconds"), "kaynakGuncelleme": index.get("guncelleme"), "ligler": {}}
    for lig in LIGLER:
        bilgi = (index.get("maclar") or {}).get(lig)
        if not bilgi:
            continue
        meta["ligler"][lig] = lig_uret(args.kaynak, lig, bilgi, args.gunluk)
        hafta_ozet = meta["ligler"][lig].pop("_haftaOzet")
        if lig == "tbl":
            tbl_fantezi_uret(args.kaynak, bilgi, hafta_ozet)
        print(f"{lig}: {meta['ligler'][lig]['takimSayisi']} takım, {meta['ligler'][lig]['oyuncuSayisi']} oyuncu")
    try:
        if args.youtube == "evet":
            y, v = youtube_uret()
            print(f"youtube: {y} canlı yayın, {v} video")
    except Exception as e:  # YouTube okunamazsa önceki dosya kalır; ligler etkilenmez
        print("youtube okunamadı:", e)
    import tb2l
    if tb2l.hazir(tb2l.oku()):  # menüde TB2L (veri/tb2l.py)
        meta["tb2l"] = True
    yaz(CIKTI / "meta.json", meta)
    print("tamam:", CIKTI)


if __name__ == "__main__":
    sys.exit(main())
