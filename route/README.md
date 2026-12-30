# Route

**Bike to the bus, ride it exactly as far as it helps, then bike again.**

Route is a maps app that plans bike and transit *together*. Pick how you want to start (bike, walk, bus or train) and it works out where to get on, where to get off and when to leave, then guides you there and changes the plan if traffic does. It runs on the web, as an installable phone web app, and as an Android app.

This demo covers Boston, Cambridge, Somerville, Brookline and their neighbours, with the real street network and the real MBTA timetable. Boston was chosen because its buses carry bike racks, its timetable says trip by trip whether bikes are allowed, and its live positions are open to everyone.

## Run it

```bash
npm install
```
```bash
npm start
```

Then open http://localhost:5173. The city data is already in `public/data`, so there is nothing else to set up.

| | |
|---|---|
| Web and phone web app | `npm run build` writes `dist/`, which any static https host can serve. On iPhone, open it in Safari and choose Add to Home Screen |
| Android app | `npm run android` writes `route.apk` (needs a JDK, Gradle and the Android SDK, see `android/build-apk.sh`) |
| Tests | `npm test` |
| Types | `npm run typecheck` |
| Benchmark | `node tests/bench.ts` |

## What it does

- **Plans both ends of the ride.** Every stop is a candidate. The "Why get off at…?" chart shows what each other stop would cost you, and tapping one uses it instead.
- **Knows the bike rules.** Which lines, which hours, which direction, which platforms. Your own bike, a folding bike or Bluebikes.
- **Is honest.** Riding all the way and leaving the bike at home are always worked out too, and it says so when one of them wins.
- **Tracks live.** Real vehicle positions, delays and dock counts, straight from the MBTA and Bluebikes to your device. Guidance follows your GPS.
- **Changes its mind.** If your bus slows down while you are on it, Route tells you where to hop off and ride.
- **Works offline.** Streets, timetable, map and search are on the device. Only live data needs a connection.

Try **Preview the ride** on any trip, then **Add a delay** while you are on the bus.

## Live or timetable?

| Where it runs | Vehicles | GPS |
|---|---|---|
| `npm start`, your own https host, the Android app | live MBTA feed | yes |
| The hosted claude.ai page | timetable (that page may not contact other sites) | no, preview only |

The app always says which one it is using.

## How it works

The maths, the evidence that it is right, and the known limits are in **[docs/MATH.md](docs/MATH.md)**.

```
pipeline/        public data -> one 1.3 MB city file, map tiles, search index (Python)
src/engine/      the search. No dependencies, no DOM, runs in a worker
  physics.ts       how fast you ride up that hill
  city.ts          streets, stops and trips in memory
  timetable.ts     one service day, forwards and backwards
  street.ts        shortest paths over the street graph
  search.ts        the bike + transit search
  plan.ts          options, comparisons, stop-by-stop analysis, re-planning
src/app/         the interface (MapLibre for the map, otherwise plain TypeScript)
  track.ts         where you are on the plan, from GPS or a clock
  live.ts          MBTA and Bluebikes feeds
android/         a small native shell around the web app
tests/           brute-force comparison, rules, tracking, live data
```

## Another city

Change the box, the feeds and the bike rules in `pipeline/config.py` and `build_transit.py`, then:

```bash
pip install -r pipeline/requirements.txt && pipeline/make.sh
```

The live client (`src/app/live.ts`) speaks the MBTA's API, so a new city needs its own version of that file. The timetable needs refreshing before 3 April 2027, when this one ends. After that the app falls back to a typical week and says so.

## Data

Streets, places and map: © OpenStreetMap contributors, via BBBike extracts, OpenFreeMap and OpenMapTiles. Timetable, station layouts and live data: MBTA. Bike share: Bluebikes. Elevation: USGS, via Terrain Tiles. Typeface: Barlow. Map drawing: MapLibre GL JS.

Route is a demo and is not affiliated with the MBTA or Bluebikes.
