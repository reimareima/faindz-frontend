// Part 2: the "Raum gestalten" case. Find the pieces in AI room photos, cut each one out,
// and search the shops with crop + phrase, like the start page does. Four models.
import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const BASE = process.env.SANDBOX;
const H = { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' };
const MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const PRICE = { 'gemini-3.8-flash': [1.50, 7.50], 'gemini-3.6-flash': [1.50, 7.50], 'gemini-3.5-flash-lite': [0.30, 2.50], 'gemini-3.1-flash-lite': [0.25, 1.50] };
const cost = (m, u) => ((u.in || 0) * PRICE[m][0] + ((u.out || 0) + (u.think || 0)) * PRICE[m][1]) / 1e6;
const sleep = t => new Promise(r => setTimeout(r, t));
const OUT = 'qa/cmp/out2'; mkdirSync(OUT, { recursive: true });
async function post(path, body, model, tries = 4) {
  for (let t = 0; t < tries; t++) {
    try {
      const r = await fetch(BASE + path, { method: 'POST', headers: { ...H, 'x-qa-model': model }, body: JSON.stringify(body) });
      if (r.status === 429) { console.log('limit, warte'); await sleep(62000); continue; }
      const j = await r.json(); if (r.ok) return j; console.log('HTTP', r.status, JSON.stringify(j).slice(0, 140)); await sleep(3000);
    } catch (e) { console.log('ERR', e.message); await sleep(4000); }
  }
  return { error: 'failed' };
}
const thumbs = {};
async function thumb(u) {
  if (!u || thumbs[u] !== undefined) return;
  try { const r = await fetch(u, { headers: { Accept: 'image/*' } }); thumbs[u] = r.ok ? 'data:image/jpeg;base64,' + (await sharp(Buffer.from(await r.arrayBuffer())).resize(150, 150, { fit: 'contain', background: '#fff' }).flatten({ background: '#fff' }).jpeg({ quality: 70 }).toBuffer()).toString('base64') : ''; } catch { thumbs[u] = ''; }
}
const think = m => ({ thinkingLevel: /3\.8/.test(m) ? 'low' : 'minimal' });
for (let i = 0; i < 40; i++) { const r = await post('/search', { text: 'Sofa' }, MODELS[2], 1); if (r.results && r.results.length) break; console.log('warte'); await sleep(15000); }
const SEE = readFileSync('qa/cmp/see-prompt.txt', 'utf8').replace('${wish}', 'Wohnzimmer gemütlich einrichten');
const see = [], shop = [], wish = [];
for (const f of ['raum1.jpg', 'raum2.jpg', 'raum3.jpg']) {
  const buf = readFileSync('qa/cmp/' + f), img = buf.toString('base64'), meta = await sharp(buf).metadata();
  const row = { f, m: {} };
  for (const m of MODELS) {
    const t0 = Date.now();
    const j = await post('/gemini', { model: m, body: { contents: [{ parts: [{ text: SEE }, { inline_data: { mime_type: 'image/jpeg', data: img } }, { inline_data: { mime_type: 'image/jpeg', data: img } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0, thinkingConfig: think(m) } } }, m);
    await sleep(3000);
    const txt = (j?.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
    let items = []; try { items = JSON.parse(txt).items || []; } catch {}
    const u = j.usageMetadata || {};
    row.m[m] = { items, ms: Date.now() - t0, cost: cost(m, { in: u.promptTokenCount, out: u.candidatesTokenCount, think: u.thoughtsTokenCount }) };
    console.log(`QA see ${f} ${m} ${items.length} Stücke ${((Date.now() - t0) / 1000).toFixed(1)} s ${(row.m[m].cost * 100).toFixed(2)} ct`);
  }
  see.push(row);
  // the live page today uses gemini-3.5-flash, which Google routes to 3.6 Flash: crop with its boxes
  for (const it of (row.m['gemini-3.6-flash'].items || []).filter(i => Array.isArray(i.box) && i.box.length === 4).slice(0, 7)) {
    let [y0, x0, y1, x1] = it.box.map(v => Math.max(0, Math.min(1000, v)) / 1000);
    const W = meta.width, Hh = meta.height, py = (y1 - y0) * .08, px = (x1 - x0) * .08;
    y0 = Math.max(0, y0 - py); x0 = Math.max(0, x0 - px); y1 = Math.min(1, y1 + py); x1 = Math.min(1, x1 + px);
    const crop = await sharp(buf).extract({ left: Math.round(x0 * W), top: Math.round(y0 * Hh), width: Math.max(8, Math.round((x1 - x0) * W)), height: Math.max(8, Math.round((y1 - y0) * Hh)) }).resize(640, 640, { fit: 'inside' }).jpeg({ quality: 85 }).toBuffer();
    const srow = { f, name: it.name, query: it.query, crop: 'data:image/jpeg;base64,' + (await sharp(crop).resize(150, 150, { fit: 'inside' }).jpeg({ quality: 70 }).toBuffer()).toString('base64'), m: {} };
    for (const m of MODELS) {
      const j = await post('/search', { text: it.query, image: crop.toString('base64') }, m); await sleep(3200);
      const items = (j.results || []).slice(0, 6).map(p => ({ title: p.title, shop: p.shop, price: p.price, image: p.image }));
      for (const x of items) await thumb(x.image);
      srow.m[m] = { items, n: (j.results || []).length, ms: j.qa?.ms || 0, cost: j.qa ? cost(m, j.qa) : 0, note: j.note || '' };
      console.log(`QA shop ${f} ${String(it.name).slice(0, 18).padEnd(18)} ${m.padEnd(22)} ${String(srow.m[m].n).padStart(2)} ${((j.qa?.ms || 0) / 1000).toFixed(1)} s ${(srow.m[m].cost * 100).toFixed(2)} ct`);
    }
    shop.push(srow);
  }
}
// reading a wish (test page): simple JSON
const W = ['Ich arbeite von zuhause, grünes Sofa, die Wand salbeigrün und ein runder Esstisch für vier', 'Kein Fernseher, dafür viele Bücher und eine Leseecke', 'Budget 1500 Euro, hell und freundlich, wir haben eine Katze', 'Ecksofa in Cord, dunkle Wände, gemütliches Licht, kein Teppich', 'Ich will ein Klavier und eine Dachschräge', 'minimalistisch, nur das Nötigste, Sofa aus Leder'];
const WP = readFileSync('qa/cmp/wish-prompt.txt', 'utf8');
for (const w of W) {
  const row = { w, m: {} };
  for (const m of MODELS) {
    const t0 = Date.now();
    const j = await post('/gemini', { model: m, body: { contents: [{ parts: [{ text: WP.replace('__TEXT__', w) }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0, thinkingConfig: think(m) } } }, m);
    await sleep(2500);
    const txt = (j?.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
    const u = j.usageMetadata || {};
    let o = null; try { o = JSON.parse(txt); } catch {}
    row.m[m] = { o, ms: Date.now() - t0, cost: cost(m, { in: u.promptTokenCount, out: u.candidatesTokenCount, think: u.thoughtsTokenCount }) };
    console.log(`QA wish ${m} ${((Date.now() - t0) / 1000).toFixed(1)} s ${JSON.stringify(o && { add: o.add, remove: o.remove, color: o.color, budget: o.budget, wall: o.wall_color, extras: (o.extras || []).map(x => x.name), heard: o.heard, cannot: o.cannot }).slice(0, 260)}`);
  }
  wish.push(row);
}
writeFileSync(`${OUT}/result.json`, JSON.stringify({ at: new Date().toISOString(), models: MODELS, see, shop, wish }, null, 1));
writeFileSync(`${OUT}/thumbs.json`, JSON.stringify(thumbs));
console.log('QA FERTIG');
