# The maths behind Route

The question: *you have a bike. Where should you get on, where should you get off, and when should you leave?*

Nothing here uses "nearest stop" rules. Every stop in the city is a candidate at both ends, and the answer comes out of one optimisation.

## 1. One vehicle: why the two ends separate

Fix a vehicle (say, the 12:46 bus). Write

- `D(b)` for when it leaves stop *b*, `A(a)` for when it reaches stop *a*
- `C(b)` for the ride from your door to stop *b*, `E(a)` for the ride from stop *a* to your destination
- `s` for the spare time you want at the stop

Leave as late as you can and the door-to-door time is

```
T(b, a) = [ A(a) + E(a) ]  -  [ D(b) - C(b) - s ]
            depends on a       depends on b
```

There is no term containing both, so for a given vehicle (with *b* before *a*) each end can be chosen alone:

- **get off** at the stop that minimises `A(a) + E(a)`
- **get on** at the stop that maximises `D(b) - C(b)`

That is what the "Why get off at…?" chart in the app draws, stop by stop.

### The rule of thumb it gives

Stay aboard from stop *i* to *i + 1* only while the vehicle covers the stretch faster than your bike makes up the same ground:

```
A(i+1) - A(i)   <   E(i) - E(i+1)
time aboard         riding it saves you
```

It is a comparison of *progress towards your destination*, not of speed: a fast bus going the wrong way loses. The rule is only a local test. `A(a) + E(a)` can have several dips (a bridge, an express section, a detour), so Route evaluates every stop instead of stopping at the first dip.

## 2. The whole problem

With several vehicles, transfers, and riding in the middle, the ends no longer separate and the timetable matters. Route solves it exactly as an earliest-arrival problem on two layers:

1. **Streets.** A graph of 79,813 junctions and 105,586 street segments in Boston, 179,892 and 230,597 in Seattle. Every segment has a riding, a pushing and a walking time in each direction.
2. **Timetable.** 111,374 trips over 546 stop patterns in Boston, 38,570 over 427 in Seattle, by exact service date.

The search works in rounds. Round *k* finds the best arrival using exactly *k* vehicles:

```
round 0      ride outwards from the door to everywhere            (Dijkstra)
round k      a. board: at every stop just improved, catch the first usable trip of every
                line through it, and carry it to every later stop  (RAPTOR scan)
             b. ride outwards again from all those stops at once   (multi-source Dijkstra)
             c. note the arrival at the destination
stop when a round improves nothing, or after 4 vehicles
```

Step (a) is RAPTOR (Delling, Pajor and Werneck, 2012). Alternating it with a full street search is the MCR idea (Delling, Dibbelt, Pajor, Wagner and Werneck, 2013). It matters because riding is allowed *between* vehicles too, with no limit on which stops that connects.

### Why this is exact

- **Street times are fixed positive integers** (tenths of a second), so each street step is an ordinary shortest-path problem, solved with a bucket queue.
- **Trips on a line never overtake each other.** Patterns where one trip passes another are split into separate lines first, so "catch the first one you can" is always right.
- **Arriving earlier in the same state is never worse.** This only holds between equal states. Someone still walking to a dock and someone who has already returned a bike are in different states, so labels are only compared within a state. Getting this wrong was a real bug, found by the brute-force test below.

The hours when bikes are banned from the subway are the one place "earlier is never worse" could in principle fail: an earlier train can be cut off by a 7 am ban that a later one would meet as well. A later train would have to run hours later to escape it, so this does not affect real answers. The tests compare against a solver that makes no such assumption.

### Leaving as late as possible

Many plans share the same arrival. If a bus sets it, you could board at any stop you can beat it to. The useful answer is the one that leaves *last*. So for each arrival found, Route runs the same search backwards in time (stops reversed, clock negated) from the destination at that moment. Its "earliest arrival" at your door is the latest possible departure. The same trick answers "arrive by 9:30".

## 3. How long a street takes

### On the bike

Speed is where your power balances what resists you:

```
0.95 P = v * ( m g (Crr cos θ + sin θ) + ½ ρ CdA v² )
```

with grade θ from USGS elevation data. Solved for *v* at each 0.5% of grade:

| | Power | −4% | flat | +2% | +4% | +8% |
|---|---|---|---|---|---|---|
| Easy | 55 W | 29.9 | 14.9 | 7.4 | 4.5 | 3.3 km/h |
| Steady | 85 W | 29.9 | 18.6 | 10.7 | 6.8 | 3.8 km/h |
| Fast | 150 W | 29.9 | 26.4 | 18.0 | 12.4 | 7.1 km/h |
| E-bike | 300 W | 29.9 | 24.8 | 23.7 | 17.9 | 11.2 km/h |

Descents are capped at 30 km/h, shared paths at 23, and anyone who would fall below walking pace gets off and pushes. Bridge decks and tunnels take their height from their ends, not from the water below.

### Signals

Arriving at random at a fixed-time signal with cycle *C* and green share *g*, the average wait is

```
d = C (1 - g)² / 2  =  90 × 0.55² / 2  =  13.6 s
```

charged once per signalled junction (1,776 in Boston, 2,094 in Seattle), not once per signal head.

### Which streets

Each segment gets a Level of Traffic Stress from 1 to 4 (after Mekuria, Furth and Nixon, 2012) from its class, speed, lanes and bike facility. Your setting is a hard limit: above it, Route uses *pushing* time, not a made-up penalty. Every number stays a real number of seconds, and the optimum stays an optimum.

### On foot

Tobler's hiking function, scaled to 1.3 m/s on the flat. Inside stations, times come from the MBTA's published pathways: from each entrance to each platform. Sound Transit does not publish these, so Seattle uses its official entrances with an estimated time by station type: 20 s at street level, 70 s for raised platforms, 105 to 130 s in tunnels, 170 s for the deepest (Beacon Hill and UW).

## 4. Where the bike is allowed

**Seattle:** on the front rack of every bus, and aboard Link and Sounder at any hour. Metro's racks are rated to 55 lb per bike. Trains may refuse bikes when crowded, which Route cannot see.

**Boston:**

| | Your own bike | Folded |
|---|---|---|
| Buses | front rack, unless the trip is marked otherwise (much of the Silver Line) | always |
| Red, Orange | not 7–10 am or 4–7 pm on weekdays | always |
| Blue | not 7–9 am inbound or 4–6 pm outbound on weekdays | always |
| Green, Mattapan | never | always |
| Park Street, Downtown Crossing, Government Center | not on the platforms | always |

A train you board at 6:50 that is still moving at 7:00 counts as inside the ban. Where the MBTA's web page and its timetable data disagree (the Silver Line), Route follows the stricter trip data.

**Locking up** is searched as its own plan: ride to a station that has racks, lock (75 s), walk the rest.
**Bluebikes** are searched as walk → dock with a bike → ride → dock with a space → walk, for every leg, using live counts when they can be reached. A dock only counts as the end of a ride if riding there is quicker than walking there.

## 5. Choosing what to show

`cost = arrival + ¼ of the trip time + 2 min per vehicle boarded + 4 min for any hop under 4 minutes`

ranks the plans, so a second bus has to earn its keep. Riding all the way and leaving the bike at home are always worked out as well, and the headline says so when one of them wins.

## 6. While you are moving

- **Late vehicles.** Live predictions become seconds late per stop, and the last known value carries forward. The day is rebuilt with them (about 60 ms) and searched again.
- **Closed stops.** Where the agency publishes that a stop is shut, nobody gets on or off there for exactly that period.
- **On the bus.** Every remaining stop becomes a possible start. This is section 1 again with `A(a)` updated: if traffic pushes `A` up for the stops ahead, the best place to get off moves closer.
- **When to speak up.** A new plan is offered only if it arrives at least 75 seconds sooner, or if the current one no longer connects.

## 7. How it was checked

`npm test` compares the search with a separate brute-force solver: a plain Dijkstra over every (place, vehicles used, state), reading every trip with no shortcuts. Over random trips across the real cities, in every mode in Boston and the main ones in Seattle:

- arrival times match **to the tenth of a second** for every number of vehicles
- the departure found is feasible, and **leaving a tenth of a second later is not**

Other tests check that no plan breaks a bike rule, that journeys are continuous in time and space, that the chart and the plan agree, and that noisy GPS follows a whole trip without falsely reporting "off route".

## 8. Does combining really help?

`node tests/bench.ts` plans every trip between 22 Boston neighbourhoods (462 pairs) or 18 around Seattle (306 pairs, with `CITY=seattle`), with your own bike at a steady pace:

| City and weekday departure | Combination beats both riding all the way and transit alone | Median time saved against transit alone |
|---|---|---|
| Seattle, 12:30 pm | 80% of trips | 6 min |
| Seattle, 7:30 am | 77% of trips | 7 min |
| Boston, 12:30 pm | 52% of trips | 13 min |
| Boston, 8:15 am (bikes banned on most trains) | 27% of trips | 9 min |

Hills, water and long distances are why Seattle gains more often: riding all the way is a median 19 minutes slower there.

These are modelled times from the timetable, not measured trips.

## 9. Known limits

- No turn or stop-sign delays, and signals are averages.
- Bus racks hold two or three bikes. Route cannot see whether one is free.
- With a "longest single ride" limit, rides *between* two vehicles are searched approximately: the limit is never broken, but a rare better plan could be missed.
- Live predictions cover trips in the published timetable. Extra unscheduled trips are drawn on the map but not planned with.
- Riding pace is a profile you pick. It does not learn yours yet.
