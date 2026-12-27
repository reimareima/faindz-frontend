// Which model answers, and how stable are text results: several wordings per wish, new code vs old 3.8 Flash.
const H = { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' };
const sleep = t => new Promise(r => setTimeout(r, t));
const NEW = process.env.TARGET, OLD = process.env.OLD;
// Wait until every shop feed is loaded on both (IKEA loads 90 s after start).
for (const base of [NEW, OLD]) for (let i = 0; i < 40; i++) {
  const h = await fetch(base + '/health').then(r => r.json()).catch(() => ({}));
  const feeds = Object.entries(h).filter(([k]) => k.endsWith('_feed'));
  const notReady = feeds.filter(([, v]) => !v.ready).map(([k]) => k);
  if (feeds.length && !notReady.length) { console.log('QA Feeds bereit', base.slice(8, 40), feeds.map(([k, v]) => k.replace('_feed', '') + ' ' + v.products).join(', ')); break; }
  console.log('QA warte auf', notReady.join(',') || 'Antwort'); await sleep(15000);
}
const SETS = [['Stehlampe Papier', 'Stehlampe aus Papier', 'Papier Stehleuchte'], ['Sofa grau 3-Sitzer', 'graues Sofa 3-Sitzer', '3er Sofa grau'], ['Couchtisch rund schwarz Metall', 'runder Couchtisch Metall schwarz', 'schwarzer runder Couchtisch'], ['Sideboard Eiche 160 cm', 'Eiche Sideboard 160cm breit', 'Sideboard aus Eiche 160 cm']];
for (const set of SETS) for (const q of set) for (const [lab, base, model] of [['neu', NEW, ''], ['3.8', OLD, 'gemini-3.8-flash']]) {
  const r = await fetch(base + '/search', { method: 'POST', headers: { ...H, 'x-qa-model': model }, body: JSON.stringify({ text: q }) });
  const j = await r.json().catch(() => ({}));
  console.log(`QA ${q.padEnd(32)} ${lab.padEnd(4)} ${(r.headers.get('x-model') || j.qa?.model || '').padEnd(22)} ${String((j.results || []).length).padStart(2)} · ${(j.results || []).slice(0, 4).map(p => p.title.slice(0, 24)).join(' | ')}`);
  await sleep(3500);
}
