// Live check after the model switch: the pages load the new files, and one real
// "Raum gestalten" run on the start page uses gemini-3.6-flash for the picture check.
// Shop links and the click log are intercepted (no real affiliate clicks).
import { chromium, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'fs';
const OUT = 'qa/out5'; mkdirSync(OUT, { recursive: true });
const SITE = 'https://www.faindz.de';
const SHOP = /awin1\.com|tradedoubler\.com|amazon\.de|clk\.|partner/;
const out = []; let fails = 0;
const ok = (c, m) => { out.push((c ? 'OK     ' : 'FEHLER ') + m); console.log('QA', c ? 'OK    ' : 'FEHLER', m); if (!c) fails++; };
const sleep = t => new Promise(r => setTimeout(r, t));
const get = async u => { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? r.text() : ''; };

// 1. the deploy is there
let home = '';
for (let i = 0; i < 30; i++) { home = await get(SITE + '/?x=' + Date.now()); if (home.includes('start.js?v=7')) break; await sleep(10000); }
ok(home.includes('/start/start.js?v=7'), 'Startseite lädt start.js?v=7');
ok((await get(SITE + '/start/start.js?v=7')).includes("SEE_MODEL = 'gemini-3.6-flash'"), 'start.js hat gemini-3.6-flash');
const testHtml = await get(SITE + '/test/?x=' + Date.now());
ok(testHtml.includes('/test/test.js?v=55'), 'Testseite lädt test.js?v=55');
ok((await get(SITE + '/test/test.js?v=55')).includes("SEE_MODEL = 'gemini-3.6-flash'"), 'test.js hat gemini-3.6-flash');
ok((await get(SITE + '/test/raum/?x=' + Date.now())).includes("SEE_MODEL = 'gemini-3.6-flash'"), 'test/raum hat gemini-3.6-flash');

// 2. one real run on the start page with the example photo
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
const errors = [], shop = [], calls = [];
await ctx.route('**/*', r => {
  const req = r.request(), u = new URL(req.url());
  if (req.resourceType() === 'document' && u.hostname !== 'www.faindz.de' && SHOP.test(u.hostname)) { shop.push(u.href); return r.fulfill({ status: 200, contentType: 'text/html', body: 'Shop (Test)' }); }
  if (/railway\.app$/.test(u.hostname) && u.pathname === '/click') return r.fulfill({ status: 204 });
  return r.continue();
});
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('response', async res => {
  const u = res.url();
  if (!/railway\.app\/(gemini|search)/.test(u)) return;
  let model = '';
  try { model = JSON.parse(res.request().postData() || '{}').model || ''; } catch {}
  calls.push({ path: new URL(u).pathname, model, status: res.status(), xmodel: res.headers()['x-model'] || '' });
});
await pg.goto(SITE + '/', { waitUntil: 'load' });
await pg.waitForTimeout(1500);
await pg.screenshot({ path: `${OUT}/1-start.png` });
await pg.click('#useExample');
await pg.waitForSelector('#sWish [data-tab="text"]', { state: 'visible' });
await pg.click('#sWish [data-tab="text"]');   // phones: own words are on the second tab
await pg.waitForSelector('#wishText', { state: 'visible' });
await pg.fill('#wishText', 'Helles skandinavisches Wohnzimmer mit beigem Sofa und Holz-Couchtisch');
await pg.click('#wishSend');
// wait for the picture check and the shop searches
const t0 = Date.now();
while (Date.now() - t0 < 150000) {
  if (calls.some(c => c.model === 'gemini-3.6-flash') && calls.filter(c => c.path === '/search').length >= 3) break;
  await pg.waitForTimeout(2000);
}
await pg.waitForTimeout(8000);
await pg.screenshot({ path: `${OUT}/2-ergebnis.png`, fullPage: false });
const see = calls.filter(c => c.model === 'gemini-3.6-flash');
ok(see.length >= 1 && see.every(c => c.status === 200), `Raum gestalten: Bilderkennung mit gemini-3.6-flash (HTTP ${see.map(c => c.status).join(',') || 'kein Aufruf'})`);
ok(!calls.some(c => c.model === 'gemini-3.5-flash'), 'kein Aufruf mehr mit dem alten Namen gemini-3.5-flash');
const se = calls.filter(c => c.path === '/search');
ok(se.length >= 3 && se.every(c => c.status === 200), `Shop-Suchen: ${se.length}× ${[...new Set(se.map(c => c.status + ' ' + c.xmodel))].join(' / ')}`);
const cards = await pg.evaluate(() => document.querySelectorAll('a[href*="awin1"], a[href*="tradedoubler"], a[href*="/r/"], .pc, .product, [data-shop]').length);
ok(cards >= 3, `Produkte auf der Seite: ${cards}`);
const refs = await pg.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => a.href).filter(h => /awin1|tradedoubler/.test(h)).slice(0, 40));
ok(refs.length === 0 || refs.every(h => /clickref|epi|awinaffid|a\(|affid|p\(/i.test(h)), `Ref-Links intakt (${refs.length} Shop-Links geprüft)`);
ok(errors.length === 0, `keine JS-Fehler ${errors.join(' | ')}`);
ok(shop.length === 0, `keine echten Shop-Klicks (${shop.length})`);
console.log('QA INFO Aufrufe', JSON.stringify(calls));
writeFileSync(`${OUT}/report.txt`, out.join('\n') + '\n\n' + JSON.stringify(calls, null, 1));
await b.close();
if (fails) process.exitCode = 1;
