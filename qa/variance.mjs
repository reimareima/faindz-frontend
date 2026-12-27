// Same searches several times: how much do results move between runs?
const H = { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' };
const sleep = t => new Promise(r => setTimeout(r, t));
const NEW = process.env.TARGET, OLD = process.env.OLD;
for (const q of ['Stehlampe Papier', 'Sofa grau 3-Sitzer', 'Sessel Samt grün', 'Pendelleuchte Rattan']) {
  for (const [lab, base, model] of [['neu (Lite)', NEW, ''], ['alt 3.8', OLD, 'gemini-3.8-flash'], ['alt Lite', OLD, 'gemini-3.5-flash-lite']]) {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(base + '/search', { method: 'POST', headers: { ...H, 'x-qa-model': model }, body: JSON.stringify({ text: q + ' '.repeat(i) }) });
      const j = await r.json().catch(() => ({}));
      console.log(`QA ${q.padEnd(22)} ${lab.padEnd(11)} #${i + 1} ${String((j.results || []).length).padStart(2)} · ${(j.results || []).slice(0, 4).map(p => p.title.slice(0, 26)).join(' | ')}`);
      await sleep(3500);
    }
  }
}
