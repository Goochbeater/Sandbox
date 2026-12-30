/** HTML for the panel. Pure functions of data; every value from outside goes through esc(). */
import type { Journey, Leg, PlanResult, StreetLeg, TransitLeg } from '../engine/plan.ts';
import { icon, turnIcon } from './icons.ts';
import { clock, dur, leave, miles, mins, spanMin } from './time.ts';
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const hex = (c: string) => /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#777777';
export const isTransit = (l: Leg): l is TransitLeg => l.type === 'transit';
export const isStreet = (l: Leg): l is StreetLeg => l.type === 'ride' || l.type === 'walk' || l.type === 'push';
export const badge = (l: { name: string; color: string; text: string; kind?: string }) => `<span class="badge" style="background:${hex(l.color)};color:${hex(l.text)}">${esc(short(l.name))}</span>`;
export const short = (n: string) => n.replace(/^(\w{3,}) Line$/, '$1').replace(/^(\w+)\/.*$/, '$1');
const FAC = ['Off-street path', 'Protected lane', 'Painted lane', 'Quiet street', 'Shared street', 'Busy road', 'Push the bike', 'Stairs'];
/** Off-street and protected riding is solid; the busier it gets, the more the bar breaks up. */
const facClass = (f: number) => f <= 1 ? 'f0' : f === 2 ? 'f1' : f === 3 ? 'f2' : f === 4 ? 'f3' : f === 5 ? 'f4' : 'f5';

export function strip(j: Journey, t0: number, t1: number, width: number): string {
  const W = t1 - t0, pc = (x: number) => (100 * x / W).toFixed(3) + '%', px = (s: number) => s / W * width; let o = '', prev = j.depart;
  for (const l of j.legs) {
    if (l.start - prev > 20) o += `<i class="gap" style="left:${pc(prev - t0)};width:${pc(l.start - prev)}"></i>`; prev = Math.max(prev, l.end);
    const w = px(l.end - l.start), st = `left:${pc(l.start - t0)};width:${pc(l.end - l.start)}`;
    if (isTransit(l)) o += `<i class="veh" style="${st};background:${hex(l.color)};color:${hex(l.text)}">${w > short(l.name).length * 7.5 + 4 ? esc(short(l.name)) : ''}</i>`;
    else if (l.type === 'ride') o += `<i class="me" style="${st}">${w > 22 ? icon('bike') : ''}${w > 52 ? mins(l.end - l.start) : ''}</i>`;
    else o += `<i class="foot" style="${st}"></i>`;
  }
  return `<span class="strip">${o}</span>`;
}
export function axis(t0: number, t1: number): string { const W = t1 - t0, step = [300, 600, 900, 1200, 1800, 3600].find(s => W / s <= 5.2) ?? 3600; let o = ''; for (let t = Math.ceil(t0 / step) * step; t <= t1 - step * 0.12; t += step) o += `<i style="left:${(100 * (t - t0) / W).toFixed(2)}%">${clock(t, false)}</i>`; return `<div class="axis" aria-hidden="true">${o}</div>`; }

export function recipe(j: Journey): string {
  const T = j.legs.filter(isTransit); if (!T.length) return `${miles(j.bikeDist)}, ${Math.round(j.up * 3.281)} ft of climbing`;
  const a = T[0]!, z = T[T.length - 1]!; return `On at ${esc(a.stops[0]!.name)}, off at ${esc(z.stops[z.stops.length - 1]!.name)}`;
}
export const title = (j: Journey) => { const T = j.legs.filter(isTransit).map(l => short(l.name)); const uniq = T.filter((x, i) => T.indexOf(x) === i); return j.family === 'bike' ? 'Bike all the way' : (j.bikeSecs > 0 ? 'Bike + ' : '') + uniq.join(' + '); };
function card(j: Journey, t0: number, t1: number, width: number, quiet = false): string {
  const bits = [j.bikeSecs ? `${mins(j.bikeSecs)} min riding` : '', j.walkSecs > 60 ? `${mins(j.walkSecs)} min on foot` : '', j.waitSecs > 60 ? `${mins(j.waitSecs)} min waiting` : ''].filter(Boolean).join(', ');
  return `<button class="card${quiet ? ' quiet' : ''}" data-act="open" data-id="${j.id}"><span class="row"><b class="dur">${spanMin(j.depart, j.arrive)}<small>min</small></b><span class="nm">${esc(title(j))}${j.tags.filter(t => !(quiet && t !== 'Fastest')).map(t => `<em>${esc(t)}</em>`).join('')}</span><span class="when">${leave(j.depart, false)} to ${clock(j.arrive, false)}</span></span>${strip(j, t0, t1, width)}<span class="sub">${recipe(j)}</span><span class="sub dim">${bits}</span></button>`;
}
export function verdict(r: PlanResult, by: boolean): { head: string; sub: string } {
  const b = r.journeys[0], bike = r.bike, tr = r.transit; if (!b) return bike ? { head: `Ride it: ${spanMin(bike.depart, bike.arrive)} min`, sub: 'No bus or train helps on this trip right now.' } : { head: 'No way through', sub: 'Try another time, or allow busier streets.' };
  const v = (x: Journey | null) => x ? by ? Math.floor(b.depart / 60) - Math.floor(x.depart / 60) : Math.round(x.arrive / 60) - Math.round(b.arrive / 60) : NaN, vb = v(bike), vt = v(tr), d = spanMin(b.depart, b.arrive), m = (n: number) => `${Math.abs(n)} min`;
  if (vb < 0) return { head: `Riding all the way wins by ${m(vb)}`, sub: b.bikeSecs < bike!.bikeSecs * 0.85 ? `The best combination takes ${d} min but cuts the riding from ${mins(bike!.bikeSecs)} to ${mins(b.bikeSecs)} min.` : 'The combinations below are worth it only if you want a rest.' };
  const parts = [isNaN(vb) || vb < 1 ? '' : `${m(vb)} sooner than riding all the way`, isNaN(vt) || vt < 1 ? '' : `${m(vt)} sooner than transit alone`].filter(Boolean);
  return { head: `${d} min with your bike and the ${b.legs.filter(isTransit).map(l => short(l.name)).filter((x, i, a) => a.indexOf(x) === i).join(' + ')}`, sub: parts.length ? `${by ? 'Lets you leave' : 'Gets you there'} ${(by ? parts.map(p => p.replace('sooner', 'later')) : parts).join(', and ')}.` : !isNaN(vt) && vt < 0 ? `Leaving the bike at home would be ${m(vt)} quicker today.` : 'About the same time as the alternatives, with less effort.' };
}
export function results(r: PlanResult, by: boolean, width: number, foot: string): string {
  const all = [...r.journeys, ...(r.bike ? [r.bike] : []), ...(r.transit ? [r.transit] : [])]; const v = verdict(r, by); if (!all.length) return `<div class="empty"><h2>${esc(v.head)}</h2><p>${esc(v.sub)}</p></div>`;
  const t0 = Math.min(...all.map(j => j.depart)) - 30, t1 = Math.max(...all.map(j => j.arrive)) + 30;
  return `<div class="verdict"><h1>${esc(v.head)}</h1><p>${esc(v.sub)}</p></div>${axis(t0, t1)}<div class="cards main">${r.journeys.map(j => card(j, t0, t1, width)).join('')}</div>${r.bike || r.transit ? `<h3>For comparison</h3><div class="cards">${r.bike ? card(r.bike, t0, t1, width, true) : ''}${r.transit ? card(r.transit, t0, t1, width, true) : ''}</div>` : ''}${foot}`;
}

export interface Late { late: number }
export function detail(j: Journey, from: string, to: string, late: (trip: number) => Late | undefined, open: Set<string>, alerts: string[]): string {
  const row = (time: string, rail: string, body: string, style = '') => `<li class="${rail}"${style ? ` style="${style}"` : ''}><time>${time}</time><span class="rail"></span><div>${body}</div></li>`; let o = '', prev = j.depart;
  o += row(leave(j.depart, false), 'node', `<b>${esc(from)}</b>`);
  j.legs.forEach((l, i) => {
    const gap = l.start - prev; if (gap > 45) o += row('', 'wait', `<span class="dim">${mins(gap)} min in hand</span>`); prev = l.end;
    if (isStreet(l)) {
      const k = 'steps' + i, what = l.type === 'ride' ? 'Ride' : l.type === 'push' ? 'Push the bike' : 'Walk', total = l.segs.reduce((n, s) => n + s.dist, 0) || 1; const by = new Map<number, number>(); for (const s of l.segs) by.set(s.fac, (by.get(s.fac) ?? 0) + s.dist);
      const mix = [...by].sort((a, b) => b[1] - a[1]).filter(x => x[1] / total > 0.08).slice(0, 3).map(([f, d]) => `${Math.round(100 * d / total)}% ${FAC[f]!.toLowerCase()}`).join(', ');
      o += row('', l.type === 'ride' ? 'ride' : 'foot', `<b>${what} ${dur(l.end - l.start)}</b> <span class="dim">to ${esc(l.to)}</span><p class="dim">${miles(l.dist)}${l.type === 'ride' && l.up > 3 ? `, ${Math.round(l.up * 3.281)} ft up` : ''}</p>${l.type === 'ride' ? `<span class="mix" role="img" aria-label="${esc(mix)}">${l.segs.map(s => `<i class="${facClass(s.fac)}" style="flex:${s.dist.toFixed(0)}"></i>`).join('')}</span><p class="dim">${esc(mix)}</p>` : ''}<button class="more" data-act="toggle" data-k="${k}" aria-expanded="${open.has(k)}">${open.has(k) ? 'Hide' : 'Show'} ${l.steps.length} turn${l.steps.length === 1 ? '' : 's'}</button>${open.has(k) ? `<ol class="steps">${l.steps.map(s => `<li>${icon(turnIcon(s.turn))}<span>${esc(s.text)}</span><i>${miles(s.dist)}</i></li>`).join('')}</ol>` : ''}`);
    } else if (isTransit(l)) {
      const a = l.stops[0]!, z = l.stops[l.stops.length - 1]!, k = 'stops' + i, n = l.stops.length - 1, d = late(l.trip), st = d ? (Math.abs(d.late) < 60 ? 'on time' : d.late > 0 ? `${mins(d.late)} min late` : `${mins(-d.late)} min early`) : '';
      o += row(clock(l.start, false), 'node on', `<b>${esc(a.name)}</b>`, `--c:${hex(l.color)}`);
      o += row('', 'line', `${badge(l)} <span>toward ${esc(l.head)}</span>${st ? ` <span class="live">${icon('go')}Live: ${st}</span>` : ''}${l.bike ? `<p class="dim">${esc(l.bike)}</p>` : ''}<button class="more" data-act="toggle" data-k="${k}" aria-expanded="${open.has(k)}">${n} stop${n === 1 ? '' : 's'}, ${dur(l.end - l.start)}</button>${open.has(k) ? `<ol class="calls">${l.stops.slice(1, -1).map(s => `<li>${esc(s.name)}<i>${clock(s.arr, false)}</i></li>`).join('') || '<li>Runs straight through</li>'}</ol>` : ''}`, `--c:${hex(l.color)}`);
      o += row(clock(l.end, false), 'node on', `<b>${esc(z.name)}</b>`, `--c:${hex(l.color)}`);
    } else if (l.type === 'dock') o += row(clock(l.start, false), 'node', `<b>${l.take ? 'Take a bike' : 'Dock the bike'}</b> <span class="dim">at ${esc(l.name)}</span><p class="dim">${l.take ? `${l.dock!.bikes} bikes there${l.dock!.ebikes ? `, ${l.dock!.ebikes} electric` : ''}` : `${l.dock!.free} free docks there`}</p>`);
    else if (l.type === 'lock') o += row(clock(l.start, false), 'node', `<b>Lock your bike</b> <span class="dim">at the ${esc(l.name)} racks</span>`);
    else if (l.type === 'station') o += row('', 'foot', `<span class="dim">${l.into ? 'Through' : 'Out of'} ${esc(l.name)} station, ${dur(l.end - l.start)}</span>`);
    else o += row('', 'foot', `<span class="dim">Change platforms at ${esc(l.name)}, ${dur(l.end - l.start)}</span>`);
  });
  o += row(clock(j.arrive, false), 'node end', `<b>${esc(to)}</b>`);
  return `<div class="dhead"><button class="round" data-act="back" aria-label="Back to all options">${icon('back')}</button><div><h1>${spanMin(j.depart, j.arrive)} min</h1><p>${leave(j.depart)} to ${clock(j.arrive)}</p></div></div>
  <div class="cta"><button class="primary" data-act="go">${icon('go')}Start</button><button class="second" data-act="preview">${icon('play')}Preview the ride</button></div>
  ${alerts.map(a => `<p class="alert">${icon('warn')}<span>${esc(a)}</span></p>`).join('')}
  <ol class="line">${o}</ol><div id="why"></div>
  <dl class="facts"><div><dt>Riding</dt><dd>${mins(j.bikeSecs)} min</dd></div><div><dt>Climbing</dt><dd>${Math.round(j.up * 3.281)} ft</dd></div><div><dt>Calm streets</dt><dd>${Math.round(j.calm * 100)}%</dd></div><div><dt>Energy</dt><dd>${j.kcal} kcal</dd></div></dl>`;
}

/** Stop-by-stop comparison: what each possible place to get on or off would cost. */
export function why(a: any, end: 'on' | 'off', j: Journey): string {
  if (!a) return ''; const rows = a[end] as any[], col = hex('#' + (end === 'on' ? a.onColor : a.offColor)), key = end === 'on' ? 'leave' : 'reach', b = rows.findIndex(r => r.best); if (b < 0) return '';
  const base = rows[b][key], extra = (r: any) => (end === 'on' ? base - r.leave : r.reach - base) / 60;
  // keep the window readable: the neighbourhood of the choice
  const first = rows.findIndex(r => r.ok && !r.late), lo = Math.max(0, b - 5, Math.min(b, first - 1)), last = rows.findLastIndex(r => r.ok && !r.late), hi = Math.min(rows.length, Math.max(b + 6, lo + 9), Math.max(b, last) + 3), show = rows.slice(lo, hi), top = Math.max(4, Math.min(20, ...[Math.max(...show.filter(r => r.ok && !r.late).map(extra))]));
  const nx = rows.slice(b + 1).find(r => r.ok), pv = rows.slice(0, b).reverse().find(r => r.ok), m = (s: number) => { const x = Math.round(s / 60); return x < 1 ? 'under a minute' : `${x} min`; }; let say = '';
  if (end === 'off') {
    if (nx) { const v = nx.at - rows[b].at, g = rows[b].get - nx.get; say = g > 0 ? `Staying on to ${nx.name} costs ${m(v)} aboard and saves only ${m(g)} of getting there.` : `Staying on to ${nx.name} costs ${m(v)} aboard and takes you farther from where you're going.`; }
    if (pv) { const v = rows[b].at - pv.at, g = pv.get - rows[b].get; say += g > v ? ` Getting off earlier at ${pv.name} saves ${m(v)} aboard but adds ${m(g)}.` : ''; }
  } else {
    if (nx) { const v = nx.at - rows[b].at, g = nx.get - rows[b].get; say = g > v ? `Riding ahead to ${nx.name} takes ${m(g)} longer; the vehicle covers it in ${m(v)}.` : `Riding ahead to ${nx.name} would work too, for more effort.`; }
    if (pv) { const v = rows[b].at - pv.at, g = rows[b].get - pv.get; say += g < v ? ` Getting on earlier at ${pv.name} would mean leaving ${m(extra(pv) * 60)} sooner.` : ''; }
  }
  return `<section class="why" style="--c:${col}"><div class="whead"><h2>${end === 'off' ? 'Why get off at' : 'Why get on at'} ${esc(rows[b].name)}?</h2><div class="seg two" role="group" aria-label="Which end">${(['on', 'off'] as const).map(e => `<button data-act="why" data-k="${e}" aria-pressed="${e === end}">Get ${e}</button>`).join('')}</div></div><p>${esc(say)}</p>
  <ol>${show.map(r => { const x = extra(r), dead = !r.ok || r.late; return `<li class="${r.best ? 'best' : ''}${dead ? ' dead' : ''}"><button data-act="stop" data-end="${end}" data-pos="${r.pos}" ${dead || r.best ? 'disabled' : ''}><span class="dot"></span><span class="sn">${esc(r.name)}</span><span class="bar"><i style="width:${dead ? 0 : Math.min(100, 100 * Math.max(0, x) / top).toFixed(1)}%"></i></span><span class="val">${r.best ? 'best' : !r.ok ? (r.shut ? 'closed' : 'no bikes') : r.late ? 'too late' : x < 0.5 ? 'same' : `+${Math.round(x)} min`}</span></button></li>`; }).join('')}</ol>
  <p class="dim">${end === 'off' ? 'Bars show how much later you would arrive.' : 'Bars show how much earlier you would have to leave.'} Tap a stop to use it instead.</p>${a.missed && end === 'on' ? `<p class="dim">Miss the ${clock(j.legs.find(isTransit)!.start, false)} and the next best way gets you there at ${clock(a.missed.arrive)}.</p>` : ''}</section>`;
}
