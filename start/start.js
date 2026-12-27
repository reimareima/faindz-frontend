// faindz · neuer Ablauf (Testseite): Foto → ein Satz → Ergebnis zum Einkaufen
(() => {
const PROXY = 'https://reima-proxy-production.up.railway.app';
const IMG_MODEL = 'gemini-nano-banana-2.1';
const SEE_MODEL = 'gemini-3.6-flash';   // 3.5 Flash is retired (Google sends it to 3.6 anyway)
const AMZ = q => `https://www.amazon.de/s?k=${encodeURIComponent(String(q).replace(/\s*bis \d+\s*€/i, ''))}&tag=faindz-21`;
const SHOPS = { otto: 'OTTO', ikea: 'IKEA', hoeffner: 'Höffner', lampenwelt: 'Lampenwelt', teppichde: 'teppich.de', rugvista: 'Rugvista', casamoro: 'Casa Moro' };
const STYLES = [
  ['Skandi', 'st-skandi', 'skandinavisch: helles Holz, Weiß und warmes Grau, klare Formen, Leinen und Wolle, viel Licht'],
  ['Japandi', 'st-japandi', 'Japandi: ruhig und aufgeräumt, helles Eichenholz, Beige und Sand, niedrige Möbel, Leinen, Papierleuchten, wenige ausgewählte Dinge'],
  ['Dunkel & warm', 'st-dunkel', 'dunkel und warm: tiefe Grün- und Brauntöne, Nussbaum, Samt, Messing, warmes Licht, gemütlich'],
  ['Retro', 'st-retro', 'Retro der 70er/80er: runde Formen, Cord, Chrom und Glas, Terrakotta und Senf'],
  ['Mutige Farben', 'st-farbe', 'mutig farbig: eine kräftige Wandfarbe, farbige Polstermöbel, Muster, Kunst an der Wand'],
];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const euro = n => (Math.round(n * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';

let photo = null;      // { data, mime, url, ar, w, h }
let versions = [];     // [{ url, items }]
let cur = -1;
let busy = false;

let scr = 'sStart';
// start screen: a way back to the room you were working on
function resumeLink() {
  const b = $('lpResume'); if (!b) return;
  const v = versions[cur];
  b.hidden = !photo;
  if (photo) $('lpResumeImg').src = v && v.url || photo.url;
}
function resume() { if (cur >= 0 || busy) { show('sResult'); render(); } else { show('sWish'); wishReady(); } }
function show(id, fromHistory) {
  document.querySelectorAll('.scr').forEach(s => s.classList.toggle('on', s.id === id));
  // the demo on the start screen only runs while it is visible
  document.body.dataset.state = id === 'sStart' ? 'empty' : 'uploaded';
  scr = id; if (id === 'sStart') resumeLink(); try { saveSession(); } catch {}
  window.scrollTo(0, 0);
  // the phone's back gesture goes one step back (result → wish → start) instead of leaving faindz
  if (!fromHistory && (history.state || {}).scr !== id) history.pushState({ scr: id }, '');
}
history.replaceState({ scr: 'sStart' }, '');
window.addEventListener('popstate', e => {
  if (!$('sheetWrap').hidden) { closeSheet(true); return; }
  let id = (e.state || {}).scr || 'sStart';
  if (id === 'sWish' && !photo) id = 'sStart';
  if (id === 'sResult' && cur < 0 && !busy) id = photo ? 'sWish' : 'sStart';
  show(id, true);
});

// ── Foto ─────────────────────────────────────────────────────────
function closestAR(w, h) {
  const R = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
  const r = w / h;
  return R.reduce((b, a) => { const [x, y] = a.split(':').map(Number); return Math.abs(Math.log(x / y / r)) < Math.abs(Math.log(b[1] / r)) ? [a, x / y] : b; }, ['1:1', 1])[0];
}
function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
// Crop to Gemini's nearest format (so before and after line up) and shrink
async function preparePhoto(src) {
  const img = await loadImg(src);
  const ar = closestAR(img.naturalWidth, img.naturalHeight);
  const [x, y] = ar.split(':').map(Number);
  let sw = img.naturalWidth, sh = img.naturalHeight;
  if (sw / sh > x / y) sw = Math.round(sh * x / y); else sh = Math.round(sw * y / x);
  const scale = Math.min(1, 1600 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  c.getContext('2d').drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.88);
  return { url, data: url.split(',')[1], mime: 'image/jpeg', ar, w: c.width, h: c.height };
}
async function takePhoto(src) {
  try { photo = await preparePhoto(src); versions = []; cur = -1; style = null; document.querySelectorAll('.st.sel').forEach(x => x.classList.remove('sel')); }
  catch { alert('Das Foto ließ sich nicht öffnen. Bitte ein JPG oder PNG nehmen, oder das Foto einmal als JPG speichern.'); return; }
  $('wishBg').src = photo.url;
  $('wishThumb').src = photo.url;
  saveSession();
  show('sWish'); wishReady();
  // no keyboard popping up on phones: there the styles come first
  if (matchMedia('(pointer: fine)').matches) setTimeout(() => $('wishText').focus({ preventScroll: true }), 50);
}
// iPhone photos (HEIC): browsers other than Safari can't open them, so they
// are turned into JPEG first (same converter as the old app)
function loadHeic() {
  return window.heic2any ? Promise.resolve() : new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = '/vendor/heic2any.min.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc);
  });
}
$('file').addEventListener('change', async e => {
  let f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 25 * 1024 * 1024) { alert('Das Foto ist zu groß (über 25 MB). Bitte ein kleineres nehmen.'); return; }
  if (/\.(heic|heif)$/i.test(f.name || '') || /image\/hei[cf]/.test(f.type)) {
    try {
      await loadHeic();
      const out = await window.heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 });
      f = Array.isArray(out) ? out[0] : out;
    } catch (err) { /* Safari can open HEIC itself; otherwise the error below */ }
  }
  const r = new FileReader();
  r.onload = () => takePhoto(r.result);
  r.readAsDataURL(f);
});
const pick = () => $('file').click();
['startPhoto', 'wishPlus'].forEach(id => $(id).addEventListener('click', pick));
// computers: a photo can also be dropped anywhere on the start screen
['dragenter', 'dragover'].forEach(t => $('sStart').addEventListener(t, e => { e.preventDefault(); $('sStart').classList.add('drop'); }));
['dragleave', 'drop'].forEach(t => $('sStart').addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || e.target === $('sStart')) $('sStart').classList.remove('drop'); }));
$('sStart').addEventListener('drop', e => {
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f || !/^image\//.test(f.type || 'image/')) return;
  const dt = new DataTransfer(); dt.items.add(f); $('file').files = dt.files;
  $('file').dispatchEvent(new Event('change'));
});
$('useExample').addEventListener('click', () => takePhoto('/start/img/beispiel.jpg'));
$('wishCancel').addEventListener('click', () => show('sStart'));
// Start over only after a second tap: the result would be gone
$('newRoom').addEventListener('click', () => {
  const b = $('newRoom');
  if (!b.classList.contains('sure')) {
    b.classList.add('sure'); b.textContent = 'Dein Ergebnis geht dabei verloren. Nochmal tippen zum Neustart';
    setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Anderen Raum gestalten'; }, 4000);
    return;
  }
  b.classList.remove('sure'); b.textContent = 'Anderen Raum gestalten';
  versions = []; cur = -1; photo = null; saveSession(); $('wishText').value = ''; show('sStart');
});
$('saveImg').addEventListener('click', async () => {
  const v = versions[cur]; if (!v) return;
  const mime = v.url.slice(5, v.url.indexOf(';')) || 'image/png';
  const name = 'faindz-raum.' + (mime.includes('jpeg') ? 'jpg' : mime.split('/')[1] || 'png');
  try {
    const blob = await (await fetch(v.url)).blob();
    const file = new File([blob], name, { type: mime });
    // phones: the share sheet has "Bild sichern" (Fotos); computers: a normal download
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file] });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = v.url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
});

// ── Wunsch ───────────────────────────────────────────────────────
$('styles').innerHTML = STYLES.map(([n, img], i) =>
  `<button class="st" type="button" data-i="${i}"><img src="/start/img/${img}.jpg?v=2" loading="lazy" alt=""><span>${esc(n)}</span></button>`).join('');
// A style is only chosen with a tap; the arrow starts. The text field can add to it.
let style = null, startStyle = null;
$('styles').addEventListener('click', e => {
  const b = e.target.closest('.st'); if (!b) return;
  const i = +b.dataset.i;
  style = style === i ? null : i;
  document.querySelectorAll('.st').forEach(x => x.classList.toggle('sel', +x.dataset.i === style));
  $('wishText').placeholder = style === null ? 'z. B. nur ein neues Sofa, beige, bis 800 €' : `Optional: noch etwas dazu, z. B. Sofa in Grün`;
  $('wishSend').classList.add('on');
  wishReady();
});
// phones: one step at a time (style or own words); computers show both
document.querySelectorAll('.wh-tabs button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.wh-tabs button').forEach(x => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
  $('sWish').dataset.tab = b.dataset.tab;
  if (b.dataset.tab === 'text') setTimeout(() => $('wishText').focus(), 50);
}));
$('sWish').dataset.tab = 'style';
$('wishChips').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const t = $('wishText').value.trim();
  $('wishText').value = t ? `${t}, ${b.textContent.toLowerCase()}` : b.textContent;
  wishReady();
});
function wishReady() { $('wishSend').classList.toggle('off', style === null && !$('wishText').value.trim()); }
$('wishText').addEventListener('input', wishReady);
$('wishSend').addEventListener('click', () => {
  const t = $('wishText').value.trim();
  if (style !== null) {
    const [n, , d] = STYLES[style];
    startStyle = style;
    start(`Den ganzen Raum im Stil ${n} gestalten (${d}).${t ? ' Außerdem: ' + t : ''}`);
    return;
  }
  if (!t) { $('wishText').focus(); $('wishText').placeholder = 'Wähl oben einen Stil oder schreib hier, was neu soll'; return; }
  startStyle = null;
  start(t);
});
$('wishText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('wishSend').click(); } });

// ── Während der Wartezeit: Lieblingsstücke aus dem Partnershop (kostet nichts) ──
const COLL = { 0: 'skandinavisch', 1: 'japandi', 2: 'dunkel-und-gemuetlich', 3: '80er-revival', 4: 'orientalisch' };
const COLL_NAME = { skandinavisch: 'Skandi', japandi: 'Japandi', 'dunkel-und-gemuetlich': 'Dunkel & warm', '80er-revival': 'Retro', orientalisch: 'Orientalisch', natuerlich: 'Natürlich', minimalistisch: 'Minimalistisch' };
let picksData = null;
const loadPicks = () => picksData || (picksData = fetch('/start/picks.json').then(r => r.json()).catch(() => ({})));
function pickSource(wish, styleIdx) {
  const w = String(wish || '').toLowerCase();
  let coll = styleIdx != null ? COLL[styleIdx] : null;
  if (!coll) {
    const hit = [[/japandi/, 'japandi'], [/skandi|nordisch/, 'skandinavisch'], [/dunkel|gemütlich|warm/, 'dunkel-und-gemuetlich'], [/retro|80er|70er/, '80er-revival'], [/orient|marokk|boho/, 'orientalisch'], [/natur|holz|rattan|jute/, 'natuerlich'], [/minimal|schlicht|clean/, 'minimalistisch']].find(([re]) => re.test(w));
    coll = hit ? hit[1] : null;
  }
  const kind = styleIdx != null ? null : /sofa|couch|sessel|stuhl|stühle|bank|hocker|pouf/.test(w) ? 'sitzen' : /tisch|sideboard|regal|kommode|lowboard/.test(w) ? 'tische' : /lampe|leuchte|licht/.test(w) ? 'licht' : /teppich/.test(w) ? 'teppiche' : /deko|vase|kissen|decke|spiegel|bild/.test(w) ? 'deko' : null;
  // within "sitzen": a wish for a sofa should not show dining chairs, and the other way round
  const sub = kind !== 'sitzen' ? null : /stuhl|stühle|freischwinger/.test(w) ? /stuhl|freischwinger/i : /hocker|pouf|bank/.test(w) ? /hocker|pouf|sitzw|bank/i : /sofa|couch|sessel/i;
  return { coll, kind, sub };
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
async function showPicks(wish, styleIdx) {
  const box = $('picks');
  box.hidden = true;
  const all = await loadPicks();
  const { coll, kind, sub } = pickSource(wish, styleIdx);
  let pool = coll ? (all[coll] || []) : Object.values(all).flat();
  if (kind) { const fit = p => p.kind === kind && (!sub || sub.test(p.title)); const k = pool.filter(fit); if (k.length >= 4) pool = k; else if (!coll) pool = Object.values(all).flat().filter(fit); }
  // a mix of kinds (seat, table, light, rug, decor in turn), 14 pieces to scroll
  const byKind = {};
  shuffle(pool.slice()).forEach(p => (byKind[p.kind] = byKind[p.kind] || []).push(p));
  const kinds = shuffle(Object.keys(byKind));
  let list = [];
  while (list.length < 14 && kinds.some(k => byKind[k].length)) kinds.forEach(k => { if (byKind[k].length && list.length < 14) list.push(byKind[k].shift()); });
  if (list.length < 12) {
    const have = new Set(list.map(p => p.link));
    list = list.concat(shuffle(Object.values(all).flat().filter(p => !have.has(p.link) && (!kind || (p.kind === kind && (!sub || sub.test(p.title)))))).slice(0, 14 - list.length));
  }
  if (!list.length || !$('stage').classList.contains('wait')) return;
  const title = coll ? `${COLL_NAME[coll]}-Lieblingsstücke` : kind === 'sitzen' ? (sub && sub.test('sofa') ? 'Sofas & Sessel, die wir mögen' : 'Sitzplätze, die wir mögen') : 'Unsere Lieblingsstücke heute';
  const draw = items => {
    box.innerHTML = `<div class="pkh"><small>${$('stage').classList.contains('wait') ? 'Während wir gestalten' : 'Bis dahin'}</small><b>${esc(title)}</b></div>
      <div class="sdr">${items.map(p => `<a href="${esc(withRef(p.link, 'warten'))}" target="_blank" rel="sponsored noopener" data-shop="${esc(p.shop)}" data-title="${esc(p.title)}"><span class="ph"><img src="${esc(p.image)}" alt="" loading="lazy">${p.oldPrice ? `<i>−${Math.round((1 - p.price / p.oldPrice) * 100)} %</i>` : ''}</span><span class="t">${esc(p.title)}</span><span class="p">${typeof p.price === 'number' ? euro(p.price) : esc(p.price)}</span><span class="s">${esc(SHOPS[p.shop] || p.shop)} · Anzeige</span></a>`).join('')}</div>`;
    box.hidden = false;
  };
  draw(list);
  // today's prices, and drop what is gone from the feed (feed lookup, no AI)
  try {
    const r = await fetch(PROXY + '/shop/prices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: list.map(p => ({ shop: p.shop, link: p.link })) }) });
    const d = r.ok ? await r.json() : null;
    if (d && d.ready && $('stage').classList.contains('wait')) {
      const live = list.map((p, i) => d.results[i] ? { ...p, price: d.results[i].price, oldPrice: d.results[i].oldPrice > d.results[i].price ? d.results[i].oldPrice : 0 } : null).filter(Boolean);
      if (live.length) draw(live); else box.hidden = true;
    }
  } catch {}
}
$('picks').addEventListener('click', e => {
  const a = e.target.closest('a[data-shop]');
  if (a) try { fetch(PROXY + '/click', { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ shop: a.dataset.shop, where: 'warten', q: '', title: a.dataset.title }) }); } catch {}
});

// ── Gemini über den Proxy ────────────────────────────────────────
async function gemini(model, parts, cfg) {
  const r = await fetch(PROXY + '/gemini', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, body: { contents: [{ parts }], generationConfig: cfg } }),
  });
  if (r.status === 429) throw new Error('limit');
  if (r.status === 503 || r.status === 502 || r.status === 504) throw new Error('busy');
  if (!r.ok) throw new Error('gemini ' + r.status);
  return r.json();
}
const PRESERVE = `PRESERVE EXACTLY (identical to the input photo):
- Camera angle, lens, framing and crop. No zooming out, no extra ceiling, floor or wall at the edges. Objects cut off at the edges stay cut off at the same place.
- Room architecture: walls, ceiling, mouldings, windows, doors, radiators, floor (unless the wish changes them).
- Built-in furniture with its exact colour and finish.
- Direction and colour of the natural light, with matching shadows.
- Everything the wish does not ask to change.`;
async function paint(baseData, baseMime, wish, first) {
  const prompt = `${first ? 'Edit this photograph of a real room.' : 'Edit this picture of a room (image 1). Image 2 is the original photo, only a reference.'} Return one photorealistic image from the identical camera position.

${PRESERVE}

THE PERSON'S WISH (German): "${wish}"
How to read it: if it names one or a few pieces (e.g. "neues Sofa", "andere Lampe", "Wand grün"), change only those and keep everything else pixel-identical. If it names a style or the whole room, restyle the loose furniture, textiles, lighting and decor in that style while the architecture stays. Ignore prices and budgets for the picture. Keep the position and size of large furniture unless the wish says otherwise.

New pieces look like real products you could order: correct proportions, visible construction details (legs, seams, handles), true-to-life materials, shadows that match the room. A believable photo, not a 3D render. No text, no people.`;
  const parts = [{ text: prompt }, { inline_data: { mime_type: baseMime, data: baseData } }];
  if (!first) parts.push({ inline_data: { mime_type: photo.mime, data: photo.data } });
  const j = await gemini(IMG_MODEL, parts, { responseModalities: ['Image'], imageConfig: { aspectRatio: photo.ar } });
  const p = (j?.candidates?.[0]?.content?.parts || []).find(x => x.inline_data || x.inlineData);
  const d = p && (p.inline_data || p.inlineData);
  if (!d?.data) throw new Error('noimage');
  return `data:${d.mime_type || d.mimeType || 'image/png'};base64,${d.data}`;
}
async function see(afterUrl, wish) {
  const prompt = `Image 1 is a redesigned room, image 2 the original photo. The person's wish was: "${wish}".
Image 2 only tells you what changed. Describe every piece exactly as it looks in image 1, never as it looked in image 2: if image 2 had a corner sofa and image 1 shows a straight sofa, it is a straight sofa ("Sofa 3-Sitzer", not "Ecksofa"). Same for shape, colour, material and size. Only list pieces you can see in image 1.
List every piece in image 1 a shopper could buy, at most 10: the pieces the wish asked for first, then other new or changed pieces, then the rest. Include furniture, rugs, lamps, curtains, and the small things too: cushions, throws/blankets, plants (as artificial plant or plant pot), vases, bowls, candles, mirrors, wall art, baskets, books are not needed. Never walls, floors, windows, doors, radiators or built-ins. Each piece once.
For each piece return:
- "name": short German name, e.g. "Sofa", "Teppich", "Stehleuchte"
- "query": German shop search phrase with type, colour, material and shape, e.g. "Sofa 3-Sitzer Bouclé beige". If the wish states a budget for this piece, end with "bis N €".
- "box": [ymin, xmin, ymax, xmax] of the piece in image 1, normalized 0-1000
- "asked": true if the wish asked for this piece (or the whole room), else false
Return JSON {"items":[...]}.`;
  const j = await gemini(SEE_MODEL, [
    { text: prompt },
    { inline_data: { mime_type: afterUrl.slice(5, afterUrl.indexOf(';')), data: afterUrl.split(',')[1] } },
    { inline_data: { mime_type: photo.mime, data: photo.data } },
  ], { responseMimeType: 'application/json', temperature: 0, thinkingConfig: { thinkingLevel: 'minimal' } });
  const txt = (j?.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
  const out = JSON.parse(txt);
  // one entry per kind of piece: two "Kissen" become one row
  const seen = new Set();
  return (out.items || []).filter(i => i && i.query && Array.isArray(i.box) && i.box.length === 4)
    .filter(i => { const k = String(i.name).toLowerCase().trim(); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 10);
}
async function crop(url, box) {
  const img = await loadImg(url);
  const W = img.naturalWidth, H = img.naturalHeight;
  let [y0, x0, y1, x1] = box.map(v => Math.max(0, Math.min(1000, v)) / 1000);
  const py = (y1 - y0) * 0.08, px = (x1 - x0) * 0.08;
  y0 = Math.max(0, y0 - py); x0 = Math.max(0, x0 - px); y1 = Math.min(1, y1 + py); x1 = Math.min(1, x1 + px);
  const sw = Math.max(8, (x1 - x0) * W), sh = Math.max(8, (y1 - y0) * H);
  const s = Math.min(1, 640 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s); c.height = Math.round(sh * s);
  c.getContext('2d').drawImage(img, x0 * W, y0 * H, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
async function shop(url, item) {
  try {
    const r = await fetch(PROXY + '/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: item.query, image: await crop(url, item.box) }),
    });
    const d = r.ok ? await r.json() : {};
    item.results = (d.results || []).filter(p => p.link && p.image);
    item.note = d.note || '';
  } catch { item.results = []; }
  item.done = true;
}

// ── Ablauf ───────────────────────────────────────────────────────
let pendingWish = null;
async function start(wish) {
  if (busy) return;
  busy = true;
  try { window.va && window.va('event', { name: 'generate', data: { kind: startStyle != null ? 'style' : cur >= 0 ? 'edit' : 'text' } }); } catch {}
  show('sResult');
  setStage(cur >= 0 ? versions[cur].url : photo.url, null, true, cur >= 0 ? 'Wird geändert …' : 'Dein Raum wird gestaltet …');
  $('side').innerHTML = '';
  showPicks(wish, startStyle);
  $('err').hidden = true;
  const base = cur >= 0 ? versions[cur].url : null;
  let url;
  try {
    url = await paint(base ? base.split(',')[1] : photo.data, base ? base.slice(5, base.indexOf(';')) : photo.mime, wish, !base);
  } catch (e) {
    busy = false; pendingWish = null;
    const msg = e.message === 'limit' ? 'Gerade sind zu viele Anfragen auf einmal. Bitte in einer Minute nochmal.'
      : e.message === 'busy' ? 'Der Bilddienst ist gerade überlastet. Bitte gleich nochmal versuchen.'
      : e.message === 'noimage' ? 'Daraus konnte kein Bild entstehen. Versuch es mit einem anderen Wunsch oder Foto.'
      : !navigator.onLine ? 'Keine Internetverbindung. Bitte prüfen und nochmal versuchen.'
      : 'Das hat leider nicht geklappt. Bitte nochmal versuchen.';
    try { window.va && window.va('event', { name: 'gen_fail', data: { why: e.message } }); } catch {}
    fail(msg, () => start(wish));
    if (cur >= 0) render();
    return;
  }
  const v = { url, items: [], wish };
  versions.push(v); cur = versions.length - 1;
  busy = false;
  render();
  // a change was sent while this picture was painted: do it now, skip the shopping for this in-between picture
  if (pendingWish) { const next = pendingWish; pendingWish = null; startStyle = null; start(next); return; }
  v.detecting = true; drawSide();
  const pk = $('picks').querySelector('.pkh small'); if (pk) pk.textContent = 'Bis dahin';
  try { v.items = await see(url, wish); } catch { v.items = []; }
  v.detecting = false;
  saveSession();
  if (!v.items.length) {
    if (versions[cur] === v && !busy) $('side').innerHTML = '<div class="sst"><div><b>Keine Möbel erkannt</b><small>Zu diesem Bild konnten wir gerade keine passenden Produkte finden. Probier eine Änderung oder ein anderes Foto.</small></div></div>';
    return;
  }
  const first4 = v.items.slice(0, 4).map(it => lazyShop(v, it));
  if (versions[cur] === v && !busy) drawSide();
  await Promise.all(first4);
  v.items = v.items.filter(it => !it.done || it.results.length);
  // the other pieces wait under "Auch im Bild"; they are searched only when someone taps them (costs)
  if (versions[cur] === v && !busy) drawSide();
}
function fail(msg, retry) {
  $('picks').hidden = true;
  const e = $('err');
  e.innerHTML = `${esc(msg)}<br><button type="button">Nochmal versuchen</button>`;
  e.hidden = false;
  e.querySelector('button').onclick = retry;
  $('stage').classList.remove('wait');
  $('sResult').classList.remove('busy');
}

// ── Ergebnis zeichnen ────────────────────────────────────────────
function setStage(after, before, wait, text) {
  const st = $('stage');
  st.style.aspectRatio = `${photo.w} / ${photo.h}`;
  $('imgAfter').src = after;
  if (before) { $('imgBefore').src = before; $('cmpImg').src = before; }
  st.classList.remove('before'); $('cmp').setAttribute('aria-pressed', 'false'); $('cmp').querySelector('span').textContent = 'Vorher';
  st.classList.toggle('wait', !!wait);
  $('sResult').classList.toggle('busy', !!wait);
  if (text) $('busyText').textContent = text;
}
function render() {
  saveSession();
  const v = versions[cur];
  setStage(v.url, photo.url, false);
  drawSide();
  $('vars').hidden = versions.length < 2;
  $('varList').innerHTML = versions.map((x, i) => `<img src="${x.url}" data-i="${i}" class="${i === cur ? 'cur' : ''}" alt="Variante ${i + 1}">`).join('');
}
$('varList').addEventListener('click', e => {
  const i = e.target.dataset?.i; if (i == null || busy) return;
  cur = +i; render();
});
async function lazyShop(v, it) {
  if (it.done) return;
  if (!it.busy) it.busy = shop(v.url, it).then(() => {
    if (!it.results.length) v.items = v.items.filter(x => x !== it);
    if (versions[cur] === v) drawSide();
    saveSession();
  });
  return it.busy;
}
function minPrice(it) { return it.results && it.results.length ? Math.min(...it.results.map(p => p.price)) : 0; }
// Desktop: the pieces and their best matches next to the picture
// One row per piece: products to swipe; while searching a soft placeholder row;
// pieces nobody asked for yet sit at the end as small links ("Auch im Bild").
// Awin and TradeDoubler reports show where a sale came from (Awin: clickref, TradeDoubler/IKEA: epi); the ad source is added by /src.js
function withRef(l, r) {
  if (!l) return l;
  if (/tradedoubler\.com\/click/.test(l)) return /epi\(/.test(l) ? l : l.replace('url(', 'epi(' + r + ')url(');
  return !/[?&]clickref=/.test(l) ? l + (l.includes('?') ? '&' : '?') + 'clickref=' + r : l;
}
// The list is redrawn while more products come in. A redraw in the middle of a tap
// swallows the tap (the link under the finger is replaced), so wait until the finger is off.
let sideTouchAt = 0, sideRedrawLater = 0;
function drawSide() {
  const side = $('side'); if (!side || busy) return; // while a new picture is painted, the old one's pieces stay out
  const since = Date.now() - sideTouchAt;
  if (since < 900) { clearTimeout(sideRedrawLater); sideRedrawLater = setTimeout(drawSide, 900 - since); return; }
  const v = versions[cur]; if (!v) return;
  const card = p => `<a href="${esc(withRef(p.link, 'app'))}" target="_blank" rel="sponsored noopener" data-shop="${esc(p.shop)}" data-title="${esc(p.title)}"><span class="ph"><img src="${esc(p.image)}" alt="" loading="lazy">${p.oldPrice > p.price ? `<i>−${Math.round((1 - p.price / p.oldPrice) * 100)} %</i>` : ''}</span><span class="t">${esc(p.title)}</span><span class="p">${euro(p.price)}</span><span class="s">${esc(SHOPS[p.shop] || p.shop)}</span></a>`;
  const ghost = '<span class="gh"><span class="ph"></span><span class="l1"></span><span class="l2"></span></span>';
  let h = '', later = [];
  if (v.detecting) {
    side.innerHTML = `<div class="sst"><span class="pulse">F</span><div><b>Wir suchen die Möbel aus deinem Bild</b><small>Sofa, Tisch, Lampe … gleich siehst du, wo es sie gibt.</small></div></div>
      <div class="sd"><div class="sdh"><span class="gt"></span></div><div class="sdr">${ghost + ghost + ghost}</div></div>`;
    return;
  }
  v.items.forEach((it, i) => {
    if (it.done && !it.results.length) return;
    if (!it.done && !it.busy) { later.push(i); return; }
    const fresh = it.done && !it.shown; if (it.done) it.shown = true;
    h += `<div class="sd${fresh ? ' in' : ''}"><div class="sdh"><b>${esc(it.name)}<small class="adl">Anzeige</small></b>${it.done ? `<button type="button" data-i="${i}">Alle ${it.results.length} →</button>` : '<span class="sdw">wird gesucht</span>'}</div>
      <div class="sdr">${it.done ? it.results.slice(0, 16).map(card).join('') : ghost + ghost + ghost}</div></div>`;
  });
  const searching = v.items.filter(it => it.busy && !it.done).length;
  if (searching) h = `<div class="sst small"><span class="pulse">F</span><div><b>Wir suchen passende Produkte in unseren Partnershops …</b></div></div>` + h;
  if (later.length) h += `<div class="sdm"><span>Auch im Bild</span><div>${later.map(i => `<button type="button" data-load="${i}">${esc(v.items[i].name)}</button>`).join('')}</div></div>`;
  if (v.items.some(it => it.done && it.results.length)) h += '<p class="ad">Anzeige · Wir bekommen eine kleine Provision, für dich ändert sich der Preis nicht.</p>';
  side.innerHTML = h;
  // the waiting picks stay until the first real matches are there
  if (v.items.some(it => it.done && it.results.length) && !$('picks').hidden) {
    $('picks').classList.add('out');
    setTimeout(() => { $('picks').hidden = true; $('picks').classList.remove('out'); }, 350);
  }
}
// Tapped a product: the way to the shop runs over the partner network and can take a
// few seconds, in the Facebook/Instagram browser with nothing to see meanwhile. Show that
// it is opening, and swallow repeat taps so the shop does not open several times.
// (The links keep their clickref/epi; src.js adds the ad source on the same click.)
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[rel~="sponsored"]');
  if (!a) return;
  // remembered by product, not by element: the list may be redrawn in between
  const key = a.dataset.shop + '|' + (a.dataset.title || a.getAttribute('href')), now = Date.now();
  if (now - (openingAt.get(key) || 0) < 3000) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  openingAt.set(key, now); a.classList.add('is-opening');
  setTimeout(() => a.classList.remove('is-opening'), 5000);
}, true);
const openingAt = new Map();
window.addEventListener('pageshow', () => { openingAt.clear(); document.querySelectorAll('.is-opening').forEach(x => x.classList.remove('is-opening')); });
$('side') && ['pointerdown', 'touchstart'].forEach(t => $('side').addEventListener(t, () => { sideTouchAt = Date.now(); }, { passive: true }));
$('side') && $('side').addEventListener('click', e => {
  const l = e.target.closest('button[data-load]');
  if (l) { const v = versions[cur], it = v.items[l.dataset.load]; if (it) { lazyShop(v, it); drawSide(); } return; }
  const b = e.target.closest('button[data-i]');
  if (b) { const it = versions[cur].items[b.dataset.i]; if (it) openSheet([it]); return; }
  const a = e.target.closest('a[data-shop]');
  if (a) try { fetch(PROXY + '/click', { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ shop: a.dataset.shop, where: 'test', q: versions[cur]?.wish || '', title: a.dataset.title }) }); } catch {}
});

// ── Produkt-Fenster ──────────────────────────────────────────────
let sheetItems = [], sort = 'match';
function openSheet(items) {
  sheetItems = items; sort = 'match';
  drawSheet();
  $('sheetWrap').hidden = false;
  document.body.style.overflow = 'hidden';
  history.pushState({ scr: 'sResult', sheet: 1 }, '');
}
function closeSheet(fromHistory) {
  if ($('sheetWrap').hidden) return;
  $('sheetWrap').hidden = true; document.body.style.overflow = '';
  if (fromHistory !== true && (history.state || {}).sheet) history.back();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
$('sheetBg').addEventListener('click', () => closeSheet());
$('sheetX').addEventListener('click', () => closeSheet());
// Swipe the sheet down to close it (only when it is scrolled to the top)
{
  const sh = $('sheet');
  let y0 = null, dy = 0;
  sh.addEventListener('touchstart', e => { y0 = sh.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  sh.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (dy > 0) { sh.style.transition = 'none'; sh.style.transform = `translate(-50%, ${dy}px)`; if (e.cancelable) e.preventDefault(); }
    else { y0 = null; sh.style.transform = ''; }
  }, { passive: false });
  sh.addEventListener('touchend', () => {
    if (y0 === null) return;
    sh.style.transition = 'transform .2s ease-out';
    if (dy > 90) { sh.style.transform = 'translate(-50%, 100%)'; setTimeout(() => { closeSheet(); sh.style.transform = ''; sh.style.transition = ''; }, 200); }
    else sh.style.transform = '';
    y0 = null;
  });
}
function cards(list) {
  const l = list.slice();
  if (sort === 'price') l.sort((a, b) => a.price - b.price);
  if (sort === 'u500') return cards2(l.filter(p => p.price <= 500));
  return cards2(l);
}
function cards2(l) {
  if (!l.length) return '<p class="empty">Dazu gerade nichts in dieser Preisklasse.</p>';
  return `<div class="grid">${l.map(p => `<a class="card" href="${esc(withRef(p.link, 'app'))}" target="_blank" rel="sponsored noopener" data-shop="${esc(p.shop)}" data-title="${esc(p.title)}">
    <div class="ph"><img src="${esc(p.image)}" alt="" loading="lazy">${p.score >= 7 ? `<span class="m">${Math.min(99, Math.round(p.score * 10))} % ähnlich</span>` : ''}</div>
    <div class="tx"><span class="t">${esc(p.title)}</span><span class="p">${euro(p.price)}${p.oldPrice ? `<s>${euro(p.oldPrice)}</s>` : ''}</span><span class="s">${esc(SHOPS[p.shop] || p.shop)}</span></div></a>`).join('')}</div>`;
}
function drawSheet() {
  const one = sheetItems.length === 1;
  const it0 = sheetItems[0];
  const shopsN = new Set(sheetItems.flatMap(it => it.results.map(p => p.shop))).size;
  const total = sheetItems.reduce((n, it) => n + it.results.length, 0);
  const head = `<div class="sh"><img src="${esc(it0.results[0].image)}" alt=""><div><h3>${one ? esc(it0.name) + ' wie im Bild' : 'Alles aus dem Bild'}</h3><small>${total} Treffer · ${shopsN} ${shopsN === 1 ? 'Shop' : 'Shops'}</small></div></div>`;
  const sorts = `<div class="sorts">${[['match', 'Ähnlichste'], ['price', 'Günstigste'], ['u500', 'bis 500 €']].map(([k, t]) => `<button type="button" data-s="${k}" class="${k === sort ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const body = one ? cards(it0.results) : sheetItems.map(it => `<div class="sec">${esc(it.name)}</div>${cards(it.results)}`).join('');
  $('sheetBody').innerHTML = head + sorts + (one && it0.note ? `<p class="empty">${esc(it0.note)}</p>` : '') + body + (one && it0.query ? `<p class="amzl">Nicht das Richtige dabei? <a href="${esc(AMZ(it0.query))}" target="_blank" rel="sponsored noopener">Bei Amazon weitersuchen ↗</a></p>` : '') + '<p class="ad">Anzeige · Wir bekommen eine kleine Provision, für dich ändert sich der Preis nicht.</p>';
}
$('sheetBody').addEventListener('click', e => {
  const s = e.target.closest('[data-s]');
  if (s) { sort = s.dataset.s; drawSheet(); return; }
  const a = e.target.closest('a.card');
  if (a) {
    try {
      fetch(PROXY + '/click', { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ shop: a.dataset.shop, where: 'test', q: versions[cur]?.wish || '', title: a.dataset.title }) });
    } catch {}
  }
});

// ── Vorher/Nachher: ein Tipp auf das kleine Bild wechselt ──
$('cmp').addEventListener('click', () => {
  const on = $('stage').classList.toggle('before');
  $('cmp').setAttribute('aria-pressed', on);
  $('cmp').querySelector('span').textContent = on ? 'Nachher' : 'Vorher';
  $('cmpImg').src = on ? versions[cur].url : photo.url;
});

// ── Weiter ändern ────────────────────────────────────────────────
$('ask').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('askText').value.trim();
  if (!t || cur < 0 && !busy) return;
  $('askText').value = ''; $('askText').blur();
  startStyle = null;
  // still painting: the change waits and runs right after (nothing gets lost or mixed up)
  if (busy) {
    pendingWish = t;
    $('busyText').textContent = 'Gleich danach: „' + t + '“';
    return;
  }
  start(t);
});
// ── Keep the session over a reload ───────────────────────────────
// Same tab only (the id lives in sessionStorage): a reload brings the room,
// all versions and the found pieces back; a new visit still starts clean.
const SID = (() => { try { let s = sessionStorage.getItem('fz_sid'); if (!s) { s = Math.random().toString(36).slice(2); sessionStorage.setItem('fz_sid', s); } return s; } catch { return 'x'; } })();
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('faindz-test', 1); r.onupgradeneeded = () => r.result.createObjectStore('sess'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbDo = (mode, fn) => idb().then(db => new Promise((res, rej) => { const t = db.transaction('sess', mode); const q = fn(t.objectStore('sess')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
let saveT = null;
function saveSession() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const data = photo ? {
      at: Date.now(), cur, photo, scr,
      versions: versions.map(v => ({ url: v.url, wish: v.wish, items: (v.items || []).map(it => ({ name: it.name, query: it.query, box: it.box, asked: it.asked, done: !!it.done, results: it.results || [], note: it.note || '' })) })),
    } : null;
    idbDo('readwrite', s => data ? s.put(data, SID) : s.delete(SID)).catch(() => {});
  }, 400);
}
async function restoreSession() {
  let d = null;
  try { d = await idbDo('readonly', s => s.get(SID)); } catch {}
  if (!d || !d.photo || Date.now() - d.at > 24 * 3600e3) return;
  photo = d.photo;
  $('wishBg').src = photo.url; $('wishThumb').src = photo.url;
  versions = (d.versions || []).map(v => ({ ...v, items: v.items.filter(it => !it.done || it.results.length) }));
  cur = Math.min(d.cur, versions.length - 1);
  if (d.scr === 'sStart') { resumeLink(); return; } // they had gone back to the start page
  resume();
}
restoreSession();
if ($('lpResume')) $('lpResume').addEventListener('click', resume);
// the logo inside the app leads to the start page; the room stays and can be picked up again there
document.querySelectorAll('.st-head .logo, .top .logo').forEach(a => a.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); if (!$('sheetWrap').hidden) closeSheet(true); show('sStart'); }));

// ── Start page extras ────────────────────────────────────────────
// header turns solid once the hero is scrolled past
if ($('lpHead') && 'IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => $('lpHead').classList.toggle('solid', !e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' })
    .observe(document.querySelector('.lp-hero'));
}
if ($('lpTry')) $('lpTry').addEventListener('click', pick);
// search band: a photo goes to the search page and is searched there
if ($('lpCam')) {
  $('lpCam').addEventListener('click', () => $('lpCamFile').click());
  $('lpCamFile').addEventListener('change', async e => {
    let f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (/\.(heic|heif)$/i.test(f.name || '') || /image\/hei[cf]/.test(f.type)) {
      try { await loadHeic(); const out = await window.heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 }); f = Array.isArray(out) ? out[0] : out; } catch {}
    }
    try {
      const img = await loadImg(URL.createObjectURL(f));
      const s = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      sessionStorage.setItem('fz_search_photo', c.toDataURL('image/jpeg', 0.85));
      location.href = '/suche/';
    } catch { alert('Das Foto ließ sich nicht öffnen. Bitte ein JPG oder PNG nehmen.'); }
  });
}
// real pieces from the Japandi look next to the picture
(async () => {
  const box = $('lpPicks'); if (!box) return;
  const d = await loadPicks();
  const seen = new Set();
  const items = (d.japandi || []).filter(p => p.image && !seen.has(p.kind) && seen.add(p.kind)).slice(0, 4);
  box.innerHTML = items.map(p => `<a class="lp-p" href="${esc(withRef(p.link, 'start'))}" target="_blank" rel="sponsored noopener" data-shop="${esc(p.shop)}" data-title="${esc(p.title)}"><span class="lp-p-img"><img src="${esc(p.image)}" alt="" loading="lazy"></span><span class="lp-p-row"><b>${esc(p.title)}</b><i>${esc(typeof p.price === 'number' ? euro(p.price) : p.price)}</i></span><span class="lp-p-shop">${esc(SHOPS[p.shop] || p.shop)}</span></a>`).join('');
})();

})();
