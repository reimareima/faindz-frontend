// Live check of the hidden test page https://www.faindz.de/test/raum/
// Real AI calls (wish + one photo). Shop links and the click log are intercepted.
import { chromium, webkit, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'fs';
const OUT = 'qa/out3'; mkdirSync(OUT, { recursive: true });
const SHOP = /awin1\.com|tradedoubler\.com|amazon\.de/;
const rep = { checks: [] };
const ok = (c, m) => { rep.checks.push((c ? 'OK     ' : 'FEHLER ') + m); console.log('QA', c ? 'OK    ' : 'FEHLER', m); };
async function run(name, engine, opts, full) {
  const b = await engine.launch(opts);
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  const errors = [], shop = [];
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (SHOP.test(u.hostname) && r.request().resourceType() === 'document') { shop.push(u.href); return r.fulfill({ status: 200, contentType: 'text/html', body: 'Shop (Test)' }); }
    if (/railway\.app$/.test(u.hostname) && u.pathname === '/click') return r.fulfill({ status: 204 });
    return r.continue();
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  // wait until the deploy is there
  for (let i = 0; i < 20; i++) { const r = await pg.goto('https://www.faindz.de/test/raum', { waitUntil: 'load' }); if (r && r.ok() && /Wie sieht dein Raum/.test(await pg.content())) break; await pg.waitForTimeout(15000); }
  ok(pg.url().endsWith('/test/raum/'), `${name}: Adresse ohne Schrägstrich leitet weiter (${pg.url()})`);
  ok(await pg.locator('meta[name=robots][content*=noindex]').count() === 1, `${name}: noindex gesetzt`);
  await pg.waitForFunction(() => window.__faindz && document.querySelector('[data-a="next"]'));
  await pg.screenshot({ path: `${OUT}/${name}-1.png` });
  if (full) { await pg.tap('[data-a="preset"][data-w="5.5"]'); await pg.waitForTimeout(300); }
  await pg.tap('[data-a="next"]'); await pg.waitForTimeout(800);
  await pg.waitForFunction(() => document.querySelectorAll('.sty img[src^="data:image/jpeg"]').length >= 8, null, { timeout: 30000 }).then(() => ok(true, `${name}: Stil-Bilder geladen`)).catch(() => ok(false, `${name}: Stil-Bilder fehlen`));
  if (!full) { ok(errors.length === 0, `${name}: keine JS-Fehler ${errors.join(' | ')}`); await b.close(); return; }
  const probe = await pg.evaluate(async () => { const out = {}; for (const q of ['Kratzbaum', 'Esstisch rund Holz', 'Klavier']) { const r = await fetch('https://reima-proxy-production.up.railway.app/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: q }) }); const d = await r.json().catch(() => ({})); out[q] = { status: r.status, n: (d.results || []).length, keys: Object.keys(d), first: (d.results || []).slice(0, 3).map(p => [p.title, p.price, !!p.image, !!p.link]) }; } return out; });
  console.log('QA PROBE', JSON.stringify(probe)); rep.probe = probe;
  const wish = 'Ich arbeite von zuhause, grünes Sofa, die Wand salbeigrün und ein runder Esstisch für vier';
  await pg.fill('#wish', wish);
  await pg.tap('[data-a="next"]');
  const t0 = Date.now();
  await pg.waitForFunction(() => document.querySelectorAll('.pc').length >= 5, null, { timeout: 60000 });
  ok(true, `${name}: Raum fertig nach ${Math.round((Date.now() - t0) / 1000)} s`);
  await pg.waitForTimeout(3500);
  const r = await pg.evaluate(() => { const r = window.__faindz.res(); return { ai: !!r.wi.ai, heard: r.wi.heard, miss: r.wi.miss, wall: r.wi.wallColor, color: r.wi.color, ids: r.P.map(p => p.id + (p.extra ? ':' + p.name + ':' + (p.ch.prod ? p.ch.prod.title : '-') : '')), notes: r.notes, good: r.good, total: r.total }; });
  rep.result = r;
  ok(r.ai, `${name}: KI hat den Wunsch gelesen: ${r.heard.join(', ')}`);
  ok(r.ids.includes('desk'), `${name}: Arbeitsplatz drin`);
  ok(r.ids.some(i => i.startsWith('x')), `${name}: Extra-Stück drin: ${r.ids.filter(i => i.startsWith('x')).join(' / ')}`);
  ok(r.color === 'gruen', `${name}: Sofa grün`);
  await pg.screenshot({ path: `${OUT}/${name}-3d.png` });
  await pg.tap('[data-v="top"]'); await pg.waitForTimeout(1500); await pg.screenshot({ path: `${OUT}/${name}-top.png` }); await pg.tap('[data-v="3d"]'); await pg.waitForTimeout(800);
  await pg.screenshot({ path: `${OUT}/${name}-3d-full.png`, fullPage: true });
  const hrefs = await pg.$$eval('a[rel~="sponsored"]', l => l.map(a => a.href));
  ok(hrefs.length >= 5 && hrefs.every(h => /clickref=proto|epi\(proto\)|epi%28proto%29/.test(h)), `${name}: ${hrefs.length} Shop-Links, alle mit Ref`);
  // photo
  const t1 = Date.now();
  await pg.tap('[data-a="photo"]');
  await pg.waitForTimeout(1500); await pg.screenshot({ path: `${OUT}/${name}-photo-wait.png` });
  await pg.waitForFunction(() => !document.querySelector('.photo.busy'), null, { timeout: 120000 });
  const tag = await pg.locator('.ph-tag').count(), err = await pg.locator('.ph-wait').allInnerTexts();
  ok(tag === 1, `${name}: KI-Foto da nach ${Math.round((Date.now() - t1) / 1000)} s ${err.join(' ')}`);
  await pg.screenshot({ path: `${OUT}/${name}-photo.png` });
  const src = await pg.evaluate(() => { const i = document.querySelector('.photo img'); return i ? i.src : ''; });
  if (src.startsWith('data:image')) writeFileSync(`${OUT}/foto.${src.slice(11, src.indexOf(';')) === 'png' ? 'png' : 'jpg'}`, Buffer.from(src.split(',')[1], 'base64'));
  await pg.tap('[data-a="photoClose"]'); await pg.waitForTimeout(800);
  ok(await pg.locator('.photo').count() === 0, `${name}: zurück zum 3D`);
  ok(shop.length === 0, `${name}: kein echter Shop-Klick`);
  ok(errors.length === 0, `${name}: keine JS-Fehler ${errors.join(' | ')}`);
  await b.close();
}
await run('chromium', chromium, { args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }, true);
await run('webkit', webkit, {}, false);
writeFileSync(`${OUT}/report.json`, JSON.stringify(rep, null, 1));
