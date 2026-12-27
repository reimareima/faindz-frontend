// Real products for the room-editor prototype: one live search per style x piece x size,
// top hits with size fit first, images shrunk. Only searches, no clicks on shop links.
import sharp from 'sharp';
import { mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync } from 'fs';
const OUT = 'qa/out'; mkdirSync(OUT + '/img', { recursive: true });
const ST = {
  japandi: { sofa: 'Japandi Sofa Leinen beige', chair: 'Japandi Sessel Holz beige', table: 'Couchtisch rund helles Holz Japandi', rug: 'Teppich Wolle beige natur', board: 'Sideboard Eiche hell Japandi', lamp: 'Stehlampe Papier Japandi', pendant: 'Pendelleuchte Papier Reispapier', plant: 'Kunstpflanze groß Olivenbaum im Topf', art: 'Wandbild abstrakt beige Japandi' },
  skandi: { sofa: 'skandinavisches Sofa hellgrau', chair: 'skandinavischer Sessel hellgrau Holzbeine', table: 'Couchtisch rund Eiche weiß skandinavisch', rug: 'Teppich hell weiß skandinavisch', board: 'Sideboard weiß Eiche skandinavisch', lamp: 'Stehlampe weiß skandinavisch', pendant: 'Pendelleuchte weiß skandinavisch', plant: 'Kunstpflanze groß Monstera im Topf', art: 'Wandbild Poster skandinavisch Linien' },
  dunkel: { sofa: 'Sofa Samt dunkelgrün', chair: 'Sessel Samt cognac', table: 'Couchtisch rund Nussbaum dunkel', rug: 'Teppich Vintage rot orientalisch', board: 'Sideboard Nussbaum dunkel', lamp: 'Stehlampe Messing Bogenlampe', pendant: 'Pendelleuchte Messing Glas', plant: 'Kunstpflanze groß Palme im Topf', art: 'Wandbild Ölgemälde Landschaft dunkel' },
  retro: { sofa: 'Sofa Cord cognac 70er Retro', chair: 'Sessel Cord orange retro', table: 'Couchtisch rund retro 70er Holz', rug: 'Teppich retro 70er Muster orange', board: 'Sideboard retro Mid Century Teak', lamp: 'Stehlampe retro Pilzlampe', pendant: 'Pendelleuchte retro orange', plant: 'Kunstpflanze groß im Topf retro', art: 'Wandbild retro 70er Poster' }
};
// pieces a wish can add, per style
const EX = {
  japandi: { desk: 'Schreibtisch Eiche hell schlicht', tv: 'TV Lowboard Eiche hell Japandi', shelf: 'Bücherregal Holz hell offen', ecksofa: 'Ecksofa Leinen beige' },
  skandi: { desk: 'Schreibtisch weiß Eiche skandinavisch', tv: 'TV Lowboard weiß Eiche', shelf: 'Bücherregal weiß skandinavisch', ecksofa: 'Ecksofa hellgrau skandinavisch' },
  dunkel: { desk: 'Schreibtisch Nussbaum dunkel', tv: 'TV Lowboard Nussbaum dunkel', shelf: 'Bücherregal Nussbaum dunkel', ecksofa: 'Ecksofa Samt dunkelgrün' },
  retro: { desk: 'Schreibtisch retro Mid Century Teak', tv: 'TV Lowboard retro Teak Mid Century', shelf: 'Bücherregal retro Teak', ecksofa: 'Ecksofa Cord cognac' }
};
for (const k in EX) Object.assign(ST[k], EX[k]);
// a colour or material named in a wish, for sofa and armchair
const COL = { gruen: 'grün', grau: 'grau', blau: 'blau', beige: 'beige', schwarz: 'schwarz', weiss: 'weiß', rosa: 'rosa', braun: 'braun cognac', gelb: 'gelb senf', rot: 'rot', samt: 'Samt', cord: 'Cord', leder: 'Leder', boucle: 'Bouclé' };
ST.farbe = {};
for (const [k, w] of Object.entries(COL)) { ST.farbe['sofa_' + k] = 'Sofa ' + w; ST.farbe['chair_' + k] = 'Sessel ' + w; }
// size buckets: the prototype picks the largest that fits the room
const SIZES = { desk: ['ca. 120 cm breit'], sofa: ['ca. 180 cm breit', 'ca. 210 cm breit', 'ca. 240 cm breit'], rug: ['160x230', '200x300'], board: ['ca. 120 cm breit', 'ca. 160 cm breit', 'ca. 200 cm breit'], table: ['Ø 80 cm'] };
const ref = l => /tradedoubler\.com\/click/.test(l) ? (/epi\(/.test(l) ? l : l.replace('url(', 'epi(proto)url(')) : /awin1\.com/.test(l) && !/[?&]clickref=/.test(l) ? l + (l.includes('?') ? '&' : '?') + 'clickref=proto' : l;
// keep what an earlier run already fetched, fetch only what is missing
const old = existsSync(OUT + '/products.json') ? JSON.parse(readFileSync(OUT + '/products.json', 'utf8')).data : {};
const data = {}; let n = Math.max(0, ...readdirSync(OUT + '/img').map(f => +f.replace(/\D/g, '') || 0)), searches = 0;
const sleep = t => new Promise(r => setTimeout(r, t));
const seen = new Set();
for (const [style, cats] of Object.entries(ST)) {
  data[style] = {};
  for (const [cat, base] of Object.entries(cats)) {
    data[style][cat] = {};
    for (const sz of SIZES[cat] || ['']) {
      const text = (base + ' ' + sz).trim();
      const had = old[style]?.[cat]?.[sz || 'any'];
      if (had && had.length) { data[style][cat][sz || 'any'] = had; had.forEach(p => seen.add(style + p.link)); console.log(`QA ${style} ${cat} schon da: ${had.length}`); continue; }
      let res = [];
      for (let t = 0; t < 2 && !res.length; t++) {
        try {
          const r = await fetch('https://reima-proxy-production.up.railway.app/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' }, body: JSON.stringify({ text }) });
          await sleep(4000);
          if (r.status === 429) { console.log('QA Limit, warte 60 s'); await sleep(60000); t--; continue; }
          const d = await r.json(); searches++;
          res = (d.results || []).filter(p => p.image && p.link);
        } catch (e) { console.log('ERR', text, e.message); }
      }
      // size fit first, then score; one product only once per style
      res.sort((a, b) => ((b.size === 'fit') - (a.size === 'fit')) || (b.score - a.score));
      const pick = [];
      for (const p of res) {
        const key = style + p.link; if (seen.has(key)) continue;
        try {
          const img = await fetch(p.image).then(r => r.ok ? r.arrayBuffer() : null);
          if (!img) continue;
          const file = `p${++n}.jpg`;
          await sharp(Buffer.from(img)).resize(360, 360, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).jpeg({ quality: 74 }).toFile(`${OUT}/img/${file}`);
          seen.add(key);
          pick.push({ title: p.title, price: p.price, oldPrice: p.oldPrice || 0, shop: p.shop, link: ref(p.link), img: file, size: p.size || null });
        } catch (e) { console.log('IMG', p.image, e.message); }
        if (pick.length >= 4) break;
      }
      data[style][cat][sz || 'any'] = pick;
      console.log(`QA ${style} ${cat} "${text}": ${res.length} Treffer, ${pick.length} genommen, Maße passen: ${pick.filter(p => p.size === 'fit').length}`);
    }
  }
}
writeFileSync(`${OUT}/products.json`, JSON.stringify({ at: new Date().toISOString(), data }));
console.log(`QA FERTIG: ${searches} Suchen, ${n} Bilder`);
