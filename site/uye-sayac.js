// Üye takibi (kullanıcı 2026-12-11: "üyeleri de görmek istiyorum, takımlarına ne kadar bakıyor"). Ana uygulama, TBL Fantezi ve
// BSL Fantezi sayfalarında yüklenir. Bu tarayıcıda Google ile girmiş ve bir fantezi ligine üye olan kişinin kullanımını o ligin
// Firebase projesine yazar: sayac/{uid} = { son, acilis, dk, cihaz, g: { d<YYYYAAGG>: { a: açılış, d: dakika, p: { <sayfa>: sayı },
// m: { ana|bsl|tbl: o alanda geçen dakika } } } }.
// Üye olmayanlar ve giriş yapmamışlar için hiçbir şey yazılmaz (kural üyeliğe bakar); okuma yalnız yöneticiye açık.
// Yönetici görünümü: fantezi uygulamasında #/takip. Adsız ziyaret sayısı ayrıca sayac.js'te (GoatCounter).
// Açılış: sayfanın her açılışı ve 1 dakikadan uzun aradan sonra her dönüş. Dakika: sayfa ekrandayken her dakika.
// Yazmalar biriktirilir: açılışta, dakikada bir ve sayfadan çıkarken tek istek.
(function () {
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return; // yerel denemeler sayılmaz
  var kok = (document.currentScript && document.currentScript.src || '').replace(/uye-sayac\.js.*$/, '') || '/';
  var LIG = /^(bsl|tbl|el|ec|bcl|fec)$/;
  var bekleyen = { a: 0, d: 0, p: {}, m: {} }, bos = true;
  var projeler = null; // [{ fb, uid, u }] üyesi olduğu (ya da henüz denenmemiş) projeler

  // Sayfa adı: ana uygulamada ana_<bölüm>[_<lig>][_<sekme>]; fantezide <lig>_<sayfa>, takım sayfasında takım kimliğiyle
  function sayfa() {
    var yol = location.pathname.replace(/index\.html$/, '');
    var f = /\/(bsl|tbl)\/$/.exec(yol);
    var p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    var ad;
    if (f) {
      if (window.potaAltiRota) try { p = window.potaAltiRota(); } catch (e) { /* uygulama hazır değil */ }
      var s = p[0] || 'acilis';
      if (s === 'puan' && p[1] === 'hafta') s = 'haftalik';
      if (s === 'serbest') s = 'bostakiler';
      ad = f[1] + '_' + s + (s === 'takim' && p[1] ? '_' + p[1] : s === 'kupa' && p[2] != null ? '_mac' : '');
    } else {
      ad = 'ana_' + (p[0] || 'anasayfa') + (p[1] && LIG.test(p[1]) ? '_' + p[1] + (p[0] === 'lig' ? '_' + (p[2] || 'tablo') : '') : '');
    }
    return ad.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 60);
  }

  function gun() {
    return 'd' + new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }).replace(/-/g, '');
  }
  function cihaz() {
    var tel = false, uyg = false;
    try {
      tel = matchMedia('(pointer: coarse)').matches || innerWidth < 900;
      uyg = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    } catch (e) { /* yok */ }
    return (tel ? 'tel' : 'pc') + '_' + (uyg ? 'uygulama' : 'tarayici');
  }

  // Firebase'in bu tarayıcıda sakladığı Google oturumu (fantezi [DEFAULT], ana sayfadaki girişte BSL 'pota-bsl')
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
          var oku = function (ad, sonra) {
            var q = depo.get('firebase:authUser:' + apiKey + ':' + ad);
            q.onsuccess = function () { sonra(q.result && q.result.value); };
            q.onerror = function () { sonra(null); };
          };
          oku('[DEFAULT]', function (v) {
            if (v && !v.isAnonymous) { db.close(); return ok(v); }
            oku('pota-bsl', function (w) { db.close(); ok(w && !w.isAnonymous ? w : null); });
          });
        } catch (e) { db.close(); ok(null); }
      };
    });
  }
  function jeton(x) {
    var t = x.u.stsTokenManager || {};
    if (x.jeton && x.bitis > Date.now() + 60e3) return Promise.resolve(x.jeton);
    if (t.accessToken && (t.expirationTime || 0) > Date.now() + 60e3 && !x.jeton) {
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
        try { if (sessionStorage.getItem('uyeSayacYok:' + fb.projectId)) return null; } catch (e) { /* gizli sekme */ }
        return oturum(fb.apiKey).then(function (u) { return u ? { fb: fb, u: u, uid: u.uid } : null; });
      }).catch(function () { return null; });
    })).then(function (l) { projeler = l.filter(Boolean); return projeler; });
  }

  function yaz(cikis) {
    if (bos) return;
    var b = bekleyen, g = gun();
    bekleyen = { a: 0, d: 0, p: {}, m: {} }; bos = true;
    var art = function (yol, n) { return { fieldPath: yol, increment: { integerValue: String(n) } }; };
    var donusum = [{ fieldPath: 'son', setToServerValue: 'REQUEST_TIME' }];
    if (b.a) donusum.push(art('acilis', b.a), art('g.' + g + '.a', b.a));
    if (b.d) donusum.push(art('dk', b.d), art('g.' + g + '.d', b.d));
    Object.keys(b.p).forEach(function (k) { donusum.push(art('g.' + g + '.p.' + k, b.p[k])); });
    Object.keys(b.m).forEach(function (k) { donusum.push(art('g.' + g + '.m.' + k, b.m[k])); });
    projeleriBul().then(function (l) {
      l.forEach(function (x) {
        jeton(x).then(function (j) {
          var ad = 'projects/' + x.fb.projectId + '/databases/(default)/documents/sayac/' + x.uid;
          return fetch('https://firestore.googleapis.com/v1/projects/' + x.fb.projectId + '/databases/(default)/documents:commit', {
            method: 'POST', keepalive: !!cikis,
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + j },
            body: JSON.stringify({ writes: [{ update: { name: ad, fields: { cihaz: { stringValue: cihaz() } } },
              updateMask: { fieldPaths: ['cihaz'] }, updateTransforms: donusum }] }),
          });
        }).then(function (r) {
          if (r && r.status === 403) { // üye değil: bu oturumda bir daha denenmez
            try { sessionStorage.setItem('uyeSayacYok:' + x.fb.projectId, '1'); } catch (e) { /* yok */ }
            projeler = projeler.filter(function (y) { return y !== x; });
          }
        }).catch(function () { /* sayım düşerse önemli değil */ });
      });
    });
  }

  var son = null;
  function sayfaSay() {
    var s = sayfa();
    if (s === son) return;
    son = s;
    bekleyen.p[s] = (bekleyen.p[s] || 0) + 1; bos = false;
  }
  function acilis() { bekleyen.a++; bos = false; }

  // İlk açılış: fantezide uygulama açılış sayfasını seçsin diye biraz beklenir
  acilis();
  setTimeout(function () { sayfaSay(); yaz(); }, 3000);
  window.addEventListener('hashchange', function () { setTimeout(sayfaSay, 0); });
  setInterval(function () {
    if (document.visibilityState === 'visible') {
      var alan = (son || sayfa()).split('_')[0]; // ana / bsl / tbl
      bekleyen.d++; bekleyen.m[alan] = (bekleyen.m[alan] || 0) + 1; bos = false;
    }
    yaz();
  }, 60000);
  var gizlendi = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { gizlendi = Date.now(); yaz(true); }
    else if (gizlendi && Date.now() - gizlendi > 60000) { gizlendi = 0; son = null; acilis(); sayfaSay(); yaz(); }
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) { son = null; acilis(); sayfaSay(); yaz(); } });
})();
