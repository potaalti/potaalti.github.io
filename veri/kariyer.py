# Oyuncu kariyerleri: BSL ve TBL rehberindeki her oyuncunun kulüpleri -> site/data/kariyer/<personId>.json
#
# Kaynaklar:
#  1. TBF'nin herkese açık API'si (www.tbf.org.tr/api): veri/kariyer_ligler.json'daki her lig için takımlar ve kadroları.
#     Geçmiş sezonların kadroları değişmez; veri/kariyer_kadro.json'da saklanır, yalnız içinde olunan sezon yeniden çekilir.
#  2. Wikidata (yurt dışı ve 2008 öncesi): veri/kariyer_wd.json. Sorgu hizmeti dakikada 1 istek sınırında olabildiği için
#     ayrı çalıştırılır (--wikidata); yoksa eldeki dosya kullanılır.
#  Kullanıcının baktığı oyuncular veri/kariyer_bakildi.json'da (personId listesi): eksik listesine girmez.
#  3. Elle eklenenler: veri/kariyer_elle.json  {"<personId>": [{"sezon": "2019-20", "takim": "...", "lig": "...", "mac": 30, "ort": {"dk": .., "sy": .., ...}}]}
#     ("yil": "2015–2017" ve "ulke" de yazılabilir). Aynı sezonu TBF/Wikidata satırının yerine geçirir.
#  4. Kutu skorlar: kariyer_ligler.json'da "kutu": true olan geçmiş sezon liglerinin bütün maçları (TBF mac-istatistik);
#     oyuncunun o sezonu site/data/kariyer/<personId>/<ligId>.json, kulüp satırında ist/maç/ortalama. Bir kez çekilir,
#     ~/pota-kariyer-mac klasöründe (KARIYER_KUTU) saklanır; --kutusuz ile atlanır.
#
# Bulunamayan ara sezonlar veri/kariyer_eksik.txt'ye yazılır (kullanıcı araştırıp kariyer_elle.json'a ekler).
#
# Çalıştırma: python veri/kariyer.py            (TBF + eldeki Wikidata)
#             python veri/kariyer.py --wikidata (önce Wikidata eşleşmesini yeniler; dakikalar sürer)
import json, os, re, sys, time, unicodedata, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(KOK, 'bsl'))
import veri_guncelle as tbf  # noqa: E402  API adresi ve başlıklar

VERI = os.path.join(KOK, 'veri')
CIKTI = os.path.join(KOK, 'site', 'data', 'kariyer')
GUNCEL = '2026-27'


def oku(ad, bos):
    yol = os.path.join(VERI, ad)
    return json.load(open(yol, encoding='utf-8')) if os.path.exists(yol) else bos


def yaz(ad, veri, **k):
    json.dump(veri, open(os.path.join(VERI, ad), 'w', encoding='utf-8'), ensure_ascii=False, **k)


def api(yol):
    for _ in range(3):
        try:
            req = urllib.request.Request(tbf.API + yol, headers=tbf.HEADERS)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)['data']
        except Exception:
            time.sleep(2)
    return None


def sezon_kisa(s):  # '2023-2024' -> '2023-24'
    m = re.match(r'(\d{4})-(\d{4})$', s)
    return f'{m[1]}-{m[2][2:]}' if m else s


def kadrolari_cek(ligler, kadro):
    """kadro[ligId] = {takımAdı: [[personId, maç], ...]}"""
    for l in ligler:
        k = str(l['id'])
        if k in kadro and l['sezon'] != GUNCEL:
            continue
        takimlar = api(f'/Team/get-teams-by-leauge?leaugeId={l["id"]}') or []
        kl = {}

        def oyuncular(t):
            return t, api(f'/Team/get-team-active-player-list-by-season-and-league?LeagueId={l["id"]}&SeasonId={t["seasonId"]}'
                          f'&TeamProcessId={t["teamProcessId"]}&prefix=bsl') or []
        with ThreadPoolExecutor(4) as ex:
            for t, p in ex.map(oyuncular, takimlar):
                kl.setdefault(t['teamName'].strip(), []).extend([str(x['personId']), x.get('macSayisi') or 0] for x in p)
        if kl:
            kadro[k] = kl
            yaz('kariyer_kadro.json', kadro, separators=(',', ':'))
        print(l['sezon'], l['lig'], len(kl), 'takım', flush=True)
    return kadro


# ---------- Kutu skorlar (kutu: true işaretli ligler; geçmiş sezonlar bir kez çekilir, KUTU klasöründe saklanır) ----------
KUTU = os.environ.get('KARIYER_KUTU') or os.path.join(os.path.expanduser('~'), 'pota-kariyer-mac')
ALANLAR = ['mac', 't', 'h', 'takim', 'rakip', 'ev', 'skor', 'rs', 'i5', 'sn', 'sy', 'i2', 'd2', 'i3', 'd3', 'is', 'ds', 'hr', 'sr', 'rb',
           'as', 'tc', 'bl', 'tk', 'fa', 'pm', 'vp']


def _sn(t):
    try:
        m, s = str(t).split(':')[:2]
        return int(m) * 60 + int(s)
    except Exception:
        return 0


def _kutu_satiri(mac, o, ev):
    t, r = (mac['homeTeam'], mac['awayTeam']) if ev else (mac['awayTeam'], mac['homeTeam'])
    f = lambda k: o.get(k) or 0
    pm = o.get('plusMinus')
    pm = int(pm) if str(pm).lstrip('-').isdigit() else None
    return {'mac': mac['matchId'], 't': mac['matchDate'][:10], 'h': mac['week'], 'takim': t['name'], 'rakip': r['name'], 'ev': ev,
            'skor': int(t['score'] or 0), 'rs': int(r['score'] or 0), 'i5': bool(o.get('isStarter')), 'sn': _sn(o.get('minutesPlayed')),
            'sy': f('points'), 'i2': f('twoPointShots'), 'd2': f('twoPointShotAttempts'), 'i3': f('threePointShots'),
            'd3': f('threePointShotAttempts'), 'is': f('freeThrows'), 'ds': f('freeThrowAttempts'), 'hr': f('offensiveRebounds'),
            'sr': f('defensiveRebounds'), 'rb': f('totalRebounds'), 'as': f('assists'), 'tc': f('steals'), 'bl': f('blocks'),
            'tk': f('turnovers'), 'fa': f('fouls'), 'pm': pm, 'vp': f('efficiency')}


def kutulari_cek(ligler, rehber):
    """{ligId: {personId: [maç satırları]}}; yalnız rehberdeki oyuncular."""
    os.makedirs(KUTU, exist_ok=True)

    def lig(l):
        yol = os.path.join(KUTU, f'{l["id"]}.json')
        if os.path.exists(yol):
            return
        t = api(f'/Team/get-teams-by-leauge?leaugeId={l["id"]}') or []
        haftalar = (api(f'/League/get-league-weeks?leagueId={l["id"]}&seasonId={t[0]["seasonId"]}') if t else None) or []
        out = {}
        for h in range(1, len(haftalar) + 1):
            for m in api(f'/Match/get-all-matches-for-filter?ActivityId={l["id"]}&WeekFilter={h}&Page=1&PageSize=-1') or []:
                if not m['homeTeam'].get('score'):
                    continue
                s = api(f'/Match/mac-istatistik?matchId={m["matchId"]}') or {}
                for ev, a in ((True, 'home'), (False, 'away')):
                    for o in (s.get(a + 'TopFive') or []) + (s.get(a + 'BenchPlayers') or []):
                        if str(o.get('playerId')) in rehber:
                            out.setdefault(str(o['playerId']), []).append(_kutu_satiri(m, o, ev))
        json.dump(out, open(yol, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print('kutu', l['sezon'], l['lig'], len(out), 'oyuncu', flush=True)
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lig, [l for l in ligler if l.get('kutu') and l['sezon'] != GUNCEL]))
    kutu = {}
    for l in ligler:
        yol = os.path.join(KUTU, f'{l["id"]}.json')
        if l.get('kutu') and os.path.exists(yol):
            kutu[str(l['id'])] = json.load(open(yol, encoding='utf-8'))
    return kutu


# ---------- Wikidata ----------
def norm(s):
    s = s.replace('ı', 'i').replace('İ', 'I')
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z ]+', ' ', s).split()


def benzer(a, b):
    x, y = norm(a), norm(b)
    if not x or not y or (x[-1] != y[-1] and not set(x) & set(y)):
        return 0
    return SequenceMatcher(None, ' '.join(sorted(x)), ' '.join(sorted(y))).ratio()


def sparql(q):
    url = 'https://query.wikidata.org/sparql?' + urllib.parse.urlencode({'query': q, 'format': 'json'})
    ua = {'User-Agent': 'PotaAltiKariyer/1.0 (basketbol istatistik sitesi)', 'Accept': 'application/sparql-results+json'}
    for _ in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=ua), timeout=90) as r:
                return json.load(r)['results']['bindings']
        except Exception as e:
            print('wikidata tekrar:', e, flush=True)
            time.sleep(70)
    return []


def wikidata(oyuncular):
    """Doğum tarihi aynı basketbolcular arasında adı benzeyen kişi (>= 0,75) ve kulüpleri (P54, P580/P582)."""
    tarihler = sorted({o['dogum'] for o in oyuncular.values() if o.get('dogum')})
    adaylar = {}
    for i in range(0, len(tarihler), 60):
        vals = ' '.join(f'"{t}T00:00:00Z"^^xsd:dateTime' for t in tarihler[i:i + 60])
        for b in sparql(f'''SELECT ?p ?pLabel ?d WHERE {{ VALUES ?d {{ {vals} }} ?p wdt:P569 ?d; wdt:P106 ?m .
            VALUES ?m {{ wd:Q3665646 wd:Q5137571 }} SERVICE wikibase:label {{ bd:serviceParam wikibase:language "tr,en,mul". }} }}'''):
            adaylar.setdefault(b['d']['value'][:10], []).append((b['p']['value'].rsplit('/', 1)[1], b['pLabel']['value']))
        time.sleep(65)
    eslesen = {}
    for pid, o in oyuncular.items():
        en = max(((benzer(o['ad'], ad), q, ad) for q, ad in adaylar.get(o.get('dogum'), [])), default=(0, None, None))
        if en[0] >= 0.75:
            eslesen[pid] = {'qid': en[1], 'wad': en[2], 'puan': round(en[0], 2), 'kulupler': []}
    qids = sorted({e['qid'] for e in eslesen.values()})
    kulup = {}
    for i in range(0, len(qids), 80):
        vals = ' '.join(f'wd:{q}' for q in qids[i:i + 80])
        for b in sparql(f'''SELECT ?p ?t ?tLabel ?bas ?bit ?ulkeLabel WHERE {{ VALUES ?p {{ {vals} }} ?p p:P54 ?st . ?st ps:P54 ?t .
            OPTIONAL {{ ?st pq:P580 ?bas }} OPTIONAL {{ ?st pq:P582 ?bit }} OPTIONAL {{ ?t wdt:P17 ?ulke }}
            SERVICE wikibase:label {{ bd:serviceParam wikibase:language "tr,en,mul". }} }}'''):
            kulup.setdefault(b['p']['value'].rsplit('/', 1)[1], []).append({
                'takim': b['tLabel']['value'], 'tq': b['t']['value'].rsplit('/', 1)[1],
                'bas': b.get('bas', {}).get('value', '')[:10], 'bit': b.get('bit', {}).get('value', '')[:10],
                'ulke': b.get('ulkeLabel', {}).get('value', '')})
        time.sleep(65)
    for e in eslesen.values():
        e['kulupler'] = kulup.get(e['qid'], [])
    return eslesen


MILLI = re.compile(r'national|milli|under-\d|u-?\d\d|olympic|universiade', re.I)
TURKIYE = {'Türkiye', 'Turkey'}
ULKE = {'Amerika Birleşik Devletleri': 'ABD', 'United States of America': 'ABD', 'Birleşik Krallık': 'İngiltere'}


def wd_satirlari(e, tbf_yillari):
    """Wikidata kulüpleri: milli takımlar atılır; Türkiye kulübü yalnız TBF verisinin kapsamadığı yıllardaysa."""
    out = []
    gordum = set()
    for k in e.get('kulupler', []):
        if MILLI.search(k['takim']) or re.fullmatch(r'Q\d+', k['takim']):
            continue
        bas = int(k['bas'][:4]) if k['bas'] else None
        bit = int(k['bit'][:4]) if k['bit'] else None
        if bas is None and bit is None:
            continue
        if k['ulke'] in TURKIYE and (bas or bit) >= tbf_yillari:
            continue
        anahtar = (k['tq'], bas, bit)
        if anahtar in gordum:
            continue
        gordum.add(anahtar)
        yil = f'{bas or "?"}–{bit}' if bit and bit != bas else f'{bas}' if bas and bit else f'{bas}–'
        takim = re.sub(r"\s+men's (college )?basketball$|\s+\(basketball\)$|\s+basketball team$", '', k['takim'], flags=re.I)
        ulke = ULKE.get(k['ulke'], k['ulke'])
        if re.search(r'Scarlet|Seawolves|University|College|Wildcats|Tigers|Bulldogs|Huskies|Spartans|Aggies|Hawks|Bears|Eagles|Cardinals|Panthers|Rams|Owls|Ducks|Gators|Bruins|Trojans|Hoyas|Blue Devils|Tar Heels|Jayhawks|Hoosiers|Buckeyes|Badgers|Wolverines', takim) and ulke == 'ABD':
            ulke = 'NCAA'
        out.append({'yil': yil, 'takim': takim, 'ulke': ulke, 'kaynak': 'wd', '_bas': bas or bit, '_bit': bit})
    return out


def sezonlar_arasi(ilk, son):  # '2019-20'..'2026-27'
    a, b = int(ilk[:4]), int(son[:4])
    return [f'{y}-{str(y + 1)[2:]}' for y in range(a, b + 1)]


def main():
    ligler = oku('kariyer_ligler.json', [])
    kadro = kadrolari_cek(ligler, oku('kariyer_kadro.json', {}))
    yaz('kariyer_kadro.json', kadro, separators=(',', ':'))

    oyuncular = {}
    for lig in ('bsl', 'tbl'):
        for o in json.load(open(os.path.join(KOK, 'site', 'data', lig, 'oyuncular.json'), encoding='utf-8')):
            oyuncular[str(o['id'])] = {'ad': o['ad'], 'takim': o.get('takim'), 'dogum': (o.get('dogum') or '')[:10], 'lig': lig}

    if '--wikidata' in sys.argv:
        yaz('kariyer_wd.json', wikidata(oyuncular), indent=1)
    wd = oku('kariyer_wd.json', {})
    elle = oku('kariyer_elle.json', {})
    bakildi = set(oku('kariyer_bakildi.json', []))  # kullanıcının listede baktığı oyuncular (eksik listesine girmez)

    # TBF: oyuncu -> sezon -> satırlar (bir sezonda birden çok lig/takım olabilir)
    tbf_s = {}
    lig_bilgi = {str(l['id']): l for l in ligler}
    for lid, takimlar in kadro.items():
        l = lig_bilgi.get(lid)
        if not l:
            continue
        for takim, liste in takimlar.items():
            for pid, mac in liste:
                if pid in oyuncular:
                    tbf_s.setdefault(pid, []).append({'sezon': l['sezon'], 'takim': takim, 'lig': l['lig'], 'mac': mac, '_sira': l.get('sira', 9), '_lid': lid})
    tbf_ilk = min((int(l['sezon'][:4]) for l in ligler), default=2008)
    kutu = kutulari_cek(ligler, set(oyuncular)) if '--kutusuz' not in sys.argv else {}
    # Kadro listesinde olmayıp kutu skorda görünenler (sezon içinde ayrılanlar): satırı kutu skordan
    for lid, ok in kutu.items():
        l = lig_bilgi.get(lid)
        for pid, maclar in ok.items():
            if pid not in oyuncular or any(x['_lid'] == lid for x in tbf_s.get(pid, [])):
                continue
            for takim in dict.fromkeys(m['takim'].strip() for m in maclar):
                tbf_s.setdefault(pid, []).append({'sezon': l['sezon'], 'takim': takim, 'lig': l['lig'], 'mac': 0, '_sira': l.get('sira', 9), '_lid': lid})

    os.makedirs(CIKTI, exist_ok=True)
    eksikler, hic, istatistiksiz = [], [], []
    for pid, o in oyuncular.items():
        satir = {}
        for x in tbf_s.get(pid, []):
            k = (x['sezon'], x['takim'], x['lig'])
            if k in satir:
                satir[k]['mac'] = max(satir[k]['mac'], x['mac'])
            else:
                satir[k] = x
        tbf_list = list(satir.values())
        # Aynı sezonda bir oyuncu hem BSL hem BGL gibi iki ligde görünebilir: hepsi kalır, üst lig önce
        tbf_list.sort(key=lambda x: (x['sezon'], -x['_sira']), reverse=True)
        el = elle.get(pid, [])
        for lid in {x['_lid'] for x in tbf_list}:
            maclar = kutu.get(lid, {}).get(pid)
            if not maclar:
                continue
            maclar.sort(key=lambda m: m['t'])
            l = lig_bilgi[lid]
            os.makedirs(os.path.join(CIKTI, pid), exist_ok=True)
            json.dump({'s': l['sezon'], 'l': l['lig'], 'k': ALANLAR, 'm': [[m[a] for a in ALANLAR] for m in maclar]},
                      open(os.path.join(CIKTI, pid, f'{lid}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
            satirlar = [x for x in tbf_list if x['_lid'] == lid]
            for x in satirlar:
                # Sezon içinde takım değiştirdiyse her takımın satırı kendi maçlarıyla (ad tutmazsa hepsi)
                kendi = [m for m in maclar if m['takim'].strip() == x['takim']] if len(satirlar) > 1 else maclar
                oyn = [m for m in (kendi or maclar) if m['sn'] > 0]
                x['ist'] = int(lid)
                x['mac'] = len(oyn)
                if oyn:
                    ort = {k: round(sum(m[k] for m in oyn) / len(oyn), 1) for k in ('sy', 'rb', 'as', 'tc', 'bl', 'tk', 'vp')}
                    ort['dk'] = round(sum(m['sn'] for m in oyn) / len(oyn) / 60, 1)
                    for ad, i, d in (('y2', 'i2', 'd2'), ('y3', 'i3', 'd3'), ('ys', 'is', 'ds')):  # atış yüzdeleri
                        dd = sum(m[d] for m in oyn)
                        ort[i] = round(sum(m[i] for m in oyn) / len(oyn), 1)  # maç başı isabet / deneme
                        ort[d] = round(dd / len(oyn), 1)
                        if dd:
                            ort[ad] = round(100 * sum(m[i] for m in oyn) / dd)
                    x['ort'] = ort
        # Elle satırları: TBF'de aynı sezon + lig varsa TBF satırı kalır (istatistiği yoksa elledekiyle doldurulur)
        el_ek = []
        for x in el:
            ayni = [t for t in tbf_list if x.get('sezon') and t['sezon'] == x['sezon'] and t['lig'] == x.get('lig')]
            if not ayni:
                el_ek.append({**x, 'kaynak': 'elle'})
                continue
            t = next((t for t in ayni if t['takim'] == x.get('takim')), ayni[0])
            if x.get('ort') and not t.get('ort'):
                t['ort'] = x['ort']
                t['mac'] = x.get('mac', t['mac'])
        # Elle kariyeri girilen oyuncuda Wikidata'nın yıl aralıkları gereksiz (çakışır)
        wdl = [] if el else wd_satirlari(wd.get(pid, {}), tbf_ilk)
        hepsi = tbf_list + el_ek + wdl

        def anahtar(x):
            if x.get('sezon'):
                return (int(x['sezon'][:4]), 1)
            return ((x.get('_bas') or int(re.match(r'\d{4}', x.get('yil', '0000'))[0])), 0)
        hepsi.sort(key=anahtar, reverse=True)
        kulupler = [{k: v for k, v in x.items() if not k.startswith('_') and v not in (None, '')} for x in hepsi]
        json.dump({'kulupler': kulupler}, open(os.path.join(CIKTI, f'{pid}.json'), 'w', encoding='utf-8'),
                  ensure_ascii=False, separators=(',', ':'))

        # Kullanıcının elle gönderdiği oyuncular listede yer almaz (kalanları zaten bulunamıyor, kullanıcı 2026-12-08)
        if el or pid in bakildi:
            continue
        # Eksik ara sezonlar: bilinen ilk sezondan bugüne, hiçbir kaynağın kapsamadığı sezonlar
        kapsanan = {x['sezon'] for x in hepsi if x.get('sezon')}
        takimlari = {}  # sezon -> o sezon bilinen takımlar (istatistiksiz listesi için)
        istatistikli = {x['sezon'] for x in hepsi if x.get('sezon') and x.get('ort')}
        for x in hepsi:
            if x.get('sezon'):
                takimlari.setdefault(x['sezon'], []).append(x['takim'])
        for x in wdl + [x for x in el if x.get('yil')]:
            yillar = [int(y) for y in re.findall(r'\d{4}', x.get('yil', ''))]
            bas = x.get('_bas') or (yillar[0] if yillar else None)
            bit = x.get('_bit') or (yillar[1] if len(yillar) > 1 else (bas + 1 if bas else None))
            if bas:
                for y in range(bas, (bit or bas + 1)):
                    s = f'{y}-{str(y + 1)[2:]}'
                    kapsanan.add(s)
                    takimlari.setdefault(s, []).append(x['takim'])
        # Her oyuncunun her sezon bir takımı vardır (kullanıcı): 18 yaşından (ya da bilinen ilk sezondan, hangisi önceyse) bugüne
        bilinen = sorted(kapsanan)
        ilk = bilinen[0] if bilinen else GUNCEL
        if o['dogum']:
            y18 = int(o['dogum'][:4]) + 18
            ilk = min(ilk, f'{y18}-{str(y18 + 1)[2:]}')
        if len(bilinen) <= 1 and not wdl:
            hic.append(f'{o["ad"]} ({o["takim"]}, {o["lig"].upper()}) — id {pid}: {", ".join(s for s in sezonlar_arasi(ilk, GUNCEL) if s not in kapsanan)}')
            continue
        eksik = [s for s in sezonlar_arasi(ilk, GUNCEL) if s not in kapsanan]
        if eksik:
            eksikler.append(f'{o["ad"]} ({o["takim"]}, {o["lig"].upper()}) — id {pid}: {", ".join(eksik)}')
        # Takımı bilinen ama istatistiği olmayan geçmiş sezonlar (bu sezonunki özetten gelir)
        ist_yok = [f'{s} {" / ".join(dict.fromkeys(takimlari[s]))}' for s in sezonlar_arasi(ilk, GUNCEL)
                   if s != GUNCEL and s in takimlari and s not in istatistikli]
        if ist_yok:
            istatistiksiz.append(f'{o["ad"]} ({o["takim"]}, {o["lig"].upper()}) — id {pid}: {"; ".join(ist_yok)}')

    with open(os.path.join(VERI, 'kariyer_eksik.txt'), 'w', encoding='utf-8') as f:
        f.write(f'# 1) Takımı bulunamayan sezonlar ({len(eksikler)} oyuncu)\n\n')
        f.write('\n'.join(sorted(eksikler)) + '\n\n')
        f.write(f'# 2) Bu sezondan önceki kulüpleri hiç bulunamayanlar ({len(hic)} oyuncu)\n\n' + '\n'.join(sorted(hic)) + '\n\n')
        f.write(f'# 3) Takımı belli, istatistiği olmayan sezonlar ({len(istatistiksiz)} oyuncu)\n\n' + '\n'.join(sorted(istatistiksiz)) + '\n')
    print(len(oyuncular), 'oyuncu;', len(eksikler), 'ara sezonu eksik;', len(hic), 'öncesi bilinmeyen;',
          len(istatistiksiz), 'istatistiksiz sezonu olan', flush=True)


if __name__ == '__main__':
    main()
