"""TBF'nin veri adresi kapalıyken (2027-01-02: "oturum-gerekli") kadrolar ve FIBA maç numaraları: Claude, TBF'nin herkese açık
takım ve maç sayfalarını tarayıcıda açıp okur, bu betik okunanı iki depoya işler. TBF'ye kendisi hiç gitmez.
  python veri/tarayici_veri.py durum                       açılacak sayfalar: takımlar (bizdeki kadronun iziyle), numarasız maçlar
  python veri/tarayici_veri.py fark bsl 266029 id,id,...   sayfadaki kimliklere göre yeni gelen ve giden oyuncular (yazmaz)
  python veri/tarayici_veri.py kadro dosya.json [--yaz]    [{"lig","takimId","kimlikler":[...],"yeni":[{id,ad,ulke,dogum,foto,boy,mac,vp,sayi,sure}]}]
  python veri/tarayici_veri.py mac 346385=2971321@2027-01-02T13:00:00 ... [--yaz]   (@tarih isteğe bağlı)
--yaz yoksa yalnız ne yapacağını söyler. Fantezi kadrolarına dokunmaz. Ülkesi boş oyuncu Türk sayılmaz, yazılır: kullanıcıya sorulur."""
import glob
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
TBL = APP.parent / "tbl-fantezi"
LIG = {"bsl": 22214, "tbl": 22215}
TAKIM_URL = "https://www.tbf.org.tr/ligler/{}-2026-2027/takim-detay/{}/basketbolcular"
MAC_URL = "https://www.tbf.org.tr/ligler/{}-2026-2027/mac-detay/{}"
BSL_OYUNCU, BSL_HAREKET = APP / "site/bsl/data/oyuncular.json", APP / "site/bsl/data/bsl_hareketleri.json"
TBL_OYUNCU, TBL_INDEX, BSL_ULKE = TBL / "site/data/oyuncular.json", TBL / "site/data/hafta/index.json", TBL / "cache/bsl-ulkeler.json"
BSL_KIMLIK = TBL / "cache/bsl-kimlik.json"  # fetch_tbf.py: ilk maçına çıkan oyuncunun kimliği
GUN = 8  # kaç gün ilerideki maçların numarasına bakılır


def oku(yol):
    return json.loads(Path(yol).read_text(encoding="utf-8"))


def yaz(yol, veri, sikisik=False):
    bicim = {"separators": (",", ":")} if sikisik else {"indent": 1}
    Path(yol).write_text(json.dumps(veri, ensure_ascii=False, **bicim), encoding="utf-8", newline="\n")


def yedekler(lig):
    return sorted(glob.glob(str(TBL / f"cache/tbf-yedek/Match*ActivityId_{LIG[lig]}_WeekFilter_*")))


def takimlar(lig):
    t = {}
    for p in yedekler(lig):
        for m in oku(p):
            for k in ("homeTeam", "awayTeam"):
                t[m[k]["id"]] = m[k]["name"]
    return t


def rehber(lig):
    """{kimlik: kayıt}; iki ligde de 'ad', 'takim', 'aktif' var."""
    return {str(o["id"]): o for o in oku(BSL_OYUNCU)} if lig == "bsl" else oku(TBL_OYUNCU)


def kadro(lig, takim_id, ad, r):
    return {pid for pid, o in r.items() if o.get("aktif") and (o["takimId"] == takim_id if lig == "bsl" else o["takim"] == ad)}


def turk_mu(ulke):
    u = (ulke or "").upper()
    return u in ("TÜRKİYE", "TURKIYE", "KKTC") or "KIBRIS" in u  # bsl/veri_guncelle.py ile aynı


def iz(kimlikler):
    """Tarayıcıdaki betikle aynı hesap: kadro sayısı ve kimliklerin özeti."""
    x = 7
    for k in sorted(int(k) for k in kimlikler if k.isdigit()):
        x = (x * 31 + k) % 1000000007
    return f"{len(kimlikler)}:{x}"


def durum():
    for lig in LIG:
        r = rehber(lig)
        for tid, ad in sorted(takimlar(lig).items()):
            print(f"{lig} {TAKIM_URL.format(lig, tid)} {iz(kadro(lig, tid, ad, r))} {ad}")
    simdi = datetime.now()
    for lig in LIG:
        for p in yedekler(lig):
            for m in oku(p):
                t = datetime.fromisoformat(m["matchDate"])
                if not m.get("genuisId") and simdi - timedelta(days=3) <= t <= simdi + timedelta(days=GUN):
                    print(f"MAÇ {m['matchDate']} {MAC_URL.format(lig, m['matchId'])} {m['homeTeam']['name']} - {m['awayTeam']['name']}")


def fark(lig, takim_id, kimlikler):
    r, ad = rehber(lig), takimlar(lig)[takim_id]
    bizde, sayfada = kadro(lig, takim_id, ad, r), set(kimlikler)
    for k in sorted(sayfada - bizde):
        o = r.get(k)
        print("YENİ ", k, f"{o['ad']} (bizde: {o['takim']}, aktif={o.get('aktif')})" if o else "listede hiç yok: ayrıntısı gerekli")
    for k in sorted(bizde - sayfada):
        print("GİDEN", k, r[k]["ad"])


def kadro_isle(liste, yazilsin):
    simdi = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for lig in LIG:
        isler = [x for x in liste if x["lig"] == lig]
        if not isler:
            continue
        r, adlar, hareket = rehber(lig), takimlar(lig), []
        kodlar = {o["takimId"]: o["takimKod"] for o in r.values() if o.get("takimKod")} if lig == "bsl" else {}
        once = {pid: (o.get("aktif"), o["takim"]) for pid, o in r.items()}
        sayfa = {str(k) for x in isler for k in x["kimlikler"]}
        # Aynı oyuncu iki takımın sayfasındaysa (transfer sırasında oluyor) bizdeki takımı kalır
        kac = {}
        for x in isler:
            for k in x["kimlikler"]:
                kac.setdefault(str(k), []).append(adlar[x["takimId"]])
        for x in isler:
            tid, ad = x["takimId"], adlar[x["takimId"]]
            assert len(x["kimlikler"]) >= 8, f"{ad}: sayfada {len(x['kimlikler'])} oyuncu, eksik okunmuş olabilir"
            yeni = {str(y["id"]): y for y in x.get("yeni", [])}
            for pid in kadro(lig, tid, ad, r) - sayfa:
                r[pid]["aktif"] = False
            for pid in map(str, x["kimlikler"]):
                if len(kac[pid]) > 1 and once.get(pid, (0, ""))[1] in kac[pid] and once[pid][1] != ad:
                    print(f"  {r[pid]['ad']} {len(kac[pid])} takımın sayfasında: {once[pid][1]} kaldı")
                    continue
                o, y = r.get(pid), yeni.get(pid)
                if not o and not y:
                    raise SystemExit(f"{ad}: {pid} listede yok, 'yeni' ayrıntısı verilmeli")
                if not o:
                    ulke = y.get("ulke") or ""
                    o = r[pid] = {"ad": y["ad"], "takim": ad, "aktif": True, "ulke": ulke, "mac": y.get("mac") or 0, "vpOrt": round(y.get("vp") or 0, 1),
                                  "sayiOrt": round(y.get("sayi") or 0, 1), "sureOrt": y.get("sure") or "00:00"}
                    if lig == "bsl":
                        r[pid] = o = {"id": pid, **o, "foto": y.get("foto"), "boy": y.get("boy"), "ribOrt": 0, "astOrt": 0,
                                      "mevkiTahmini": ("on" if y["boy"] >= 201 else "arka") if y.get("boy") else None}
                    if not ulke:
                        print(f"  UYRUĞU YOK, kullanıcıya sor: {y['ad']} ({ad})")
                elif y:  # listede pasif duran oyuncunun boş alanları
                    o.update({k: y[k] for k in ("ulke", "foto") if y.get(k) and not o.get(k) and (k == "ulke" or lig == "bsl")})
                    if lig == "bsl" and y.get("ulke"):
                        o["turk"] = turk_mu(o["ulke"])
                elif not o.get("ulke") and not once[pid][0]:
                    print(f"  Ülkesi boş, 'yeni' ayrıntısı ver: {pid} {o['ad']} ({ad})")
                o.update(takim=ad, aktif=True)
                if lig == "bsl":
                    o.update(takimId=tid, takimKod=kodlar.get(tid, ""))
                    if pid not in once:
                        o["turk"] = turk_mu(o.get("ulke"))
        for pid, o in r.items():
            e = once.get(pid)
            k = {"zaman": simdi, "id": pid, "ad": o["ad"]}
            if o.get("aktif") and not (e and e[0]):
                hareket.append({**k, "tur": "yeni", "yeniTakim": o["takim"]})
            elif o.get("aktif") and e[1] != o["takim"]:
                hareket.append({**k, "tur": "transfer", "eskiTakim": e[1], "yeniTakim": o["takim"]})
            elif e and e[0] and not o.get("aktif"):
                hareket.append({**k, "tur": "ayrildi", "eskiTakim": e[1]})
        for h in hareket:
            print(f"  {lig} {h['tur']:9} {h['ad']}: {h.get('eskiTakim', '-')} -> {h.get('yeniTakim', '-')}  {r[h['id']].get('ulke') or 'ÜLKE YOK'}")
        print(f"{lig}: {len(hareket)} değişiklik, {sum(1 for o in r.values() if o.get('aktif'))} lisanslı oyuncu")
        if not yazilsin:
            continue
        if lig == "bsl":
            yaz(BSL_OYUNCU, sorted(r.values(), key=lambda o: (-o["vpOrt"], -o["mac"], o["ad"])))
            sinir = (datetime.now(timezone.utc) - timedelta(days=90)).isoformat(timespec="seconds")
            yaz(BSL_HAREKET, hareket + [k for k in oku(BSL_HAREKET) if k["zaman"] >= sinir])
            ulkeler = oku(BSL_ULKE)
            ulkeler.update({pid: o["ulke"] for pid, o in r.items() if o.get("ulke") and pid not in ulkeler})
            yaz(BSL_ULKE, ulkeler)
            yaz(BSL_KIMLIK, {pid: {"ad": o["ad"], "takim": o["takim"]} for pid, o in sorted(r.items()) if o.get("aktif")})
        else:
            yaz(TBL_OYUNCU, dict(sorted(r.items(), key=lambda kv: kv[1]["ad"])))
            index = oku(TBL_INDEX)
            index["rehberGuncelleme"] = simdi  # bundan sonraki maçlarda takım yine maçtan alınır
            yaz(TBL_INDEX, index)
        g = APP / f"site/data/{lig}/gorsel.json"  # doğum tarihi (oyuncu sayfasında yaş)
        gorsel = oku(g)
        dogum = {str(y["id"]): y["dogum"][:10] for x in isler for y in x.get("yeni", []) if y.get("dogum")}
        if any(gorsel["dogum"].get(k) != v for k, v in dogum.items()):
            gorsel["dogum"].update(dogum)
            yaz(g, gorsel, sikisik=True)


def mac_isle(parcalar, yazilsin):
    istenen = {}
    for p in parcalar:
        m = re.fullmatch(r"(\d+)=(\d+)?(?:@(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d))?", p)
        assert m, f"anlaşılmadı: {p}"
        istenen[int(m[1])] = (m[2], m[3])
    numara = [n for n, _ in istenen.values() if n]
    assert len(numara) == len(set(numara)), "aynı FIBA numarası iki maçta"
    bulunan = set()
    yollar = [(p, "matchId", "genuisId", "matchDate") for lig in LIG for p in yedekler(lig)]
    yollar += [(str(p), "id", "fiba", "tarih") for p in (APP / "site/bsl/data/maclar").glob("*.json")]
    for yol, kim, no, tarih in yollar:
        veri = oku(yol)
        degisti = False
        for m in veri if isinstance(veri, list) else veri["maclar"]:
            if m[kim] not in istenen:
                continue
            bulunan.add(m[kim])
            n, t = istenen[m[kim]]
            if n and m.get(no) != n:
                m[no], degisti = n, True
            if t and m[tarih] != t:
                print(f"  {m[kim]} saati değişti: {m[tarih]} -> {t}")
                m[tarih], degisti = t, True
                if tarih == "matchDate":
                    m.update(matchDateOnly=t[:10], matchTime=t[11:16])
        if degisti and yazilsin:
            yaz(yol, veri)
    print(f"{len(bulunan)} maç işlendi; bulunamayan: {sorted(set(istenen) - bulunan)}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    arg = [a for a in sys.argv[1:] if a != "--yaz"]
    yazilsin = "--yaz" in sys.argv
    if arg[:1] == ["durum"]:
        durum()
    elif arg[:1] == ["fark"]:
        fark(arg[1], int(arg[2]), arg[3].split(","))
    elif arg[:1] == ["kadro"]:
        kadro_isle(oku(arg[1]), yazilsin)
    elif arg[:1] == ["mac"]:
        mac_isle(arg[1:], yazilsin)
    else:
        sys.exit(__doc__)
