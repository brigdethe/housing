import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { SIZES, doorSwing, isCutout, pointOnWall, sizeOf, stairFootprint } from '../src/house.js';
import { wallHeights } from '../src/heights.js';
import { canopiesOf, partsOf, stepsOf } from '../src/outside.js';
import { serializeHouse } from '../src/storage.js';

// Builds, checks and draws templates: node templates/make.mjs 01 [--codex <folder>] [--out <folder>]
// Writes templates/<number>-<name>.house.json, and pictures to the out folder. With --codex, the
// pictures show Codex's house beside ours, seen from the same side.
const here = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args.splice(i, 2)[1]; };
const codex = option('codex');
const out = option('out') ?? `${here}images`;
const numbers = args.length ? args : fs.readdirSync(`${here}houses`).filter((f) => /^\d\d\.js$/.test(f)).map((f) => f.slice(0, 2));
const ANGLES = [0, -30, 28, 25, -29, 30, -20, 28, -24, 20, -16, 26, -19, 28, -22, 18];
const UPS = [0, 26, 23, 20, 30, 23, 34, 22, 28, 24, 28, 31, 28, 19, 23, 27];

const slug = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');
const esc = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const line = (a, b, width, colour, more = '') => `<line x1="${a.x}" y1="${a.z}" x2="${b.x}" y2="${b.z}" stroke="${colour}" stroke-width="${width}" ${more}/>`;
const poly = (corners, fill, more = '') => `<polygon points="${corners.map(({ x, z }) => `${x},${z}`).join(' ')}" fill="${fill}" ${more}/>`;

function drawPlan(house, floor, rooms) {
  const data = house.floors[floor];
  const heights = wallHeights(house)[floor];
  const yard = floor ? [] : partsOf(house);
  const flights = floor ? [] : stepsOf(house);
  const spots = [...data.walls.flatMap(({ a, b }) => [a, b]), ...yard.flatMap((g) => (g.a ? [g.a, g.b] : [g])), ...(data.balconies ?? []).flatMap(({ a, b }) => [a, b]),
    ...flights.map(({ frame: { face, out: away }, reach }) => ({ x: face.x + away.x * reach, z: face.z + away.z * reach }))];
  const range = (k) => [Math.min(...spots.map((q) => q[k])) - 4, Math.max(...spots.map((q) => q[k])) + 4];
  const [[x1, x2], [z1, z2]] = [range('x'), range('z')];
  const frameBox = ({ frame: { face, along, out: away }, width }, deep) => [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, d]) => ({
    x: face.x + (along.x * s * width) / 2 + away.x * d * deep, z: face.z + (along.z * s * width) / 2 + away.z * d * deep }));
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x1} ${z1} ${x2 - x1} ${z2 - z1}"><rect x="${x1}" y="${z1}" width="100%" height="100%" fill="${floor ? '#fff' : '#eef3e6'}"/>`;
  for (const g of yard) {
    if (g.type === 'path') svg += line(g.a, g.b, g.width, '#d8cfbc');
    else if (g.type === 'railing') svg += line(g.a, g.b, 0.3, '#946b3f');
    else svg += `<circle cx="${g.x}" cy="${g.z}" r="${g.type === 'tree' ? g.size / 4 : g.size / 2}" fill="#8fae74" fill-opacity=".7"/>`;
  }
  for (const s of flights) svg += poly(frameBox(s, s.reach), '#c9c3b6') + poly(frameBox(s, s.landing), '#ddd8cc');
  for (const d of data.balconies ?? []) svg += poly([d.a, { x: d.b.x, z: d.a.z }, d.b, { x: d.a.x, z: d.b.z }], '#dde6f2', 'stroke="#5b7aa5" stroke-width=".2"');
  for (const r of rooms) svg += `<rect x="${r.x1}" y="${r.z1}" width="${r.x2 - r.x1}" height="${r.z2 - r.z1}" fill="${r.isOpen ? '#dff0ee' : '#fffdf8'}"/>`;
  for (const c of canopiesOf(house).filter((item) => item.floor === floor)) svg += poly(frameBox(c, c.depth), 'none', 'stroke="#b0612f" stroke-width=".2" stroke-dasharray="1 .6"');
  for (const s of house.stairs.filter((item) => item.floor === floor || item.floor === floor - 1)) svg += poly(stairFootprint(s), '#e7e2f3', 'stroke="#7f6bb0" stroke-width=".15"');
  for (const w of data.walls) svg += line(w.a, w.b, data.wallThickness ?? SIZES.wallThickness, heights.get(w.id) < data.wallHeight ? '#4b9c92' : '#26323a');
  for (const o of data.openings) {
    const wall = data.walls.find(({ id }) => id === o.wallId);
    const half = sizeOf(o).width / 2;
    const [a, b] = [pointOnWall(wall, o.offset - half), pointOnWall(wall, o.offset + half)];
    svg += line(a, b, 0.6, '#fff') + line(a, b, 0.25, o.type === 'window' ? '#3d8fd1' : isCutout(o) ? '#d98b2b' : '#fff');
    if (o.type === 'door') { const { hinge, open } = doorSwing(wall, o); svg += line(hinge, open, 0.2, '#26323a'); }
  }
  for (const c of data.columns ?? []) svg += `<rect x="${c.x - 0.5}" y="${c.z - 0.5}" width="1" height="1" fill="#b0612f"/>`;
  for (const r of rooms) {
    const size = Math.min(2, (r.x2 - r.x1 - 0.8) / (0.55 * r.name.length), (r.z2 - r.z1) * 0.3);
    svg += `<text x="${(r.x1 + r.x2) / 2}" y="${(r.z1 + r.z2) / 2 + size * 0.3}" font-size="${size}" text-anchor="middle" font-family="Arial" fill="#1d3736">${esc(r.name)}</text>`;
  }
  return { svg: `${svg}</svg>`, ratio: (x2 - x1) / (z2 - z1) };
}

const made = [];
for (const number of numbers) {
  try {
    const { default: plan } = await import(`./houses/${number}.js`);
    const result = plan.finish();
    const file = `${here}${number}-${slug(result.about.name)}.house.json`;
    fs.writeFileSync(file, serializeHouse(result.house));
    const { house, area, openArea, rooms, warnings } = result;
    console.log(`${number} ${result.about.name}: passes. ${area} sq ft inside, ${openArea} outside, ${rooms} rooms, ${house.floors.length} floors, ${partsOf(house).length} yard parts`);
    for (const warning of warnings) console.log(`   note: ${warning}`);
    made.push({ number, plan, result });
  } catch (error) {
    console.error(`${number} FAILS: ${error.message}`);
    process.exitCode = 1;
  }
}

if (made.length && out !== 'none') {
  fs.mkdirSync(out, { recursive: true });
  const bundle = await build({ entryPoints: [`${here}render.js`], bundle: true, write: false, format: 'iife', logLevel: 'error' });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const { number, plan, result } of made) {
      const page = await browser.newPage({ viewport: { width: 1800, height: 640 } });
      page.on('pageerror', (error) => console.error(number, error.message));
      await page.setContent('<body style="margin:0;background:#fff;font:600 22px Arial"></body>');
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const draw = (view) => page.evaluate(([house, v]) => window.draw(house, v), [result.house, { width: 1440, height: 960, ...view }]);
      const [angle, up] = [ANGLES[+number], UPS[+number]];
      const show = async (file, viewport, html) => {
        await page.setViewportSize(viewport);
        await page.evaluate((body) => { document.body.innerHTML = body; return Promise.all([...document.images].map((i) => i.decode())); }, html);
        await page.screenshot({ path: `${out}/${file}.png` });
      };
      const hero = await draw({ angle, up });
      fs.writeFileSync(`${out}/${number}.png`, Buffer.from(hero.split(',')[1], 'base64'));
      const theirs = codex && fs.readdirSync(`${codex}/Collection/Images`).find((f) => f.startsWith(number));
      if (theirs) {
        const image = fs.readFileSync(`${codex}/Collection/Images/${theirs}`).toString('base64');
        await show(`${number}-compare`, { width: 1800, height: 640 }, `<div style="display:flex">${[['Codex', `data:image/png;base64,${image}`], ['Ours', hero]]
          .map(([name, src]) => `<div><div style="height:40px;line-height:40px;padding-left:16px">${name}</div><img width=900 height=600 src="${src}"></div>`).join('')}</div>`);
      }
      const views = [];
      for (const [name, at, height, yard] of [['front left', -38, 28], ['front right', 38, 28], ['back left', -142, 30], ['back right', 142, 30], ['whole yard', angle, 42, true], ['from above', 0, 80, true]]) {
        views.push(`<div style="position:relative;height:500px"><img width=750 height=500 src="${await draw({ angle: at, up: height, yard })}"><span style="position:absolute;left:12px;top:8px">${name}</span></div>`);
      }
      await show(`${number}-views`, { width: 1500, height: 1500 }, `<div style="display:grid;grid-template-columns:750px 750px">${views.join('')}</div>`);
      const plans = result.house.floors.map((_, floor) => ({ floor, ...drawPlan(result.house, floor, plan.rooms[floor].list.map((r) => ({ ...r, isOpen: plan.open.has(`${floor}:${r.name}`) }))) }));
      const width = 1500;
      const tall = plans.reduce((sum, { ratio }) => sum + Math.min(1100, width / ratio) + 40, 0);
      await show(`${number}-plan`, { width, height: Math.ceil(tall) }, plans.map(({ floor, svg, ratio }) => `<div style="height:40px;line-height:40px;padding-left:16px">Floor ${floor}</div><div style="height:${Math.min(1100, width / ratio)}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div>`).join(''));
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
