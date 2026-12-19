"""Oyuncu mevkileri (maç tahmini, pozisyon eşleşmesi; kullanıcı 2026-12-19): data/<lig>/mevki.json {oyuncuId: ortalama mevki 1-5}.

Kaynak 30-0 oyununun verisi (../pota-30-0/site/veri/<lig>.js, son sezon önce; oyuncunun birden çok mevkisi varsa ortalaması)
+ veri/mevki_elle.json (kullanıcının verdikleri, üstüne yazar). Veri döngüsünde çalışmaz; 30-0 verisi yenilenince elle:
python veri/mevki_uret.py"""
import json
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
OYUN = KOK.parent / "pota-30-0" / "site" / "veri"
elle = json.loads((KOK / "veri" / "mevki_elle.json").read_text(encoding="utf-8"))
for lig in ("bsl", "tbl"):
    s = (OYUN / f"{lig}.js").read_text(encoding="utf-8")
    d = json.loads(s[s.index("=", s.index("VERI." + lig)) + 1:].rstrip().rstrip(";"))
    son = max(t["sezon"] for t in d["takimlar"])
    m = {}
    for t in d["takimlar"]:  # son sezondaki mevki geçerli; yoksa oyuncunun ilk görüldüğü sezon
        for o in t["oyuncular"]:
            if o.get("p"):
                v = round(sum(o["p"]) / len(o["p"]), 2)
                if t["sezon"] == son:
                    m[str(o["k"])] = v
                else:
                    m.setdefault(str(o["k"]), v)
    for k, v in elle.get(lig, {}).items():
        m[k] = round(sum(v) / len(v), 2)
    (KOK / "site" / "data" / lig / "mevki.json").write_text(json.dumps(m, separators=(",", ":")), encoding="utf-8")
    print(lig, len(m), "oyuncu")
