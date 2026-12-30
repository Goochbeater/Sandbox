/**
 * Builds dist/: the web app, ready to serve from any static host or to wrap as a phone app.
 * With --text it builds dist-text/ instead: same app, data as base64 text, for hosts that only serve text files.
 */
import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const TEXT = process.argv.includes('--text'), D = TEXT ? 'dist-text' : 'dist', nm = 'node_modules/';
await rm(D, { recursive: true, force: true }); for (const d of ['vendor', 'fonts']) await mkdir(`${D}/${d}`, { recursive: true });
const vendor = { name: 'vendor', setup(b) { b.onResolve({ filter: /^maplibre-gl$/ }, () => ({ path: './vendor/maplibre-gl.mjs', external: true })); } };
await build({ entryPoints: ['src/app/main.ts'], outfile: `${D}/app.js`, bundle: true, format: 'esm', target: 'es2022', plugins: [vendor], define: { __TEXT_DATA__: String(TEXT) }, legalComments: 'none' });
await build({ entryPoints: ['src/engine/worker.ts'], outfile: `${D}/worker.js`, bundle: true, format: 'iife', target: 'es2022', legalComments: 'none' });
for (const f of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css']) await writeFile(`${D}/vendor/${f}`, (await readFile(`${nm}maplibre-gl/dist/${f}`, 'utf8')).replace(/\n?\/\/# sourceMappingURL=.*$/m, ''));
await cp(`${nm}maplibre-gl/LICENSE.txt`, `${D}/vendor/maplibre-gl-LICENSE.txt`).catch(() => {});
for (const w of [400, 500, 600]) await cp(`${nm}@fontsource/barlow/files/barlow-latin-${w}-normal.woff2`, `${D}/fonts/barlow-${w}.woff2`);
for (const w of [500, 700]) await cp(`${nm}@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-${w}-normal.woff2`, `${D}/fonts/semi-${w}.woff2`);
for (const f of ['index.html', 'style.css']) await cp(`src/app/${f}`, `${D}/${f}`);
await cp('public', D, { recursive: true });
const cities = await readdir(`${D}/data`);
if (TEXT) for (const c of cities) for (const f of ['city.bin', 'places.bin', ...(await readdir(`${D}/data/${c}/base`)).filter(f => f.endsWith('.bin')).map(f => 'base/' + f)]) { const p = `${D}/data/${c}/${f}`; await writeFile(p.replace('.bin', '.json'), JSON.stringify([(await readFile(p)).toString('base64')])); await rm(p); }
// offline: precache everything but the neighbourhood tiles, which are kept as they are seen
const files = []; const walk = async (p) => { for (const e of await readdir(`${D}/${p}`, { withFileTypes: true })) e.isDirectory() ? await walk(`${p}${e.name}/`) : files.push(p + e.name); }; await walk('');
const core = files.filter(f => !/LICENSE|sw\.js|\/base\/\d/.test(f)), h = createHash('sha1'); for (const f of core) h.update(await readFile(`${D}/${f}`));
await writeFile(`${D}/sw.js`, (await readFile('src/app/sw.js', 'utf8')).replace('__VERSION__', h.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(['./', ...core])));
let n = 0; for (const f of files) n += (await stat(`${D}/${f}`)).size; console.log(`dist: ${files.length} files, ${(n / 1e6).toFixed(1)} MB`);
