import { Map as GLMap, Marker, setWorkerUrl, LngLatBounds, AttributionControl } from 'maplibre-gl';
import type { Journey, PlanResult, Request, TransitLeg } from '../engine/plan.ts';
import type { Hit } from '../engine/places.ts';
import { dataFile, setupTiles } from './basemap.ts';
import { icon, turnIcon } from './icons.ts';
import { CITIES, type CityDef, type Place } from './cities.ts';
import { FEEDS } from './live.ts';
import { LOOK, mapStyle } from './style.ts';
import { cityNow, clock, dayName, dur, leave, miles, mins, setTz, spanMin } from './time.ts';
import { type Status, Tracker } from './track.ts';
import { badge, detail, esc, isStreet, isTransit, results, short, title, why } from './view.ts';

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const app = $('#app'), body = $('#body'), sheet = $('#sheet'), hits = $('#hits');

// ---------------------------------------------------------------- worker
let wk: Worker, seq = 0; const waiting = new Map<number, [(v: any) => void, (e: any) => void]>();
const call = <T = any>(fn: string, ...args: any[]): Promise<T> => new Promise((ok, no) => { const id = ++seq; waiting.set(id, [ok, no]); wk.postMessage({ id, fn, args }); });
async function startWorker() {
  const code = await (await fetch('worker.js')).text(); wk = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  wk.onmessage = e => { const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id); e.data.err ? w[1](new Error(e.data.err)) : w[0](e.data.ok); };
}

// ---------------------------------------------------------------- state
const KEY = 'route.prefs.v1';
const prefs = { start: 'bike' as Request['start'], bike: 'own' as Request['bike'], rider: 'steady', stress: 3, cap: 0, kinds: ['bus', 'subway', 'rail', 'ferry'] as Request['kinds'], buffer: 60, lock: true, recent: [] as Place[], city: '' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* storage may be off */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* fine without */ } };
let C: CityDef = CITIES.find(c => c.id === prefs.city) ?? CITIES[0]!; const feed = () => FEEDS[C.id]!;
const S = {
  from: C.samples[0]![0] as Place | null, to: C.samples[0]![1] as Place | null, mode: 'now' as 'now' | 'at' | 'by', date: '', secs: 0,
  res: null as PlanResult | null, sel: null as Journey | null, view: 'plan' as 'plan' | 'detail' | 'prefs' | 'when' | 'city' | 'go', busy: false, err: '',
  open: new Set<string>(), whyEnd: 'off' as 'on' | 'off', analysis: null as any, field: '' as '' | 'from' | 'to', pickField: '' as '' | 'from' | 'to', live: 'off' as 'off' | 'on' | 'try', liveAt: 0, alerts: [] as string[], userPos: null as Place | null,
};
let meta: any, late = new Map<number, { late: number }>(), delayStore = new Map<string, { list: { at: number; late: number }[]; t: number }>();
const now = () => cityNow();
const bikeKind = () => prefs.bike === 'share' && !C.share ? 'own' as const : prefs.bike;
const request = (): Request => { const n = now(); return { from: S.from!, to: S.to!, date: S.mode === 'now' ? n.date : S.date, secs: S.mode === 'now' ? n.secs : S.secs, arriveBy: S.mode === 'by', start: prefs.start, bike: bikeKind(), rider: prefs.rider, stress: prefs.stress, cap: prefs.cap, kinds: prefs.kinds, buffer: prefs.buffer, lock: prefs.lock, epoch: Date.now() / 1000 + (S.mode === 'now' ? 0 : (Date.parse(S.date) - Date.parse(n.date)) / 1000 + S.secs - n.secs) }; };

// ---------------------------------------------------------------- map
let map: GLMap; const store: Record<string, any> = {}; const FC = (f: any[]) => ({ type: 'FeatureCollection', features: f });
const setData = (k: string, f: any[]) => { store[k] = FC(f); (map?.getSource(k) as any)?.setData(store[k]); };
const theme = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; };
const phone = () => app.dataset.layout === 'phone';
let marks: Marker[] = [], puck: Marker | null = null;
/** Without WebGL there is no map, but planning, times and directions still work: every map call becomes a no-op. */
const hasGL = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
const idle: any = new Proxy(() => {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : idle, apply: () => idle });
const noMarker = () => { const e = document.createElement('div'); e.innerHTML = '<span></span>'; return { getElement: () => e, setLngLat: () => {}, remove: () => {} } as unknown as Marker; };
function pin(p: { lat: number; lon: number }, html: string, cls: string, anchor: any = 'center') { if (!hasGL) return noMarker(); const e = document.createElement('div'); e.className = 'mk ' + cls; e.innerHTML = html; return new Marker({ element: e, anchor }).setLngLat([p.lon, p.lat]).addTo(map); }
function pad() { const h = app.clientHeight; return phone() ? { top: S.view === 'plan' ? $('#search').offsetHeight + 62 : 80, bottom: Math.min(h * 0.55, sheetPx()) + 30, left: 34, right: 46 } : { top: 70, bottom: 60, left: 60, right: 80 }; }
function fit(js: Journey[]) { const b = new LngLatBounds(); for (const j of js) for (const l of j.legs) if ('coords' in l) for (const c of l.coords) b.extend(c); if (!b.isEmpty()) map.fitBounds(b, { padding: pad(), duration: 700, maxZoom: 16, pitch: 0, bearing: 0 }); }
function draw(j: Journey | null, alts: Journey[] = []) {
  [...marks, ...labels].forEach(m => m.remove()); marks = []; labels = [];
  setData('alts', alts.filter(a => a !== j).flatMap(a => a.legs.filter(l => 'coords' in l).map((l: any) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.coords } }))));
  setData('trip', !j ? [] : j.legs.filter(l => 'coords' in l).map((l: any) => ({ type: 'Feature', properties: { k: l.type, color: l.color ?? '' }, geometry: { type: 'LineString', coordinates: l.coords } })));
  setData('calls', !j ? [] : j.legs.filter(isTransit).flatMap(l => l.stops.map(s => ({ type: 'Feature', properties: { name: s.name, color: l.color }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } }))));
  if (S.from) marks.push(pin(S.from, '', 'origin')); if (S.to) marks.push(pin(S.to, icon('pin'), 'dest', 'bottom'));
  if (j) tags(j.legs);
}
let labels: Marker[] = [];
function tags(legs: Journey['legs']) {
  labels.forEach(m => m.remove()); labels = []; const marks = labels;
  for (const l of legs) { if (isTransit(l)) { const a = l.stops[0]!, z = l.stops[l.stops.length - 1]!; marks.push(pin(a, `${badge(l)}<span>On ${clock(l.start, false)}</span>`, 'tag', 'bottom-left'), pin(z, `${badge(l)}<span>Off ${clock(l.end, false)}</span>`, 'tag', 'top-left')); } else if (l.type === 'dock') marks.push(pin(l, icon('bike'), 'spot')); else if (l.type === 'lock') marks.push(pin(l, icon('lock'), 'spot')); }
}
/** Vehicles glide towards their latest known position. */
const cars = new Map<string, { lat: number; lon: number; tl: number; to: number; route: number; trip: number }>(); let routeIdx = new Map<string, number>();
function feedCars(list: { id: string; lat: number; lon: number; route: number; trip: number }[]) { const seen = new Set<string>(); for (const c of list) { seen.add(c.id); const o = cars.get(c.id); if (!o || Math.hypot(o.lat - c.lat, o.lon - c.lon) > 0.02) cars.set(c.id, { lat: c.lat, lon: c.lon, tl: c.lat, to: c.lon, route: c.route, trip: c.trip }); else { o.tl = c.lat; o.to = c.lon; o.trip = c.trip; } } for (const k of cars.keys()) if (!seen.has(k)) cars.delete(k); }
function paintCars(ease = 0.3) {
  const j = go?.tr.j ?? S.sel ?? (S.view === 'plan' ? S.res?.journeys[0] : null), mine = new Set(j?.legs.filter(isTransit).map(l => l.route)), trips = new Set(j?.legs.filter(isTransit).map(l => l.trip)); const f: any[] = [];
  for (const c of cars.values()) { c.lat += (c.tl - c.lat) * ease; c.lon += (c.to - c.lon) * ease; const r = meta.routes[c.route]; if (!r) continue; const on = trips.has(c.trip); f.push({ type: 'Feature', properties: { color: '#' + r.color, text: '#' + r.text, name: r.short || short(r.long).slice(0, 2), on, dim: mine.size > 0 && !mine.has(c.route) }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } }); }
  f.sort((a, b) => +a.properties.on - +b.properties.on); setData('cars', f);
}

// ---------------------------------------------------------------- planning
let planId = 0;
async function plan(quiet = false) {
  if (!S.from || !S.to || !meta) { render(); return; } const id = ++planId; S.err = ''; if (!quiet) { S.busy = true; S.view = 'plan'; S.sel = null; render(); }
  try {
    const r = await call<PlanResult>('plan', request()); if (id !== planId) return; S.res = r; S.busy = false;
    if (r.note === 'outside') S.err = `Route covers ${C.area}. Pick two points inside the map.`;
    if (S.view === 'plan') { render(); const best = r.journeys[0] ?? r.bike; draw(best ?? null, r.journeys.slice(1)); if (!quiet && best) fit([best]); }
    if (!quiet) void refreshLive(true);
  } catch (e) { S.busy = false; S.err = 'Something went wrong working out that trip. Try again.'; console.error(e); render(); }
}
const today = () => (S.mode === 'now' || S.date === now().date);
/** Pull live predictions for the routes in play, correct the timetable, and plan again if it changes anything. */
let liveBusy = false;
async function refreshLive(replan: boolean) {
  if (S.live !== 'on' || !today() || liveBusy || go?.preview) return; const js = [...(S.res?.journeys ?? []), S.res?.transit, S.sel, go?.tr.j].filter(Boolean) as Journey[], ids = [...new Set(js.flatMap(j => j.legs.filter(isTransit).map(l => meta.routes[l.route].id as string)))]; if (!ids.length) return;
  liveBusy = true;
  try {
    const g0 = gen, delays = await feed().delays(ids, x => call('trips', x)), t = Date.now(); if (g0 !== gen) return; for (const [k, l] of delays) delayStore.set(k, { list: l, t }); for (const [k, v] of delayStore) if (t - v.t > 300000) delayStore.delete(k);
    await call('delays', [...delayStore].map(([k, v]) => [k, v.list])); const names = [...delayStore.keys()], places = await call<any[]>('trips', names); late = new Map(); names.forEach((n, i) => { const p = places[i]; if (p) late.set(p.trip, { late: delayStore.get(n)!.list[0]!.late }); }); S.liveAt = t;
    if (replan && S.view === 'plan' && S.mode === 'now') await plan(true); else if (S.view === 'detail') renderDetail(); status();
  } catch (e) { console.warn('live', e); } finally { liveBusy = false; }
}
async function open(id: string) {
  const r = S.res!; const j = [...r.journeys, r.bike, r.transit].find(x => x?.id === id); if (!j) return; await select(j); }
async function select(j: Journey) {
  S.sel = j; S.view = 'detail'; S.open.clear(); S.whyEnd = 'off'; S.alerts = []; S.analysis = null; render(); body.scrollTop = 0; setSheet('mid'); draw(j); fit([j]);
  const a = await call('analyse', j.id); if (S.sel !== j) return; S.analysis = a; if (a && S.whyEnd === 'off' && a.off.length < 3 && a.on.length > 2) S.whyEnd = 'on'; renderWhy();
  if (S.live === 'on') feed().alerts([...new Set(j.legs.filter(isTransit).map(l => meta.routes[l.route].id as string))]).then(x => { if (S.sel === j && x.length) { S.alerts = x; renderDetail(); } }).catch(() => {});
}

// ---------------------------------------------------------------- rendering
const seg = (k: string, v: string | number, opts: [string | number, string, string?][], label: string) => `<div class="seg" role="group" aria-label="${esc(label)}">${opts.map(([x, n, ic]) => `<button data-act="set" data-k="${k}" data-v="${x}" aria-pressed="${x === v}">${ic ? icon(ic) : ''}<span>${esc(n)}</span></button>`).join('')}</div>`;
const RIDER: Record<string, string> = { easy: 'Easy', steady: 'Steady', fast: 'Fast', ebike: 'E-bike' }, bikeName = (k: string) => k === 'share' ? C.share ?? '' : k === 'fold' ? 'Folding bike' : 'My bike';
function head() {
  const f = (k: 'from' | 'to') => { const e = $<HTMLInputElement>('#f-' + k); if (document.activeElement !== e) e.value = S[k]?.name ?? ''; }; f('from'); f('to');
  $('#starts').innerHTML = seg('start', prefs.start, [['bike', 'Bike', 'bike'], ['walk', 'Walk', 'walk'], ['bus', 'Bus', 'bus'], ['train', 'Train', 'subway']], 'Start by');
  $('#when').innerHTML = `${icon('clock')}<span>${S.mode === 'now' ? 'Leave now' : `${S.mode === 'at' ? '' : 'By '}${clock(S.secs)}${S.date === now().date ? '' : ', ' + (dayName(S.date, now().date) === 'Tomorrow' ? 'tomorrow' : dayName(S.date, now().date).replace(/^\w+ /, ''))}`}</span>`;
  $('#opts').innerHTML = `${icon('sliders')}<span>${bikeKind() === 'own' ? `My bike, ${RIDER[prefs.rider]!.toLowerCase()}` : bikeName(bikeKind())}</span>`;
}
function status() {
  const s = S.live === 'on' ? '<i class="dot on"></i>Live positions' : S.live === 'try' ? '<i class="dot"></i>Connecting' : '<i class="dot"></i>Timetable positions'; for (const e of document.querySelectorAll('.livestat')) e.innerHTML = s; for (const e of document.querySelectorAll('.cityname')) e.textContent = C.name;
}
const foot = () => { const n = meta; return `<div class="foot"><p>${S.live === 'on' ? `Vehicle positions and delays are live from ${esc(C.live)}.` : `Vehicles are drawn from the timetable: the live feed from ${esc(C.live)} can’t be reached from here.`} ${S.res && !S.res.exactDate ? 'This date is past the published timetable, so a typical week stands in.' : ''}</p><p>Compared every one of ${n.stats.stops.toLocaleString()} stops and ${n.stats.nodes.toLocaleString()} street corners in ${Math.round(S.res?.ms ?? 0)} ms, on this device.</p><p>${esc(n.sources)}</p></div>`; };
const width = () => Math.max(200, (phone() ? app.clientWidth : sheet.clientWidth) - 60);
function render() {
  head(); app.dataset.view = S.view; status();
  if (S.view === 'detail') return renderDetail(); if (S.view === 'prefs') return void (body.innerHTML = prefsHtml()); if (S.view === 'when') return void (body.innerHTML = whenHtml()); if (S.view === 'city') return void (body.innerHTML = cityHtml()); if (S.view === 'go') return;
  if (S.busy && !S.res) body.innerHTML = '<div class="empty"><h2>Comparing every stop</h2><div class="load"></div></div>';
  else if (S.err) body.innerHTML = `<div class="empty"><h2>${esc(S.err)}</h2></div>${samples()}`;
  else if (S.res && S.from && S.to) body.innerHTML = results(S.res, S.mode === 'by', width(), foot());
  else body.innerHTML = `<div class="empty"><h2>Where to?</h2><p>Set a start and an end above, or hold down on the map.</p></div>${samples()}`;
  body.classList.toggle('busy', S.busy);
}
const samples = () => `<h3>Try one</h3><div class="cards">${C.samples.map((s, i) => `<button class="card quiet" data-act="sample" data-k="${i}"><span class="nm">${esc(s[0].name)} to ${esc(s[1].name)}</span><span class="sub dim">${esc(s[2])}</span></button>`).join('')}</div>`;
function renderDetail() { if (!S.sel) return; const y = body.scrollTop; body.innerHTML = detail(S.sel, S.from!.name, S.to!.name, t => today() && S.live === 'on' ? late.get(t) : undefined, S.open, S.alerts); renderWhy(); body.scrollTop = y; }
function renderWhy() { const e = document.querySelector('#why'); if (e && S.sel) e.innerHTML = why(S.analysis, S.whyEnd, S.sel); }
function prefsHtml() {
  const g = (t: string, note: string, x: string) => `<fieldset><legend>${t}</legend>${x}${note ? `<p class="dim">${note}</p>` : ''}</fieldset>`; const k = (id: string, n: string) => `<button data-act="kind" data-v="${id}" aria-pressed="${prefs.kinds.includes(id as any)}">${icon(id)}<span>${n}</span></button>`;
  return `<div class="dhead"><button class="round" data-act="done" aria-label="Back">${icon('back')}</button><div><h1>Your ride</h1></div></div><div class="form">
  ${g('Bike', esc({ own: C.own, fold: C.fold, share: `Picks up and docks at ${C.share} stations with bikes and free docks right now.` }[bikeKind()]), seg('bike', bikeKind(), [['own', 'My bike'], ['fold', 'Folding'], ...(C.share ? [['share', C.share] as [string, string]] : [])], 'Bike'))}
  ${g('Pace', { easy: 'About 9 mph on the flat. Hills slow you down more.', steady: 'About 12 mph on the flat.', fast: 'About 16 mph on the flat.', ebike: 'About 15 mph, and hills barely matter.' }[prefs.rider]!, seg('rider', prefs.rider, [['easy', 'Easy'], ['steady', 'Steady'], ['fast', 'Fast'], ['ebike', 'E-bike']], 'Pace'))}
  ${g('Streets', { 2: 'Paths, protected lanes and quiet streets. You push the bike along anything busier.', 3: 'Keeps you off the busiest roads.', 4: 'Any street where bikes are legal.' }[prefs.stress]!, seg('stress', prefs.stress, [[2, 'Quiet only'], [3, 'No busy roads'], [4, 'Any street']], 'Streets'))}
  ${g('Longest single ride', '', `<div class="range"><input id="cap" type="range" min="5" max="65" step="5" value="${prefs.cap || 65}" aria-label="Longest single ride in minutes"><output>${prefs.cap ? prefs.cap + ' min' : 'No limit'}</output></div>`)}
  ${g('Time in hand at each stop', '', seg('buffer', prefs.buffer, [[30, '30 s'], [60, '1 min'], [120, '2 min'], [240, '4 min']], 'Time in hand'))}
  ${g('Take', '', `<div class="seg" role="group" aria-label="Vehicles">${k('bus', 'Bus')}${k('subway', C.rail)}${k('rail', 'Rail')}${k('ferry', 'Ferry')}</div>`)}
  ${bikeKind() === 'own' ? g('Locking up', 'Also offer trips where you leave the bike at a station rack and walk the end.', seg('lock', prefs.lock ? 1 : 0, [[1, 'Offer it'], [0, 'Keep my bike with me']], 'Locking up')) : ''}
  </div><div class="cta"><button class="primary" data-act="done">Show trips</button></div>`;
}
const cityHtml = () => `<div class="dhead"><button class="round" data-act="done" aria-label="Back">${icon('back')}</button><div><h1>City</h1></div></div><div class="cards main">${[C, ...CITIES.filter(c => c !== C)].map(c => `<button class="card" data-act="city" data-k="${c.id}"><span class="nm">${esc(c.name)}</span><span class="sub dim">${esc(c.area)}</span></button>`).join('')}</div>`;
function whenHtml() {
  const n = now(), d = S.date || n.date, s = S.mode === 'now' ? n.secs : S.secs, hm = `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
  return `<div class="dhead"><button class="round" data-act="done" aria-label="Back">${icon('back')}</button><div><h1>When</h1></div></div><div class="form"><fieldset><legend>Time</legend>${seg('mode', S.mode, [['now', 'Leave now'], ['at', 'Leave at'], ['by', 'Arrive by']], 'Time')}</fieldset>
  ${S.mode === 'now' ? '' : `<fieldset class="two"><label>Day<input id="date" type="date" value="${d}"></label><label>Time<input id="time" type="time" value="${hm}"></label></fieldset>`}<p class="dim">Times are ${esc(meta.city)} time. The timetable covers ${dayName(meta.dates[0], n.date)} to ${dayName(meta.dates[1], n.date)}, holidays included.</p></div><div class="cta"><button class="primary" data-act="done">Show trips</button></div>`;
}

// ---------------------------------------------------------------- sheet (phone)
let snap: 'peek' | 'mid' | 'full' = 'mid'; const sheetPx = (s = snap) => { const h = app.clientHeight; return s === 'peek' ? 150 : s === 'mid' ? Math.round(h * 0.46) : h - 56; };
function setSheet(s: typeof snap) { snap = s; app.style.setProperty('--sh', sheetPx() + 'px'); sheet.style.setProperty('--h', sheetPx() + 'px'); app.dataset.snap = s; }
{
  let y0 = 0, h0 = 0, on = false, moved = false; const grip = $('#grip');
  grip.addEventListener('pointerdown', e => { if (!phone()) return; on = true; moved = false; y0 = e.clientY; h0 = sheet.offsetHeight; grip.setPointerCapture(e.pointerId); sheet.classList.add('drag'); });
  grip.addEventListener('pointermove', e => { if (!on) return; if (Math.abs(e.clientY - y0) > 4) moved = true; sheet.style.setProperty('--h', Math.max(110, Math.min(app.clientHeight - 56, h0 + y0 - e.clientY)) + 'px'); });
  const end = () => { if (!on) return; on = false; sheet.classList.remove('drag'); if (!moved) return setSheet(snap === 'peek' ? 'mid' : snap === 'mid' ? 'full' : 'mid'); const h = sheet.offsetHeight; setSheet((['peek', 'mid', 'full'] as const).reduce((a, b) => Math.abs(sheetPx(b) - h) < Math.abs(sheetPx(a) - h) ? b : a)); };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
}

// ---------------------------------------------------------------- place entry
let hitList: (Hit | { kind: 'me' | 'map'; name: string; sub: string })[] = [], hitN = 0;
function showHits(field: 'from' | 'to', list: typeof hitList) {
  hitList = list; S.field = field; app.dataset.typing = '1'; hits.hidden = false;
  hits.innerHTML = list.map((h, i) => `<button data-act="hit" data-k="${i}">${icon(h.kind === 'me' ? 'locate' : h.kind === 'station' ? 'subway' : 'pin')}<span><b>${esc(h.name)}</b><small>${esc(h.sub)}</small></span></button>`).join('') || '<p class="dim">Nothing by that name in the area. Try a street address or a landmark.</p>';
}
const closeHits = () => { hits.hidden = true; delete app.dataset.typing; S.field = ''; head(); };
const start0 = (field: 'from' | 'to') => showHits(field, [{ kind: 'me' as const, name: 'My location', sub: 'Uses this device’s GPS' }, { kind: 'map' as const, name: 'Choose on the map', sub: 'Tap a spot' }, ...prefs.recent.filter(inBox).map(r => ({ ...r, kind: 'place' as const, sub: 'Recent' })), ...C.samples.map(s => ({ ...s[field === 'from' ? 0 : 1], kind: 'place' as const, sub: 'Example' }))].slice(0, 8));
for (const f of ['from', 'to'] as const) {
  const e = $<HTMLInputElement>('#f-' + f); e.addEventListener('focus', () => { e.select(); start0(f); }); e.addEventListener('click', () => { if (S.field !== f) start0(f); });   // tapping an already focused field reopens the list
  e.addEventListener('input', async () => { const n = ++hitN; if (!e.value.trim()) return start0(f); const c = S.userPos ?? S.from ?? C.near, r = await call('search', e.value, c); if (n === hitN && document.activeElement === e) showHits(f, r); });
  e.addEventListener('keydown', k => { if (k.key === 'Enter' && hitList.length) { k.preventDefault(); const i = hitList.findIndex(h => h.kind !== 'me' && h.kind !== 'map'); void pickHit(i < 0 ? 0 : i); } if (k.key === 'Escape') { e.blur(); closeHits(); } });
}
document.addEventListener('pointerdown', e => { if (S.field && !(e.target as Element).closest('#search, #hits')) closeHits(); });
function setPlace(f: 'from' | 'to', p: Place) { S[f] = p; if (p.name !== 'My location' && !C.samples.some(s => s[0].name === p.name || s[1].name === p.name)) { prefs.recent = [p, ...prefs.recent.filter(r => r.name !== p.name)].slice(0, 4); save(); } S.res = null; void plan(); }
async function pickHit(i: number) {
  const h = hitList[i], f = S.field as 'from' | 'to'; if (!h || !f) return; (document.activeElement as HTMLElement)?.blur(); closeHits();
  if (h.kind === 'me') { const p = await locate(); if (p) setPlace(f, p); } else if (h.kind === 'map') { S.pickField = f; toast('Tap the map to set ' + (f === 'from' ? 'your start' : 'your destination')); setSheet('peek'); } else setPlace(f, { name: h.name, lat: (h as Hit).lat, lon: (h as Hit).lon });
}
let toastT = 0; function toast(s: string) { const e = $('#toast'); e.textContent = s; e.hidden = false; clearTimeout(toastT); toastT = window.setTimeout(() => { e.hidden = true; }, 4200); }
const inBox = (p: { lat: number; lon: number }) => { if (!meta) return false; const [a, b, c, d] = meta.box; return p.lat > a && p.lat < c && p.lon > b && p.lon < d; };
function locate(): Promise<Place | null> {
  return new Promise(ok => { if (!navigator.geolocation) { toast('This device has no location service. Type an address instead.'); return ok(null); }
    navigator.geolocation.getCurrentPosition(p => { const q = { lat: p.coords.latitude, lon: p.coords.longitude, name: 'My location' }; if (!inBox(q)) { const o = CITIES.find(x => x !== C && Math.hypot(x.near.lat - q.lat, x.near.lon - q.lon) < 0.3); toast(o ? `You’re in ${o.name}. Switch city at the top.` : `You’re outside the ${C.name} area this demo covers.`); return ok(null); } S.userPos = q; ok(q); }, () => { toast('Location isn’t available here. Type an address, or hold down on the map.'); ok(null); }, { enableHighAccuracy: true, timeout: 9000 }); });
}

// ---------------------------------------------------------------- going: live guidance or a preview at speed
interface Go { tr: Tracker; preview: boolean; t: number; speed: number; last: number; watch: number; ui: number; check: number; busy: boolean; offer: Journey | null; held: string; delayed: number | null; follow: boolean; cam: { lon: number; lat: number; brg: number; z: number } | null; story: string; began: number; settled: boolean }
let go: Go | null = null;
const goNow = () => go!.preview ? go!.t : now().secs + (go!.tr.legs[0]!.start - now().secs > 80000 ? 86400 : 0);
async function startGo(preview: boolean) {
  const j = S.sel!; let first: Place | null = null; if (!preview) { first = await locate(); if (!first) { toast('No GPS here, so this is a preview of the ride.'); preview = true; } }
  go = { tr: new Tracker(j), preview, t: j.depart - 15, speed: 10, last: performance.now(), watch: 0, ui: 0, check: 0, busy: false, offer: null, held: '', delayed: null, follow: true, cam: null, story: '', began: j.depart, settled: false };
  S.view = 'go'; app.dataset.view = 'go'; goShell(); closeHits(); marks.filter(m => m.getElement().classList.contains('origin')).forEach(m => m.remove());
  puck?.remove(); puck = pin(S.from!, '<span class="cone"></span><span class="disc"></span>', 'puck'); map.setLayoutProperty('block3d', 'visibility', 'visible'); map.setLayoutProperty('building', 'visibility', 'none');
  if (!preview) { const on = (p: { lat: number; lon: number }, b = 0) => { if (go && !go.preview) go.tr.locate({ ...p, brg: b }, goNow()); }; on(first!); go.watch = navigator.geolocation.watchPosition(p => on({ lat: p.coords.latitude, lon: p.coords.longitude }, p.coords.heading ?? 0), () => {}, { enableHighAccuracy: true, maximumAge: 2000 }); try { await (navigator as any).wakeLock?.request('screen'); } catch { /* optional */ } }
  (window as any).RouteNative?.keepAwake(true);
  requestAnimationFrame(frame);
}
function endGo() {
  if (!go) return; if (go.watch) navigator.geolocation.clearWatch(go.watch); const was = go; go = null; (window as any).RouteNative?.keepAwake(false); puck?.remove(); puck = null; if (was.preview) void call('clearDelays').then(() => refreshLive(false));
  map.setLayoutProperty('block3d', 'visibility', 'none'); map.setLayoutProperty('building', 'visibility', 'visible'); $('#gotop').innerHTML = ''; $('#gobot').innerHTML = ''; S.view = 'detail'; render(); draw(S.sel); fit([S.sel!]); void tickCars();
}
function frame(ts: number) {
  if (!go) return; const g = go, dt = Math.min(0.5, (ts - g.last) / 1000); g.last = ts; if (g.preview && !g.offer) g.t += dt * g.speed; const t = goNow(); if (g.preview) g.tr.tick(t);
  const s = g.tr.status(t); puck!.setLngLat([s.pos.lon, s.pos.lat]);
  const moving = s.phase === 'street' || s.phase === 'aboard', c = g.cam ?? (g.cam = { lon: s.pos.lon, lat: s.pos.lat, brg: s.pos.brg, z: 16 }), k = 1 - Math.exp(-dt * 5), kb = 1 - Math.exp(-dt * (g.preview ? 1.6 : 3)); c.lon += (s.pos.lon - c.lon) * k; c.lat += (s.pos.lat - c.lat) * k; if (moving) c.brg += (((s.pos.brg - c.brg + 540) % 360) - 180) * kb; const z = s.phase === 'aboard' ? 14.6 : g.speed > 10 ? 15.3 : 16.2; c.z += (z - c.z) * kb;
  if (g.follow) map.jumpTo({ center: [c.lon, c.lat], bearing: c.brg, zoom: c.z, pitch: 52, padding: phone() ? { top: 210, bottom: 150, left: 0, right: 0 } : { top: 180, bottom: 0, left: 0, right: 0 } });
  (puck!.getElement().firstChild as HTMLElement).style.transform = `rotate(${s.pos.brg - map.getBearing()}deg)`; puck!.getElement().classList.toggle('still', !moving);
  if (ts - g.ui > 220) { g.ui = ts; goUi(s, t); }
  // look for something better: after any disruption in a preview, every 20 s when live, at once if well off the route
  if (!g.busy && !g.offer && s.phase !== 'done' && ts - g.check > (g.preview ? 2500 : g.tr.lost > 5 ? 3000 : 20000) && (!g.preview || g.delayed !== null)) { g.check = ts; void recheck(s); }
  requestAnimationFrame(frame);
}
async function recheck(s: Status) {
  const g = go!; g.busy = true; const tr = g.tr;
  try {
    if (!g.preview) await refreshLive(false); const T = tr.legs.filter(isTransit), times = await call<(number[] | null)[]>('times', T.map(l => ({ pat: l.pat, trip: l.trip, shift: l.shift }))); if (go !== g || g.tr !== tr) return; const t = goNow(), ok = tr.retime(times, t), st = tr.status(t); if (st.phase === 'done') return; tags(tr.legs);
    const l = tr.legs[tr.cur]!, bike = tr.hasBike(), foot = !bike && bikeKind() !== 'share', base = request(); if (bikeKind() === 'share' && bike && isStreet(l)) return;       // finish at the dock first
    const r: Request = { ...base, from: { ...st.pos, name: 'Where you are' }, date: S.mode === 'now' ? base.date : S.date, secs: t, arriveBy: false, start: bike || bikeKind() === 'share' ? 'bike' : 'walk', ...(foot ? { bike: 'own', lock: false } : {}) };
    if (foot) return void (ok || (g.story = 'You’ll miss your connection. The next one is on the timetable below.'));
    const ab = st.phase === 'aboard' && isTransit(l) ? { pat: l.pat, trip: l.trip, shift: l.shift, board: l.board, next: l.board + st.stopIdx + 1 } : undefined, best = await call<Journey | null>('onward', r, ab); if (go !== g || g.tr !== tr || !best) return;
    const eta = tr.legs[tr.legs.length - 1]!.end, gain = eta - best.arrive, key = best.key; if (tr.lost > 5 && !g.preview) return adopt(best, false);
    if (key !== g.held && (!ok || gain > 75) && !same(best, tr)) { g.offer = best; g.story = pitch(best, tr, ok, gain, st); goUi(st, t); }
    else if (g.delayed !== null && ok && !g.settled) { const c = tr.legs.slice(tr.cur).find(isTransit); g.story = c ? `Checked every other way: staying with the ${short(c.name)} is still best. Arrive ${clock(eta)}.` : ''; }
  } catch (e) { console.warn(e); } finally { g.busy = false; }
}
const seqOf = (ls: Journey['legs']) => ls.filter(isTransit).map(l => `${l.trip}:${l.board === undefined ? '' : l.stops[l.stops.length - 1]!.stop}`).join('|');
const same = (b: Journey, tr: Tracker) => seqOf(b.legs) === seqOf(tr.legs.slice(tr.cur));
function pitch(b: Journey, tr: Tracker, ok: boolean, gain: number, st: Status) {
  const T = b.legs.filter(isTransit), cur = tr.legs.slice(tr.cur).find(isTransit), by = gain >= 60 ? `, ${mins(gain)} min sooner than staying with the plan` : '', at = clock(b.arrive); if (!T.length) return `Skip the ${cur ? short(cur.name) : 'next vehicle'} and ride the rest. Arrive ${at}${by}.`; const a = T[0]!, z = a.stops[a.stops.length - 1]!;
  if (cur && a.trip === cur.trip) return `${ok ? `The ${short(a.name)} is slowing down.` : 'Your connection won’t hold.'} Get off at ${z.name} and ride from there. Arrive ${at}${by}.`;
  return `The ${cur ? short(cur.name) : 'next one'} is running late. Take the ${short(a.name)} from ${a.stops[0]!.name} instead. Arrive ${at}${by}.`;
}
function adopt(j: Journey, tell = true) { const g = go!; S.sel = j; g.tr = new Tracker(j); g.tr.gps = !g.preview; g.offer = null; g.held = ''; g.story = ''; g.settled = true; g.check = performance.now(); draw(j); marks.filter(m => m.getElement().classList.contains('origin')).forEach(m => m.remove()); if (tell) toast('New plan. Arrive ' + clock(j.arrive)); }
async function disrupt() {
  const g = go!; const tr = g.tr, t = goNow(), s = tr.status(t); if (g.delayed !== null) { await call('delayTrip', g.delayed, null); g.delayed = null; g.held = ''; g.story = ''; const T = tr.legs.filter(isTransit); tr.retime(await call('times', T.map(l => ({ pat: l.pat, trip: l.trip, shift: l.shift }))), t); return toast('Delay cleared'); }
  const l = s.phase === 'aboard' ? tr.legs[tr.cur] as TransitLeg : s.next; if (!l) return toast('No more vehicles on this trip'); let list: { at: number; late: number }[];
  if (s.phase === 'aboard') { list = []; for (let i = l.board + s.stopIdx + 2, n = 1; i < l.all.length; i++, n++) list.push({ at: i, late: Math.min(1200, n * 150) }); if (!list.length) list = [{ at: l.board + s.stopIdx + 1, late: 300 }]; list.unshift({ at: 0, late: 0 }); /* stops already passed keep their times */ } else list = [{ at: 0, late: 480 }];
  await call('delayTrip', l.trip, list); g.delayed = l.trip; g.held = ''; g.settled = false; g.check = 0; toast(s.phase === 'aboard' ? `Traffic ahead of the ${short(l.name)}` : `The ${short(l.name)} is now 8 min late`);
}
function goUi(s: Status, t: number) {
  const g = go!; if (!g) return; const l = g.tr.legs[g.tr.cur]!, N = s.next; let ic = 'flag', big = '', sub = '';
  if (s.phase === 'done') { g.story = ''; g.offer = null; big = 'You’re here'; sub = `${spanMin(g.began, g.tr.legs[g.tr.legs.length - 1]!.end)} min door to door`; }
  else if (s.phase === 'before') { ic = 'clock'; big = `Leave at ${leave(l.start)}`; sub = l.start - t > 60 ? `${mins(l.start - t)} min from now` : 'Time to go'; }
  else if (s.phase === 'street' && isStreet(l)) { const nx = l.steps[s.step + 1]; ic = nx ? turnIcon(nx.turn) : l.type === 'ride' ? 'bike' : 'walk'; big = nx ? nx.text : `Arrive at ${l.to}`; sub = `in ${miles(s.toStep)}`; }
  else if (s.phase === 'wait' && N) { ic = N.kind; big = `${short(N.name)} toward ${N.head}`; sub = N.start - t < 45 ? 'Arriving now' : `Leaves in ${mins(N.start - t)} min, at ${clock(N.start)}`; }
  else if (s.phase === 'aboard' && isTransit(l)) { ic = l.kind; const z = l.stops[l.stops.length - 1]!; big = s.stopsLeft <= 1 ? `Get off next: ${z.name}` : `Get off at ${z.name}`; sub = s.stopsLeft <= 1 ? `in ${dur(l.end - t)}` : `${s.stopsLeft} stops, ${dur(l.end - t)}`; }
  else { ic = l.type === 'dock' ? 'dock' : l.type === 'lock' ? 'lock' : 'walk'; big = l.type === 'dock' ? (l.take ? `Take a bike at ${l.name}` : `Dock at ${l.name}`) : l.type === 'lock' ? `Lock up at ${l.name}` : l.type === 'station' ? (l.into ? `Go through ${l.name} station` : `Leave ${l.name} station`) : `Change at ${'name' in l ? l.name : ''}`; sub = l.end > t ? `about ${dur(l.end - t)}` : ''; }
  const sp = s.spare, hand = N && s.phase !== 'done' && s.phase !== 'aboard' && s.phase !== 'wait' && sp !== null ? (sp < 0 ? `<span class="hand bad">${icon('warn')}${mins(-sp)} min short for the ${esc(short(N.name))}</span>` : `<span class="hand${sp < 45 ? ' tight' : ''}">${badge(N)} ${clock(N.start, false)}<b>${sp < 45 ? 'just in time' : mins(sp) + ' min in hand'}</b></span>`) : '';
  put('#gt-turn', `${icon(ic)}<div><b>${esc(big)}</b><span>${esc(sub)}</span></div>`); put('#gt-hand', hand);
  put('#gt-offer', g.offer ? `<div class="offer"><p>${esc(g.story)}</p><div><button data-act="switch" class="primary">Switch</button><button data-act="keep" class="second">Keep the plan</button></div></div>` : g.story ? `<div class="offer"><p>${esc(g.story)}</p></div>` : '');
  const done = s.phase === 'done', eta = done ? g.tr.legs[g.tr.legs.length - 1]!.end : s.eta, T0 = g.tr.legs[0]!.start;
  $('#gb-bar').style.width = (100 * Math.max(0, Math.min(1, (t - T0) / Math.max(1, eta - T0)))).toFixed(1) + '%';
  put('#gb-eta', `<b>${clock(eta, false)}</b><span>${done ? 'Arrived' : `${dur(eta - t)} to go`}</span>`); put('#gb-follow', g.follow ? '' : `<button class="round" data-act="follow" aria-label="Follow me again">${icon('locate')}</button>`); put('#gb-end', done ? 'Done' : 'End');
  put('#gb-clock', g.preview ? `Preview ${clock(t, false)}` : s.offRoute > 45 ? 'Off the route' : 'Following your location');
  put('#gb-sim', !g.preview ? '<span class="livestat"></span>' : `<div class="seg" role="group" aria-label="Preview speed">${[1, 10, 30].map(v => `<button data-act="speed" data-v="${v}" aria-pressed="${g.speed === v}">${v}×</button>`).join('')}</div>${done ? '' : `<button class="second" data-act="disrupt">${icon('traffic')}${g.delayed === null ? 'Add a delay' : 'Clear delay'}</button>`}`); if (!g.preview) status();
}
const shown = new WeakMap<Element, string>(); function put(q: string, h: string) { const e = document.querySelector(q); if (e && shown.get(e) !== h) { shown.set(e, h); e.innerHTML = h; } }
const goShell = () => { $('#gotop').innerHTML = '<div class="turn" id="gt-turn"></div><div id="gt-hand"></div><div id="gt-offer"></div>'; $('#gobot').innerHTML = '<div class="track"><i id="gb-bar"></i></div><div class="etarow"><div id="gb-eta"></div><span id="gb-follow"></span><button class="second" data-act="end" id="gb-end"></button></div><div class="sim"><span id="gb-clock"></span><span id="gb-sim"></span></div>'; };

// ---------------------------------------------------------------- actions
document.addEventListener('click', async e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-act]'); if (!b) return; const { act, k, v, id } = b.dataset as Record<string, string>;
  if (act === 'open') void open(id!); else if (act === 'back') { S.view = 'plan'; S.sel = null; setSheet('mid'); render(); draw(S.res?.journeys[0] ?? S.res?.bike ?? null, S.res?.journeys.slice(1)); const x = S.res?.journeys[0] ?? S.res?.bike; if (x) fit([x]); }
  else if (act === 'hit') void pickHit(+k!); else if (act === 'sample') { const s = C.samples[+k!]!; S.from = s[0]; S.to = s[1]; S.res = null; void plan(); }
  else if (act === 'swap') { [S.from, S.to] = [S.to, S.from]; S.res = null; void plan(); }
  else if (act === 'when') { S.view = S.view === 'when' ? 'plan' : 'when'; if (!S.date) { S.date = now().date; S.secs = now().secs; } if (S.view === 'when') setSheet('mid'); render(); } else if (act === 'opts') { S.view = S.view === 'prefs' ? 'plan' : 'prefs'; if (S.view === 'prefs') setSheet('full'); render(); }
  else if (act === 'done') { setSheet('mid'); S.res = null; void plan(); }
  else if (act === 'cities') { S.view = S.view === 'city' ? 'plan' : 'city'; setSheet('mid'); render(); } else if (act === 'city') { if (k === C.id) { S.view = 'plan'; render(); } else void loadCity(CITIES.find(c => c.id === k)!); }
  else if (act === 'set') {
    if (k === 'mode') { S.mode = v as any; if (v !== 'now' && !S.date) { S.date = now().date; S.secs = now().secs; } render(); return; }
    const num = k === 'stress' || k === 'buffer' || k === 'lock'; (prefs as any)[k!] = k === 'lock' ? v === '1' : num ? +v! : v; save(); if (k === 'start') { S.res = null; void plan(); } else render();
  } else if (act === 'kind') { const x = v as any, on = prefs.kinds.includes(x); prefs.kinds = on ? prefs.kinds.filter(y => y !== x) : [...prefs.kinds, x]; if (!prefs.kinds.length) prefs.kinds = ['bus']; save(); render(); }
  else if (act === 'toggle') { S.open.has(k!) ? S.open.delete(k!) : S.open.add(k!); renderDetail(); } else if (act === 'why') { S.whyEnd = k as any; renderWhy(); }
  else if (act === 'stop') { const p = +b.dataset.pos!, j = await call<Journey | null>('rebuild', S.sel!.id, b.dataset.end === 'on' ? p : undefined, b.dataset.end === 'off' ? p : undefined); if (j) { const y = body.scrollTop; await select(j); body.scrollTop = y; toast(`${spanMin(j.depart, j.arrive)} min with that stop, arriving ${clock(j.arrive)}`); } else toast('No way to make that stop work'); }
  else if (act === 'go') void startGo(false); else if (act === 'preview') void startGo(true); else if (act === 'end') endGo(); else if (act === 'speed') go!.speed = +v!; else if (act === 'disrupt') void disrupt(); else if (act === 'follow') { go!.follow = true; go!.cam = null; }
  else if (act === 'switch') { if (go?.offer) adopt(go.offer); } else if (act === 'keep') { if (go?.offer) { go.held = go.offer.key; go.offer = null; go.story = ''; } }
  else if (act === 'locate') { if (go) { go.follow = true; go.cam = null; return; } const p = await locate(); if (p) { S.from = p; map.flyTo({ center: [p.lon, p.lat], zoom: 15 }); S.res = null; void plan(); } }
  else if (act === 'frame') { app.classList.toggle('framed'); document.documentElement.classList.toggle('stage', app.classList.contains('framed')); layout(); const j = S.sel ?? S.res?.journeys[0] ?? S.res?.bike; if (j && !go) setTimeout(() => fit([j]), 80); }
  else if (act === 'pinfrom' || act === 'pinto') { const p = menuAt!; closeMenu(); const name = await call<string>('nameAt', p); setPlace(act === 'pinfrom' ? 'from' : 'to', { ...p, name }); }
});
document.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'cap') { prefs.cap = +t.value >= 65 ? 0 : +t.value; save(); (t.nextElementSibling as HTMLElement).textContent = prefs.cap ? prefs.cap + ' min' : 'No limit'; } });
document.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.id === 'date' && t.value) { S.date = t.value; head(); } if (t.id === 'time' && t.value) { const [h, m] = t.value.split(':').map(Number); S.secs = h! * 3600 + m! * 60; head(); } });
/** The phone's back button: step out of whatever is open, and say whether there was anything to step out of. */
(window as any).routeBack = () => { if (S.field) { (document.activeElement as HTMLElement)?.blur(); closeHits(); return true; } if (!menu.hidden) { closeMenu(); return true; } if (go) { endGo(); return true; } if (S.view === 'detail') { ($('[data-act=back]')).click(); return true; } if (S.view !== 'plan') { ($('[data-act=done]')).click(); return true; } return false; };
let menuAt: { lat: number; lon: number } | null = null; const menu = $('#menu'); const closeMenu = () => { menu.hidden = true; };
function openMenu(x: number, y: number, p: { lat: number; lon: number }) { if (go) return; if (!inBox(p)) return toast('That’s outside the area this demo covers.'); menuAt = p; menu.hidden = false; const w = app.clientWidth; menu.style.left = Math.max(8, Math.min(w - 190, x)) + 'px'; menu.style.top = Math.max(8, y) + 'px'; }

// ---------------------------------------------------------------- layout, theme, vehicles, boot
function layout() { const p = app.clientWidth < 820; app.dataset.layout = p ? 'phone' : 'desk'; setSheet(snap); $('#frame').innerHTML = icon('phone') + '<span>Phone view</span>'; if (S.res && S.view === 'plan') render(); map?.resize(); }
let gen = 0;      // goes up on every city change, so late answers about the old city are dropped
async function tickCars() {
  if (document.hidden && !go || !meta) return; const g = gen;
  if (S.live === 'on' && !go?.preview) return; const t = go?.preview ? go.t : now().secs, v = await call<any[]>('vehicles', t); if (g !== gen) return; feedCars(v.map(x => ({ id: 't' + x[0], trip: x[0], route: x[1], lat: x[2], lon: x[3] })));
}
async function tickLive() {
  if (S.live !== 'on' || document.hidden || go?.preview) return; const g = gen;
  try { const v = await feed().vehicles(), known = await call<any[]>('trips', v.map(x => x.trip)); if (go?.preview || g !== gen) return; feedCars(v.flatMap((x, i) => { const r = known[i]?.route ?? routeIdx.get(x.route); return r === undefined || !inBox(x) ? [] : [{ id: x.id, route: r, trip: known[i]?.trip ?? -1, lat: x.lat, lon: x.lon }]; })); } catch { if (g === gen) { S.live = 'off'; status(); } }
}
async function connect() {
  const g = gen, F = feed(); S.live = 'try'; status(); let ok = false; try { await F.vehicles(); ok = true; } catch { /* timetable it is */ } if (g !== gen) return; S.live = ok ? 'on' : 'off'; status();
  if (ok) { cars.clear(); await tickLive(); void F.closures().then(x => g === gen ? call('closures', x) : 0).then(n => { if (n && g === gen && S.view === 'plan' && S.res) void plan(true); }).catch(() => {}); F.docks?.().then(d => { if (g !== gen) return; setDocks(d); return call('docks', d); }).catch(() => {}); if (S.view === 'plan' && S.res) { render(); void refreshLive(true); } } else if (S.view === 'plan' && S.res) render();
}
function setDocks(l?: Record<string, any>) { setData('docks', bikeKind() !== 'share' ? [] : meta.docks.map((d: any) => ({ type: 'Feature', properties: { bikes: l?.[d.id]?.bikes ?? d.bikes }, geometry: { type: 'Point', coordinates: [d.lon, d.lat] } }))); }
const CREDIT = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://openfreemap.org">OpenFreeMap</a> · <a href="https://openmaptiles.org">OpenMapTiles</a>';
const say = (n: number) => { $('#loading i').style.width = n + '%'; };
async function loadCity(c: CityDef, ends?: [Place, Place]) {
  const g = ++gen; if (go) endGo(); C = c; prefs.city = c.id; save(); delete app.dataset.ready; say(4); $('#loading p').textContent = `Loading every street and timetable in ${c.name}`;
  meta = null; cars.clear(); late = new Map(); delayStore.clear(); S.live = 'off'; Object.assign(S, { res: null, sel: null, view: 'plan', err: '', userPos: null, from: (ends ?? c.samples[0]!)[0], to: (ends ?? c.samples[0]!)[1] }); marks.concat(labels).forEach(m => m.remove()); for (const k of Object.keys(store)) setData(k, []);
  const [city, idx] = await Promise.all([dataFile(`data/${c.id}/city.bin`, x => say(8 + 70 * x), c.size), fetch(`data/${c.id}/base/index.json`).then(r => r.json())]); if (g !== gen) return;
  setupTiles(c.id, idx); const m: any = await call('init', city); if (g !== gen) return; meta = m; setTz(m.tz); routeIdx = new Map(m.routes.map((r: any, i: number) => [r.id, i])); say(92);
  const n = now(); S.mode = 'now'; S.date = n.date; S.secs = n.secs; if (n.secs > 0.4 * 3600 && n.secs < 4.6 * 3600) { S.mode = 'at'; S.secs = 8 * 3600; }   // few buses run in the small hours
  const p = new URLSearchParams(location.search); if (p.has('at')) { const [d, h] = p.get('at')!.split('T'); S.mode = 'at'; S.date = d!; const [x, y] = h!.split(':').map(Number); S.secs = x! * 3600 + y! * 60; }
  const [s, w, no, e] = m.box; map.setMaxBounds([[w - 0.12, s - 0.08], [e + 0.12, no + 0.08]]); map.setStyle(mapStyle(LOOK[theme()], CREDIT, C.id)); map.jumpTo({ center: [c.near.lon, c.near.lat], zoom: 11.5, pitch: 0, bearing: 0 });
  await call('day', n.date); say(100); app.dataset.ready = '1'; head(); void plan(); void connect(); setDocks();
  void call('lines').then((l: any[]) => { if (g === gen) setData('lines', l.map(x => { const q = []; for (let i = 0; i < x.pts.length; i += 2) q.push([x.pts[i + 1], x.pts[i]]); return { type: 'Feature', properties: { color: '#' + m.routes[x.route].color, kind: x.kind }, geometry: { type: 'LineString', coordinates: q } }; })); });
  dataFile(`data/${c.id}/places.bin`).then(x => g === gen ? call('places', x) : 0).catch(() => toast('Search didn’t load. You can still hold down on the map to pick places.')); void tickCars();
}
async function boot() {
  document.querySelectorAll<HTMLElement>('[data-ic]').forEach(e => { e.innerHTML = icon(e.dataset.ic!) + e.innerHTML; }); document.querySelectorAll<HTMLElement>('[data-ic2]').forEach(e => { e.innerHTML += icon(e.dataset.ic2!); }); const p = new URLSearchParams(location.search); if (p.has('phone')) app.classList.add('framed'); const want = CITIES.find(c => c.id === p.get('city')); if (want) C = want; layout(); render();
  new ResizeObserver(layout).observe(app); setWorkerUrl(new URL('vendor/maplibre-gl-worker.mjs', document.baseURI).href);
  await Promise.all([startWorker(), Promise.all(['500 13px "Barlow Semi Condensed"', '700 13px "Barlow Semi Condensed"', '500 16px Barlow', '13px "Barlow Semi Condensed Bold"'].map(f => document.fonts.load(f))).catch(() => {})]);
  if (!hasGL) { map = idle; $('#map').innerHTML = '<p>The map needs WebGL, which is switched off in this browser. Planning, times and directions still work.</p>'; } else map = new GLMap({ container: 'map', style: { version: 8, sources: {}, layers: [] }, center: [C.near.lon, C.near.lat], zoom: 11.5, minZoom: 9.5, maxZoom: 18.5, attributionControl: false, fadeDuration: 150 });
  if (hasGL) map.addControl(new AttributionControl({ compact: true }), 'bottom-right'); map.once('idle', () => { if (phone()) document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'); });
  map.on('style.load', () => { for (const k of Object.keys(store)) (map.getSource(k) as any)?.setData(store[k]); }); const restyle = () => { if (meta) map.setStyle(mapStyle(LOOK[theme()], CREDIT, C.id)); }; matchMedia('(prefers-color-scheme: dark)').addEventListener('change', restyle); new MutationObserver(restyle).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  map.on('contextmenu', x => openMenu(x.point.x, x.point.y, { lat: x.lngLat.lat, lon: x.lngLat.lng })); map.on('click', async x => { closeMenu(); if (S.pickField) { const f = S.pickField, q = { lat: x.lngLat.lat, lon: x.lngLat.lng }; if (!inBox(q)) return toast('That’s outside the area this demo covers.'); S.pickField = ''; setSheet('mid'); setPlace(f, { ...q, name: await call('nameAt', q) }); } });
  let hold = 0; map.on('touchstart', x => { clearTimeout(hold); if (x.points.length === 1) hold = window.setTimeout(() => openMenu(x.point.x, x.point.y, { lat: x.lngLat.lat, lon: x.lngLat.lng }), 550); }); for (const k of ['touchmove', 'touchend', 'movestart'] as const) map.on(k as any, () => clearTimeout(hold)); map.on('dragstart', () => { if (go) go.follow = false; closeMenu(); });
  $('#zin').onclick = () => map.zoomIn(); $('#zout').onclick = () => map.zoomOut();
  await loadCity(C);
  setInterval(tickCars, 1000); setInterval(() => { if (meta) paintCars(); }, 200); setInterval(tickLive, 12000); setInterval(() => { if (S.view === 'plan' && S.mode === 'now' && !S.busy && !S.field && !document.hidden) void refreshLive(false).then(() => plan(true)); }, 45000); setInterval(() => { if (S.live === 'off' && !document.hidden && meta) void connect(); }, 120000);
  (window as any).route = { S, loadCity, get C() { return C; }, get go() { return go; }, map, call };
}
boot().catch(e => { console.error(e); $('#loading').innerHTML = '<p>Route couldn’t start. Check the connection and open it again.</p>'; });
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !(window as any).RouteNative) navigator.serviceWorker.register('sw.js').catch(() => {});
