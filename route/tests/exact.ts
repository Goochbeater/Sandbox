import assert from 'node:assert/strict';
import { city, engine, reference, rng } from './load.ts';
import { DS, INF, type Kind } from '../src/engine/city.ts';
import { buildDay, MIRROR } from '../src/engine/timetable.ts';
import { goalSeeds, type Spec, startSeeds } from '../src/engine/search.ts';

/** The search against the brute-force solver, one mode at a time so each can run in its own process. */
const all: Kind[] = ['bus', 'subway', 'rail', 'ferry'];
const base: Spec = { first: 'ride', rest: 'ride', bike: 'full', kinds: all, firstKinds: all, rounds: 3, direct: true, cap: INF, buffer: 60, minBikes: 1, walkCap: INF };
export const MODES: Record<string, Partial<Spec>> = {
  'own bike aboard': {}, 'own bike, transit required': { direct: false }, 'folding bike': { bike: 'fold' }, 'lock at a rack': { first: 'lock', rest: 'walk', bike: 'none', direct: false },
  'bus first': { first: 'push', firstKinds: ['bus'], direct: false }, 'walk and transit': { first: 'walk', rest: 'walk', bike: 'none', direct: false },
};
const box = city.meta.box; const day = buildDay(city, '2027-01-13'), sat = buildDay(city, '2027-01-16');
const point = (r: () => number) => { for (;;) { const s = city.snap({ lat: box[0] + r() * (box[2] - box[0]), lon: box[1] + r() * (box[3] - box[1]) }); if (s && s.off < 250) return s; } };

export function check(name: string, trips = 12, hours = 3) {
  const over = MODES[name]!, r = rng(name.length * 7919), e = engine(name === 'folding bike' ? 2 : 4), sp = { ...base, ...over }; let vehicles = 0;
  for (let i = 0; i < trips; i++) {
    const a = point(r), b = point(r), D = i % 4 === 3 ? sat : day, t0 = Math.round((6 + r() * 17) * 3600) * DS;
    const ref = reference(sp, D, startSeeds(a), goalSeeds(b), t0, t0 + hours * 3600 * DS, e);
    const got = e.search(sp, D, false, startSeeds(a), goalSeeds(b), t0, t0 + hours * 3600 * DS);
    // the reference gives the best time for exactly k vehicles; the search reports k only when it beats fewer
    let best = INF; const want: [number, number][] = []; ref.forEach((t, k) => { if (t < best) { best = t; want.push([k, t]); } });
    assert.deepEqual(got.map(f => [f.rides, f.arrive]), want, `trip ${i}`);
    vehicles += got.reduce((n, f) => Math.max(n, f.rides), 0);
    // backwards: leaving as late as possible must still arrive on time, and leaving any later must not
    for (const f of got) if (f.rides) {
      const back = e.search({ ...sp, direct: false, rounds: f.rides }, D, true, goalSeeds(b), startSeeds(a), MIRROR - f.arrive).pop()!;
      assert.ok(back && back.depart >= t0 && back.arrive <= f.arrive, 'reverse pass keeps the arrival');
      const again = reference({ ...sp, rounds: f.rides, direct: false }, D, startSeeds(a), goalSeeds(b), back.depart, f.arrive + 1, e);
      assert.ok(Math.min(...again) <= f.arrive, 'departure is feasible');
      const later = reference({ ...sp, rounds: f.rides, direct: false }, D, startSeeds(a), goalSeeds(b), back.depart + 1, f.arrive + 1, e);
      assert.ok(Math.min(...later) > f.arrive, 'a tenth of a second later is too late');
    }
  }
  if (!sp.direct) assert.ok(vehicles >= Math.min(10, trips - 1), 'the sample exercised transit');
}

export function checkShare(first: 'walk' | 'shareBike') {
  const r = rng(first === 'walk' ? 4242 : 77), e = engine();
  for (let i = 0; i < 8; i++) {
    const sp: Spec = { ...base, first, rest: 'share', bike: 'none' };
    const pick = () => { const d = city.docks[Math.floor(r() * city.docks.length)]!; return city.snap({ lat: d.lat + (r() - .5) * .006, lon: d.lon + (r() - .5) * .006 })!; };
    const a = pick(), b = pick(), t0 = Math.round((7 + r() * 14) * 3600) * DS;
    const ref = reference(sp, day, startSeeds(a), goalSeeds(b), t0, t0 + 2 * 3600 * DS, e), got = e.search(sp, day, false, startSeeds(a), goalSeeds(b), t0, t0 + 2 * 3600 * DS);
    let best = INF; const want: [number, number][] = []; ref.forEach((t, k) => { if (t < best) { best = t; want.push([k, t]); } });
    assert.deepEqual(got.map(f => [f.rides, f.arrive]), want, `trip ${i} ${first}`);
  }
}
