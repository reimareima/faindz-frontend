// Nested searches (several conditions, "kein/ohne/unter"): Flash-Lite vs 3.6 Flash on the same feeds.
// Test proxy without IKEA, without cache; the model is forced per request (x-qa-model).
import { writeFileSync, mkdirSync } from 'fs';
const BASE = process.env.TARGET;
const H = { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' };
const sleep = t => new Promise(r => setTimeout(r, t));
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'];
// [search, words that must not be in the top 6, max price, must-have words (one of)]
const Q = [
  ['Esstisch ausziehbar für 6 Personen, Eiche, kein Glas', /glas/i, 0, /esstisch|tisch/i],
  ['grünes Samtsofa unter 900 €', null, 900, /sofa|couch/i],
  ['Sofa grün Samt unter 900 €, nicht tiefer als 90 cm', null, 900, /sofa|couch/i],
  ['Bett 160x200 ohne Kopfteil, mit Stauraum, helles Holz', null, 0, /bett/i],
  ['gemütliches Sofa für kleines Wohnzimmer, wir haben eine Katze', null, 0, /sofa|couch/i],
  ['Couchtisch rund, aber nicht aus Glas, unter 200 €', /glas/i, 200, /couchtisch|tisch/i],
  ['Teppich beige 160x230, kein Hochflor', /hochflor|shaggy/i, 0, /teppich/i],
  ['Schreibtisch weiß, mindestens 140 cm breit, ohne Schubladen', /schublade/i, 0, /schreibtisch|tisch/i],
  ['Stehlampe für die Leseecke, warmes Licht, unter 150 €', null, 150, /steh|lampe|leuchte/i],
  ['Sessel beige, Cord oder Bouclé, kein Leder', /leder/i, 0, /sessel/i],
  ['Kommode schmal unter 80 cm breit, Holz, nicht weiß', /weiß|weiss/i, 0, /kommode|schrank/i],
  ['Esszimmerstühle 4er Set, Holz, ohne Armlehnen, unter 300 €', /armlehn/i, 300, /stuhl|stühle/i],
  ['Sideboard schwarz 180 cm, keine Hochglanz-Front', /hochglanz/i, 0, /sideboard|kommode/i],
  ['Ecksofa mit Schlaffunktion, grau, unter 1000 €', null, 1000, /sofa/i],
  ['Hängelampe über dem Esstisch, Rattan oder Bambus, nicht zu groß', null, 0, /häng|pendel|leuchte|lampe/i],
];
async function post(body, model) {
  for (let t = 0; t < 4; t++) {
    const t0 = Date.now();
    const r = await fetch(BASE + '/search', { method: 'POST', headers: { ...H, 'x-qa-model': model }, body: JSON.stringify(body) }).catch(() => null);
    if (r && r.status === 429) { await sleep(62000); continue; }
    if (!r) { await sleep(4000); continue; }
    const j = await r.json().catch(() => ({}));
    return { j, m: r.headers.get('x-model') || '', ms: Date.now() - t0, s: r.status };
  }
  return { j: {}, m: '', ms: 0, s: 0 };
}
for (let i = 0; i < 40; i++) {
  const h = await fetch(BASE + '/health').then(r => r.json()).catch(() => ({}));
  const nr = Object.entries(h).filter(([k, v]) => k.endsWith('_feed') && k !== 'ikea_feed' && v && v.ready === false).map(([k]) => k);
  if (Object.keys(h).length && !nr.length) { console.log('QA Feeds bereit (ohne IKEA)'); break; }
  console.log('QA warte auf', nr.join(',') || 'Server'); await sleep(15000);
}
const rows = [], sum = {};
for (const [q, bad, max, must] of Q) {
  for (const m of MODELS) {
    const r = await post({ text: q }, m); await sleep(3300);
    const res = r.j.results || [], top = res.slice(0, 6);
    const badHits = bad ? top.filter(p => bad.test(p.title)).length : 0;
    const overHits = max ? top.filter(p => Number(p.price) > max).length : 0;
    const wrongType = top.filter(p => !must.test(p.title)).length;
    const s = (sum[m] ||= { n: 0, hits: 0, bad: 0, over: 0, wrong: 0, ms: 0, empty: 0 });
    s.n++; s.hits += res.length; s.bad += badHits; s.over += overHits; s.wrong += wrongType; s.ms += r.ms; if (!res.length) s.empty++;
    const line = `QA ${q}\n   ${m.padEnd(22)} [${r.m}] ${String(res.length).padStart(2)} Treffer ${(r.ms / 1000).toFixed(1)}s · verstanden: ${(r.j.query && r.j.query.summary) || '-'}\n   ausgeschlossen drin: ${badHits} · über Budget: ${overHits} · falsche Art: ${wrongType}\n   ` + top.map(p => `${p.title.slice(0, 40)} (${p.price} €, ${p.score ?? ''})`).join('\n   ');
    console.log(line); rows.push(line);
  }
}
const tot = Object.entries(sum).map(([m, s]) => `QA SUMME ${m}: Ø ${(s.hits / s.n).toFixed(1)} Treffer, leer ${s.empty}, ausgeschlossenes in Top 6: ${s.bad}, über Budget in Top 6: ${s.over}, falsche Art in Top 6: ${s.wrong}, Ø ${(s.ms / s.n / 1000).toFixed(1)} s`);
tot.forEach(l => console.log(l));
mkdirSync('qa/out6', { recursive: true }); writeFileSync('qa/out6/report.txt', rows.join('\n\n') + '\n\n' + tot.join('\n'));
