import test from 'node:test';
import assert from 'node:assert/strict';
import { city, PLACES } from './load.ts';
import { Planner, type Request, type TransitLeg } from '../src/engine/plan.ts';
import { RIDERS, rideSpeed, SIGNAL_DELAY, tobler } from '../src/engine/physics.ts';
import { bikeOk, RULES, serviceDate } from '../src/engine/timetable.ts';
import { Tracker } from '../src/app/track.ts';
import { delaysFrom, fromMbta } from '../src/app/live.ts';
import { cityNow, clock } from '../src/app/time.ts';

const H = 3600, p = new Planner(city);
const req = (a: string, b: string, h: number, o: Partial<Request> = {}): Request => ({ from: { ...PLACES[a]!, name: a }, to: { ...PLACES[b]!, name: b }, date: '2027-01-13', secs: h * H, arriveBy: false, start: 'bike', bike: 'own', rider: 'steady', stress: 3, cap: 0, kinds: [], buffer: 60, lock: true, ...o });
const transit = (j: any) => j.legs.filter((l: any) => l.type === 'transit') as TransitLeg[];

test('riding speed balances the power equation and falls with grade', () => {
  const r = RIDERS.steady!, v = rideSpeed(r, 0.03), a = Math.atan(0.03), need = v * (r.mass * 9.81 * (r.crr * Math.cos(a) + Math.sin(a)) + 0.6 * r.cda * v * v);
  assert.ok(Math.abs(need - 0.95 * r.watts) < 0.01); let last = 99; for (let g = 0; g < 0.15; g += 0.01) { const x = rideSpeed(r, g); assert.ok(x <= last); last = x; }
  assert.ok(Math.abs(tobler(0) - 1) < 1e-9); assert.ok(Math.abs(SIGNAL_DELAY - 13.6) < 0.1);
});
test('MBTA bike rules by line and hour', () => {
  const h = (x: number) => x * H * 10; assert.equal(bikeOk(RULES.RUSH, true, h(8), h(8.2)), false); assert.equal(bikeOk(RULES.RUSH, false, h(8), h(8.2)), true); assert.equal(bikeOk(RULES.RUSH, true, h(10), h(10.2)), true);
  assert.equal(bikeOk(RULES.RUSH, true, h(6.9), h(7.1)), false, 'cannot still be aboard at 7'); assert.equal(bikeOk(RULES.BLUE_IN, true, h(17), h(17.1)), true); assert.equal(bikeOk(RULES.BLUE_OUT, true, h(17), h(17.1)), false); assert.equal(bikeOk(RULES.NEVER, false, 0, 1), false);
});
test('no plan ever breaks a bike rule', () => {
  const names = Object.keys(PLACES); let checked = 0;
  for (const h of [7.6, 8.8, 12, 16.4, 18.5]) for (let i = 0; i < names.length; i++) {
    const r = p.plan(req(names[i]!, names[(i * 5 + 3) % names.length]!, h)); for (const j of r.journeys) if (j.family === 'combo') for (const l of transit(j)) {
      checked++; const rt = city.routes[l.route]!; assert.ok(!/^(Green|Mattapan)/.test(rt.id), rt.id); if (rt.kind === 'subway') { assert.ok(!['Park Street', 'Downtown Crossing', 'Government Center'].includes(l.stops[0]!.name) && !['Park Street', 'Downtown Crossing', 'Government Center'].includes(l.stops.at(-1)!.name)); if (rt.id !== 'Blue') for (const [a, b] of [[7, 10], [16, 19]]) assert.ok(l.end <= a! * H || l.start >= b! * H, `${rt.id} ${clock(l.start)}`); }
    }
  }
  assert.ok(checked > 30);
});
test('every journey is continuous in time and space, and calm means calm', () => {
  for (const [a, b, h, o] of [['arlington', 'jp', 11, {}], ['jp', 'eastie', 13, { bike: 'share' }], ['nubian', 'arlington', 10, { rider: 'easy', stress: 2 }], ['ashmont', 'watertown', 9.5, { arriveBy: true }], ['davis', 'seaport', 23.8, {}]] as any) {
    const r = p.plan(req(a, b, h, o)); for (const j of [...r.journeys, r.bike, r.transit].filter(Boolean) as any[]) {
      let t = j.depart; for (const l of j.legs) { assert.ok(l.start >= t - 0.11, `${l.type} starts before the last leg ends`); assert.ok(l.end >= l.start); t = l.end; } assert.ok(Math.abs(t - j.arrive) < 0.11);
      if (o.arriveBy) assert.ok(j.arrive <= h * H + 0.11); else assert.ok(j.depart >= h * H - 0.11);
      let at: any = null; for (const l of j.legs) if (l.coords) { if (at) assert.ok(city.dist(at[1], at[0], l.coords[0][1], l.coords[0][0]) < 420, `jump in ${j.key}`); at = l.coords.at(-1); }
      for (const l of j.legs) if (l.type === 'ride') assert.ok(l.segs.reduce((n: number, s: any) => n + s.dist, 0) > 0);
    }
  }
});
test('the chosen stops are the best stops on the analysis chart', () => {
  let n = 0; for (const [a, b, h] of [['arlington', 'jp', 11], ['watertown', 'ashmont', 12], ['nubian', 'davis', 13], ['jp', 'eastie', 14]] as any) for (const j of p.plan(req(a, b, h)).journeys) {
    if (j.family !== 'combo') continue; const x = p.analyse(j.id)!; n++; const off = x.off.find((r: any) => r.best)!, on = x.on.find((r: any) => r.best)!;
    assert.ok(Math.abs(off.reach - j.arrive) < 1.5, 'chart agrees with the plan'); assert.ok(Math.abs(on.leave - j.depart) < 1.5);
    for (const r of x.off) if (r.ok) assert.ok(r.reach >= off.reach - 0.11); for (const r of x.on) if (r.ok) assert.ok(r.leave <= on.leave + 0.11);
    const alt = x.off.find((r: any) => r.ok && !r.best); if (alt) { const k = p.rebuild(j.id, undefined, alt.pos)!; assert.ok(Math.abs(k.arrive - alt.reach) < 0.2, 'a tapped stop delivers what the chart said'); }
  }
  assert.ok(n >= 4);
});
test('being late changes the plan, and getting off early is found while aboard', () => {
  const q = new Planner(city), r = req('jp', 'davis', 12, { from: { lat: 42.34898, lon: -71.15316, name: 'Brighton' }, to: { lat: 42.28716, lon: -71.13003, name: 'Roslindale' }, secs: 12.5 * H }), j = q.plan(r).journeys[0]!, l = transit(j)[0]!;
  const list = [{ at: 0, late: 0 }]; for (let i = l.board + 4, n = 1; i < l.all.length; i++, n++) list.push({ at: i, late: 150 * n }); q.setDelays(new Map([[l.trip, list]]));
  const o = q.onward({ ...r, secs: l.start + 60 }, { pat: l.pat, trip: l.trip, shift: l.shift, board: l.board, next: l.board + 2 })!, m = transit(o)[0]!; assert.equal(m.trip, l.trip); assert.ok(m.alight < l.alight, 'gets off before the traffic');
  const T = new Tracker(j); T.tick(l.start + 60); const x = q.times([l]); T.retime(x, l.start + 60); assert.ok(T.legs.at(-1)!.end > o.arrive + 60, 'and that beats staying aboard'); q.setDelays(new Map());
});
test('GPS tracking follows a whole trip, noise and all', () => {
  const j = p.plan(req('arlington', 'jp', 11)).journeys[0]!, sim = new Tracker(j), gps = new Tracker(j); let seen = 0, off = 0, n = 0; const phases = new Set<string>(); let seed = 7; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let t = j.depart; t <= j.arrive + 20; t += 5) { sim.tick(t); const s = sim.status(t); gps.locate({ lat: s.pos.lat + rnd() * 9e-5, lon: s.pos.lon + rnd() * 1.2e-4, brg: 0 }, t); const g = gps.status(t); phases.add(g.phase); n++; if (Math.abs(gps.cur - sim.cur) <= 1) seen++; if (gps.lost > 2) off++; if (g.phase !== 'done') assert.ok(Math.abs(g.eta - j.arrive) < 150, `eta drift ${g.eta - j.arrive} at ${clock(t)} in ${g.phase}`); }
  assert.ok(seen / n > 0.97, `on the right leg ${seen}/${n}`); assert.equal(off, 0, 'never falsely off route'); assert.ok(phases.has('street') && phases.has('aboard') && phases.has('done'), [...phases].join());
  const lost = new Tracker(j); for (let i = 0; i < 8; i++) lost.locate({ lat: 42.33, lon: -71.02, brg: 0 }, j.depart + i); assert.ok(lost.lost > 5, 'notices when you are somewhere else');
});
test('live predictions become seconds late at the right stops', async () => {
  const now = Date.parse('2027-01-13T12:00:00-05:00'), place = { trip: 5, route: 0, stops: ['a', 'b', 'c'], at: [43200, 43500, 43800] };
  const pr = (stop: string, iso: string | null, seq: number, rel: string | null = null, trip = 'T') => ({ attributes: { arrival_time: iso, departure_time: null, stop_sequence: seq, schedule_relationship: rel }, relationships: { trip: { data: { id: trip } }, stop: { data: { id: stop } } } });
  const r = await delaysFrom(fromMbta([pr('c', '2027-01-13T12:13:00-05:00', 3), pr('b', '2027-01-13T12:07:00-05:00', 2), pr('a', null, 1, 'CANCELLED', 'X'), pr('b', '2027-01-13T12:07:00-05:00', 2, null, 'ADDED-1')]), async ids => ids.map(i => i.startsWith('ADDED') ? null : place), now);
  assert.deepEqual(r, [['T', [{ at: 1, late: 120 }, { at: 2, late: 180 }]], ['X', [{ at: 0, late: 36000 }]]]);
});
test('a limit on single rides is never broken', () => {
  for (const cap of [8, 15]) for (const [a, b] of [['arlington', 'jp'], ['nubian', 'davis'], ['watertown', 'eastie']] as const) { const r = p.plan(req(a, b, 13, { cap })); for (const j of r.journeys) for (const l of j.legs) if (l.type === 'ride') assert.ok(l.end - l.start <= cap * 60 + 0.11, `${j.key} rides ${(l.end - l.start) / 60}`); }
});
test('starting by bus or train means exactly that', () => {
  for (const [start, kinds] of [['bus', ['bus']], ['train', ['subway', 'rail']]] as const) for (const bike of ['own', 'fold', 'share'] as const) { const r = p.plan(req('davis', 'nubian', 13, { start, bike })); assert.ok(r.journeys.length, `${start} ${bike}`); for (const j of r.journeys) { assert.ok((kinds as readonly string[]).includes(transit(j)[0]!.kind)); assert.ok(!j.legs.slice(0, j.legs.findIndex(l => l.type === 'transit')).some(l => l.type === 'ride'), 'no riding first'); } }
  for (const j of p.plan(req('jp', 'eastie', 13, { bike: 'share' })).journeys) assert.ok(j.legs.slice(0, j.legs.findIndex(l => l.type === 'transit')).some(l => l.type === 'ride'), 'starting by bike rides first');
});
test('closed stops are never used, and only while they are closed', () => {
  const q = new Planner(city), at = 1800000000, r = req('arlington', 'jp', 11, { epoch: at }), a = q.plan(r).journeys[0]!, used = transit(a).flatMap(l => [l.stops[0]!.stop, l.stops.at(-1)!.stop]);
  q.closures = used.map(stop => ({ stop, from: at - 3600, to: at + 3600 })); const b = q.plan(r); assert.ok(b.journeys.length); for (const j of [...b.journeys, b.transit!]) for (const l of transit(j)) assert.ok(!used.includes(l.stops[0]!.stop) && !used.includes(l.stops.at(-1)!.stop));
  assert.equal(q.plan({ ...r, epoch: at + 86400 }).journeys[0]!.key, a.key, 'open again the next day');
});
test('dates and clocks', () => {
  assert.equal(serviceDate(city, '2027-01-01').exact, true); assert.equal(serviceDate(city, '2027-09-01').exact, false); assert.deepEqual(cityNow(Date.parse('2027-01-13T17:30:00Z')).date, '2027-01-13'); assert.equal(Math.round(cityNow(Date.parse('2027-07-13T03:30:00Z')).secs), 23.5 * H); assert.equal(clock(25 * H), '1:00 am');
});
