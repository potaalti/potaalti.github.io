// Analiz grafikleri (tarayıcıda çizilir, veri/grafik.mjs açar): dörtlü harita (dağılım + adlandırılmış köşeler).
// Oyuncu haritalarında uç oyuncular takım logosu + ad + değerle etiketlenir (etiket çakışmasız yere konur, noktaya çizgiyle
// bağlanır), kalanlar gri nokta; takım haritalarında her nokta takım logosu.
import { yaziTipleri, yaz, yuvarlak, degrade, GORSEL_LIGLERI } from '/fantezi/puan-gorsel.js';
import { markaYazilari, logoCiz, sosyalCiz, logoDaire } from '/marka.js';

const G = 1080, Y = 1350, SOLUK = 'rgba(255,255,255,0.6)';
const resim = s => new Promise(ok => { if (!s) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = s; });

// Kutular çakışıyor mu (kesişim alanı)
const kesisim = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export async function dortluHarita(o) {
  const L = { ...GORSEL_LIGLERI[o.lig ?? 'bsl'], ...(o.renk ?? {}) };
  await Promise.all([yaziTipleri(), markaYazilari()]);
  const c = document.createElement('canvas'); const olcek = o.olcek ?? 2;
  c.width = G * olcek; c.height = Y * olcek;
  const g = c.getContext('2d'); g.scale(olcek, olcek);

  // Zemin
  g.fillStyle = degrade(g, 0, 0, G * 0.5, Y, [L.zemin2, L.zemin1, L.zemin1]); g.fillRect(0, 0, G, Y);
  g.save(); g.globalAlpha = 0.05; g.strokeStyle = '#ffffff'; g.lineWidth = 1;
  for (let k = -Y; k < G; k += 26) { g.beginPath(); g.moveTo(k, Y); g.lineTo(k + Y, 0); g.stroke(); }
  g.restore();

  // Başlık: solda logo, ortada başlık, sağda damga
  logoCiz(g, 92, 96, 58);
  yaz(g, o.ust, 176, 44, { font: '700 24px Oswald', renk: L.vurgu });
  yaz(g, o.baslik, 174, 118, { font: '72px Anton', gen: 560, golge: true });
  (o.damga ?? []).forEach((s, i) => yaz(g, s, G - 44, 50 + i * 30, { font: i ? '500 19px Montserrat' : '700 24px Oswald', renk: i ? SOLUK : '#fff', hiza: 'right' }));
  g.fillStyle = L.vurgu; g.fillRect(44, 170, G - 88, 4);
  yaz(g, o.aciklama, 44, 202, { font: '500 19px Montserrat', renk: SOLUK, gen: G - 88 });

  // Çizim alanı
  const A = { x0: 120, x1: G - 40, y0: 240, y1: 1150 };
  const X = v => A.x0 + ((v - o.x.min) / (o.x.max - o.x.min)) * (A.x1 - A.x0);
  const Yp = v => (o.y.ters ? A.y0 + ((v - o.y.min) / (o.y.max - o.y.min)) * (A.y1 - A.y0) : A.y1 - ((v - o.y.min) / (o.y.max - o.y.min)) * (A.y1 - A.y0));
  g.save(); yuvarlak(g, A.x0, A.y0, A.x1 - A.x0, A.y1 - A.y0, 10); g.fillStyle = 'rgba(255,255,255,0.035)'; g.fill(); g.restore();

  // Vurgulu köşe (o.vurguKose: 'sagust' vb., eşik çizgilerinin dışı)
  const xe = o.cizgiler.find(l => l.eksen === 'x' && l.ana)?.deger, ye = o.cizgiler.find(l => l.eksen === 'y' && l.ana)?.deger;
  if (o.vurguKose && xe != null && ye != null) {
    const sag = o.vurguKose.startsWith('sag'), ust = o.vurguKose.endsWith('ust');
    const xx = sag ? [X(xe), A.x1] : [A.x0, X(xe)], yy = ust ? [A.y0, Yp(ye)] : [Yp(ye), A.y1];
    g.save(); g.fillStyle = L.vurgu; g.globalAlpha = 0.1; g.fillRect(xx[0], yy[0], xx[1] - xx[0], yy[1] - yy[0]); g.restore();
  }

  // Izgara ve eksen yazıları
  g.save(); g.font = '500 18px Montserrat'; g.fillStyle = SOLUK; g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1;
  for (let v = Math.ceil(o.x.min / o.x.adim) * o.x.adim; v <= o.x.max + 1e-9; v += o.x.adim) {
    g.beginPath(); g.moveTo(X(v), A.y0); g.lineTo(X(v), A.y1); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(o.x.bicim(v), X(v), A.y1 + 10);
  }
  for (let v = Math.ceil(o.y.min / o.y.adim) * o.y.adim; v <= o.y.max + 1e-9; v += o.y.adim) {
    g.beginPath(); g.moveTo(A.x0, Yp(v)); g.lineTo(A.x1, Yp(v)); g.stroke();
    g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(o.y.bicim(v), A.x0 - 10, Yp(v));
  }
  g.restore();
  yaz(g, `${o.x.ad}  →`, (A.x0 + A.x1) / 2, A.y1 + 52, { font: '600 21px Oswald', renk: '#fff', hiza: 'center' });
  g.save(); g.translate(40, (A.y0 + A.y1) / 2); g.rotate(-Math.PI / 2);
  yaz(g, `${o.y.ad}  →`, 0, 0, { font: '600 21px Oswald', renk: '#fff', hiza: 'center' }); g.restore();

  // Çapraz çizgiler (takım haritası: aynı net değer)
  for (const d of o.caprazlar ?? []) {
    g.save(); g.beginPath(); g.rect(A.x0, A.y0, A.x1 - A.x0, A.y1 - A.y0); g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.setLineDash([3, 7]); g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(X(o.x.min), Yp(o.x.min - d.deger)); g.lineTo(X(o.x.max), Yp(o.x.max - d.deger)); g.stroke(); g.restore();
    // yazı: çizginin alan içindeki parçasının ortasında, çizgi yönünde
    const ic = [];
    for (let xv = o.x.min; xv <= o.x.max; xv += (o.x.max - o.x.min) / 400) { const yv = xv - d.deger; if (yv >= o.y.min && yv <= o.y.max) ic.push(xv); }
    if (ic.length > 40) {
      // noktalardan en uzak yer (yazı logoların altında kalmasın)
      let xv = ic[Math.floor(ic.length / 2)], enUzak = -1;
      for (let f = 0.2; f <= 0.8; f += 0.05) {
        const xa = ic[Math.floor(ic.length * f)], ya = xa - d.deger;
        const m = Math.min(...o.noktalar.map(n => Math.hypot(X(n.x) - X(xa), Yp(n.y) - Yp(ya))));
        if (m > enUzak) { enUzak = m; xv = xa; }
      }
      const yv = xv - d.deger;
      const aci = Math.atan2(Yp(yv + 1) - Yp(yv), X(xv + 1) - X(xv));
      g.save(); g.translate(X(xv), Yp(yv)); g.rotate(aci);
      yaz(g, d.etiket, 0, -9, { font: '600 15px Montserrat', renk: 'rgba(255,255,255,0.5)', hiza: 'center' }); g.restore();
    }
  }

  // Eşik çizgileri
  for (const l of o.cizgiler) {
    g.save(); g.strokeStyle = l.ana ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.28)'; g.setLineDash(l.ana ? [10, 7] : [4, 6]); g.lineWidth = l.ana ? 2 : 1.5;
    g.beginPath();
    if (l.eksen === 'x') { g.moveTo(X(l.deger), A.y0); g.lineTo(X(l.deger), A.y1); } else { g.moveTo(A.x0, Yp(l.deger)); g.lineTo(A.x1, Yp(l.deger)); }
    g.stroke(); g.restore();
    if (l.etiket) {
      if (l.eksen === 'x') yaz(g, l.etiket, X(l.deger), A.y0 - 13, { font: '600 15px Oswald', renk: 'rgba(255,255,255,0.6)', hiza: 'center' });
      else yaz(g, l.etiket, A.x0 + 10, Yp(l.deger) - 13, { font: '600 15px Oswald', renk: 'rgba(255,255,255,0.6)' });
    }
  }

  // Köşe adları (engel olarak da kaydedilir)
  const engel = [];
  for (const b of o.bolgeler) {
    const sag = b.konum.startsWith('sag'), ust = b.konum.endsWith('ust');
    const x = sag ? A.x1 - 16 : A.x0 + 16, y = ust ? A.y0 + 26 : A.y1 - 54, h = sag ? 'right' : 'left';
    const renk = b.vurgu ? L.vurgu : 'rgba(255,255,255,0.75)';
    const w1 = yaz(g, b.ad, x, y, { font: '30px Anton', renk, hiza: h });
    let w2 = 0;
    if (b.alt) w2 = yaz(g, b.alt, x, y + 30, { font: '500 15px Montserrat', renk: SOLUK, hiza: h });
    const w = Math.max(w1, w2) + 10;
    engel.push({ x: sag ? x - w : x - 6, y: y - 20, w, h: 62 });
  }

  // Noktalar
  const logolar = new Map();
  await Promise.all([...new Set(o.noktalar.map(n => n.logo).filter(Boolean))].map(async s => logolar.set(s, await resim(s))));
  const P = o.noktalar.map(n => ({ ...n, px: X(n.x), py: Yp(n.y) }));
  if (o.logoNokta) {
    // Takım haritası: her nokta logo; çakışanlar birbirinden itilir, asıl yer küçük nokta + çizgiyle kalır
    const r = 27, kh = 2 * r + 24;  // logo + altındaki yazı kutusu (genişlik: logo ya da yazı, hangisi genişse)
    g.font = '700 17px Oswald';
    for (const n of P) { n.lx = n.px; n.ly = n.py; n.kw = Math.max(2 * r + 6, g.measureText(n.alt ?? '').width + 10); }
    for (let it = 0; it < 500; it++) {
      for (const a of P) for (const b of P) {
        if (a === b) continue;
        const dx = b.lx - a.lx, dy = (b.ly - a.ly), ox = (a.kw + b.kw) / 2 - Math.abs(dx), oy = kh - Math.abs(dy);
        if (ox > 0 && oy > 0) {  // az çakışan eksende it
          if (ox < oy) { const s = (dx >= 0 ? 1 : -1) * ox * 0.25; a.lx -= s; b.lx += s; } else { const s = (dy >= 0 ? 1 : -1) * oy * 0.25; a.ly -= s; b.ly += s; }
        }
      }
      // köşe yazılarından uzak dur (yazı sabit, logo itilir)
      for (const n of P) for (const e of engel) {
        const bx = n.lx - n.kw / 2, by = n.ly - r - 2, ox = Math.min(bx + n.kw, e.x + e.w) - Math.max(bx, e.x), oy = Math.min(by + kh, e.y + e.h) - Math.max(by, e.y);
        if (ox > 0 && oy > 0) { if (ox < oy) n.lx += (n.lx < e.x + e.w / 2 ? -1 : 1) * ox * 0.5; else n.ly += (n.ly < e.y + e.h / 2 ? -1 : 1) * oy * 0.5; }
      }
      for (const n of P) { n.lx += (n.px - n.lx) * 0.02; n.ly += (n.py - n.ly) * 0.02; n.lx = Math.min(Math.max(n.lx, A.x0 + r + 4), A.x1 - r - 4); n.ly = Math.min(Math.max(n.ly, A.y0 + r + 4), A.y1 - kh + r); }
    }
    for (const n of P) if (Math.hypot(n.lx - n.px, n.ly - n.py) > 6) {
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(n.px, n.py); g.lineTo(n.lx, n.ly); g.stroke();
      g.beginPath(); g.arc(n.px, n.py, 4.5, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.restore();
    }
    for (const n of P) {
      g.save(); g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 10; g.beginPath(); g.arc(n.lx, n.ly, r + 2, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.restore();
      logoDaire(g, logolar.get(n.logo), n.lx, n.ly, r);
      if (n.halka) { g.beginPath(); g.arc(n.lx, n.ly, r + 2, 0, Math.PI * 2); g.strokeStyle = n.halka; g.lineWidth = 3; g.stroke(); }
      if (n.alt) yaz(g, n.alt, n.lx, n.ly + r + 13, { font: '700 17px Oswald', renk: '#fff', hiza: 'center', golge: true });
    }
  } else {
    for (const n of P.filter(n => !n.etiket)) { g.beginPath(); g.arc(n.px, n.py, 5.5, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.3)'; g.fill(); }
    for (const n of P) engel.push({ x: n.px - 6, y: n.py - 6, w: 12, h: 12, nokta: true });
    // Etiketler: her etiket için aday konumlar; önce sırayla yerleştir, sonra birkaç turda her birini ötekilere göre yeniden seç
    const R = 21;
    const icinde = (b, x, y) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
    const kesisir = (p1, p2, p3, p4) => {  // iki doğru parçası kesişiyor mu
      const d = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      return d(p1, p2, p3) * d(p1, p2, p4) < 0 && d(p3, p4, p1) * d(p3, p4, p2) < 0;
    };
    const etiketli = P.filter(n => n.etiket).sort((a, b) => (b.oncelik ?? 0) - (a.oncelik ?? 0));
    const adaylar = etiketli.map(n => {
      g.font = '700 23px Oswald'; const w1 = g.measureText(n.etiket).width;
      g.font = '600 15px Montserrat'; const w2 = g.measureText(n.alt ?? '').width;
      const w = 2 * R + 8 + Math.max(w1, w2), h = 2 * R + 4, liste = [];
      for (const d of [28, 42, 60, 82, 110, 145, 190, 240]) for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2, cx = n.px + Math.cos(a) * d, cy = n.py + Math.sin(a) * d;
        for (const kx of [cx, cx - w]) {  // kutu sağa ya da sola açılır
        const ky = cy - h / 2;
        if (kx < A.x0 + 4 || kx + w > A.x1 - 4 || ky < A.y0 + 4 || ky + h > A.y1 - 4) continue;
        const kutu = { x: kx, y: ky, w, h };
        // çizgi kutunun noktaya en yakın yerine (kutunun içindeyse logoya)
        const ax = Math.min(Math.max(n.px, kx + R), kx + w - 4), ay = Math.min(Math.max(n.py, ky + 6), ky + h - 6);
        if (icinde(kutu, n.px, n.py)) continue;
        let sabit = d * 2.2;  // ötekilerden bağımsız ceza: uzaklık, gri noktalar, köşe yazıları, etiketli noktalar
        for (const e of engel) sabit += kesisim(kutu, e) * (e.nokta ? 1.5 : 30);
        for (const m of etiketli) if (m !== n && icinde({ x: kx - 8, y: ky - 8, w: w + 16, h: h + 16 }, m.px, m.py)) sabit += 900;
        for (const m of etiketli) if (m !== n) for (let t = 0.1; t < 1; t += 0.1) if (Math.hypot(n.px + (ax - n.px) * t - m.px, n.py + (ay - n.py) * t - m.py) < 9) { sabit += 500; break; }
        liste.push({ kutu, ax, ay, sabit });
        }
      }
      return liste;
    });
    const ceza = (i, c, secim) => {
      let t = c.sabit; const n = etiketli[i];
      secim.forEach((o, j) => {
        if (j === i || !o) return;
        t += kesisim(c.kutu, o.kutu) * 60;
        if (kesisir({ x: n.px, y: n.py }, { x: c.ax, y: c.ay }, { x: etiketli[j].px, y: etiketli[j].py }, { x: o.ax, y: o.ay })) t += 1500;
        for (let k = 0.1; k < 0.95; k += 0.1) {
          if (icinde(o.kutu, n.px + (c.ax - n.px) * k, n.py + (c.ay - n.py) * k)) { t += 600; break; }
        }
        for (let k = 0.1; k < 0.95; k += 0.1) {
          if (icinde(c.kutu, etiketli[j].px + (o.ax - etiketli[j].px) * k, etiketli[j].py + (o.ay - etiketli[j].py) * k)) { t += 600; break; }
        }
      });
      return t;
    };
    const secim = etiketli.map(() => null);
    for (let tur = 0; tur < 6; tur++) {
      etiketli.forEach((n, i) => {
        let en = null, enC = Infinity;
        for (const c of adaylar[i]) { const v = ceza(i, c, secim); if (v < enC) { enC = v; en = c; } }
        secim[i] = en;
      });
    }
    const etiketler = etiketli.map((n, i) => secim[i] && { n, ...secim[i] }).filter(Boolean);
    for (const e of etiketler) {  // önce çizgiler
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(e.n.px, e.n.py); g.lineTo(e.ax, e.ay); g.stroke(); g.restore();
    }
    for (const n of P.filter(n => n.etiket)) { g.beginPath(); g.arc(n.px, n.py, 6.5, 0, Math.PI * 2); g.fillStyle = n.renk ?? L.vurgu; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    for (const e of etiketler) {
      const { x, y, h } = e.kutu, cy = y + h / 2;
      g.save(); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 8; g.beginPath(); g.arc(x + R, cy, R, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.restore();
      logoDaire(g, logolar.get(e.n.logo), x + R, cy, R - 1.5);
      g.beginPath(); g.arc(x + R, cy, R, 0, Math.PI * 2); g.strokeStyle = e.n.renk ?? L.vurgu; g.lineWidth = 2.5; g.stroke();
      yaz(g, e.n.etiket, x + 2 * R + 8, cy - 9, { font: '700 23px Oswald', golge: true });
      if (e.n.alt) yaz(g, e.n.alt, x + 2 * R + 8, cy + 13, { font: '600 15px Montserrat', renk: 'rgba(255,255,255,0.78)' });
    }
  }

  // Dipnot ve marka
  (o.dipnot ?? []).forEach((s, i) => yaz(g, s, 44, 1226 + i * 22, { font: '500 15px Montserrat', renk: 'rgba(255,255,255,0.5)', gen: G - 88 }));
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(44, 1292, G - 88, 1);
  sosyalCiz(g, G / 2, 1322, 28);

  return c.toDataURL('image/png');
}
