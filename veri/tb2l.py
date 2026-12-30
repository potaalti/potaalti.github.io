"""TB2L fikstürü, puan durumu ve liderleri (kullanıcı 2026-12-30: ana ekranda yok, rekor ve fotoğraf yok, uygulamayı yormasın).
TBF'nin haftalık maç listelerinden site/data/tb2l.json üretir: { guncelleme, haftalar, maclar, gruplar }.
TBF yorulmasın: bir çalışmada en çok EN_FAZLA hafta sorulur; eksik haftalar, sonucu beklenen ve yaklaşan haftalar dışında istek
yapılmaz (gerekenler), hepsi tbf_fren.py üzerinden.
Liderler: biten her maçın istatistiği bir kez sorulur (bir çalışmada en çok EN_FAZLA_KUTU maç), özeti veri/tb2l-kutu.json'da birikir
(siteye girmez); BSL ya da TBL maçı varken TB2L ikinci planda: yalnız biten maçların skoru, yarım saatte bir. Site yalnız ilk 10'ları indirir (site/data/tb2l-lider.json, Liderler'e basınca). Maçların %90'ı toplanınca açılır.
  python veri/tb2l.py          gerekiyorsa günceller (gerekmiyorsa internete çıkmaz)
  python veri/tb2l.py --canli  yalnız oynanan maçların skoru, FIBA'dan (TBF'ye gitmez; TBF listesinde FIBA numarası olan maçlar)
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import tbf_fren

CIKTI = Path(__file__).resolve().parent.parent / "site" / "data"
API = "https://www.tbf.org.tr/api"
LIG_ID, SEZON_ID = 22223, 174  # TB2L 2026-2027 (veri/kariyer_ligler.json)
NORMAL_SEZON = 22  # iki grup, 11'er takım
EN_FAZLA, EN_FAZLA_KUTU, ARALIK = 8, 10, 3.0  # bir çalışmada en çok hafta, maç istatistiği; istekler arası saniye
KUTU = Path(__file__).resolve().parent / "tb2l-kutu.json"
KATEGORILER = [("sayi", "Sayı"), ("rib", "Ribaund"), ("ast", "Asist"), ("tc", "Top çalma"), ("blk", "Blok"), ("vp", "Verimlilik puanı")]
KUTU_ALAN = {"sayi": "points", "rib": "totalRebounds", "ast": "assists", "tc": "steals", "blk": "blocks", "vp": "efficiency"}
TURKIYE = timezone(timedelta(hours=3))
BASLIK = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*", "Referer": "https://www.tbf.org.tr/ligler/tb2l-2026-2027/maclar"}


def simdi_tr():
    return datetime.now(TURKIYE).replace(tzinfo=None)


def oku():
    try:
        return json.loads((CIKTI / "tb2l.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"haftalar": [], "sorulan": {}, "maclar": []}


def buyukler_oynuyor(simdi=None, ligler=("bsl", "tbl")):
    """BSL ya da TBL maç saati mi (sitedeki fikstürden; başlamadan 15 dakika önceden 2,5 saat sonrasına kadar)."""
    simdi = simdi or simdi_tr()
    for lig in ligler:
        try:
            maclar = json.loads((CIKTI / lig / "takimlar.json").read_text(encoding="utf-8"))["maclar"]
        except (OSError, ValueError, KeyError):
            continue
        for m in maclar:
            if not m["tarih"].endswith("T00:00:00") and -900 <= (simdi - datetime.fromisoformat(m["tarih"])).total_seconds() <= 9000:
                return True
    return False


def gerekenler(veri, simdi=None):
    """Sorulması gereken haftalar (internete çıkmadan). Sonucu beklenen maç (başlayalı 90 dk oldu, bitmedi): 15 dakikada bir, 2 günden
    sonra günde bir. Hiç sorulmamış hafta: hemen. Önümüzdeki 8 gün: günde bir (saat değişikliği). Uzak hafta: haftada bir."""
    simdi = simdi or simdi_tr()
    mesgul = buyukler_oynuyor(simdi)
    liste = []
    for h in veri["haftalar"]:
        maclar = [m for m in veri["maclar"] if m["hafta"] == h]
        son = veri["sorulan"].get(str(h))
        if not son:
            liste.append((1, h))
            continue
        yas = simdi - datetime.fromisoformat(son)
        acik = [datetime.fromisoformat(m["tarih"]) for m in maclar if m["durum"] != "bitti" or m.get("gecici")]
        if maclar and not acik:
            continue
        beklenen = [t for t in acik if t + timedelta(minutes=90) <= simdi]
        if any(simdi - t <= timedelta(days=2) for t in beklenen):
            sinir, oncelik = timedelta(minutes=29 if mesgul else 14), 0
        elif beklenen or any(t - simdi <= timedelta(days=8) for t in acik):
            sinir, oncelik = timedelta(days=1), 2
        else:
            sinir, oncelik = timedelta(days=7), 3
        if yas >= sinir:
            liste.append((oncelik, h))
    return [h for o, h in sorted(liste) if not mesgul or o == 0][:EN_FAZLA]


def hazir(veri):
    return bool(veri["maclar"]) and all(str(h) in veri["sorulan"] for h in veri["haftalar"])


def kutu_oku():
    try:
        return json.loads(KUTU.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"maclar": {}, "bos": {}}


def kutu_gerekenler(veri, kutu, simdi=None):
    """İstatistiği sorulacak biten maçlar (yeniden eskiye). İstatistiği henüz girilmemiş maç günde bir, 10 günden sonra sorulmaz."""
    simdi = simdi or simdi_tr()
    if buyukler_oynuyor(simdi):
        return []
    liste = []
    for m in veri["maclar"]:
        k = str(m["id"])
        if m["durum"] != "bitti" or m.get("gecici") or k in kutu["maclar"]:
            continue
        son = kutu["bos"].get(k)
        if son and (simdi - datetime.fromisoformat(son) < timedelta(days=1) or simdi - datetime.fromisoformat(m["tarih"]) > timedelta(days=10)):
            continue
        liste.append((m["tarih"], m["id"]))
    return [i for _, i in sorted(liste, reverse=True)][:EN_FAZLA_KUTU]


def gerekli():
    """Yapılacak iş var mı (internete çıkmadan; veri/pc_dongu.py)."""
    veri = oku()
    if not veri["haftalar"]:
        return not buyukler_oynuyor()
    return bool(gerekenler(veri)) or bool(kutu_gerekenler(veri, kutu_oku()))


def kutu_ozeti(d):
    """Maç istatistiğinden [oyuncu, ad, 0 ev / 1 dep, sayı, ribaund, asist, top çalma, blok, vp]; süre almayanlar yok. Boşsa None."""
    satirlar = []
    for liste, taraf in (("homeTopFive", 0), ("homeBenchPlayers", 0), ("awayTopFive", 1), ("awayBenchPlayers", 1)):
        for o in (d or {}).get(liste) or []:
            if (o.get("minutesPlayed") or "0:00").strip("0:") == "":
                continue
            satirlar.append([o["playerId"], " ".join(o["playerName"].split()), taraf, *(tamsayi(o.get(a)) or 0 for a in KUTU_ALAN.values())])
    dolu = all(sum(s[3] for s in satirlar if s[2] == t) > 0 for t in (0, 1))
    return satirlar if dolu else None


def liderler_uret(veri, kutu):
    """Maç başı ilk 10; şart: takımının (istatistiği olan) maçlarının en az %40'ında oynamış olmak. Maçların %90'ı yoksa None."""
    from uret import ad_kucult
    biten = [m for m in veri["maclar"] if m["durum"] == "bitti"]
    var_ = [m for m in biten if str(m["id"]) in kutu["maclar"]]
    if not biten or len(var_) < 0.9 * len(biten):
        return None
    takim_mac, oyuncu = {}, {}
    for m in sorted(var_, key=lambda m: m["tarih"]):
        for t in (m["ev"], m["dep"]):
            takim_mac[t] = takim_mac.get(t, 0) + 1
        for pid, ad, taraf, *d in kutu["maclar"][str(m["id"])]:
            o = oyuncu.setdefault(pid, {"n": 0, "top": [0] * len(KATEGORILER)})
            o["ad"], o["takim"] = ad, m["dep" if taraf else "ev"]  # son oynadığı takım
            o["n"] += 1
            o["top"] = [a + b for a, b in zip(o["top"], d)]
    uygun = [o for o in oyuncu.values() if o["n"] >= 0.4 * takim_mac[o["takim"]]]
    kat = []
    for i, (kod, ad) in enumerate(KATEGORILER):
        ilk = sorted(uygun, key=lambda o: (-round(o["top"][i] / o["n"] + 1e-9, 1), -o["n"], -o["top"][i], o["ad"]))[:10]  # eşitlikte çok maç oynayan
        kat.append({"kod": kod, "ad": ad, "liste": [{"ad": ad_kucult(o["ad"], True) if o["ad"].isupper() else o["ad"], "takim": o["takim"],
                                                     "n": o["n"], "deger": round(o["top"][i] / o["n"] + 1e-9, 1)} for o in ilk]})
    return {"mac": len(var_), "biten": len(biten), "kategoriler": kat}


def tamsayi(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def mac_kaydi(m, h):
    durum = {1: "bitti", 4: "oynanmadi"}.get(m["matchStatusId"], "canli")
    ev, dep = tamsayi(m["homeTeam"].get("score")), tamsayi(m["awayTeam"].get("score"))
    if durum == "bitti" and not (ev or dep):
        durum = "oynanmadi"  # "bitti" yapılmış ama skoru girilmemiş
    return {"id": m["matchId"], "hafta": h, "tarih": m["matchDate"], "durum": durum, "ev": " ".join(m["homeTeam"]["name"].split()),
            "dep": " ".join(m["awayTeam"]["name"].split()), "evSkor": ev if durum != "oynanmadi" else None,
            "depSkor": dep if durum != "oynanmadi" else None, "salon": m.get("salonAdi"), "yayin": m.get("broadcastChannel"),
            **({"fiba": str(m["genuisId"])} if m.get("genuisId") and durum != "bitti" else {})}


def birlestir(eski, yeni, simdi):
    """TBF listesi canlı maçı "oynanmadı" gösterir: FIBA'dan gelen skor, TBF maçı bitirene kadar (en çok 1 gün) kalır."""
    e = eski.get(yeni["id"])
    if yeni["durum"] == "bitti" or not e or not (e.get("canliDurum") or e.get("gecici")) or simdi - datetime.fromisoformat(e["tarih"]) > timedelta(days=1):
        return yeni
    return {**yeni, **{k: e[k] for k in ("durum", "evSkor", "depSkor", "canliDurum", "gecici") if k in e}}


def canli_maclar(veri, simdi=None):
    """FIBA'dan izlenecek maçlar: başlamasına 10 dakika kaladan 3 saat sonrasına kadar (canlı kalan 6 saat), bitmemiş."""
    simdi = simdi or simdi_tr()
    return [m for m in veri["maclar"] if m.get("fiba") and m["durum"] != "bitti" and not m["tarih"].endswith("T00:00:00")
            and -600 <= (simdi - datetime.fromisoformat(m["tarih"])).total_seconds() <= (21600 if m["durum"] == "canli" else 10800)]


def canli_guncelle():
    """Oynanan maçların skorunu yeniler; FIBA'da biten maç, TBF kesinleştirene kadar geçici biter."""
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bsl"))
    from veri_guncelle import fiba_basladi, fiba_bitti, fiba_canli
    veri = oku()
    onceki = json.dumps(veri["maclar"], ensure_ascii=False)
    for m in canli_maclar(veri):
        d = fiba_canli(m["fiba"])
        if not d or not fiba_basladi(d):
            continue
        m["evSkor"], m["depSkor"] = (tamsayi(d["tm"][n].get("score")) or 0 for n in ("1", "2"))
        if fiba_bitti(d):
            m.update(durum="bitti", gecici=True)
            m.pop("canliDurum", None)
        else:
            m.update(durum="canli", canliDurum={"periyot": d.get("period"), "saat": d.get("clock"), "uzatma": d.get("periodType") == "OVERTIME"})
    if json.dumps(veri["maclar"], ensure_ascii=False) != onceki:
        veri["gruplar"] = gruplar_uret(veri["maclar"])
        veri["guncelleme"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        (CIKTI / "tb2l.json").write_text(json.dumps(veri, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return 0


def gruplar_uret(maclar):
    """Puan durumu: gruplar birbiriyle oynayan takımlardan bulunur (normal sezonda gruplar arası maç yok). Sıra: galibiyet yüzdesi,
    eşitlikte aralarındaki maçlar (iki maç da oynandıysa), sonra averaj; TBL ile aynı (uret.ikili_sirala)."""
    from uret import ikili_sirala
    normal = [m for m in maclar if m["hafta"] <= NORMAL_SEZON]
    kok = {}

    def bul(t):
        kok.setdefault(t, t)
        while kok[t] != t:
            t = kok[t]
        return t
    for m in normal:
        kok[bul(m["ev"])] = bul(m["dep"])
    biten = sorted((m for m in normal if m["durum"] == "bitti"), key=lambda m: m["tarih"])
    t = {ad: {"id": ad, "ad": ad, "o": 0, "g": 0, "m": 0, "atilan": 0, "yenilen": 0, "averaj": 0, "son5": []} for ad in kok}
    for m in biten:
        for biz, onlar, a, y in ((m["ev"], m["dep"], m["evSkor"], m["depSkor"]), (m["dep"], m["ev"], m["depSkor"], m["evSkor"])):
            s = t[biz]
            s["o"] += 1
            s["g" if a > y else "m"] += 1
            s["atilan"] += a
            s["yenilen"] += y
            s["averaj"] += a - y
            s["son5"] = (s["son5"] + ["G" if a > y else "M"])[-5:]
    gruplar = {}
    for ad in kok:
        gruplar.setdefault(bul(ad), []).append(t[ad])
    sonuc = []
    for liste in gruplar.values():
        liste.sort(key=lambda x: (-(x["g"] / x["o"] if x["o"] else 0), -x["averaj"], -x["atilan"], x["ad"]))
        liste = ikili_sirala("tbl", liste, biten)
        sonuc.append([{**{k: v for k, v in s.items() if k != "id"}, "sira": i + 1} for i, s in enumerate(liste)])
    # TBF listesinde grup adı yok. A Grubu: Manisa'nın grubu (2026-27); iki grup yoksa ya da Manisa bulunamazsa numara yazılır
    sonuc.sort(key=lambda g: (not any("MANİSA" in s["ad"] for s in g), g[0]["ad"]))
    harf = len(sonuc) == 2 and any("MANİSA" in s["ad"] for s in sonuc[0])
    return [{"ad": f"{'AB'[i]} Grubu" if harf else f"{i + 1}. grup" if len(sonuc) > 1 else "Puan durumu", "satirlar": g} for i, g in enumerate(sonuc)]


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if "--canli" in sys.argv:
        return canli_guncelle()
    tbf_fren.ARA = ARALIK
    veri, kutu = oku(), kutu_oku()
    if not gerekli():
        print("TB2L: gerek yok")
        return 0
    degisti = False
    try:
        if not veri["haftalar"]:
            yanit = tbf_fren.getir(f"{API}/League/get-league-weeks?leagueId={LIG_ID}&seasonId={SEZON_ID}", BASLIK)["data"] or []
            veri["haftalar"] = sorted({int(h["sezon_Hafta"]) for h in yanit})
        for h in gerekenler(veri):
            yanit = tbf_fren.getir(f"{API}/Match/get-all-matches-for-filter?ActivityId={LIG_ID}&WeekFilter={h}&Page=1&PageSize=-1", BASLIK)["data"] or []
            if any(m.get("activityId") not in (None, LIG_ID) for m in yanit):
                raise RuntimeError(f"{h}. haftada başka ligin maçı geldi")
            eski = {m["id"]: m for m in veri["maclar"]}
            yeni = [birlestir(eski, mac_kaydi(m, h), simdi_tr()) for m in yanit]
            if yeni:  # boş cevap eldeki maçları silmesin
                veri["maclar"] = [m for m in veri["maclar"] if m["hafta"] != h] + yeni
            veri["sorulan"][str(h)] = simdi_tr().isoformat(timespec="seconds")
            degisti = True
        for i in kutu_gerekenler(veri, kutu):
            ozet = kutu_ozeti(tbf_fren.getir(f"{API}/Match/mac-istatistik?matchId={i}", BASLIK)["data"])
            if ozet:
                kutu["maclar"][str(i)] = ozet
                kutu["bos"].pop(str(i), None)
            else:
                kutu["bos"][str(i)] = simdi_tr().isoformat(timespec="seconds")
            degisti = True
    except Exception as e:  # noqa: BLE001 - gelenler saklanır, kalanı sonraki çalışmada
        print("TB2L: TBF'den alınamadı:", e)
    if degisti:
        veri["maclar"].sort(key=lambda m: (m["hafta"], m["tarih"], m["id"]))
        veri["gruplar"] = gruplar_uret(veri["maclar"])
        KUTU.write_text(json.dumps(kutu, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        lider = liderler_uret(veri, kutu)
        if lider:
            (CIKTI / "tb2l-lider.json").write_text(json.dumps(lider, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            veri["lider"] = True
        veri["guncelleme"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        (CIKTI / "tb2l.json").write_text(json.dumps(veri, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        # Menüde TB2L, bütün haftalar gelince görünür (yarım puan tablosu görünmesin; meta.tb2l, uret.py de yazar)
        meta_yol = CIKTI / "meta.json"
        meta = json.loads(meta_yol.read_text(encoding="utf-8"))
        if hazir(veri) and not meta.get("tb2l"):
            meta_yol.write_text(json.dumps({**meta, "tb2l": True}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"TB2L: {len(veri['maclar'])} maç, {len(veri['sorulan'])}/{len(veri['haftalar'])} hafta, {len(kutu['maclar'])} maç istatistiği")
    return 0


if __name__ == "__main__":
    sys.exit(main())
