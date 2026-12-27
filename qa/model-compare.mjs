// Model comparison on a sandbox copy of the proxy (same feeds, same code, model chosen per request).
// Nothing here touches production. Shop links are never opened.
import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const BASE = process.env.SANDBOX;
const H = { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' };
const MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const PRICE = { 'gemini-3.8-flash': [1.50, 7.50], 'gemini-3.5-flash-lite': [0.30, 2.50], 'gemini-3.1-flash-lite': [0.25, 1.50] };   // $/1M from 1 Jan 2027
const cost = (m, u) => ((u.in || 0) * PRICE[m][0] + ((u.out || 0) + (u.think || 0)) * PRICE[m][1]) / 1e6;
const sleep = t => new Promise(r => setTimeout(r, t));
const OUT = 'qa/cmp/out'; mkdirSync(OUT, { recursive: true });
const Q = ['Sofa grau 3-Sitzer', 'Ecksofa Cord beige', 'Nachttisch 65 cm hoch', 'runder Esstisch Eiche 120 cm', 'Stehlampe Papier', 'Teppich 200x300 beige', 'Sideboard weiß 160 cm breit', 'Sessel Samt grün', 'Couchtisch rund schwarz Metall', 'Bett 180x200 mit Stauraum',
  'Kleiderschrank weiß 200 cm breit', 'Schreibtisch höhenverstellbar', 'Pendelleuchte Rattan', 'TV Board Eiche 180 cm', 'Bouclé Sofa creme', 'Spiegel rund gold', 'Bücherregal schmal 60 cm', 'Esszimmerstühle Samt grau', 'gemütliches Sofa für kleines Wohnzimmer unter 500 €', 'Kommode Landhaus weiß'];
async function post(path, body, model, tries = 4) {
  for (let t = 0; t < tries; t++) {
    try {
      const r = await fetch(BASE + path, { method: 'POST', headers: { ...H, 'x-qa-model': model }, body: JSON.stringify(body) });
      if (r.status === 429) { console.log('limit, warte'); await sleep(62000); continue; }
      const j = await r.json(); if (r.ok) return j; console.log('HTTP', r.status, JSON.stringify(j).slice(0, 120)); await sleep(3000);
    } catch (e) { console.log('ERR', e.message); await sleep(4000); }
  }
  return { error: 'failed' };
}
const thumbs = {};
async function thumb(u) {
  if (!u || thumbs[u] !== undefined) return;
  try { const r = await fetch(u, { headers: { Accept: 'image/*' } }); thumbs[u] = r.ok ? 'data:image/jpeg;base64,' + (await sharp(Buffer.from(await r.arrayBuffer())).resize(150, 150, { fit: 'contain', background: '#fff' }).flatten({ background: '#fff' }).jpeg({ quality: 70 }).toBuffer()).toString('base64') : ''; } catch { thumbs[u] = ''; }
}
// wait for the sandbox and its feeds
for (let i = 0; i < 40; i++) { const r = await post('/search', { text: 'Sofa' }, MODELS[0], 1); if (r.results && r.results.length) break; console.log('warte auf Feeds'); await sleep(15000); }
const res = { search: [], see: [], wish: [] };
const run = async (label, body) => {
  const row = { q: label, m: {} };
  for (const m of MODELS) {
    const j = await post('/search', body, m); await sleep(3500);
    const items = (j.results || []).slice(0, 8).map(p => ({ title: p.title, shop: p.shop, price: p.price, image: p.image, size: p.size || '' }));
    for (const it of items) await thumb(it.image);
    row.m[m] = { items, note: j.note || '', n: (j.results || []).length, qa: j.qa || {}, cost: j.qa ? cost(m, j.qa) : 0 };
    console.log(`QA ${label.slice(0, 40).padEnd(40)} ${m.padEnd(22)} ${String(row.m[m].n).padStart(2)} Treffer ${((j.qa?.ms || 0) / 1000).toFixed(1)} s ${(row.m[m].cost * 100).toFixed(2)} ct`);
  }
  res.search.push(row);
};
for (const q of Q) await run(q, { text: q });
// photo searches: the top hit image of three searches, searched by photo only
for (const k of [7, 12, 15]) {
  const u = res.search[k].m[MODELS[0]].items[0]?.image; if (!u) continue;
  const b = Buffer.from(await (await fetch(u)).arrayBuffer());
  const b64 = (await sharp(b).resize(512, 512, { fit: 'inside' }).jpeg({ quality: 85 }).toBuffer()).toString('base64');
  await thumb(u);
  await run('Foto-Suche: ' + res.search[k].q, { image: b64 });
  res.search[res.search.length - 1].photo = u;
}
// "see": which pieces are in a room picture (start page), with boxes
const SEE = readFileSync('qa/cmp/see-prompt.txt', 'utf8').replace('${wish}', 'Wohnzimmer gemütlich einrichten');
for (const f of ['raum1.jpg', 'raum2.jpg', 'raum3.jpg']) {
  const img = readFileSync('qa/cmp/' + f).toString('base64');
  const row = { f, m: {} };
  for (const m of MODELS) {
    const t0 = Date.now();
    const j = await post('/gemini', { model: m, body: { contents: [{ parts: [{ text: SEE }, { inline_data: { mime_type: 'image/jpeg', data: img } }, { inline_data: { mime_type: 'image/jpeg', data: img } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0, thinkingConfig: { thinkingLevel: 'minimal' } } } }, m);
    await sleep(3500);
    const txt = (j?.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
    let items = []; try { items = JSON.parse(txt).items || []; } catch {}
    const u = j.usageMetadata || {};
    row.m[m] = { items, ms: Date.now() - t0, cost: cost(m, { in: u.promptTokenCount, out: u.candidatesTokenCount, think: u.thoughtsTokenCount }) };
    console.log(`QA see ${f} ${m} ${items.length} Stücke ${(row.m[m].cost * 100).toFixed(2)} ct`);
  }
  res.see.push(row);
}
writeFileSync(`${OUT}/result.json`, JSON.stringify({ at: new Date().toISOString(), models: MODELS, res }, null, 1));
writeFileSync(`${OUT}/thumbs.json`, JSON.stringify(thumbs));
console.log('QA FERTIG');
