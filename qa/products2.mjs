// Products for the room editor, second run: one live search per style x piece x size,
// only clean hits of the right kind, sizes read from the title or the size asked for.
import sharp from 'sharp';
import { createRequire } from 'module';
import { mkdirSync, writeFileSync } from 'fs';
const { parseSize } = createRequire(import.meta.url)('./dims.cjs');
const OUT = 'qa/out2'; mkdirSync(OUT + '/img', { recursive: true });
const ST = {
  japandi: { sofa: 'Japandi Sofa Leinen beige', chair: 'Japandi Sessel Holz beige', table: 'Couchtisch rund helles Holz', rug: 'Teppich Wolle beige natur', board: 'Sideboard Eiche hell', tv: 'TV Lowboard Eiche hell', lamp: 'Stehlampe Papier Japandi', pendant: 'Pendelleuchte Papier Reispapier', plant: 'Kunstpflanze groß Olivenbaum im Topf', art: 'Wandbild abstrakt beige Japandi', desk: 'Schreibtisch Eiche hell', shelf: 'Bücherregal Holz hell', ecksofa: 'Ecksofa Leinen beige' },
  skandi: { sofa: 'skandinavisches Sofa hellgrau', chair: 'skandinavischer Sessel hellgrau Holzbeine', table: 'Couchtisch rund Eiche weiß', rug: 'Teppich hell weiß skandinavisch', board: 'Sideboard weiß Eiche', tv: 'TV Lowboard weiß Eiche', lamp: 'Stehlampe weiß skandinavisch', pendant: 'Pendelleuchte weiß skandinavisch', plant: 'Kunstpflanze groß Monstera im Topf', art: 'Wandbild Poster skandinavisch Linien', desk: 'Schreibtisch weiß Eiche', shelf: 'Bücherregal weiß', ecksofa: 'Ecksofa hellgrau' },
  dunkel: { sofa: 'Sofa Samt dunkelgrün', chair: 'Sessel Samt cognac', table: 'Couchtisch rund Nussbaum dunkel', rug: 'Teppich Vintage rot orientalisch', board: 'Sideboard Nussbaum dunkel', tv: 'TV Lowboard Nussbaum dunkel', lamp: 'Stehlampe Messing', pendant: 'Pendelleuchte Messing Glas', plant: 'Kunstpflanze groß Palme im Topf', art: 'Wandbild Landschaft dunkel', desk: 'Schreibtisch Nussbaum dunkel', shelf: 'Bücherregal Nussbaum dunkel', ecksofa: 'Ecksofa Samt grün' },
  retro: { sofa: 'Sofa Cord cognac Retro', chair: 'Sessel Cord orange retro', table: 'Couchtisch rund retro Holz', rug: 'Teppich retro 70er Muster orange', board: 'Sideboard retro Mid Century Teak', tv: 'TV Lowboard retro Mid Century', lamp: 'Stehlampe retro', pendant: 'Pendelleuchte retro orange', plant: 'Kunstpflanze groß im Topf', art: 'Wandbild retro 70er Poster', desk: 'Schreibtisch retro Mid Century', shelf: 'Bücherregal retro Holz', ecksofa: 'Ecksofa Cord cognac' }
};
const COL = { gruen: 'grün', grau: 'grau', blau: 'blau', beige: 'beige', schwarz: 'schwarz', weiss: 'weiß', rosa: 'rosa', braun: 'cognac braun', gelb: 'senfgelb', rot: 'rot', samt: 'Samt', cord: 'Cord', leder: 'Leder', boucle: 'Bouclé' };
ST.farbe = {};
for (const [k, w] of Object.entries(COL)) { ST.farbe['sofa_' + k] = 'Sofa ' + w; ST.farbe['chair_' + k] = 'Sessel ' + w; }
// asked-for sizes: the room picks the largest that fits
const SIZES = { sofa: [180, 210, 240].map(w => ({ t: `ca. ${w} cm breit`, w })), board: [120, 160, 200].map(w => ({ t: `ca. ${w} cm breit`, w })), tv: [140, 180].map(w => ({ t: `ca. ${w} cm breit`, w })),
  rug: [{ t: '160x230', w: 230, d: 160 }, { t: '200x300', w: 300, d: 200 }], table: [{ t: 'Ø 80 cm', dia: 80 }], desk: [{ t: 'ca. 120 cm breit', w: 120 }], chair: [{ t: 'ca. 80 cm breit', w: 80 }], shelf: [{ t: 'ca. 80 cm breit', w: 80 }], ecksofa: [{ t: 'ca. 250 cm breit', w: 250 }] };
// right kind of thing, nothing that is a set, a cover or a different piece
const KIND = { sofa: /sofa|couch|sitzer/i, ecksofa: /ecksofa|eckcouch|l-form|wohnlandschaft|ecksofa/i, chair: /sessel/i, table: /couchtisch|sofatisch|wohnzimmertisch/i, rug: /teppich/i, board: /sideboard|kommode|anrichte/i, tv: /lowboard|tv[- ]?(schrank|board|tisch|möbel|bank)|fernsehtisch/i, lamp: /stehl|standl|stehleuchte|bogenl|deckenfluter|leseleuchte/i, pendant: /häng|pendel/i, plant: /pflanze|baum|palme|monstera|farn|yucca|getopft|olive/i, art: /bild|poster|leinwand|druck|kunst/i, desk: /schreibtisch|computertisch/i, shelf: /regal/i };
const BAD = { all: /\bset\b|-set|garnitur|bezug|husse|kissen\b|ersatz|zubehör|kinder|gartenmöbel|outdoor-|balkon|lounge-set|\d+-teilig/i,
  sofa: /eck|modular|wohnlandschaft|big|xxl|schlafsessel|hocker|bett\b|sessel/i, chair: /büro|gaming|schreibtisch|massage|hocker\b|kinder|sitzsack|esszimmer|stuhl/i,
  table: /höhenverstellbar|lift|ausziehbar|esstisch|beistelltisch(?!.*couch)/i, board: /lowboard|highboard|schuh|bad|tv/i, tv: /wand|hängend|highboard/i, lamp: /led-akku|kinder|tisch/i,
  pendant: /3-flg|4-flammig|flammig|kinder/i, desk: /gaming|kinder|eck/i, shelf: /wand|kinder|würfel|hänge/i, art: /rahmen leer|bilderrahmen(?! mit)/i, ecksofa: /schlaf.*bettkasten|xxl/i };
const ref = l => /tradedoubler\.com\/click/.test(l) ? (/epi\(/.test(l) ? l : l.replace('url(', 'epi(proto)url(')) : /awin1\.com/.test(l) && !/[?&]clickref=/.test(l) ? l + (l.includes('?') ? '&' : '?') + 'clickref=proto' : l;
const data = {}; let n = 0, searches = 0;
const sleep = t => new Promise(r => setTimeout(r, t));
for (const [style, cats] of Object.entries(ST)) {
  data[style] = {}; const seen = new Set();
  for (const [cat, base] of Object.entries(cats)) {
    data[style][cat] = {};
    const kind = cat.split('_')[0];
    for (const sz of SIZES[kind] || [{ t: '' }]) {
      const text = (base + ' ' + sz.t).trim();
      let res = [];
      for (let t = 0; t < 3 && !res.length; t++) {
        try {
          const r = await fetch('https://reima-proxy-production.up.railway.app/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.faindz.de' }, body: JSON.stringify({ text }) });
          await sleep(4200);
          if (r.status === 429) { console.log('QA Limit, warte 65 s'); await sleep(65000); continue; }
          const d = await r.json(); searches++;
          res = (d.results || []).filter(p => p.image && p.link);
        } catch (e) { console.log('ERR', text, e.message); await sleep(5000); }
      }
      const all = res.length;
      res = res.filter(p => KIND[kind].test(p.title) && !BAD.all.test(p.title) && !(BAD[kind] && BAD[kind].test(p.title)) && typeof p.price === 'number' && p.price > 3);
      res.sort((a, b) => ((b.size === 'fit') - (a.size === 'fit')) || (b.score - a.score));
      const pick = [];
      for (const p of res) {
        if (seen.has(p.link)) continue;
        try {
          const img = await fetch(p.image).then(r => r.ok ? r.arrayBuffer() : null);
          if (!img) continue;
          const buf = Buffer.from(img), file = `q${++n}.jpg`;
          await sharp(buf).resize(400, 400, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).jpeg({ quality: 76 }).toFile(`${OUT}/img/${file}`);
          seen.add(p.link);
          const t = parseSize(p.title) || {};
          const dims = { w: t.w || (t.pair ? Math.max(...t.pair.slice(0, 2)) : 0) || (p.size === 'fit' ? sz.w || 0 : 0), d: t.d || (t.pair && t.pair.length > 1 ? Math.min(...t.pair.slice(0, 2)) : 0) || (p.size === 'fit' ? sz.d || 0 : 0), h: t.h || (t.pair && t.pair[2]) || 0, dia: t.dia || (p.size === 'fit' ? sz.dia || 0 : 0) };
          pick.push({ title: p.title, price: p.price, oldPrice: p.oldPrice || 0, shop: p.shop, link: ref(p.link), img: file, size: p.size || null, dims, ask: sz.t || '' });
        } catch (e) { console.log('IMG', e.message); }
        if (pick.length >= 6) break;
      }
      data[style][cat][sz.t || 'any'] = pick;
      console.log(`QA ${style} ${cat} "${text}": ${all} Treffer, ${res.length} sauber, ${pick.length} genommen, Maße passen ${pick.filter(p => p.size === 'fit').length}`);
    }
  }
}
writeFileSync(`${OUT}/products.json`, JSON.stringify({ at: new Date().toISOString(), data }));
console.log(`QA FERTIG: ${searches} Suchen, ${n} Bilder`);
