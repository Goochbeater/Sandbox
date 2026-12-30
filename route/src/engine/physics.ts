/**
 * How long a stretch of street takes, on a bike or on foot.
 *
 * Riding speed is not a constant: it is the speed at which the rider's power balances rolling resistance,
 * gravity and drag,
 *
 *     eta * P = v * ( m g (Crr cos a + sin a) + 1/2 rho CdA v^2 )
 *
 * solved for v at every grade. Speeds are then capped for comfort on descents and shared paths, and a rider who
 * would drop below walking pace gets off and pushes.
 */
export const Fac = { Path: 0, Protected: 1, Lane: 2, Quiet: 3, Shared: 4, Busy: 5, Foot: 6, Steps: 7, None: 8 } as const;
export type Fac = number;

export interface Rider { label: string; watts: number; mass: number; cda: number; crr: number; flatCap: number; note: string }
export const RIDERS: Record<string, Rider> = {
  easy: { label: 'Easy', watts: 55, mass: 88, cda: 0.55, crr: 0.008, flatCap: 6.0, note: 'about 9 mph on the flat' },
  steady: { label: 'Steady', watts: 85, mass: 88, cda: 0.55, crr: 0.008, flatCap: 6.7, note: 'about 12 mph on the flat' },
  fast: { label: 'Fast', watts: 150, mass: 85, cda: 0.45, crr: 0.006, flatCap: 8.3, note: 'about 16 mph on the flat' },
  ebike: { label: 'E-bike', watts: 300, mass: 102, cda: 0.55, crr: 0.009, flatCap: 6.9, note: 'about 15 mph, hills barely matter' },
};
const G = 9.81, RHO = 1.2, ETA = 0.95;
export const DESCENT_CAP = 8.3;           // 30 km/h
export const PATH_CAP = 6.4;              // 23 km/h among walkers
export const WALK = 1.3, PUSH = 1.2;      // m/s on the flat
export const STEP_WALK = 0.5, STEP_PUSH = 0.28;
/** Uniform-arrival delay at a fixed-time signal: (C - g)^2 / 2C for a 90 s cycle with 45% green. */
export const SIGNAL_CYCLE = 90, SIGNAL_GREEN = 0.45;
export const SIGNAL_DELAY = (SIGNAL_CYCLE * (1 - SIGNAL_GREEN)) ** 2 / (2 * SIGNAL_CYCLE);

export function rideSpeed(r: Rider, grade: number, rough = false): number {
  const a = Math.atan(grade), roll = r.mass * G * (r.crr * (rough ? 2 : 1) * Math.cos(a) + Math.sin(a));
  const drag = 0.5 * RHO * r.cda, p = ETA * r.watts;
  let lo = 0, hi = 25;                    // v*(roll + drag v^2) crosses p exactly once for v > 0
  for (let i = 0; i < 48; i++) { const v = (lo + hi) / 2; if (v * (roll + drag * v * v) < p) lo = v; else hi = v; }
  const cap = grade < -0.01 ? DESCENT_CAP : r.flatCap;
  return Math.max(PUSH * tobler(grade), Math.min(lo, rough ? cap * 0.8 : cap));
}
/** Tobler's hiking function, scaled to 1 on the flat. */
export function tobler(grade: number): number { return Math.exp(-3.5 * (Math.abs(grade + 0.05) - 0.05)); }

export const GRADE_BINS = 61, GRADE_STEP = 0.005; // -15% .. +15%
export const binOf = (g: number) => Math.max(0, Math.min(GRADE_BINS - 1, Math.round(g / GRADE_STEP) + 30));
export function speedTables(r: Rider) {
  const mk = (f: (g: number) => number) => Float64Array.from({ length: GRADE_BINS }, (_, i) => 1 / f((i - 30) * GRADE_STEP));
  return { ride: mk(g => rideSpeed(r, g)), rough: mk(g => rideSpeed(r, g, true)), path: mk(g => Math.min(PATH_CAP, rideSpeed(r, g))), walk: mk(g => WALK * tobler(g)), push: mk(g => PUSH * tobler(g)) };
}
