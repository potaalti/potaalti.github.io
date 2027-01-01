"""Pota Altı BSL Fantezi Ligi verisi: TBF sitesinden BSL oyuncularını ve haftalık verimlilik (VP) puanlarını çeker.

Çıktılar (site/bsl/data/):
  oyuncular.json   -> bütün BSL oyuncuları: ad, takım, ülke, Türk mü, bu sezonun maç başı VP ortalaması
  hafta/<n>.json   -> haftanın maçları ve oyuncuların o haftaki VP'si ve süresi
  index.json       -> sezonun bütün haftaları (ilk maç saatleriyle), güncel hafta, güncelleme zamanı
  maclar/<n>.json  -> Maçlar sekmesi: haftanın fikstürü ve skorları (sezonun bütün haftaları)

Biten maçların istatistikleri cache/ klasöründe saklanır, tekrar indirilmez.
Maç sırasında TBF oyuncu istatistiği yayınlamadığı için canlı skor ve VP'ler FIBA LiveStats'ten okunur;
TBF maçı "bitti" yapınca kesin veri TBF'den alınır.
Kullanım:  python veri_guncelle.py            -> her şeyi günceller (günde 2 kez)
           python veri_guncelle.py --akilli   -> sadece maç saatlerinde çalışır (3 dakikada bir tetiklenir)
"""
import gzip
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "veri"))
import tbf_fren  # noqa: E402
# Web dosyaları Pota Altı App'in site/bsl/ klasöründe
DATA = ROOT.parent / "site" / "bsl" / "data"
CACHE = ROOT / "cache"

API = "https://www.tbf.org.tr/api"
LIG_ID = 22214  # BSL 2026-2027
SEZON_ID = 174
# Sezon içinde adı değişen takımlar: TBF eski maçlarda ve fikstürde eski adı, yenilerde yeni adı veriyor; hepsi yeni ada
# yazılır (takım kimliği addan üretiliyor, iki ayrı takım görünmesin). Eski TBL deposunda fetch_tbf.py'de de aynı liste.
TAKIM_AD = {"BEŞİKTAŞ": "BEŞİKTAŞ FUZUL"}  # 2026-11-15 (BSL 8. hafta)


def takim_adi(ad):
    return TAKIM_AD.get(ad, ad)


HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://www.tbf.org.tr/ligler/bsl-2026-2027/maclar",
}
TURKIYE = timezone(timedelta(hours=3))  # TBF maç saatleri Türkiye saatiyle
# Maç saati: başlamadan 10 dk önceden, TBF maçı "bitti" yapana kadar (en fazla 6 saat) canlı izlenir
MAC_ONCESI, MAC_PENCERESI = timedelta(minutes=10), timedelta(hours=6)
FIBA_URL = "https://fibalivestats.dcd.shared.geniussports.com/data/{}/data.json"
TR_HARF = str.maketrans({"ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u"})
KILIT = CACHE / "calisiyor.kilit"

# TBF matchStatusId: 1 = maç sonu, 4 = oynanmadı; diğerleri canlı kabul edilir
DURUM_BITTI, DURUM_OYNANMADI = 1, 4
STAT_LISTELERI = (("homeTopFive", "ev"), ("homeBenchPlayers", "ev"),
                  ("awayTopFive", "dep"), ("awayBenchPlayers", "dep"))


# TBF sitesi çöktüğünde (2026-12-05, HTTP 522) canlı skor durmasın: ilk başarısız istekten sonra TBF'ye o turda
# tekrar gidilmez; fikstür sitedeki son veriden (data/maclar) okunur, başlamış maçlar FIBA'dan izlenir.
TBF_KAPALI = False
# Sitedeki eski maç kayıtlarında FIBA numarası yok (2026-12-05'te fiba alanı eklendi); 10. haftanınkiler elle
FIBA_YEDEK = {346351: 2963386, 346346: 2963387, 346352: 2963388, 346347: 2963389,
              346349: 2963390, 346348: 2963391, 346350: 2963392, 346353: 2963393}


def api(yol, deneme=3):
    global TBF_KAPALI
    if TBF_KAPALI:
        raise RuntimeError(f"TBF kapalı: {yol}")
    try:
        return tbf_fren.getir(API + yol, HEADERS, deneme)["data"]
    except Exception as e:  # noqa: BLE001 - TBF'ye ulaşılamıyor
        TBF_KAPALI = True
        raise RuntimeError(f"TBF isteği başarısız: {yol} ({e})") from e


DEGISTI = False  # bu çalışmada herhangi bir dosyanın içeriği değişti mi


def json_yaz(yol, veri):
    global DEGISTI
    yol.parent.mkdir(parents=True, exist_ok=True)
    metin = json.dumps(veri, ensure_ascii=False, indent=1)
    if yol.exists() and yol.read_text(encoding="utf-8") == metin:
        return
    DEGISTI = True
    yol.write_text(metin, encoding="utf-8", newline="\n")


def saniye(sure):
    """'25:48' -> 1548"""
    try:
        dk, sn = (sure or "0:00").split(":")
        return int(dk) * 60 + int(sn)
    except ValueError:
        return 0


def turk_mu(ulke):
    """Türk oyuncu kuralı için: TÜRKİYE ve KKTC"""
    u = (ulke or "").upper()
    return u in ("TÜRKİYE", "TURKIYE", "KKTC") or "KIBRIS" in u


def durum_adi(status_id):
    if status_id == DURUM_BITTI:
        return "bitti"
    if status_id == DURUM_OYNANMADI:
        return "oynanmadi"
    return "canli"


def onbellekli(ad, yol, sakla):
    """sakla(veri) True ise veri cache/ad dosyasına yazılır; dosya varsa TBF'ye gidilmez."""
    cache_yol = CACHE / ad
    if cache_yol.exists():
        return json.loads(cache_yol.read_text(encoding="utf-8"))
    if TBF_KAPALI:
        return None
    veri = api(yol)
    if sakla(veri):
        json_yaz(cache_yol, veri)
    return veri


def hafta_maclari(hafta, guncel):
    """Haftanın maç listesi; bütün maçları bitmiş geçmiş haftalar önbellekten okunur."""
    yol = f"/Match/get-all-matches-for-filter?ActivityId={LIG_ID}&WeekFilter={hafta}&Page=1&PageSize=-1"
    if TBF_KAPALI:
        cache_yol = CACHE / f"hafta-{hafta}.json"
        if hafta < guncel and cache_yol.exists():
            return json.loads(cache_yol.read_text(encoding="utf-8")) or []
        return site_yedegi(hafta)
    if hafta >= guncel:
        return api(yol) or []
    return onbellekli(f"hafta-{hafta}.json", yol,
                      lambda v: bool(v) and all(m["matchStatusId"] == DURUM_BITTI for m in v)) or []


# Pota Altı Kupası (kullanıcı 2026-12-04): oyuncunun haftalık kategori toplamları. Atışlar [isabet, deneme]; sah: saha içi (2+3)
KATEGORI_ALANLARI = (("sayi", "points"), ("rib", "totalRebounds"), ("ast", "assists"), ("tc", "steals"), ("blk", "blocks"), ("tk", "turnovers"))


def kategori_ekle(k, o):
    n = lambda a: o.get(a) or 0  # noqa: E731
    for alan, tbf in KATEGORI_ALANLARI:
        k[alan] = k.get(alan, 0) + n(tbf)
    for alan, isabet, deneme in (("uc", ("threePointShots",), ("threePointShotAttempts",)),
                                 ("sah", ("twoPointShots", "threePointShots"), ("twoPointShotAttempts", "threePointShotAttempts")),
                                 ("sa", ("freeThrows",), ("freeThrowAttempts",))):
        eski = k.get(alan, [0, 0])
        k[alan] = [eski[0] + sum(n(a) for a in isabet), eski[1] + sum(n(a) for a in deneme)]


def site_yedegi(hafta):
    """TBF kapalıyken haftanın maç listesi sitedeki son veriden, TBF biçiminde."""
    yol = DATA / "maclar" / f"{hafta}.json"
    if not yol.exists():
        return []
    durumlar = {"bitti": DURUM_BITTI, "oynanmadi": DURUM_OYNANMADI}
    return [{"matchId": m["id"], "matchDate": m["tarih"], "matchStatusId": durumlar.get(m["durum"], 2),
             "homeTeam": {"name": m["ev"], "id": m["evId"], "score": m.get("evSkor")},
             "awayTeam": {"name": m["dep"], "id": m["depId"], "score": m.get("depSkor")},
             "salonAdi": m.get("salon"), "broadcastChannel": m.get("yayin"),
             "genuisId": m.get("fiba") or FIBA_YEDEK.get(m["id"])}
            for m in json.loads(yol.read_text(encoding="utf-8"))["maclar"]]


def tbf_haftalari():
    """Sezonun haftaları; TBF kapalıysa sitedeki son index.json'dan."""
    try:
        return api(f"/League/get-league-weeks?leagueId={LIG_ID}&seasonId={SEZON_ID}")
    except RuntimeError as e:
        index = json.loads((DATA / "index.json").read_text(encoding="utf-8"))
        print(f"TBF'ye ulaşılamıyor ({e}); fikstür sitedeki son veriden, canlı skor FIBA'dan")
        return [{"sezon_Hafta": h["hafta"], "isCurrentWeek": h["hafta"] == index["guncelHafta"]} for h in index["haftalar"]]


def guncel_ilerlet(guncel, takvim):
    """TBF kapalıyken güncel hafta sitedeki son değerde takılı kalıyordu (2027-01-01: 12'de kaldı, 14. hafta hiç işlenmedi):
    ilk maçının saati gelen (10 dk kala) hafta güncel sayılır. takvim: index.json'daki haftalar."""
    sinir = (datetime.now(timezone.utc) + timedelta(minutes=10))
    basladi_ = {h["hafta"] for h in takvim if h.get("ilkMac") and "T00:00:00" not in h["ilkMac"] and datetime.fromisoformat(h["ilkMac"]) <= sinir}
    while guncel + 1 in basladi_:  # sırayla: öne alınan tek maç yüzünden ilerideki haftaya atlanmasın
        guncel += 1
    return guncel


def mac_istatistik(mac_id, bitti):
    yol = f"/Match/mac-istatistik?matchId={mac_id}"
    if TBF_KAPALI and not bitti:
        return {}
    if not bitti:
        return api(yol) or {}
    # TBF maçı "bitti" yapıp istatistikleri birkaç dakika geç yayınlayabiliyor: boş veriyi saklama
    return onbellekli(f"mac-{mac_id}.json", yol, lambda v: bool((v or {}).get("homeTopFive"))) or {}


# ---------- FIBA LiveStats: maç sırasındaki canlı veri ----------
def ad_anahtari(ad):
    """'Ali Işık (K)' ve 'ALI ISIK' aynı anahtara iner (FIBA ve TBF adlarını eşleştirmek için)."""
    s = (ad or "").replace("İ", "i").replace("I", "ı").lower().translate(TR_HARF)
    return " ".join("".join(c if c.isalnum() else " " for c in s.replace("(k)", " ")).split())


def fiba_canli(genius_id):
    try:
        req = urllib.request.Request(FIBA_URL.format(genius_id), headers={"User-Agent": HEADERS["User-Agent"], "Accept-Encoding": "gzip"})  # 444 KB yerine 31 KB
        with urllib.request.urlopen(req, timeout=30) as r:
            ham = r.read()
            return json.loads(gzip.decompress(ham) if r.headers.get("Content-Encoding") == "gzip" else ham)
    except urllib.error.HTTPError as e:
        if e.code not in (403, 404):  # 403/404: maç henüz başlamadı, FIBA'da veri yok
            print(f"  FIBA canlı veri alınamadı ({genius_id}): {e}")
        return None
    except Exception as e:  # noqa: BLE001 - canlı veri yoksa maç TBF'deki haliyle kalır
        print(f"  FIBA canlı veri alınamadı ({genius_id}): {e}")
        return None


def fiba_basladi(d):
    return any(saniye(p.get("sMinutes")) > 0 for t in d.get("tm", {}).values() for p in (t.get("pl") or {}).values())


def fiba_bitti(d):
    """FIBA akışında maç sonu kaydı var ve skor eşit değil (TBF kapalıyken maçı bitti saymak için; kullanıcı 2026-12-26: dünkü maç
    TBF 403 verdiği için "kesinleşiyor"da kaldı)."""
    tm = d.get("tm") or {}
    skor = [str((tm.get(n) or {}).get("score", "")) for n in ("1", "2")]
    return skor[0] != skor[1] and any(e.get("actionType") == "game" and e.get("subType") == "end" for e in d.get("pbp") or [])


def fiba_istatistik(d, mac, kimlik):
    """FIBA verisini TBF mac-istatistik biçimine çevirir. Oyuncular TBF kimliğine ad + takım ile eşlenir.
    Döndürür: (istatistik, ev skoru, deplasman skoru, canlı durum)"""
    stat = {}
    for tno, taraf, kisa in (("1", "home", "ev"), ("2", "away", "dep")):
        tm = d["tm"][tno]
        ilk5, yedek = [], []
        for p in (tm.get("pl") or {}).values():
            ad = f"{p.get('firstName', '')} {p.get('familyName', '')}".strip()
            pid = kimlik.get((ad_anahtari(ad), mac[f"{kisa}Id"])) or "fiba-" + ad_anahtari(ad).replace(" ", "-")
            sn = saniye(p.get("sMinutes"))
            kayit = {
                "playerId": pid, "playerName": ad, "minutesPlayed": f"{sn // 60}:{sn % 60:02d}",
                "efficiency": p.get("eff_1", 0), "totalRebounds": p.get("sReboundsTotal", 0),
                "blocks": p.get("sBlocks", 0), "assists": p.get("sAssists", 0),
                # Pota Altı Kupası kategorileri (TBF'nin alan adlarıyla)
                "points": p.get("sPoints", 0), "steals": p.get("sSteals", 0), "turnovers": p.get("sTurnovers", 0),
                "twoPointShots": p.get("sTwoPointersMade", 0), "twoPointShotAttempts": p.get("sTwoPointersAttempted", 0),
                "threePointShots": p.get("sThreePointersMade", 0), "threePointShotAttempts": p.get("sThreePointersAttempted", 0),
                "freeThrows": p.get("sFreeThrowsMade", 0), "freeThrowAttempts": p.get("sFreeThrowsAttempted", 0),
            }
            (ilk5 if p.get("starter") else yedek).append(kayit)
        stat[f"{taraf}TopFive"], stat[f"{taraf}BenchPlayers"] = ilk5, yedek
    durum = {"periyot": d.get("period"), "saat": d.get("clock"), "uzatma": d.get("periodType") == "OVERTIME"}
    return stat, str(d["tm"]["1"].get("score", 0)), str(d["tm"]["2"].get("score", 0)), durum


def fiba_takimlari_tutuyor(d, mac):
    """FIBA'daki ev ve deplasman adı maçın takımlarıyla en az bir ortak ayırt edici kelime (4+ harf, spor/basketbol gibi genel
    kelimeler sayılmaz) paylaşıyor mu (TBF kapalıyken FIBA numarası tahminle verilmiş olabilir)."""
    genel = {"spor", "basket", "basketbol", "belediye", "belediyesi", "belediyespor", "buyuksehir", "kulubu", "gelisim", "genclik"}
    kelime = lambda ad: {k for k in ad_anahtari(ad).split() if len(k) >= 4 and k not in genel}  # noqa: E731
    tm = d.get("tm") or {}
    return all(kelime((tm.get(n) or {}).get("name", "")) & kelime(mac[t]) for n, t in (("1", "ev"), ("2", "dep")))


def basladi(tarih):
    return not tarih.endswith("T00:00:00") and datetime.fromisoformat(tarih) <= datetime.now(TURKIYE).replace(tzinfo=None)


def mac_saatinde(tarih, simdi=None):
    """Maç başlamak üzere ya da oynanıyor/kesinleşmedi mi (başlamadan 10 dk önce - 6 saat sonra)."""
    if tarih.endswith("T00:00:00"):  # TBF saati belli olmayan maçı 00:00 verir
        return False
    simdi = simdi or datetime.now(TURKIYE).replace(tzinfo=None)
    baslama = datetime.fromisoformat(tarih)
    return baslama - MAC_ONCESI <= simdi <= baslama + MAC_PENCERESI


def guncelleme_gerekli():
    """--akilli: sitedeki son veriye göre bitmemiş bir maçın saatinde miyiz (internete çıkmadan)."""
    try:
        index = json.loads((DATA / "index.json").read_text(encoding="utf-8"))
        guncel = guncel_ilerlet(index["guncelHafta"], index["haftalar"])
    except (OSError, ValueError, KeyError):
        return True
    for hafta in (guncel, guncel + 1):
        yol = DATA / "maclar" / f"{hafta}.json"
        if not yol.exists():
            continue
        for m in json.loads(yol.read_text(encoding="utf-8"))["maclar"]:
            if m["durum"] != "bitti" and mac_saatinde(m["tarih"]):
                return True
    return False


def mac_kaydi(m):
    return {
        "id": m["matchId"], "tarih": m["matchDate"], "durum": durum_adi(m["matchStatusId"]),
        "ev": takim_adi(m["homeTeam"]["name"]), "evId": m["homeTeam"]["id"], "evSkor": m["homeTeam"]["score"] or None,
        "dep": takim_adi(m["awayTeam"]["name"]), "depId": m["awayTeam"]["id"], "depSkor": m["awayTeam"]["score"] or None,
        "salon": m.get("salonAdi"), "yayin": m.get("broadcastChannel"), "fiba": m.get("genuisId"),
    }


def ilk_mac(maclar):
    """Haftanın ilk maçının saati (kadro değişikliğinin hangi haftadan geçerli olacağı buna göre)."""
    tarihler = [m["tarih"] for m in maclar if m.get("tarih")]
    return f"{min(tarihler)}+03:00" if tarihler else None


def mevki_tahmini(stat, boy):
    """Ön/Arka saha tahmini (TBF'de mevki bilgisi yok). Ribaund ve blok, asistin iki katından fazlaysa Ön.
    Kanat oyuncularında yanılabilir; kesin mevkiyi yönetici sitede belirler. Hiç oynamamışsa boydan."""
    if stat and stat["rib"] + stat["ast"] + stat["blk"] > 0:
        return "on" if stat["rib"] + 2 * stat["blk"] >= 2 * stat["ast"] else "arka"
    if boy:
        return "on" if boy >= 201 else "arka"
    return None


def kadro_hareketleri(eski, yeni):
    """BSL kadrolarındaki değişiklikler (yöneticiye bildirim): lige yeni gelen, takım değiştiren ve ligden
    ayrılan oyuncular. site/bsl/data/bsl_hareketleri.json'a en yenisi başta eklenir; son 90 gün tutulur."""
    simdi = datetime.now(timezone.utc)
    yeni_kayitlar = []
    for pid, o in yeni.items():
        e = eski.get(pid)
        kayit = {"zaman": simdi.isoformat(timespec="seconds"), "id": pid, "ad": o["ad"]}
        if o.get("aktif") and not (e and e.get("aktif")):
            yeni_kayitlar.append({**kayit, "tur": "yeni", "yeniTakim": o["takim"]})
        elif o.get("aktif") and e.get("takim") != o["takim"]:
            yeni_kayitlar.append({**kayit, "tur": "transfer", "eskiTakim": e.get("takim"), "yeniTakim": o["takim"]})
        elif e and e.get("aktif") and not o.get("aktif"):
            yeni_kayitlar.append({**kayit, "tur": "ayrildi", "eskiTakim": e.get("takim")})
    yol = DATA / "bsl_hareketleri.json"
    eskiler = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else []
    sinir = (simdi - timedelta(days=90)).isoformat(timespec="seconds")
    json_yaz(yol, yeni_kayitlar + [k for k in eskiler if k["zaman"] >= sinir])
    for k in yeni_kayitlar:
        print(f"  Kadro hareketi: {k['ad']} ({k['tur']})")


def kadrolar():
    """TBF takım kadroları: oyuncu id -> rehber kaydı (bu sezonun ortalamalarıyla)."""
    rehber = {}
    for t in api(f"/Team/get-teams-by-leauge?leaugeId={LIG_ID}"):
        kadro = api(f"/Team/get-team-active-player-list-by-season-and-league?LeagueId={LIG_ID}"
                    f"&SeasonId={SEZON_ID}&TeamProcessId={t['teamProcessId']}&prefix=bsl") or []
        for o in kadro:
            ulke = o.get("country") or ""
            rehber[str(o["personId"])] = {
                "id": str(o["personId"]),
                "ad": f"{o.get('firstName') or ''} {o.get('lastName') or ''}".strip(),
                "takim": takim_adi(t["teamName"]), "takimId": t["teamProcessId"], "takimKod": t.get("teamCode") or "",
                "ulke": ulke, "turk": turk_mu(ulke), "aktif": True,
                "mac": o.get("macSayisi") or 0,
                "vpOrt": round(o.get("verimlilikPuani") or 0, 1),
                "sayiOrt": round(o.get("sayi") or 0, 1),
                "sureOrt": o.get("sure") or "00:00",
                "foto": o.get("playerPhoto"), "boy": o.get("height"),
            }
    return rehber


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    akilli = "--akilli" in sys.argv
    if akilli and not guncelleme_gerekli():
        return
    # Önceki güncelleme hâlâ sürüyorsa (ör. 3 dakikalık tetikleme üst üste bindiyse) çık
    if KILIT.exists() and time.time() - KILIT.stat().st_mtime < 600:
        print("Önceki güncelleme hâlâ sürüyor, atlandı.")
        return
    KILIT.parent.mkdir(parents=True, exist_ok=True)
    KILIT.write_text(datetime.now().isoformat(), encoding="utf-8")
    try:
        guncelle(akilli)
    finally:
        KILIT.unlink(missing_ok=True)


def guncelle(akilli):
    print(f"{datetime.now(TURKIYE):%d.%m.%Y %H:%M} {'maç saati güncellemesi' if akilli else 'tam güncelleme'}")
    tbf_haftalar = tbf_haftalari()
    tum = sorted(int(h["sezon_Hafta"]) for h in tbf_haftalar)
    guncel = next((int(h["sezon_Hafta"]) for h in tbf_haftalar if h["isCurrentWeek"]), 1)
    onceki_index = {}
    if (DATA / "index.json").exists():
        onceki_index = json.loads((DATA / "index.json").read_text(encoding="utf-8"))
    if TBF_KAPALI:
        guncel = guncel_ilerlet(guncel, onceki_index.get("haftalar", []))
    print(f"Güncel BSL haftası: {guncel}")
    onceki_takvim = {h["hafta"]: h for h in onceki_index.get("haftalar", [])}
    # Maç saati güncellemesinde TBF kadroları yeniden çekilmez (günde 2 tam güncelleme yeter)
    if (akilli or TBF_KAPALI) and (DATA / "oyuncular.json").exists():
        rehber = {o["id"]: o for o in json.loads((DATA / "oyuncular.json").read_text(encoding="utf-8")) if o.get("aktif")}
    else:
        rehber = kadrolar()
    print(f"TBF kadrolarında {len(rehber)} oyuncu")
    kimlik = {(ad_anahtari(o["ad"]), o["takimId"]): pid for pid, o in rehber.items()}

    # Bütün haftaların fikstürü (ilk maç saatleri için); oynanmış haftaların oyuncu VP'leri
    takvim, sezon_stat = [], {}  # sezon_stat: kadroda olmayan (ligden ayrılan) oyuncular için
    for hafta in tum:
        # Maç saati güncellemesinde uzak haftaların fikstürü yeniden çekilmez
        if akilli and hafta > guncel + 1 and hafta in onceki_takvim:
            takvim.append(onceki_takvim[hafta])
            continue
        ham = sorted(hafta_maclari(hafta, guncel), key=lambda x: x["matchDate"])
        maclar = [mac_kaydi(m) for m in ham]
        takvim.append({"hafta": hafta, "ilkMac": ilk_mac(maclar), "macSayisi": len(maclar),
                       "bitti": bool(maclar) and all(m["durum"] == "bitti" for m in maclar)})
        if hafta > guncel + 1:
            json_yaz(DATA / "maclar" / f"{hafta}.json", {"hafta": hafta, "maclar": maclar})
            continue
        oyuncular = {}
        # Sitedeki son hal: FIBA'ya ulaşılamayan turda oynanan/biten maçın skoru ve puanları silinmesin (2027-01-01: telefon)
        onceki_yol = DATA / "hafta" / f"{hafta}.json"
        onceki = json.loads(onceki_yol.read_text(encoding="utf-8")) if onceki_yol.exists() else {}
        onceki_mac = {x["id"]: x for x in onceki.get("maclar", [])}
        for mac, m in zip(maclar, ham):
            stat = None
            # Başlamış ama TBF'de henüz bitmemiş maç: canlı veri FIBA LiveStats'ten. TBF kapalıyken başlamış her maç
            # (istatistiği önbellekte olmayan bitmiş maç da) FIBA'dan okunur
            fiba = m.get("genuisId") and (
                (mac["durum"] != "bitti" and mac_saatinde(mac["tarih"]))
                or (TBF_KAPALI and basladi(mac["tarih"])
                    and not (mac["durum"] == "bitti" and (CACHE / f"mac-{mac['id']}.json").exists())))
            if fiba:
                d = fiba_canli(m["genuisId"])
                if d and fiba_basladi(d) and TBF_KAPALI and not fiba_takimlari_tutuyor(d, mac):
                    print(f"  FIBA {m['genuisId']} bu maç değil ({mac['ev']} - {mac['dep']}), atlandı")
                elif d and fiba_basladi(d):
                    stat, ev, dep, durum = fiba_istatistik(d, mac, kimlik)
                    if mac["durum"] != "bitti" and TBF_KAPALI and fiba_bitti(d):
                        mac.update(durum="bitti", evSkor=ev, depSkor=dep)
                        mac.pop("canliDurum", None)
                        print(f"  {mac['ev']} - {mac['dep']} {ev}-{dep}: TBF kapalı, FIBA'da maç bitti")
                    elif mac["durum"] != "bitti":
                        mac.update(durum="canli", evSkor=ev, depSkor=dep, canliDurum=durum)
            if stat is None:
                e = onceki_mac.get(mac["id"], {})
                if mac["durum"] in ("oynanmadi", "canli") and e.get("durum") in ("canli", "bitti") and basladi(mac["tarih"]):
                    mac.update({a: e[a] for a in ("durum", "evSkor", "depSkor", "canliDurum") if a in e})
                if mac["durum"] == "oynanmadi":
                    continue
                stat = mac_istatistik(mac["id"], mac["durum"] == "bitti")
                if not stat.get("homeTopFive") and e.get("durum") in ("canli", "bitti"):
                    for pid, k in onceki.get("oyuncular", {}).items():
                        if k.get("takimId") not in (mac["evId"], mac["depId"]):
                            continue
                        oyuncular[pid] = k
                        s = sezon_stat.setdefault(pid, {"ad": k["ad"], "vp": 0, "mac": 0, "rib": 0, "blk": 0, "ast": 0})
                        s.update(takim=k["takim"], takimId=k["takimId"])
                        if k.get("saniye"):
                            s["mac"] += 1
                            for a in ("vp", "rib", "blk", "ast"):
                                s[a] += k.get(a) or 0
                    continue
            for liste, taraf in STAT_LISTELERI:
                for o in stat.get(liste) or []:
                    pid = str(o["playerId"])
                    if pid.startswith("fiba-"):  # TBF'de eşleşmeyen canlı oyuncu hiçbir fantezi takımında olamaz
                        continue
                    k = oyuncular.setdefault(pid, {"ad": o["playerName"].strip(), "takim": mac[taraf],
                                                   "takimId": mac[f"{taraf}Id"], "vp": 0, "saniye": 0, "mac": 0})
                    k["vp"] += o.get("efficiency") or 0
                    k["saniye"] += saniye(o.get("minutesPlayed"))
                    k["mac"] += 1
                    kategori_ekle(k, o)
                    s = sezon_stat.setdefault(pid, {"ad": k["ad"], "vp": 0, "mac": 0, "rib": 0, "blk": 0, "ast": 0})
                    s.update(takim=mac[taraf], takimId=mac[f"{taraf}Id"])
                    if saniye(o.get("minutesPlayed")) > 0:
                        s["vp"] += o.get("efficiency") or 0
                        s["mac"] += 1
                        s["rib"] += o.get("totalRebounds") or 0
                        s["blk"] += o.get("blocks") or 0
                        s["ast"] += o.get("assists") or 0
        json_yaz(DATA / "maclar" / f"{hafta}.json", {"hafta": hafta, "maclar": maclar})
        json_yaz(DATA / "hafta" / f"{hafta}.json", {"hafta": hafta, "maclar": maclar, "oyuncular": oyuncular})
        biten = sum(1 for m in maclar if m["durum"] == "bitti")
        print(f"  Hafta {hafta}: {biten}/{len(maclar)} maç bitti, {len(oyuncular)} oyuncu")

    # Kadroda olmayan ama bu sezon BSL'de oynamış oyuncular (takımından ayrılanlar)
    eski = {}
    eski_yol = DATA / "oyuncular.json"
    if eski_yol.exists():
        eski = {o["id"]: o for o in json.loads(eski_yol.read_text(encoding="utf-8"))}
    for pid, s in sezon_stat.items():
        if pid in rehber:
            continue
        onceki = eski.get(pid, {})
        rehber[pid] = {
            "id": pid, "ad": s["ad"], "takim": s["takim"], "takimId": s["takimId"], "takimKod": onceki.get("takimKod", ""),
            "ulke": onceki.get("ulke", ""), "turk": onceki.get("turk", False), "aktif": False,
            "mac": s["mac"], "vpOrt": round(s["vp"] / s["mac"], 1) if s["mac"] else 0,
            "sayiOrt": onceki.get("sayiOrt", 0), "sureOrt": onceki.get("sureOrt", "00:00"), "foto": onceki.get("foto"),
        }
    # Daha önce listede olup artık hiçbir yerde görünmeyen oyuncu da kalır (bir fantezi takımında olabilir)
    for pid, o in eski.items():
        rehber.setdefault(pid, {**o, "aktif": False})
    for pid, o in rehber.items():
        s = sezon_stat.get(pid)
        o["mevkiTahmini"] = mevki_tahmini(s, o.get("boy")) or eski.get(pid, {}).get("mevkiTahmini")
        # Mevkileri kontrol ederken yardımcı olsun diye maç başı ribaund ve asist
        o["ribOrt"] = round(s["rib"] / s["mac"], 1) if s and s["mac"] else 0
        o["astOrt"] = round(s["ast"] / s["mac"], 1) if s and s["mac"] else 0

    liste = sorted(rehber.values(), key=lambda o: (-o["vpOrt"], -o["mac"], o["ad"]))
    if eski and not akilli and not TBF_KAPALI:
        kadro_hareketleri(eski, rehber)
    json_yaz(DATA / "oyuncular.json", liste)
    yeni_index = {
        "guncelHafta": guncel, "haftalar": takvim,
        "guncelleme": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    # Veri değişmediyse saat de değişmez: maç saatinde dakikada bir boş gönderim oluyordu (2027-01-02)
    if DEGISTI or {**yeni_index, "guncelleme": 0} != {**onceki_index, "guncelleme": 0}:
        json_yaz(DATA / "index.json", yeni_index)
    print(f"Oyuncu listesi: {len(liste)} oyuncu ({sum(o['turk'] for o in liste)} Türk). Tamamlandı.")


if __name__ == "__main__":
    main()
