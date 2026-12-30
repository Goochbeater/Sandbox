/** Renders the PNG icons from public/icon.svg (needs Playwright). */
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright'); const svg = readFileSync('public/icon.svg', 'utf8'), b = await chromium.launch(), p = await b.newPage();
const shot = async (n, f, html) => { await p.setViewportSize({ width: n, height: n }); await p.setContent(`<body style="margin:0;background:transparent">${html}</body>`); await p.screenshot({ path: f, omitBackground: true }); };
const fit = (s, n) => s.replace('<svg ', `<svg width="${n}" height="${n}" style="display:block" `), full = svg.replace(/rx="14"/, 'rx="0"');
for (const n of [192, 512]) await shot(n, `public/icon-${n}.png`, fit(svg, n)); await shot(180, 'public/icon-180.png', fit(full, 180));
await shot(512, 'public/icon-mask.png', `<div style="background:#fff;width:512px;height:512px;display:grid;place-items:center">${fit(full, 360)}</div>`); await b.close();
