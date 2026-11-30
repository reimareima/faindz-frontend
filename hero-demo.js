/* Faindz start page: the hero shows what the app does, without words.
   An empty room, a wish types itself, the designed room wipes in, the
   real partner pieces from that look appear. Then the next room. */
(function () {
  'use strict';
  var DATA = window.FZ_DEMO || [];
  var bg = document.getElementById('heroBg');
  var tray = document.getElementById('hdTray');
  if (!bg || !tray || !DATA.length) return;
  var chip = tray.querySelector('.hd-chip'), chipText = tray.querySelector('.hd-chip-t');
  var row = tray.querySelector('.hd-products');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var light = (navigator.deviceMemory && navigator.deviceMemory <= 4) || false;
  var de = (document.documentElement.lang || 'de').indexOf('en') !== 0;
  var timers = [], idx = 0, running = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function clear() { timers.forEach(clearTimeout); timers = []; }
  function lang() { try { return (typeof currentLang !== 'undefined' && currentLang) || (de ? 'de' : 'en'); } catch (e) { return de ? 'de' : 'en'; } }
  function T(k) {
    var en = lang() === 'en';
    return ({ before: en ? 'Before' : 'Vorher', after: en ? 'After · designed with Faindz' : 'Nachher · mit Faindz gestaltet', ad: en ? 'Ad' : 'Anzeige' })[k];
  }

  // Slides: before + after stacked, after revealed by a wipe
  // Sharp on big and high-density screens: the 2752 px versions, else 1600 px
  // Phones: a portrait crop (light and sharp). Big screens: 2752 px. Else 1600 px.
  var phone = (window.innerWidth || 0) <= 720;
  var big = !phone && (window.innerWidth || 0) * (window.devicePixelRatio || 1) > 2000;
  function hd(u) { return phone ? u.replace(/\.jpg$/, '-m.jpg') : big ? u.replace(/\.jpg$/, '-2048.jpg') : u; }
  var slides = DATA.map(function (d, i) {
    var s = document.createElement('div');
    s.className = 'hd-slide';
    s.innerHTML = '<img class="hd-before" alt="" decoding="async" ' + (i ? 'data-src' : 'src') + '="' + esc(hd(d.before)) + '">' +
      '<span class="hd-mask"><img class="hd-after" alt="" decoding="async" ' + (i ? 'data-src' : 'src') + '="' + esc(hd(d.after)) + '"></span><span class="hd-line"></span>';
    bg.insertBefore(s, bg.querySelector('.hero-bg-overlay'));
    return s;
  });
  function load(i) {
    slides[i].querySelectorAll('img[data-src]').forEach(function (im) { im.src = im.dataset.src; im.removeAttribute('data-src'); });
  }

  function setChip(text, cls) {
    chip.style.width = '';
    chip.className = 'hd-chip ' + (cls || '');
    chipText.textContent = text;
  }
  function typeWish(text, done) {
    chip.className = 'hd-chip is-wish';
    // reserve the final width once, so typing never moves anything
    chipText.textContent = '\u201E' + text + '\u201C';
    chip.style.width = Math.ceil(chip.getBoundingClientRect().width) + 'px';
    var i = 0;
    (function step() {
      chipText.textContent = '„' + text.slice(0, ++i) + (i < text.length ? '' : '“');
      if (light) { chipText.textContent = '\u201E' + text + '\u201C'; return later(done, 1400); }
      if (i < text.length) later(step, 65 + Math.random() * 40); else later(done, 700);
    })();
  }
  function showProducts(d) {
    row.innerHTML = d.products.slice(0, 3).map(function (p) {
      return '<a class="hd-p" href="' + esc(p.href) + '" target="_blank" rel="sponsored noopener noreferrer" tabindex="-1">' +
        '<img src="' + esc(p.img) + '" alt="" decoding="async"><span><b>' + esc(p.name) + '</b><em>' + esc(p.price) + '<i> · ' + esc(p.shop) + '</i></em></span></a>';
    }).join('') + '<span class="hd-ad">' + T('ad') + '</span>';
    row.querySelectorAll('.hd-p').forEach(function (a, i) { later(function () { a.classList.add('in'); }, 160 * i); });
    row.classList.add('show');
  }

  function play(i) {
    clear();
    var d = DATA[i], s = slides[i];
    load(i); load((i + 1) % slides.length);
    slides.forEach(function (x) { if (x !== s && x.classList.contains('active')) { x.classList.remove('active'); later(function () { x.classList.remove('reveal'); }, 1300); } });
    s.classList.remove('reveal');
    s.classList.add('active');
    row.classList.remove('show');
    setChip(T('before'), 'is-label');
    if (reduce) { s.classList.add('reveal'); setChip(T('after'), 'is-label'); showProducts(d); return; }
    later(function () {
      typeWish(d.wish, function () {
        var im = s.querySelector('.hd-after');
        var go = function () { s.classList.add('anim', 'reveal'); later(function () { s.classList.remove('anim'); }, 1900); };
        if (im.decode) im.decode().then(go, go); else go();
        later(function () { setChip(T('after'), 'is-label is-after'); }, 700);
        later(function () { showProducts(d); }, 1500);
        later(function () { row.classList.remove('show'); }, 9200);
        later(function () { if (running) { idx = (i + 1) % DATA.length; play(idx); } }, 9800);
      });
    }, 1700);
  }

  function start() { if (running) return; running = true; play(idx); }
  function stop() { running = false; clear(); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (document.body.dataset.state === 'empty' || !document.body.dataset.state) start(); });
  new MutationObserver(function () {
    var st = document.body.dataset.state;
    if (st === 'uploaded' || st === 'results') stop(); else if (!running) start();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-state'] });
  if (reduce) { running = false; play(0); } else start();
})();
