/* Faindz Suche: text, link or photo → look-alike pieces from the partner feeds */
(function () {
  'use strict';
  var PROXY = 'https://reima-proxy-production.up.railway.app';
  var SHOP = { otto: 'OTTO', ikea: 'IKEA', hoeffner: 'Höffner', lampenwelt: 'Lampenwelt', casamoro: 'Casa Moro', teppichde: 'teppich.de', rugvista: 'Rugvista' };
  var $ = function (id) { return document.getElementById(id); };
  var form = $('fsForm'), input = $('fsInput'), file = $('fsFile'), drop = $('fsDrop');
  var thumb = $('fsThumb'), thumbImg = $('fsThumbImg'), go = $('fsGo');
  var results = $('fsResults'), status = $('fsStatus'), head = $('fsHead'), title = $('fsTitle');
  var grid = $('fsGrid'), note = $('fsNote'), sortBox = $('fsSort');
  var photo = null;          // base64 JPEG (no prefix)
  var last = [];             // results of the last search
  var busy = false;
  var visual = false;       // photo or link: show how close each piece looks

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function euro(n) { return n ? (Math.round(n * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €' : ''; }
  function pimg(u, w) {
    // Straight from the shop's image server: Vercel's image service is over the free quota (402)
    return u;
  }
  // Count shop clicks (Vercel Analytics: event "shop_click"), so we see what people open
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[rel~="sponsored"]');
    if (!a || e.target.closest('.fs-like')) return;
    // The way to the shop runs over the partner network and can take a few seconds,
    // in the Facebook/Instagram browser with nothing to see meanwhile. Show that it is
    // opening, and swallow repeat taps so the shop does not open several times.
    var now = Date.now();
    if (a._opening && now - a._opening < 3000) { e.preventDefault(); return; }
    a._opening = now; a.classList.add('is-opening');
    setTimeout(function () { a.classList.remove('is-opening'); a._opening = 0; }, 5000);
  }, true);
  // back from the shop: no "opening" left over
  window.addEventListener('pageshow', function () {
    [].forEach.call(document.querySelectorAll('.is-opening'), function (x) { x.classList.remove('is-opening'); x._opening = 0; });
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[rel~="sponsored"]');
    if (!a || e.target.closest('.fs-like') || e.defaultPrevented) return;
    var shop = (a.querySelector('.fs-shop') || a.lastElementChild || {}).textContent || '';
    var where = grid.contains(a) ? 'suche' : 'demo';
    var t = (a.querySelector('.t') || a.querySelector('img') || {});
    try {
      fetch(PROXY + '/click', { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ shop: shop.split(' · ')[0] || 'unbekannt', where: where, q: where === 'suche' ? input.value : '', title: t.textContent || t.alt || '' }) });
    } catch (err) {}
  }, true);
  function withRef(l) {
    if (/tradedoubler\.com\/click/.test(l)) return /epi\(/.test(l) ? l : l.replace('url(', 'epi(suche)url(');
    return l + (l.indexOf('?') >= 0 ? '&' : '?') + 'clickref=suche';
  }

  // ── Photo in: picker, drag & drop, paste ──────────────────────────
  $('fsCam').addEventListener('click', function () { file.click(); });
  file.addEventListener('change', function () { if (file.files[0]) takePhoto(file.files[0]); file.value = ''; });
  ['dragenter', 'dragover'].forEach(function (e) { drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (e) { drop.addEventListener(e, function () { drop.classList.remove('is-over'); }); });
  drop.addEventListener('drop', function (ev) {
    ev.preventDefault();
    var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f && /^image\//.test(f.type)) takePhoto(f);
  });
  document.addEventListener('paste', function (ev) {
    var items = (ev.clipboardData && ev.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && /^image\//.test(items[i].type)) { ev.preventDefault(); takePhoto(items[i].getAsFile()); return; }
    }
  });
  $('fsThumbX').addEventListener('click', function () { photo = null; thumb.hidden = true; input.focus(); });

  function loadScript(src) {
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  function takePhoto(f) {
    var isHeic = /heic|heif/i.test(f.type) || /\.hei[cf]$/i.test(f.name || '');
    var ready = isHeic
      ? loadScript('/vendor/heic2any.min.js').then(function () { return window.heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 }); })
      : Promise.resolve(f);
    ready.then(function (blob) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        var max = 1024, s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        var data = c.toDataURL('image/jpeg', 0.85);
        photo = data.split(',')[1];
        thumbImg.src = data; thumb.hidden = false;
        URL.revokeObjectURL(url);
        input.placeholder = 'Optional: was genau? z. B. nur die Lampe, unter 200 €';
        run();
      };
      img.onerror = function () { showMsg('Das Foto konnten wir nicht öffnen. Versuch es mit einem JPG oder PNG.'); };
      img.src = url;
    }).catch(function () { showMsg('Das Foto konnten wir nicht öffnen. Versuch es mit einem JPG oder PNG.'); });
  }

  // ── Search ────────────────────────────────────────────────────────
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    // Empty field while an example is shown: the arrow opens that example as a real search
    if (!input.value.trim() && !photo && current && demos.length) input.value = current.q;
    run();
  });

  var STEPS = ['Wir schauen uns an, was du suchst …', 'Wir durchsuchen über 180.000 Stücke unserer Partnershops …', 'Wir vergleichen die Fotos …', 'Gleich geschafft …'];
  function showMsg(html) { results.hidden = false; status.innerHTML = '<p class="fs-msg">' + html + '</p>'; }

  var likeOf = null;        // "Mehr wie das hier": the result we search from
  function run(like) {
    if (busy) return;
    likeOf = like || null;
    var raw = like ? '' : input.value.trim();
    var m = raw.match(/https?:\/\/\S+/i);
    var url = m ? m[0] : '';
    var text = like ? like.title : (m ? raw.replace(m[0], '') : raw).trim();
    if (!text && !url && !photo && !like) { input.focus(); return; }
    busy = true; go.disabled = true; visual = !!(photo || url || like);
    filt = { max: 0, shops: {}, sale: false };
    if (filtBox) { filtBox.innerHTML = ''; filtBox.hidden = true; }
    stopDemo(true);
    results.hidden = false; head.hidden = true; grid.innerHTML = ''; note.hidden = true; moreTok = null; moreReq = null; moreBtn.hidden = true;
    var step = 0;
    status.innerHTML = '<div class="fs-loading"><span class="fs-spin"></span><span id="fsStep">' + STEPS[0] + '</span></div>';
    var timer = setInterval(function () { step = Math.min(step + 1, STEPS.length - 1); var el = $('fsStep'); if (el) el.textContent = STEPS[step]; }, 3500);
    if (window.matchMedia('(max-width: 720px)').matches) results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      var q = new URL(location.href);
      if (text && !url && !photo && !like) q.searchParams.set('q', text); else q.searchParams.delete('q');
      history.replaceState(null, '', q.pathname + q.search);
    } catch (e) {}
    var body = { text: text, url: url };
    if (photo && !like) body.image = photo;
    if (like) body.like = { image: like.image, link: like.link };
    fetch(PROXY + '/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
      .then(function (x) { show(x, !!url); })
      .catch(function () { showMsg('Die Suche hat gerade nicht geklappt. Bitte versuch es gleich noch einmal.'); })
      .then(function () { clearInterval(timer); busy = false; go.disabled = false; });
    try { window.va('event', { name: 'search', data: { kind: like ? 'like' : photo ? 'photo' : url ? 'link' : 'text' } }); } catch (e) {}
  }

  function show(x, usedLink) {
    var d = x.d || {};
    if (!x.ok) {
      if (x.status === 429) return showMsg('Gerade suchen sehr viele. Versuch es in einer Minute noch einmal.');
      if (d.error === 'link') return showMsg('Diesen Link konnten wir nicht lesen, manche Shops lassen das nicht zu. <strong>Mach einfach einen Screenshot vom Produkt</strong> und lade ihn hier hoch, das klappt fast immer.');
      return showMsg('Die Suche hat gerade nicht geklappt. Bitte versuch es gleich noch einmal.');
    }
    if (d.notHome) return showMsg('Das sieht nicht nach etwas für dein Zuhause aus. Versuch es mit einem Möbelstück, einer Leuchte, einem Teppich oder Deko.');
    var src = likeOf ? '<div class="fs-source"><img src="' + esc(pimg(likeOf.image, 256)) + '" alt=""><span>Mehr wie: <strong>' + esc(likeOf.title) + '</strong></span></div>' : '';
    if (false && d.source && (d.source.title || d.source.image)) {
      src = '<div class="fs-source">' + (d.source.image ? '<img src="' + esc(pimg(d.source.image, 256)) + '" alt="" onerror="this.remove()">' : '') +
        '<span>Gesucht nach: <strong>' + esc(d.source.title || 'Produkt') + '</strong>' + (d.source.host ? ' · ' + esc(d.source.host) : '') + '</span></div>';
    }
    var sum = d.limited ? '<p class="fs-msg">Dieser Shop erlaubt kein automatisches Auslesen, daher haben wir nur nach den Wörtern im Link gesucht. <strong>Mit einem Screenshot vom Produkt</strong> werden die Treffer genauer.</p>' : '';
    last = d.results || [];
    if (!last.length) {
      status.innerHTML = src + sum + '<p class="fs-msg">Dazu haben unsere Partnershops gerade nichts Passendes. Versuch es mit einer anderen Beschreibung' + (usedLink ? ' oder einem Screenshot' : ' oder einem Foto') + '.</p>';
      return;
    }
    status.innerHTML = src + sum + (d.weak ? '<p class="fs-msg">Nichts ganz Ähnliches gefunden. Diese Stücke kommen am nächsten:</p>' : '') + (d.note ? '<p class="fs-hint">' + esc(d.note) + '</p>' : '');
    name = likeOf ? 'Ähnliche Stücke' : (d.query && d.query.title) || 'deine Suche';
    moreTok = d.more || null;
    countHits();
    head.hidden = false; note.hidden = false;
    setSort('best');
  }

  var name = '', moreTok = null, sortKind = 'best', moreBtn = $('fsMore');
  function countHits(shown) {
    var n = shown == null ? last.length : shown;
    title.innerHTML = esc(name) + ' <small>' + (n < last.length ? n + ' von ' + last.length : last.length) + ' Treffer</small>';
    moreBtn.hidden = !moreTok;
    drawFilters();
  }
  // ── Filters from the results themselves (price, shop, sale) ──
  var filt = { max: 0, shops: {}, sale: false }, filtBox = $('fsFilters');
  function drawFilters() {
    if (!filtBox) return;
    var prices = last.map(function (p) { return p.price; }).filter(Boolean).sort(function (a, b) { return a - b; });
    var caps = [50, 100, 150, 250, 400, 600, 800, 1000, 1500, 2500].filter(function (c) {
      var below = prices.filter(function (x) { return x <= c; }).length;
      return below >= 3 && below < prices.length;
    });
    if (caps.length > 4) caps = [caps[0], caps[Math.round(caps.length / 3)], caps[Math.round(caps.length * 2 / 3)], caps[caps.length - 1]];
    var shops = {}; last.forEach(function (p) { shops[p.shop] = (shops[p.shop] || 0) + 1; });
    var shopKeys = Object.keys(shops);
    var sale = last.filter(function (p) { return p.oldPrice; }).length;
    var h = '';
    if (caps.length) h += '<span class="fs-fl">Preis</span>' + caps.map(function (c) { return '<button type="button" data-max="' + c + '" aria-pressed="' + (filt.max === c) + '">bis ' + euro(c) + '</button>'; }).join('');
    if (shopKeys.length > 1) h += '<span class="fs-fl">Shop</span>' + shopKeys.map(function (k) { return '<button type="button" data-shop="' + esc(k) + '" aria-pressed="' + !!filt.shops[k] + '">' + esc(SHOP[k] || k) + ' <small>' + shops[k] + '</small></button>'; }).join('');
    if (sale >= 2 && sale < last.length) h += '<button type="button" data-sale="1" aria-pressed="' + filt.sale + '">Im Angebot <small>' + sale + '</small></button>';
    filtBox.innerHTML = h;
    filtBox.hidden = !h;
  }
  if (filtBox) filtBox.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.max) { var c = +b.dataset.max; filt.max = filt.max === c ? 0 : c; }
    if (b.dataset.shop) { var k = b.dataset.shop; if (filt.shops[k]) delete filt.shops[k]; else filt.shops[k] = 1; }
    if (b.dataset.sale) filt.sale = !filt.sale;
    setSort(sortKind);
  });
  function applyFilters(list) {
    var anyShop = Object.keys(filt.shops).length;
    return list.filter(function (p) {
      return (!filt.max || p.price <= filt.max) && (!anyShop || filt.shops[p.shop]) && (!filt.sale || p.oldPrice);
    });
  }
  // The next page is asked for as soon as the button comes into view, so a
  // click usually shows it at once.
  var moreReq = null, moreFor = null, moreWait = false;
  function fetchMore() {
    if (!moreTok) return null;
    if (moreReq && moreFor === moreTok) return moreReq;
    moreFor = moreTok;
    moreReq = fetch(PROXY + '/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ more: moreTok }) })
      .then(function (r) { return r.ok ? r.json() : { results: [], more: null }; })
      .catch(function () { return { results: [], more: null }; });
    return moreReq;
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { if (es[0].isIntersecting && !moreBtn.hidden) fetchMore(); }, { rootMargin: '600px' }).observe(moreBtn);
  }
  moreBtn.addEventListener('click', function () {
    var req = fetchMore();
    if (!req || moreWait) return;
    moreWait = true; moreBtn.disabled = true;
    var t = setTimeout(function () { moreBtn.innerHTML = '<span class="fs-spin"></span> Wir suchen weitere …'; }, 300);
    req.then(function (d) {
      clearTimeout(t);
      var have = {}; last.forEach(function (p) { have[p.link] = 1; });
      (d.results || []).forEach(function (p) { if (!have[p.link]) { have[p.link] = 1; last.push(p); } });
      moreTok = d.more || null; moreReq = null;
      countHits(); setSort(sortKind);
      moreWait = false; moreBtn.disabled = false; moreBtn.textContent = 'Mehr anzeigen';
    });
  });
  function render(list, best) {
    if (!list.length && last.length) { grid.innerHTML = '<p class="fs-msg">Mit diesen Filtern bleibt nichts übrig.</p>'; return; }
    var split = best ? list.findIndex(function (p) { return p.over; }) : -1;
    grid.innerHTML = list.map(function (p, i) {
      var div = i === split ? '<div class="fs-split">' + (i ? 'Knapp über deinem Budget' : 'Etwas über deinem Budget') + '</div>' : '';
      return div + card(p, i);
    }).join('');
  }
  function card(p, i) {
    return [p].map(function (p) {
      var badge = !visual ? '' : p.score >= 9 ? '<span class="fs-badge top">Fast gleich</span>' : p.score >= 8 ? '<span class="fs-badge">Sehr ähnlich</span>' : '';
      return '<a class="ps-item" href="' + esc(withRef(p.link)) + '" target="_blank" rel="sponsored noopener noreferrer">' +
        '<span class="img">' + badge + (p.oldPrice > p.price && p.price ? '<span class="fs-sale">−' + Math.round((1 - p.price / p.oldPrice) * 100) + ' %</span>' : '') + '<img src="' + esc(pimg(p.image)) + '" alt="' + esc(p.title) + '" loading="' + (i < 4 ? 'eager' : 'lazy') + '" decoding="async"' +
        (p.image2 ? ' data-alt="' + esc(pimg(p.image2)) + '" onerror="if(this.dataset.alt){this.src=this.dataset.alt;this.dataset.alt=\'\'}"' : '') + '></span>' +
        '<span class="t">' + esc(p.title) + '</span>' +
        '<span class="m">' + (p.price ? '<b>' + euro(p.price) + '*</b>' : '') + (p.oldPrice ? '<s>' + euro(p.oldPrice) + '</s>' : '') + '</span>' +
        (p.size === 'fit' ? '<span class="fs-fit">Maße passen</span>' : '') +
        '<span class="fs-shop">' + esc(SHOP[p.shop] || p.shop) + ' · Anzeige</span></a>';
    })[0];
  }
  grid.addEventListener('click', function (e) {
    var b = e.target.closest('.fs-like'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var p = last.filter(function (x) { return x.link === b.dataset.link; })[0];
    if (!p) return;
    run({ title: p.title, image: p.image, link: p.link });
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, true);
  function setSort(kind) {
    sortKind = kind;
    sortBox.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.sort === kind)); });
    var list = applyFilters(last);
    countHits(list.length);
    if (kind === 'price') list.sort(function (a, b) { return (a.price || 9e9) - (b.price || 9e9); });
    render(list, kind !== 'price');
  }
  sortBox.addEventListener('click', function (e) { var b = e.target.closest('button[data-sort]'); if (b) setSort(b.dataset.sort); });

  // ── Live example: a query types itself, its real results appear below ──
  var demoBox = $('fsDemo'), demoGrid = $('fsDemoGrid'), demoAll = $('fsDemoAll');
  demoAll.addEventListener('click', function (e) {
    e.preventDefault();
    if (!shown) return;
    input.value = shown.q;
    run();
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  var demos = [], di = 0, demoTimer = null, demoOn = true, current = null, shown = null;
  function wait(ms) { return new Promise(function (r) { demoTimer = setTimeout(r, ms); }); }
  function typeText(t) {
    input.classList.add('is-typing');
    var i = 0;
    return new Promise(function (res) {
      (function step() {
        if (!demoOn) return res();
        input.placeholder = t.slice(0, ++i);
        if (i < t.length) demoTimer = setTimeout(step, 80 + Math.random() * 60); else res();
      })();
    });
  }
  function showCards(d) {
    var old = demoGrid.querySelectorAll('.fs-dcard');
    old.forEach(function (c) { c.classList.add('out'); });
    return wait(old.length ? 550 : 0).then(function () {
      demoGrid.scrollLeft = 0;
      if (!demoOn) return;
      demoGrid.innerHTML = d.items.slice(0, 8).map(function (p) {
        return '<a class="fs-dcard" href="' + esc(withRef(p.link)) + '" target="_blank" rel="sponsored noopener noreferrer" tabindex="-1">' +
          '<span class="im"><img src="' + esc(pimg(p.image, 640)) + '" alt="" decoding="async"></span>' +
          '<b>' + euro(p.price) + (p.oldPrice ? '<s>' + euro(p.oldPrice) + '</s>' : '') + '</b>' +
          '<span>' + esc(SHOP[p.shop] || p.shop) + ' · Anzeige</span></a>';
      }).join('');
      shown = d; demoAll.hidden = false;
      var cards = demoGrid.querySelectorAll('.fs-dcard');
      cards.forEach(function (c, i) { setTimeout(function () { c.classList.add('in'); }, 220 * i); });
    });
  }
  function loop() {
    if (!demoOn || !demos.length) return;
    current = demos[di % demos.length]; di++;
    typeText(current.q)
      .then(function () { return wait(600); })
      .then(function () { return showCards(current); })
      .then(function () { return wait(7000); })
      .then(function () { if (demoOn) loop(); });
  }
  function stopDemo(hide) {
    demoOn = false; clearTimeout(demoTimer);
    input.classList.remove('is-typing');
    input.placeholder = photo ? input.placeholder : 'Beschreibung oder Link einfügen';
    if (hide) demoBox.hidden = true;
  }
  input.addEventListener('focus', function () { if (demoOn) stopDemo(false); });
  // Someone swipes through the examples: hold still, no new cards and no jump back to the start
  ['touchstart', 'pointerdown', 'wheel'].forEach(function (ev) {
    demoGrid.addEventListener(ev, function () { if (demoOn) { stopDemo(false); if (current) input.placeholder = current.q; } }, { passive: true });
  });
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // after a server restart the examples take a moment: keep asking quietly
  var tries = 0;
  function loadDemos() {
    fetch(PROXY + '/search/demo', { cache: tries ? 'no-store' : 'default' }).then(function (r) { return r.json(); }).then(function (d) {
      var list = (d && d.list) || [];
      if (!list.length) return retry();
      demos = list;
      if (!demoOn) return;            // a search already started: the examples stay away
      demoBox.hidden = false;
      if (reduce) { input.placeholder = demos[0].q; showCards(demos[0]); return; }
      if (demoOn) loop();
    }).catch(retry);
  }
  function retry() { demoBox.hidden = true; if (++tries < 12 && demoOn) setTimeout(loadDemos, 10000); }
  loadDemos();

  // a photo picked on the start page (preview): pick it up and search right away
  try {
    var handed = sessionStorage.getItem('fz_search_photo');
    if (handed) {
      sessionStorage.removeItem('fz_search_photo');
      photo = handed.split(',')[1];
      thumbImg.src = handed; thumb.hidden = false;
      input.placeholder = 'Optional: was genau? z. B. nur die Lampe, unter 200 €';
      run();
    }
  } catch (e) {}

  // ?q=... opens with a search (shareable, and for links from the magazine)
  try {
    var q0 = new URLSearchParams(location.search).get('q');
    if (q0) { input.value = q0.slice(0, 200); run(); }
  } catch (e) {}
})();
