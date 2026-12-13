// Açık / Koyu tema (kullanıcı 2026-12-14: "Koyu Tema / Açık Tema seçenek olsun; mail üzerinden girenlerin ayarını kaydet").
// Seçilmemişse cihazın ayarı geçerli. Stil dosyalarındaki @media (prefers-color-scheme: dark) kuralları seçime göre hep açık
// ('all') ya da hep kapalı ('not all') yapılır; bu betik <head>'de stillerden hemen sonra yüklendiği için sayfa yanlış renkte görünmez.
// Seçim bu tarayıcıda (localStorage 'tema') ve Google ile girmiş kişinin hesabında (fantezi Firebase projelerinde ayar/{uid} = { tema })
// saklanır: başka cihazda girince oradan gelir.
(function () {
  var KOYU = '(prefers-color-scheme: dark)';
  var kurallar = [];
  function topla(liste) {
    for (var i = 0; i < liste.length; i++) {
      var r = liste[i];
      if (r.media && /prefers-color-scheme:\s*dark/.test(r.media.mediaText)) kurallar.push(r);
      else if (r.cssRules) topla(r.cssRules);
    }
  }
  for (var i = 0; i < document.styleSheets.length; i++) {
    try { topla(document.styleSheets[i].cssRules); } catch (e) { /* başka kaynaktan stil */ }
  }

  function oku() { try { return localStorage.getItem('tema'); } catch (e) { return null; } }
  function koyuMu(t) { return t === 'koyu' || (t !== 'acik' && matchMedia(KOYU).matches); }
  function uygula(t) {
    var metin = t === 'koyu' ? 'all' : t === 'acik' ? 'not all' : KOYU;
    kurallar.forEach(function (r) { try { r.media.mediaText = metin; } catch (e) { /* eski tarayıcı */ } });
    document.documentElement.setAttribute('data-tema', koyuMu(t) ? 'koyu' : 'acik');
    var d = document.querySelectorAll('.tema-dugme');
    for (var i = 0; i < d.length; i++) dugmeYaz(d[i]);
  }
  function dugmeYaz(d) {
    var koyu = koyuMu(oku());
    d.innerHTML = '<span class="ikon">' + (koyu ? '☀️' : '🌙') + '</span><span class="tema-yazi">' + (koyu ? 'Açık tema' : 'Koyu tema') + '</span>';
    d.title = koyu ? 'Açık temaya geç' : 'Koyu temaya geç';
    d.setAttribute('aria-label', d.title);
  }
  function sec(t, kaydet) {
    try { localStorage.setItem('tema', t); } catch (e) { /* gizli sekme */ }
    uygula(t);
    if (kaydet) hesabaYaz(t);
  }
  uygula(oku());
  try { matchMedia(KOYU).addEventListener('change', function () { uygula(oku()); }); } catch (e) { /* eski tarayıcı */ }

  // Düğme: başlığın sonunda (telefonda sağ üstte, bilgisayarda yan menünün altında)
  function dugmeKoy() {
    var ic = document.querySelector('.ust-ic');
    if (!ic || ic.querySelector('.tema-dugme')) return;
    var d = document.createElement('button');
    d.type = 'button';
    d.className = 'tema-dugme';
    dugmeYaz(d);
    d.addEventListener('click', function () { sec(koyuMu(oku()) ? 'acik' : 'koyu', true); });
    ic.appendChild(d);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dugmeKoy); else dugmeKoy();

  // ---------- Hesaba kaydetme (Google ile girmiş olanlar) ----------
  var kok = (document.currentScript && document.currentScript.src || '').replace(/tema\.js.*$/, '') || '/';
  var projeler = null;
  function oturum(apiKey) {
    return new Promise(function (ok) {
      var r;
      try { r = indexedDB.open('firebaseLocalStorageDb'); } catch (e) { return ok(null); }
      r.onupgradeneeded = function () { r.transaction.abort(); };
      r.onerror = function () { ok(null); };
      r.onsuccess = function () {
        var db = r.result;
        try {
          var depo = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage');
          var al = function (ad, sonra) {
            var q = depo.get('firebase:authUser:' + apiKey + ':' + ad);
            q.onsuccess = function () { sonra(q.result && q.result.value); };
            q.onerror = function () { sonra(null); };
          };
          al('[DEFAULT]', function (v) {
            if (v && !v.isAnonymous) { db.close(); return ok(v); }
            al('pota-bsl', function (w) { db.close(); ok(w && !w.isAnonymous ? w : null); });
          });
        } catch (e) { db.close(); ok(null); }
      };
    });
  }
  function jeton(x) {
    var t = x.u.stsTokenManager || {};
    if (x.jeton && x.bitis > Date.now() + 60e3) return Promise.resolve(x.jeton);
    if (!x.jeton && t.accessToken && (t.expirationTime || 0) > Date.now() + 60e3) {
      x.jeton = t.accessToken; x.bitis = t.expirationTime; return Promise.resolve(x.jeton);
    }
    return fetch('https://securetoken.googleapis.com/v1/token?key=' + x.fb.apiKey, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refreshToken }),
    }).then(function (r) { return r.json(); }).then(function (j) {
      x.jeton = j.id_token; x.bitis = Date.now() + (Number(j.expires_in) || 3600) * 1000; return x.jeton;
    });
  }
  function projeleriBul() {
    if (projeler) return Promise.resolve(projeler);
    return Promise.all(['tbl/config.js', 'bsl/config.js'].map(function (d) {
      return import(kok + d).then(function (m) {
        var fb = m.firebaseConfig;
        if (!fb || String(fb.apiKey).indexOf('BURAYA') === 0) return null;
        return oturum(fb.apiKey).then(function (u) { return u ? { fb: fb, u: u, uid: u.uid } : null; });
      }).catch(function () { return null; });
    })).then(function (l) { projeler = l.filter(Boolean); return projeler; });
  }
  function adres(x) {
    return 'https://firestore.googleapis.com/v1/projects/' + x.fb.projectId + '/databases/(default)/documents/ayar/' + x.uid;
  }
  function hesabaYaz(t) {
    projeleriBul().then(function (l) {
      l.forEach(function (x) {
        jeton(x).then(function (j) {
          return fetch(adres(x) + '?updateMask.fieldPaths=tema', {
            method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + j },
            body: JSON.stringify({ fields: { tema: { stringValue: t } } }),
          });
        }).catch(function () { /* kaydedilemezse bu tarayıcıda yine geçerli */ });
      });
    });
  }
  // Açılışta: hesapta kayıtlı seçim varsa o geçerli; yoksa bu tarayıcıdaki seçim hesaba yazılır
  setTimeout(function () {
    projeleriBul().then(function (l) {
      if (!l.length) return;
      return Promise.all(l.map(function (x) {
        return jeton(x).then(function (j) { return fetch(adres(x), { headers: { Authorization: 'Bearer ' + j } }); })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { return d && d.fields && d.fields.tema && d.fields.tema.stringValue; })
          .catch(function () { return null; });
      })).then(function (l2) {
        var uzak = l2.filter(function (t) { return t === 'acik' || t === 'koyu'; })[0];
        var yerel = oku();
        if (uzak && uzak !== yerel) sec(uzak, false);
        else if (!uzak && (yerel === 'acik' || yerel === 'koyu')) hesabaYaz(yerel);
      });
    });
  }, 1500);
})();
