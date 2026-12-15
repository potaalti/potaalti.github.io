// Maç öncesi tahmin (yönetici, #/tahmin/<lig>[/<maçId>]; kullanıcı 2026-12-15). Biten maçların kutu skorlarından
// (tbl_fantezi_lig mac/<id>.json) model tarayıcıda kurulur; veri hattına ek dosya gerekmez.
//
// Model (geriye dönük denendi 2026-12-15; 4. haftadan itibaren her maç yalnız önceki haftalarla tahmin edildi):
//   fark = 0,5 × güç (rakip gücüne göre sayı farkı, ridge) + 0,5 × verim (100 hücumda net, aynı yöntem) × tempo
//        + 0,15 × form (son 5 maç, rakibe göre) + 0,2 × iç saha / deplasman ayrımı − 0,6 × 4. çeyrek gücü
//   ihtimal = Φ(fark / σ)   (σ BSL 12, TBL 13)
// Sonuç: BSL 64 maçta %65,6 (hep ev sahibi %61), TBL 96 maçta %65,6 (%57); olasılıklar kalibre. Gelişmiş istatistiklerden
// (benç, boyalı alan, ikinci şans, hızlı hücum, top kaybından sayı, liderlik süresi, en büyük fark), kadro gücünden,
// dinlenme ve Avrupa yorgunluğundan iki ligde de tutarlı katkı veren yalnız 4. çeyrek düzeltmesi çıktı (son çeyrek
// farkları çöp zaman ve faul oyunuyla yanıltıyor); ötekiler sayfada kıyas olarak durur.
// Tempo: maçın temposu takımların temposundan pek kestirilemiyor, ama tempo bilinince takımların tempo duyarlılığı
// (100 hücumda verimin maç temposuyla değişimi, ridge λ 200) tahmini iyileştiriyor: senaryolar bundan.
import { KAYNAK, esc, sayi, baslik, getir, gunSaat, sureSn } from './ortak.js';

const AYAR = { lam: 8, guc: 0.5, verim: 0.5, form: 0.15, saha: 0.2, ceyrek4: -0.6, tempoLam: 200, sigma: { bsl: 12, tbl: 13 }, ilkHafta: 4 };

// ---------- Yardımcılar ----------
const top = a => a.reduce((x, y) => x + y, 0);
const ort = a => (a.length ? top(a) / a.length : 0);
const yuzde = p => `%${Math.round(p * 100)}`;
const isaret = v => (Math.round(v * 10) / 10 > 0 ? `+${sayi(v)}` : Math.round(v * 10) / 10 < 0 ? `−${sayi(-v)}` : '0');
const yuz1 = v => `%${sayi(v * 100)}`;
// Standart normal dağılım (Abramowitz–Stegun 7.1.26)
function phi(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
}
const anahtar = ad => String(ad).replace(/İ/g, 'I').replace(/ı/g, 'i').toLowerCase().normalize('NFKD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- Veri: biten maçların kutu skorları ----------
const YUK = {}; // lig -> { kutular: {id: kutu|null}, bekleyen: Set }
function kutulariYukle(lig, ids, ciz) {
  const d = (YUK[lig] ??= { kutular: {}, bekleyen: new Set() });
  const eksik = ids.filter(id => !(id in d.kutular) && !d.bekleyen.has(id));
  if (!eksik.length) return d;
  eksik.forEach(id => d.bekleyen.add(id));
  (async () => {
    for (let i = 0; i < eksik.length; i += 16) {
      await Promise.all(eksik.slice(i, i + 16).map(id => getir(`${KAYNAK}/mac/${id}.json`)
        .then(k => { d.kutular[id] = k; }).catch(() => { d.kutular[id] = null; }).finally(() => d.bekleyen.delete(id))));
      ciz();
    }
  })();
  return d;
}

// Bir takımın maçtaki toplamları: oyuncular + takım ribaundu / takım top kaybı (kutudaki takim)
function yan(s, skor) {
  const o = s?.oyuncular ?? [], t = s?.takim ?? {};
  const t1 = k => top(o.map(p => Number(p[k]) || 0));
  const t2 = (k, i) => top(o.map(p => Number(p[k]?.[i]) || 0));
  const iki = [t2('iki', 0), t2('iki', 1)], uc = [t2('uc', 0), t2('uc', 1)], sa = [t2('sa', 0), t2('sa', 1)];
  return { p: skor, fgm: iki[0] + uc[0], fga: iki[1] + uc[1], tpm: uc[0], tpa: uc[1], ftm: sa[0], fta: sa[1],
    orb: t1('hr') + (t.hr ?? 0), drb: t1('sr') + (t.sr ?? 0), tov: t1('tk') + (t.tk ?? 0), ast: t1('ast'), q: s?.ceyrekler ?? [] };
}
const hucumSayisi = x => x.fga + 0.44 * x.fta - x.orb + x.tov;

function oyunlariKur(maclar, kutular, ileri) {
  return maclar.filter(m => m.durum === 'bitti' && kutular[m.id]).map(m => {
    const k = kutular[m.id];
    const es = Number(m.evSkor) || Number(k.ev?.skor) || 0, ds = Number(m.depSkor) || Number(k.dep?.skor) || 0;
    const E = yan(k.ev, es), D = yan(k.dep, ds);
    const pos = (hucumSayisi(E) + hucumSayisi(D)) / 2;
    return { id: m.id, hafta: m.hafta, tarih: m.tarih, zaman: Date.parse(m.tarih), ev: m.ev, dep: m.dep, E, D, mar: es - ds, pos,
      net: (100 * (es - ds)) / pos, q4: E.q.length >= 4 && D.q.length >= 4 ? E.q[3] - D.q[3] : 0,
      ileri: ileri?.[m.id] ?? null, oyE: k.ev?.oyuncular ?? [], oyD: k.dep?.oyuncular ?? [] };
  }).filter(g => g.pos > 40).sort((a, b) => a.zaman - b.zaman);
}

// ---------- Model ----------
// Rakip gücüne göre puan (ridge): değer(ev bakışı) ≈ r_ev − r_dep + h; h ev sahibi avantajı (küçük örnekte 3'e çekilir)
function srs(oy, takimlar, deger, lam = AYAR.lam, H0 = 3) {
  const v = oy.map(deger), r = {}, liste = {};
  for (const t of takimlar) { r[t] = 0; liste[t] = []; }
  oy.forEach((g, i) => { liste[g.ev]?.push(i); liste[g.dep]?.push(i); });
  let h = H0;
  for (let it = 0; it < 150; it++) {
    for (const t of takimlar) {
      let s = 0;
      for (const i of liste[t]) { const g = oy[i]; s += g.ev === t ? v[i] - h + r[g.dep] : -v[i] + h + r[g.ev]; }
      r[t] = liste[t].length ? s / (liste[t].length + lam) : 0;
    }
    let s = 0;
    oy.forEach((g, i) => { s += v[i] - r[g.ev] + r[g.dep]; });
    h = (s + H0 * 20) / (oy.length + 20);
  }
  return { r, h };
}

function modelKur(oy, takimlar) {
  if (oy.length < 8) return null;
  const lg = ort(oy.map(g => g.pos));
  const r = srs(oy, takimlar, g => g.mar), rn = srs(oy, takimlar, g => g.net), rq = srs(oy, takimlar, g => g.q4);
  const ta = Object.fromEntries(takimlar.map(t => [t, oy.filter(g => g.ev === t || g.dep === t)]));
  const tempo = t => (top(ta[t].map(g => g.pos)) + lg * 3) / (ta[t].length + 3);
  // Takımın maçtaki rakibe göre performansı: ev avantajı ve rakip gücü düşülmüş fark (kendi gücüyle kıyaslanır)
  const duz = (g, t) => (g.ev === t ? g.mar - r.h + r.r[g.dep] : -g.mar + r.h + r.r[g.ev]);
  const form = t => { const s = ta[t].slice(-5); return s.length ? ort(s.map(g => duz(g, t))) - r.r[t] : 0; };
  const saha = (t, evde) => { const s = ta[t].filter(g => (evde ? g.ev : g.dep) === t); return s.length ? top(s.map(g => duz(g, t) - r.r[t])) / (s.length + 4) : 0; };
  const egim = t => {
    let xy = 0, xx = 0;
    for (const g of ta[t]) {
      const y = g.ev === t ? g.net - (rn.r[t] - rn.r[g.dep] + rn.h) : -g.net - (rn.r[t] - rn.r[g.ev] - rn.h);
      xy += (g.pos - lg) * y; xx += (g.pos - lg) ** 2;
    }
    return xy / (xx + AYAR.tempoLam);
  };
  const sirali = oy.map(g => g.pos).sort((a, b) => a - b);
  const yuzdelik = q => sirali[Math.min(sirali.length - 1, Math.floor(q * sirali.length))];
  // Hücum / savunma verimi (ham, 100 hücumda)
  const verim = {};
  for (const t of takimlar) {
    const s = ta[t], h = top(s.map(g => g.pos));
    verim[t] = h ? { o: (100 * top(s.map(g => (g.ev === t ? g.E.p : g.D.p)))) / h, d: (100 * top(s.map(g => (g.ev === t ? g.D.p : g.E.p)))) / h } : { o: 0, d: 0 };
  }
  const lgR = (100 * top(oy.map(g => g.E.p + g.D.p))) / (2 * top(oy.map(g => g.pos)));
  return { oy, takimlar, lg, r, rn, rq, ta, tempo, duz, form, saha, egim, verim, lgR, p10: yuzdelik(0.1), p50: yuzdelik(0.5), p90: yuzdelik(0.9) };
}

function tahminEt(M, ev, dep, lig) {
  const tempo = (M.tempo(ev) + M.tempo(dep)) / 2;
  const parca = {
    guc: AYAR.guc * (M.r.r[ev] - M.r.r[dep]),
    verim: (AYAR.verim * (M.rn.r[ev] - M.rn.r[dep]) * tempo) / 100,
    form: AYAR.form * (M.form(ev) - M.form(dep)),
    saha: AYAR.saha * (M.saha(ev, true) - M.saha(dep, false)),
    ceyrek4: AYAR.ceyrek4 * (M.rq.r[ev] - M.rq.r[dep]),
    ev: AYAR.guc * M.r.h + (AYAR.verim * M.rn.h * tempo) / 100 + AYAR.ceyrek4 * M.rq.h,
  };
  const fark = top(Object.values(parca)), sigma = AYAR.sigma[lig];
  const b = (M.egim(ev) - M.egim(dep)) / 2, n0 = (fark * 100) / tempo;
  // Tempo P'de: 100 hücumdaki fark duyarlılık kadar kayar, fark P/100 ile ölçeklenir, belirsizlik √P ile büyür
  // (beklenen tempoda ana tahminle aynı)
  const senaryo = P => {
    const f = ((n0 + b * (P - tempo)) * P) / 100;
    const ve = M.verim[ev], vd = M.verim[dep];
    let se = (P * (ve.o + vd.d - M.lgR)) / 100, sd = (P * (vd.o + ve.d - M.lgR)) / 100;
    const kay = (f - (se - sd)) / 2; se += kay; sd -= kay;
    return { P, fark: f, ihtimal: phi(f / (sigma * Math.sqrt(P / tempo))), skor: [Math.round(se), Math.round(sd)] };
  };
  return { ev, dep, tempo, parca, fark, ihtimal: phi(fark / sigma), senaryo, skor: senaryo(tempo).skor };
}

// Model önbelleği: aynı veriyle bir kez kurulur
const ONB = new Map();
function onbellek(k, f) { if (!ONB.has(k)) { if (ONB.size > 60) ONB.clear(); ONB.set(k, f()); } return ONB.get(k); }

// Geriye dönük deneme: her hafta yalnız önceki haftaların maçlarıyla
function karne(lig, oy, takimlar) {
  return onbellek(`karne|${lig}|${oy.length}|${oy.at(-1)?.id}`, () => {
    const sonuc = [];
    for (const w of [...new Set(oy.map(g => g.hafta))].sort((a, b) => a - b)) {
      if (w < AYAR.ilkHafta) continue;
      const M = modelKur(oy.filter(g => g.hafta < w), takimlar);
      if (!M) continue;
      for (const g of oy.filter(x => x.hafta === w)) sonuc.push({ g, t: tahminEt(M, g.ev, g.dep, lig) });
    }
    const n = sonuc.length, dogru = sonuc.filter(x => (x.t.fark > 0) === (x.g.mar > 0)).length;
    return { sonuc, n, dogru, ev: sonuc.filter(x => x.g.mar > 0).length };
  });
}

// ---------- Takım ayrıntıları ----------
function dortFaktor(M, t) {
  const o = { p: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, orb: 0, drb: 0, tov: 0, ast: 0 }, d = { ...o };
  for (const g of M.ta[t]) {
    const [a, b] = g.ev === t ? [g.E, g.D] : [g.D, g.E];
    for (const k in o) { o[k] += a[k]; d[k] += b[k]; }
  }
  const ff = (x, y) => ({ efg: x.fga ? (x.fgm + 0.5 * x.tpm) / x.fga : 0, tov: x.tov / Math.max(1, x.fga + 0.44 * x.fta + x.tov),
    orb: x.orb / Math.max(1, x.orb + y.drb), ftr: x.fga ? x.ftm / x.fga : 0, uc: x.fga ? x.tpa / x.fga : 0, ast: x.fgm ? x.ast / x.fgm : 0 });
  return { h: ff(o, d), s: ff(d, o) };
}
function ayrik(M, t, kosul) {
  const s = M.ta[t].filter(g => kosul(g));
  const biz = g => (g.ev === t ? g.E.p : g.D.p), onlar = g => (g.ev === t ? g.D.p : g.E.p);
  const pos = top(s.map(g => g.pos));
  return { n: s.length, g: s.filter(g => biz(g) > onlar(g)).length, m: s.filter(g => biz(g) < onlar(g)).length,
    at: ort(s.map(biz)), ye: ort(s.map(onlar)), fark: ort(s.map(g => biz(g) - onlar(g))), net: pos ? (100 * top(s.map(g => biz(g) - onlar(g)))) / pos : 0 };
}
function oyuncuListesi(M, t) {
  const gs = M.ta[t], son3 = new Set(gs.slice(-3).map(g => g.id)), son5 = new Set(gs.slice(-5).map(g => g.id)), sonMac = gs.at(-1)?.id;
  const o = {};
  let tKul = 0, tSn = 0;
  for (const g of gs) {
    const evde = g.ev === t, T = evde ? g.E : g.D;
    tKul += T.fga + 0.44 * T.fta + T.tov;
    for (const p of evde ? g.oyE : g.oyD) {
      const sn = sureSn(p.sure);
      if (!sn) continue;
      const x = (o[p.id] ??= { id: p.id, ad: p.ad, mac: 0, sn: 0, sayi: 0, rib: 0, ast: 0, vp: 0, pm: 0, fga: 0, fta: 0, tk: 0, son: [], son5: false, sonMacta: false, ilk: g.zaman });
      x.mac++; x.sn += sn; x.sayi += p.sayi ?? 0; x.rib += p.rib ?? 0; x.ast += p.ast ?? 0; x.vp += p.vp ?? 0; x.pm += Number(p.pm) || 0;
      x.fga += (p.iki?.[1] ?? 0) + (p.uc?.[1] ?? 0); x.fta += p.sa?.[1] ?? 0; x.tk += p.tk ?? 0;
      if (son3.has(g.id)) x.son.push(p.vp ?? 0);
      if (son5.has(g.id)) x.son5 = true;
      if (g.id === sonMac) x.sonMacta = true;
      tSn += sn;
    }
  }
  const liste = Object.values(o).map(x => ({ ...x, dk: x.sn / 60 / x.mac, ts: x.fga + x.fta ? x.sayi / (2 * (x.fga + 0.44 * x.fta)) : null,
    kul: x.sn && tKul ? (100 * (x.fga + 0.44 * x.fta + x.tk) * (tSn / 5)) / (x.sn * tKul) : null }));
  return { liste, macSayisi: gs.length, son3: [...son3] };
}
function ceyrekler(M, t) {
  const q = [0, 1, 2, 3].map(i => ort(M.ta[t].filter(g => g.E.q.length > i && g.D.q.length > i).map(g => (g.ev === t ? 1 : -1) * (g.E.q[i] - g.D.q[i]))));
  return [...q, q[0] + q[1], q[2] + q[3]];
}
const ILERI = [['tks', 'Top kaybından sayı'], ['hh', 'Hızlı hücum sayısı'], ['is', 'İkinci şans sayısı'], ['ba', 'Boyalı alan sayısı'], ['benc', 'Benç sayısı'], ['fark', 'En büyük fark (ort.)']];
function ileriOrt(M, t) {
  const s = M.ta[t].filter(g => g.ileri?.ev && g.ileri?.dep);
  const al = (g, biz, k) => (g.ev === t) === biz ? g.ileri.ev[k] ?? 0 : g.ileri.dep[k] ?? 0;
  const v = Object.fromEntries(ILERI.map(([k]) => [k, [ort(s.map(g => al(g, true, k))), ort(s.map(g => al(g, false, k)))]]));
  v.lider = [ort(s.map(g => al(g, true, 'lider'))) / 2400, ort(s.map(g => al(g, false, 'lider'))) / 2400];
  v.n = s.length;
  return v;
}

// ---------- Görünüm ----------
const ligSecimi = (lig, ligler, ek = '') => `<div class="secenekler">${Object.entries(ligler).map(([k, v]) =>
  `<a class="secenek ${k === lig ? 'aktif' : ''}" href="#/tahmin/${k}${ek}">${v.kisa}</a>`).join('')}</div>`;
const miniCubuk = p => `<span class="tm-mini"><i style="width:${Math.round(p * 100)}%"></i><i style="width:${100 - Math.round(p * 100)}%"></i></span>`;

export function gorunum(lig, macId, ctx) {
  const { takimlar: T } = ctx;
  const bitenler = T.maclar.filter(m => m.durum === 'bitti').map(m => m.id);
  const d = kutulariYukle(lig, bitenler, ctx.ciz);
  const gelen = bitenler.filter(id => id in d.kutular).length;
  if (gelen < bitenler.length) {
    return `<h1>Maç tahmini</h1>${ligSecimi(lig, ctx.ligler)}<div class="kart"><p class="bos">Maç verileri yükleniyor… ${gelen}/${bitenler.length}</p></div>`;
  }
  const takimIds = T.takimlar.map(t => t.id);
  const oy = onbellek(`oy|${lig}|${bitenler.length}|${Object.keys(ctx.ileri).length}`, () => oyunlariKur(T.maclar, d.kutular, ctx.ileri));
  const K = karne(lig, oy, takimIds);
  if (macId) {
    const m = T.maclar.find(x => Number(x.id) === macId);
    if (!m) return `<a class="geri" href="#/tahmin/${lig}">‹ Maç tahminleri</a><p class="bos">Maç bulunamadı.</p>`;
    const z = Date.parse(m.tarih);
    const egitim = oy.filter(g => g.zaman < z && g.id !== m.id);
    const M = onbellek(`m|${lig}|${egitim.length}|${egitim.at(-1)?.id}`, () => modelKur(egitim, takimIds));
    if (!M) return `<a class="geri" href="#/tahmin/${lig}">‹ Maç tahminleri</a><p class="bos">Bu maç için yeterli veri yok.</p>`;
    return macSayfasi(lig, m, M, K, oy, ctx);
  }
  const M = onbellek(`m|${lig}|${oy.length}|${oy.at(-1)?.id}`, () => modelKur(oy, takimIds));
  return listeSayfasi(lig, M, K, ctx);
}

function listeSayfasi(lig, M, K, ctx) {
  const T = ctx.takimlar;
  if (!M) return `<h1>Maç tahmini</h1>${ligSecimi(lig, ctx.ligler)}<div class="kart"><p class="bos">Henüz yeterli maç yok.</p></div>`;
  const kalan = T.maclar.filter(m => m.durum !== 'bitti');
  const haftalar = [...new Set(kalan.map(m => m.hafta))].sort((a, b) => a - b).slice(0, 2);
  const satir = m => {
    const t = tahminEt(M, m.ev, m.dep, lig);
    return `<a class="f-satir" href="#/tahmin/${lig}/${m.id}"><div class="ad"><strong>${esc(ctx.kisa(m.ev))} – ${esc(ctx.kisa(m.dep))}</strong>
      <small>${esc(gunSaat(m.tarih))}${m.durum === 'canli' ? ' · <span class="canli-yazi">canlı</span>' : ''}</small></div>
      <div class="f-sayi tm-liste-sag">${miniCubuk(t.ihtimal)}<strong>${yuzde(t.ihtimal)}</strong><small>${t.skor[0]}–${t.skor[1]}</small></div></a>`;
  };
  const yaklasan = haftalar.map(h => `<div class="kart"><h3>${h}. hafta</h3>${kalan.filter(m => m.hafta === h).sort((a, b) => a.tarih.localeCompare(b.tarih)).map(satir).join('')}</div>`).join('')
    || '<div class="kart"><p class="bos">Oynanacak maç yok.</p></div>';
  // Model karnesi: son biten haftanın tahminleri
  const sonHafta = K.sonuc.at(-1)?.g.hafta;
  const karneSatir = ({ g, t }) => {
    const tuttu = (t.fark > 0) === (g.mar > 0);
    return `<tr class="tikla" onclick="location.hash='#/tahmin/${lig}/${g.id}'"><td>${esc(ctx.kisa(g.ev))} – ${esc(ctx.kisa(g.dep))}</td>
      <td class="sayi">${yuzde(t.ihtimal)}</td><td class="sayi">${g.E.p}–${g.D.p}</td><td class="sayi">${tuttu ? '<span class="yesil-yazi">✓</span>' : '<span class="kirmizi-yazi">✗</span>'}</td></tr>`;
  };
  const karneKart = K.n ? `<div class="kart"><h3>Model karnesi</h3>
    <div class="tm-ozet"><span>Bu sezon <b>${yuzde(K.dogru / K.n)}</b> isabet (${K.dogru}/${K.n})</span><span>Hep ev sahibi: ${yuzde(K.ev / K.n)}</span></div>
    <div class="tablo-kap"><table class="tm"><thead><tr><th>${sonHafta}. hafta</th><th class="sayi">Ev</th><th class="sayi">Skor</th><th></th></tr></thead>
    <tbody>${K.sonuc.filter(x => x.g.hafta === sonHafta).map(karneSatir).join('')}</tbody></table></div></div>` : '';
  // Güç sıralaması
  const sira = [...M.takimlar].filter(t => M.ta[t].length).sort((a, b) => M.rn.r[b] - M.rn.r[a]);
  const fikstur = t => ort(M.ta[t].map(g => M.r.r[g.ev === t ? g.dep : g.ev]));
  const gm = t => { const a = ayrik(M, t, () => true); return `${a.g}-${a.m}`; };
  const renk = v => (v > 0.05 ? 'tm-iyi' : v < -0.05 ? 'tm-kotu' : '');
  const guc = `<div class="kart"><h3>Güç sıralaması</h3><div class="tablo-kap"><table class="tm"><thead><tr><th></th><th>Takım</th><th class="sayi">G-M</th>
    <th class="sayi" title="Rakip gücüne göre 100 hücumda net">Net</th><th class="sayi" title="100 hücumda attığı">Hücum</th><th class="sayi" title="100 hücumda yediği">Savunma</th>
    <th class="sayi" title="Maç başı hücum">Tempo</th><th class="sayi" title="Son 5 maç, rakibe göre, sezon düzeyine kıyasla">Form</th><th class="sayi" title="Rakiplerin ortalama gücü">Fikstür</th></tr></thead>
    <tbody>${sira.map((t, i) => `<tr><td class="sira">${i + 1}</td><td><a href="#/takim/${lig}/${t}">${esc(ctx.kisa(t))}</a></td><td class="sayi">${gm(t)}</td>
      <td class="sayi"><b class="${renk(M.rn.r[t])}">${isaret(M.rn.r[t])}</b></td><td class="sayi">${sayi(M.verim[t].o)}</td><td class="sayi">${sayi(M.verim[t].d)}</td>
      <td class="sayi">${sayi(M.tempo(t))}</td><td class="sayi"><span class="${renk(M.form(t))}">${isaret(M.form(t))}</span></td><td class="sayi">${isaret(fikstur(t))}</td></tr>`).join('')}</tbody></table></div></div>`;
  return `<h1>Maç tahmini</h1>${ligSecimi(lig, ctx.ligler)}${yaklasan}${karneKart}${guc}`;
}

// İki takım satırı: a | ad | b; iyi olan vurgulu (buyukIyi null: vurgusuz)
const kiyas = (ad, a, b, f, buyukIyi = true) => {
  const iyiA = buyukIyi !== null && a !== b && (buyukIyi ? a > b : a < b), iyiB = buyukIyi !== null && a !== b && !iyiA;
  return `<div class="ileri-satir"><b class="${iyiA ? 'iyi' : ''}">${f(a)}</b><span>${ad}</span><b class="${iyiB ? 'iyi' : ''}">${f(b)}</b></div>`;
};

function macSayfasi(lig, m, M, K, oy, ctx) {
  const ev = m.ev, dep = m.dep, t = tahminEt(M, ev, dep, lig);
  const adE = esc(ctx.kisa(ev)), adD = esc(ctx.kisa(dep));
  const bitti = m.durum === 'bitti';
  const sonuc = bitti ? (() => {
    const e = Number(m.evSkor), d = Number(m.depSkor), tuttu = (t.fark > 0) === (e > d);
    return `<span>Sonuç <b>${e}–${d}</b> ${tuttu ? '<span class="yesil-yazi">✓ tuttu</span>' : '<span class="kirmizi-yazi">✗ tutmadı</span>'}</span>`;
  })() : '';
  // Dinlenme (BSL'de Avrupa maçları dahil)
  const z = Date.parse(m.tarih);
  const avrupa = id => ctx.avrupa.flatMap(k => (k.maclar ?? []).filter(x => x.tarih && Date.parse(x.tarih) < z && ['ev', 'dep'].some(y => {
    const tk = k.takimlar?.[x[y]], s = tk?.turk ? anahtar(tk.ad) : '';
    return s && (s === id || id.startsWith(s) || s.startsWith(id));
  })).map(x => Date.parse(x.tarih)));
  const dinlenme = id => {
    const lig1 = M.ta[id].at(-1)?.zaman ?? 0, av = Math.max(0, ...avrupa(id));
    const son = Math.max(lig1, av);
    return son ? `${Math.floor((z - son) / 864e5)} gün${av > lig1 ? ' (Avrupa)' : ''}` : '–';
  };
  // Modelin parçaları: ev lehine sola, deplasman lehine sağa
  const PARCALAR = [['guc', 'Güç (rakibe göre fark)'], ['verim', 'Verim (100 hücumda)'], ['ev', 'Ev sahibi avantajı'], ['saha', 'İç saha / deplasman'], ['form', 'Form (son 5)'], ['ceyrek4', '4. çeyrek düzeltmesi']];
  const enBuyuk = Math.max(4, ...PARCALAR.map(([k]) => Math.abs(t.parca[k])));
  const parca = ([k, ad]) => {
    const v = t.parca[k], w = Math.round((Math.abs(v) / enBuyuk) * 100);
    return `<div class="tm-parca"><div class="iz sol">${v > 0.05 ? `<b>${isaret(v)}</b><i style="width:${w}%"></i>` : ''}</div><div class="ad">${ad}</div>
      <div class="iz sag">${v < -0.05 ? `<i style="width:${w}%"></i><b>${isaret(-v)}</b>` : ''}</div></div>`;
  };
  const ust = `<a class="geri" href="#/tahmin/${lig}">‹ Maç tahminleri</a>
    <div class="kart"><div class="tm-ust"><a href="#/takim/${lig}/${ev}">${esc(ctx.ad(ev))}</a><a href="#/takim/${lig}/${dep}" style="text-align:right">${esc(ctx.ad(dep))}</a></div>
      <div class="tm-ihtimal"><span class="ev" style="width:${Math.round(t.ihtimal * 100)}%">${yuzde(t.ihtimal)}</span><span class="dep" style="width:${100 - Math.round(t.ihtimal * 100)}%">${yuzde(1 - t.ihtimal)}</span></div>
      <div class="tm-ozet"><span>Tahmini skor <b>${t.skor[0]}–${t.skor[1]}</b></span><span>Fark <b>${isaret(t.fark)}</b></span><span>Tempo <b>~${Math.round(t.tempo)}</b> hücum</span>${sonuc}</div>
      <div class="tm-ozet" style="margin-top:4px"><span>Dinlenme: ${adE} <b>${dinlenme(ev)}</b> · ${adD} <b>${dinlenme(dep)}</b></span></div>
      <p class="soluk kucuk" style="margin:8px 0 0;text-align:center"><span class="lig-etiket">${ctx.ligler[lig].kisa}</span> ${m.hafta}. hafta · ${esc(gunSaat(m.tarih))} · <a href="#/mac/${lig}/${m.id}">maç sayfası</a></p></div>
    <div class="kart"><h3>Neden?</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>${PARCALAR.map(parca).join('')}
      <p class="ipucu" style="text-align:center">Sayılar: o kalemin farka katkısı. Model bu sezon ${K.n} maçta ${yuzde(K.dogru / Math.max(1, K.n))} isabetli.</p></div>`;
  return `${ust}${tempoKarti(lig, M, t, ctx)}${sezonKarti(M, ev, dep, adE, adD)}${sahaKarti(M, ev, dep, adE, adD)}${faktorKarti(M, ev, dep, adE, adD)}
    ${ileriKarti(M, ev, dep, adE, adD)}${ceyrekKarti(M, ev, dep, adE, adD)}${formKarti(lig, M, ev, dep, ctx)}${oyuncuKarti(lig, M, ev, ctx)}${oyuncuKarti(lig, M, dep, ctx)}${aralarinda(lig, M, m, ctx)}`;
}

function tempoKarti(lig, M, t, ctx) {
  const pE = M.tempo(t.ev), pD = M.tempo(t.dep), adE = esc(ctx.kisa(t.ev)), adD = esc(ctx.kisa(t.dep));
  const SEN = [['Yavaş maç', M.p10], [`${adE} temposu`, pE], ['Beklenen', t.tempo], [`${adD} temposu`, pD], ['Hızlı maç', M.p90]].sort((a, b) => a[1] - b[1]);
  const tablo = `<div class="tablo-kap"><table class="tm sar"><thead><tr><th>Maç olursa</th><th class="sayi">Hücum</th><th class="sayi">İhtimal</th><th class="sayi">Skor</th></tr></thead><tbody>
    ${SEN.map(([ad, P]) => { const s = t.senaryo(P); return `<tr><td>${ad}</td><td class="sayi">${sayi(P)}</td>
      <td class="sayi"><b class="tm-ev-yazi">${yuzde(s.ihtimal)}</b> <small class="soluk">–</small> <b class="tm-dep-yazi">${yuzde(1 - s.ihtimal)}</b></td><td class="sayi">${s.skor[0]}–${s.skor[1]}</td></tr>`; }).join('')}</tbody></table></div>`;
  // Eğri: ev sahibinin kazanma ihtimali tempoya göre
  const x0 = Math.floor(Math.min(M.p10, pE, pD) - 3), x1 = Math.ceil(Math.max(M.p90, pE, pD) + 3);
  const noktalar = [];
  for (let P = x0; P <= x1 + 1e-9; P += 0.5) noktalar.push([P, t.senaryo(P).ihtimal]);
  const ys = noktalar.map(n => n[1]);
  const y0 = Math.max(0, Math.min(0.4, ...ys) - 0.08), y1 = Math.min(1, Math.max(0.6, ...ys) + 0.08);
  const W = 640, H = 200, L = 40, R = 12, U = 22, A = 26;
  const X = P => L + ((P - x0) / (x1 - x0)) * (W - L - R), Y = p => U + (1 - (p - y0) / (y1 - y0)) * (H - U - A);
  const yol = noktalar.map(([P, p], i) => `${i ? 'L' : 'M'}${X(P).toFixed(1)},${Y(p).toFixed(1)}`).join('');
  const xTik = []; for (let P = Math.ceil(x0 / 2) * 2; P <= x1; P += 2) xTik.push(P);
  const yTik = [0.5, ...[0.2, 0.3, 0.4, 0.6, 0.7, 0.8].filter(p => p > y0 + 0.02 && p < y1 - 0.02 && Math.abs(p - 0.5) > 0.05)];
  const isaretci = (P, sinif, ad, ustte) => `<line x1="${X(P)}" x2="${X(P)}" y1="${U - 6}" y2="${H - A}" class="${sinif}" stroke-dasharray="4 3"/>
    <text x="${X(P)}" y="${ustte ? U - 9 : U + 6}" text-anchor="middle" class="${sinif}-yazi">${ad}</text>`;
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="tm-egri" role="img" aria-label="Tempoya göre kazanma ihtimali">
    ${yTik.map(p => `<line x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}" class="${p === 0.5 ? 'orta' : 'izgara'}"/><text x="${L - 6}" y="${Y(p) + 4}" text-anchor="end">${yuzde(p)}</text>`).join('')}
    ${xTik.map(P => `<text x="${X(P)}" y="${H - 8}" text-anchor="middle">${P}</text>`).join('')}
    ${isaretci(pE, 'tm-ev', adE, true)}${isaretci(pD, 'tm-dep', adD, Math.abs(X(pE) - X(pD)) > 80)}
    <path d="${yol}" class="egri"/><circle cx="${X(t.tempo)}" cy="${Y(t.ihtimal)}" r="5" class="nokta"/></svg>`;
  // Takımların yavaş / hızlı maçlardaki karnesi (lig ortancası)
  const bolum = id => {
    const y = ayrik(M, id, g => g.pos < M.p50), h = ayrik(M, id, g => g.pos >= M.p50);
    const s = a => (a.n ? `${a.g}-${a.m}<small class="tm-alt">net ${isaret(a.net)}</small>` : '–');
    return [s(y), s(h)];
  };
  const [yE, hE] = bolum(t.ev), [yD, hD] = bolum(t.dep);
  const fark = t.senaryo(M.p90).ihtimal - t.senaryo(M.p10).ihtimal;
  const hukum = Math.abs(fark) < 0.03 ? 'Tempo sonucu pek değiştirmiyor.'
    : `Hızlı maç <b>${fark > 0 ? adE : adD}</b>, yavaş maç <b>${fark > 0 ? adD : adE}</b> lehine (${Math.round(Math.abs(fark) * 100)} puanlık ihtimal farkı).`;
  return `<div class="kart"><h3>Tempo</h3>
    <div class="tm-uclu"><div><small>${adE}</small><b>${sayi(pE)}</b></div><div><small>Beklenen</small><b>${sayi(t.tempo)}</b></div><div><small>${adD}</small><b>${sayi(pD)}</b></div></div>
    <p class="ipucu" style="text-align:center">Maç başı hücum · lig ortalaması ${sayi(M.lg)}</p>
    <div class="tm-grafik">${svg}</div><p class="ipucu" style="text-align:center">Eğri: ${adE} kazanma ihtimali, maçın temposuna göre</p>
    <p style="text-align:center;margin:8px 0">${hukum}</p>${tablo}
    <div class="ileri-satir"><b>${yE}</b><span>Yavaş maçlarda (&lt;${Math.round(M.p50)})</span><b>${yD}</b></div>
    <div class="ileri-satir"><b>${hE}</b><span>Hızlı maçlarda</span><b>${hD}</b></div></div>`;
}

function sezonKarti(M, ev, dep, adE, adD) {
  const genel = id => ayrik(M, id, () => true), a = genel(ev), b = genel(dep);
  const yakin = id => ayrik(M, id, g => Math.abs(g.mar) <= 5);
  const ya = yakin(ev), yb = yakin(dep);
  const pisagor = x => { const at = x.at ** 11.5, ye = x.ye ** 11.5; return at + ye ? (x.n * at) / (at + ye) : 0; };
  const fikstur = id => ort(M.ta[id].map(g => M.r.r[g.ev === id ? g.dep : g.ev]));
  return `<div class="kart ileri-kart"><h3>Sezon</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>
    <div class="ileri-satir"><b>${a.g}-${a.m}</b><span>Galibiyet-mağlubiyet</span><b>${b.g}-${b.m}</b></div>
    ${kiyas('Rakibe göre güç (sayı)', M.r.r[ev], M.r.r[dep], isaret)}
    ${kiyas('Rakibe göre net (100 hücum)', M.rn.r[ev], M.rn.r[dep], isaret)}
    ${kiyas('Hücum (100 hücumda sayı)', M.verim[ev].o, M.verim[dep].o, sayi)}
    ${kiyas('Savunma (100 hücumda yenen)', M.verim[ev].d, M.verim[dep].d, sayi, false)}
    ${kiyas('Ortalama skor', a.at, b.at, sayi)}${kiyas('Ortalama yenen', a.ye, b.ye, sayi, false)}
    ${kiyas('Fikstür zorluğu', fikstur(ev), fikstur(dep), isaret, null)}
    <div class="ileri-satir"><b>${ya.g}-${ya.m}</b><span>Yakın maçlar (≤5 sayı)</span><b>${yb.g}-${yb.m}</b></div>
    <div class="ileri-satir"><b>${sayi(pisagor(a))}</b><span>Sayılara göre beklenen G</span><b>${sayi(pisagor(b))}</b></div></div>`;
}

function sahaKarti(M, ev, dep, adE, adD) {
  const e = ayrik(M, ev, g => g.ev === ev), d = ayrik(M, dep, g => g.dep === dep);
  const evGenel = ayrik(M, ev, g => g.dep === ev), depGenel = ayrik(M, dep, g => g.ev === dep);
  const lgEv = M.oy.filter(g => g.mar > 0).length / M.oy.length, lgFark = ort(M.oy.map(g => g.mar));
  return `<div class="kart ileri-kart"><h3>İç saha – dış saha</h3><div class="ileri-takimlar sar"><span>${adE} <small class="soluk">evinde</small></span><span>${adD} <small class="soluk">deplasmanda</small></span></div>
    <div class="ileri-satir"><b>${e.g}-${e.m}</b><span>G-M</span><b>${d.g}-${d.m}</b></div>
    ${kiyas('Attığı', e.at, d.at, sayi)}${kiyas('Yediği', e.ye, d.ye, sayi, false)}${kiyas('Fark', e.fark, d.fark, isaret)}${kiyas('100 hücumda net', e.net, d.net, isaret)}
    <div class="ileri-satir"><b>${evGenel.g}-${evGenel.m}<small class="tm-alt">${isaret(evGenel.fark)}</small></b><span>Tersi: ${adE} dışarıda, ${adD} evinde</span><b>${depGenel.g}-${depGenel.m}<small class="tm-alt">${isaret(depGenel.fark)}</small></b></div>
    <p class="ipucu" style="text-align:center">Ligde ev sahibi ${yuzde(lgEv)} kazanıyor, ortalama ${isaret(lgFark)}</p></div>`;
}

function faktorKarti(M, ev, dep, adE, adD) {
  const hepsi = Object.fromEntries(M.takimlar.filter(t => M.ta[t].length).map(t => [t, dortFaktor(M, t)]));
  const lg = (yon, k) => ort(Object.values(hepsi).map(x => x[yon][k]));
  const sira = (yon, k, v, buyukIyi) => Object.values(hepsi).filter(x => (buyukIyi ? x[yon][k] > v : x[yon][k] < v)).length + 1;
  // [anahtar, ad, hücumda büyük iyi mi (null: yön yok)]
  const FF = [['efg', 'Etkili şut %', true], ['tov', 'Top kaybı oranı', false], ['orb', 'Hücum ribaundu %', true], ['ftr', 'Serbest atış oranı', true], ['uc', '3 sayılık deneme payı', null], ['ast', 'Asistli basket %', null]];
  const eslesme = (h, s, adH, adS) => `<p class="tm-alt-baslik">${adH} hücumu ↔ ${adS} savunması</p><div class="tablo-kap"><table class="tm sar"><thead><tr><th></th><th class="sayi">Hücum</th><th class="sayi">Savunma izni</th><th class="sayi">Lig</th></tr></thead><tbody>
    ${FF.map(([k, ad, iyi]) => {
      const a = hepsi[h].h[k], b = hepsi[s].s[k], l = lg('h', k);
      // Hücum lehine mi: (hücum − lig) + (savunmanın izin verdiği − lig), yönüyle
      const kenar = iyi === null ? 0 : ((a - l) + (b - l)) * (iyi ? 1 : -1);
      const sa = iyi === null ? '' : ` <small class="soluk">${sira('h', k, a, iyi)}.</small>`, sb = iyi === null ? '' : ` <small class="soluk">${sira('s', k, b, !iyi)}.</small>`;
      return `<tr><td>${ad}</td><td class="sayi"><span class="${kenar > 0.004 ? 'tm-iyi' : ''}">${yuz1(a)}</span>${sa}</td><td class="sayi"><span class="${kenar < -0.004 ? 'tm-iyi' : ''}">${yuz1(b)}</span>${sb}</td><td class="sayi soluk">${yuz1(l)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  return `<div class="kart"><h3>Hücum – savunma eşleşmesi</h3>${eslesme(ev, dep, adE, adD)}${eslesme(dep, ev, adD, adE)}
    <p class="ipucu">Yeşil: o kalemde üstün taraf · küçük sayı: ligdeki sırası</p></div>`;
}

function ileriKarti(M, ev, dep, adE, adD) {
  const a = ileriOrt(M, ev), b = ileriOrt(M, dep);
  if (!a.n || !b.n) return '';
  const satir = (ad, x, y, f) => {
    const nx = x[0] - x[1], ny = y[0] - y[1];
    return `<div class="ileri-satir"><b class="${nx > ny ? 'iyi' : ''}">${f(x[0])} <small class="soluk">${f(x[1])}</small></b><span>${ad}</span><b class="${ny > nx ? 'iyi' : ''}">${f(y[0])} <small class="soluk">${f(y[1])}</small></b></div>`;
  };
  return `<div class="kart ileri-kart"><h3>Gelişmiş istatistikler</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>
    ${ILERI.map(([k, ad]) => satir(ad, a[k], b[k], sayi)).join('')}${satir('Önde geçen süre', a.lider, b.lider, yuzde)}
    <p class="ipucu" style="text-align:center">Maç başı · büyük: kendisi, küçük: rakibi</p></div>`;
}

function ceyrekKarti(M, ev, dep, adE, adD) {
  const a = ceyrekler(M, ev), b = ceyrekler(M, dep);
  const AD = ['1. çeyrek', '2. çeyrek', '3. çeyrek', '4. çeyrek', '1. yarı', '2. yarı'];
  return `<div class="kart ileri-kart"><h3>Çeyrek çeyrek</h3><div class="ileri-takimlar"><span>${adE}</span><span>${adD}</span></div>
    ${AD.map((ad, i) => kiyas(ad, a[i], b[i], isaret)).join('')}<p class="ipucu" style="text-align:center">Maç başı ortalama fark</p></div>`;
}

function formKarti(lig, M, ev, dep, ctx) {
  const kolon = id => {
    const s = M.ta[id].slice(-5).reverse();
    const satirlar = s.map(g => {
      const evde = g.ev === id, biz = evde ? g.E.p : g.D.p, onlar = evde ? g.D.p : g.E.p, perf = M.duz(g, id) - M.r.r[id];
      return `<tr class="tikla" onclick="location.hash='#/mac/${lig}/${g.id}'"><td class="sira">${g.hafta}.</td><td>${evde ? '' : '@ '}${esc(ctx.kisa(evde ? g.dep : g.ev))}</td>
        <td class="sayi"><span class="${biz > onlar ? 'yesil-yazi' : 'kirmizi-yazi'}">${biz > onlar ? 'G' : 'M'}</span> ${biz}-${onlar}</td><td class="sayi"><span class="${perf > 0 ? 'tm-iyi' : 'tm-kotu'}">${isaret(perf)}</span></td></tr>`;
    }).join('');
    return `<div><h3><a href="#/takim/${lig}/${id}">${esc(ctx.kisa(id))}</a> <small class="soluk">form ${isaret(M.form(id))}</small></h3>
      <div class="tablo-kap"><table class="tm"><tbody>${satirlar || '<tr><td class="bos">—</td></tr>'}</tbody></table></div></div>`;
  };
  return `<div class="kart"><h3>Son 5 maç</h3><div class="iki-sutun">${kolon(ev)}${kolon(dep)}</div>
    <p class="ipucu">Sağdaki sayı: rakip ve saha düşülünce kendi seviyesinin ne kadar üstünde/altında oynadığı</p></div>`;
}

function oyuncuKarti(lig, M, id, ctx) {
  const { liste, macSayisi } = oyuncuListesi(M, id);
  const kadroAdi = Object.fromEntries((ctx.takimlar.takimlar.find(t => t.id === id)?.kadro ?? []).map(o => [String(o.id), o.ad]));
  for (const x of liste) x.ad = kadroAdi[String(x.id)] ?? baslik(x.ad);
  const sezonVp = x => x.vp / x.mac, son3 = x => (x.son.length ? ort(x.son) : null);
  const goster = liste.filter(x => x.son5).sort((a, b) => b.sn / b.mac - a.sn / a.mac).slice(0, 9);
  const yok = liste.filter(x => !x.sonMacta && x.dk >= 15 && x.mac >= 2);
  const yeni = macSayisi >= 6 ? liste.filter(x => x.mac <= 3 && x.son.length === x.mac) : [];
  const satir = x => {
    const s3 = son3(x), fark = s3 === null ? 0 : s3 - sezonVp(x);
    return `<tr><td><a href="#/oyuncu/${lig}/${x.id}" class="oyuncu-link">${esc(x.ad)}</a>${x.sonMacta ? '' : ' <small class="kirmizi-yazi" title="Son maçta oynamadı">●</small>'}</td>
      <td class="sayi">${sayi(x.dk)}</td><td class="sayi">${sayi(x.sayi / x.mac)}</td><td class="sayi">${sayi(x.rib / x.mac)}</td><td class="sayi">${sayi(x.ast / x.mac)}</td>
      <td class="sayi"><b>${sayi(sezonVp(x))}</b></td><td class="sayi">${x.ts === null ? '–' : yuzde(x.ts)}</td><td class="sayi">${x.kul === null ? '–' : `%${Math.round(x.kul)}`}</td>
      <td class="sayi">${isaret(x.pm / x.mac)}</td><td class="sayi">${s3 === null ? '–' : `${sayi(s3)} <small class="${fark > 2 ? 'tm-iyi' : fark < -2 ? 'tm-kotu' : 'soluk'}">${fark > 2 ? '▲' : fark < -2 ? '▼' : '•'}</small>`}</td></tr>`;
  };
  const notlar = [yok.length ? `Son maçta oynamadı: ${yok.map(x => `<b>${esc(x.ad)}</b> <small>(${sayi(x.dk)} dk)</small>`).join(', ')}` : '',
    yeni.length ? `Yeni: ${yeni.map(x => `<b>${esc(x.ad)}</b>`).join(', ')}` : ''].filter(Boolean);
  return `<div class="kart"><h3><a href="#/takim/${lig}/${id}">${esc(ctx.ad(id))}</a></h3><div class="tablo-kap"><table class="tm"><thead><tr><th>Oyuncu</th>
    <th class="sayi">Dk</th><th class="sayi">Sayı</th><th class="sayi">Rib</th><th class="sayi">Ast</th><th class="sayi">VP</th><th class="sayi" title="Gerçek şut yüzdesi">TS</th>
    <th class="sayi" title="Sahadayken hücumları bitirme payı">Kul.</th><th class="sayi">+/-</th><th class="sayi" title="Son 3 maç VP ortalaması">Son 3</th></tr></thead>
    <tbody>${goster.map(satir).join('')}</tbody></table></div>${notlar.map(n => `<p class="kucuk" style="margin:8px 0 0">${n}</p>`).join('')}</div>`;
}

function aralarinda(lig, M, m, ctx) {
  const s = M.oy.filter(g => (g.ev === m.ev && g.dep === m.dep) || (g.ev === m.dep && g.dep === m.ev));
  if (!s.length) return '';
  return `<div class="kart"><h3>Bu sezonki karşılaşmaları</h3><div class="tablo-kap"><table class="tm"><tbody>${s.map(g => `<tr class="tikla" onclick="location.hash='#/mac/${lig}/${g.id}'">
    <td class="sira">${g.hafta}.</td><td>${esc(ctx.kisa(g.ev))} – ${esc(ctx.kisa(g.dep))}</td><td class="sayi"><b>${g.E.p}–${g.D.p}</b></td></tr>`).join('')}</tbody></table></div></div>`;
}
