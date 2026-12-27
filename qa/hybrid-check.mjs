// Check of the new model choice: text, photo, link, "more like this" and the 3.6 Flash release on /gemini.
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'fs';
const BASE = process.env.TARGET;
const H = { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' };
const sleep = t => new Promise(r => setTimeout(r, t));
const out = []; let fails = 0;
const ok = (c, m) => { out.push((c ? 'OK     ' : 'FEHLER ') + m); console.log('QA', c ? 'OK    ' : 'FEHLER', m); if (!c) fails++; };
async function post(path, body) { const t0 = Date.now(); const r = await fetch(BASE + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { s: r.status, j, ms: Date.now() - t0, m: r.headers.get('x-model') || '' }; }
for (let i = 0; i < 40; i++) { const r = await post('/search', { text: 'Sofa' }); if (r.j.results && r.j.results.length) break; console.log('warte'); await sleep(15000); }
for (const q of ['Sofa grau 3-Sitzer', 'Stehlampe Papier', 'Nachttisch 65 cm hoch', 'Teppich 200x300 beige']) {
  const r = await post('/search', { text: q }); await sleep(3500);
  ok(r.s === 200 && (r.j.results || []).length >= 5, `Text „${q}“: ${(r.j.results || []).length} Treffer in ${(r.ms / 1000).toFixed(1)} s [${r.m}] · ${(r.j.results || []).slice(0, 3).map(p => p.title.slice(0, 30)).join(' | ')}`);
}
const first = (await post('/search', { text: 'Spiegel rund gold' })).j.results || []; await sleep(3500);
const img = first[0] && first[0].image;
if (img) {
  const b = Buffer.from(await (await fetch(img)).arrayBuffer());
  const b64 = (await sharp(b).resize(512, 512, { fit: 'inside' }).jpeg({ quality: 85 }).toBuffer()).toString('base64');
  const r = await post('/search', { image: b64 }); await sleep(3500);
  ok(r.s === 200 && (r.j.results || []).length >= 3, `Foto-Suche Spiegel: ${(r.j.results || []).length} Treffer in ${(r.ms / 1000).toFixed(1)} s [${r.m}] · ${(r.j.results || []).slice(0, 3).map(p => p.title.slice(0, 30)).join(' | ')}`);
  const l = await post('/search', { like: { image: img, title: first[0].title } }); await sleep(3500);
  ok(l.s === 200 && (l.j.results || []).length >= 3, `„Mehr wie das“: ${(l.j.results || []).length} Treffer in ${(l.ms / 1000).toFixed(1)} s [${l.m}]`);
  const c = await post('/search', { text: 'Sessel beige Stoff Holzbeine', image: b64 }); await sleep(3500);
  const sm = await post('/similar', { image: b64, items: [{ title: 'Spiegel rund gold', text: 'Spiegel rund gold Metallrahmen', shops: ['otto'] }] }); await sleep(3500);
  ok(sm.s === 200 && Array.isArray(sm.j.results), `/similar (alte Seite): HTTP ${sm.s}, Modell ${sm.j.model}`);
  ok(c.s === 200, `Foto + Text: ${(c.j.results || []).length} Treffer in ${(c.ms / 1000).toFixed(1)} s [${c.m}]`);
}
const g = await post('/gemini', { model: 'gemini-3.6-flash', body: { contents: [{ parts: [{ text: 'Antworte nur mit dem Wort: ok' }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } } } });
ok(g.s === 200 && /ok/i.test(JSON.stringify(g.j.candidates || '')), `/gemini mit gemini-3.6-flash erlaubt (HTTP ${g.s})`);
const g2 = await post('/gemini', { model: 'gemini-3.5-flash', body: { contents: [{ parts: [{ text: 'Antworte nur mit dem Wort: ok' }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } } } });
ok(g2.s === 200, `/gemini mit dem alten Namen gemini-3.5-flash geht weiter (HTTP ${g2.s})`);
const h = await fetch(BASE + '/health').then(r => r.json()).catch(() => ({}));
console.log('QA INFO IKEA-Feed', JSON.stringify(h.ikea_feed || {}));
mkdirSync('qa/out4', { recursive: true }); writeFileSync('qa/out4/report.txt', out.join('\n'));
if (fails) process.exitCode = 1;
