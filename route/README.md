# Route

**Bike to the bus, ride it exactly as far as it helps, then bike again.**

Route is a maps app that plans bike and transit *together*. Pick how you want to start (bike, walk, bus or train) and it works out where to get on, where to get off and when to leave, then guides you there and changes the plan if traffic does. It runs on the web, as an installable phone web app, and as an Android app.

Two cities are built in, with real streets, hills and timetables. Switch between them at the top of the app.

- **Seattle** to Renton, SeaTac, Bellevue and Kirkland: King County Metro, Sound Transit (Link, Sounder and its buses) and the Monorail. It opens on Ken's Market in Greenwood to Boeing Renton.
- **Boston**, Cambridge, Somerville, Brookline and neighbours: MBTA and Bluebikes.

## Run it

```bash
npm install
```
```bash
npm start
```

Then open http://localhost:5173. Add `?city=boston` to start in Boston. The city data is already in `public/data`, so there is nothing else to set up.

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
- **Tracks live.** Real vehicle positions, delays, closed stops and (in Boston) dock counts, straight from the agencies to your device. Guidance follows your GPS.
- **Changes its mind.** If your bus slows down while you are on it, Route tells you where to hop off and ride.
- **Works offline.** Streets, timetable, map and search are on the device. Only live data needs a connection.

Try **Preview the ride** on any trip, then **Add a delay** while you are on the bus.

## Live or timetable?

| Where it runs | Vehicles | GPS |
|---|---|---|
| `npm start`, the Android app | live, both cities | yes |
| Your own https host | live in Boston. Seattle also needs `live/kcm/` passed through to King County Metro's open files, as `serve.mjs` does in a few lines, because browsers may not read them from another site | yes |
| The hosted claude.ai page | timetable (that page may not contact other sites) | no, preview only |

The app always says which one it is using.

## How it works

The maths, the evidence that it is right, and the known limits are in **[docs/MATH.md](docs/MATH.md)**.

```
pipeline/        public data -> one city file (Boston 1.3 MB, Seattle 2.2 MB), map tiles, search index (Python)
  cities/          one short file per city: area, feeds, bike rules
src/engine/      the search. No dependencies, no DOM, runs in a worker
  physics.ts       how fast you ride up that hill
  city.ts          streets, stops and trips in memory
  timetable.ts     one service day, forwards and backwards
  street.ts        shortest paths over the street graph
  search.ts        the bike + transit search
  plan.ts          options, comparisons, stop-by-stop analysis, re-planning
src/app/         the interface (MapLibre for the map, otherwise plain TypeScript)
  track.ts         where you are on the plan, from GPS or a clock
  live.ts          one live source per city
  gtfsrt.ts        reads the standard GTFS-realtime format
android/         a small native shell around the web app
tests/           brute-force comparison, rules, tracking, live data
```

## Another city

Copy a file in `pipeline/cities/` and set the area, the feeds and the bike rules. Then build it and add it to `src/app/cities.ts`:

```bash
pip install -r pipeline/requirements.txt && pipeline/make.sh seattle
```

For live data, add a source to `src/app/live.ts`. Any agency that publishes GTFS-realtime files can reuse the Seattle one.

The timetables end on 26 March 2027 (Seattle) and 3 April 2027 (Boston). Rebuild before then. After that the app falls back to a typical week and says so.

Link trains use OneBusAway's shared test key, which is fine for a demo. Ask Sound Transit for a free key before launching.

## Data

Streets, places and map: © OpenStreetMap contributors, via BBBike extracts, OpenFreeMap and OpenMapTiles. Boston: MBTA and Bluebikes. Seattle: King County Metro, Sound Transit, the Puget Sound consolidated feed and OneBusAway. Elevation: USGS, via Terrain Tiles. Typeface: Barlow. Map drawing: MapLibre GL JS.

Route is a demo and is not affiliated with any of these agencies.
