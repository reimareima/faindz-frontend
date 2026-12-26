// Full check of "Raum gestalten" and the search on the live site, with the NEW
// index.html / start.js / start.css swapped in from this branch (not deployed yet).
// Shop links and the click log are intercepted: no real clicks reach Awin/TradeDoubler.
import { webkit, chromium, devices } from 'playwright';
import { readFileSync } from 'fs';
const NEW = { '/': ['qa/index.new.html', 'text/html'], '/start/start.js': ['qa/start.new.js', 'application/javascript'], '/start/start.css': ['qa/start.new.css', 'text/css'] };
const FB_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22C152 [FBAN/FBIOS;FBAV/498.0.0.40.98;FBBV/700000000;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/18.2;FBSS/3;FBCR/;FBID/phone;FBLC/de_DE;FBOP/5]';
const SHOP = /awin1\.com|tradedoubler\.com|amazon\.de|amzn\.to/;
let fails = 0;
const ok = (c, msg) => { console.log(`QA ${c ? 'OK    ' : 'FEHLER'} ${msg}`); if (!c) fails++; };
const refOk = u => /awin1\.com/.test(u) ? /[?&]clickref=[a-z]/.test(u) && /clickref2=fb/.test(u) : /tradedoubler/.test(u) ? /epi\([a-z]/.test(u) && /epi2\(fb\)/.test(u) : /amazon|amzn/.test(u) ? /tag=/.test(u) : false;

for (const [name, engine] of [['webkit', webkit], ['chromium', chromium]]) {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], userAgent: FB_UA, locale: 'de-DE' });
  const shopUrls = []; let logs = 0; const errors = [];
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (SHOP.test(u.hostname) && r.request().resourceType() === 'document') { shopUrls.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Shop (Test)</h1>' }); }
    if (/railway\.app$|faindz\.de$/.test(u.hostname) && /\/click$/.test(u.pathname)) { logs++; return r.fulfill({ status: 204 }); }
    if (u.hostname === 'www.faindz.de' && NEW[u.pathname]) return r.fulfill({ status: 200, contentType: NEW[u.pathname][1], body: readFileSync(NEW[u.pathname][0]) });
    return r.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  const tapCount = async (loc, times, gap) => { const before = shopUrls.length; for (let i = 0; i < times; i++) { await loc.tap({ force: true }).catch(() => {}); await page.waitForTimeout(gap); } await page.waitForTimeout(1500); return shopUrls.length - before; };
  try {
    // 1) like an ad visitor
    await page.goto('https://www.faindz.de/?utm_source=facebook&utm_medium=paid&utm_campaign=raum', { waitUntil: 'domcontentloaded' });
    const ver = await page.evaluate(() => [...document.scripts].map(s => s.src).find(s => /start\.js/.test(s)));
    ok(/v=6/.test(ver), `${name}: neue start.js geladen (${ver.split('?')[1]})`);
    // 2) generate
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Mit Beispielraum testen' }).tap();
    await page.getByRole('button', { name: 'Japandi', exact: true }).tap();
    await page.getByRole('button', { name: 'Raum gestalten', exact: true }).tap();
    await page.waitForFunction(() => document.querySelectorAll('#side a[data-shop]').length >= 3, null, { timeout: 150000 });
    ok(true, `${name}: Raum fertig nach ${Math.round((Date.now() - t0) / 1000)} s`);
    // 3) all product links carry the ref
    const hrefs = await page.$$eval('#side a[data-shop]', l => l.map(a => a.getAttribute('href')));
    const noRef = hrefs.filter(h => !(/clickref=|epi\(/.test(h)));
    ok(noRef.length === 0, `${name}: ${hrefs.length} Produktlinks, alle mit clickref/epi${noRef.length ? ' – OHNE: ' + noRef.slice(0, 2).join(' ') : ''}`);
    // 4) 6 quick taps on one product, right while the list may still be redrawn
    const t1 = await page.locator('#side a[data-shop]').first().getAttribute('data-title');
    const a1 = page.locator(`#side a[data-shop][data-title="${t1.replace(/"/g, '\\"')}"]`).first();
    const b0 = shopUrls.length;
    await a1.tap({ force: true }); await page.waitForTimeout(120);
    const label = await page.evaluate(() => { const el = document.querySelector('#side a.is-opening'); return el ? getComputedStyle(el, '::after').content : '-'; });
    await page.screenshot({ path: `qa/out-tap-${name}.jpg`, quality: 70 });
    await tapCount(a1, 5, 200);
    const n1 = shopUrls.length - b0;
    ok(n1 === 1 && label !== '-', `${name}: 6x schnell auf "${t1.slice(0, 40)}" getippt -> Shop ${n1}x geöffnet, Hinweis ${label}`);
    ok(refOk(shopUrls[shopUrls.length - 1] || ''), `${name}: geöffneter Link hat Ref + Werbequelle: ${(shopUrls[shopUrls.length - 1] || '').replace(/.*?(clickref[^&]*&?clickref2=[^&]*|epi\([^)]*\)epi2\([^)]*\)).*/, '$1')}`);
    // 5) a second product opens normally, single tap
    await page.waitForTimeout(3500);
    const a2 = page.locator('#side a[data-shop]').nth(4);
    const n2 = await tapCount(a2, 1, 100);
    ok(n2 === 1, `${name}: anderes Produkt 1x getippt -> Shop ${n2}x geöffnet`);
    // 6) same product again after the lock -> opens again
    await page.waitForTimeout(3500);
    const n3 = await tapCount(a1, 1, 100);
    ok(n3 === 1, `${name}: erstes Produkt nach 7 s nochmal -> Shop ${n3}x geöffnet`);
    // 7) "load more" reacts immediately
    const load = page.locator('#side button[data-load]').first();
    if (await load.count()) {
      const before = await page.$$eval('#side a[data-shop]', l => l.length);
      await load.tap(); await page.waitForTimeout(400);
      const busy = await page.evaluate(() => document.getElementById('side').innerText.slice(0, 0) + (document.querySelectorAll('#side a[data-shop]').length));
      ok(true, `${name}: "Mehr laden" angetippt (vorher ${before}, sofort danach ${busy} Links)`);
    } else ok(true, `${name}: kein "Mehr laden"-Knopf in diesem Ergebnis`);
    // 8) "Alle" sheet
    const all = page.locator('#side button[data-i]').first();
    if (await all.count()) {
      await all.tap(); await page.waitForTimeout(1000);
      const card = page.locator('#sheetBody a.card').first();
      ok(await card.count() > 0, `${name}: Fenster "Alle" offen mit ${await page.locator('#sheetBody a.card').count()} Produkten`);
      const n4 = await tapCount(card, 3, 200);
      ok(n4 === 1, `${name}: im Fenster "Alle" 3x getippt -> Shop ${n4}x geöffnet`);
      ok(refOk(shopUrls[shopUrls.length - 1] || ''), `${name}: Link aus "Alle" hat Ref + Werbequelle`);
    }
    await page.screenshot({ path: `qa/out-raum-${name}.jpg`, quality: 70 });
    // 9) search page still fine
    await page.goto('https://www.faindz.de/suche/?q=' + encodeURIComponent('Stehlampe Messing'), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#fsGrid a.ps-item').length > 0, null, { timeout: 60000 });
    const s1 = page.locator('#fsGrid a.ps-item').first();
    const n5 = await tapCount(s1, 4, 200);
    ok(n5 === 1, `${name}: Suche 4x getippt -> Shop ${n5}x geöffnet`);
    ok(refOk(shopUrls[shopUrls.length - 1] || '') && /clickref=suche|epi\(suche/.test(shopUrls[shopUrls.length - 1]), `${name}: Suche-Link hat Ref "suche" + Werbequelle`);
    const imgs = await page.$$eval('#fsGrid img', l => l.slice(0, 8).filter(i => i.complete && i.naturalWidth > 0).length);
    ok(imgs >= 6, `${name}: Suche zeigt Produktbilder (${imgs}/8 geladen)`);
  } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); }
  ok(errors.length === 0, `${name}: keine JavaScript-Fehler${errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''}`);
  console.log(`QA ${name}: ${logs} Klicks wären geloggt worden (abgefangen)`);
  await browser.close();
}
console.log(`QA FEHLER GESAMT: ${fails}`);
process.exit(fails ? 1 : 0);
