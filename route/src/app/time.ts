/** The app always thinks in the city's clock, wherever the phone happens to be. */
let TZ = 'America/New_York';
export const setTz = (z: string) => { TZ = z; };
export function cityNow(ms = Date.now()): { date: string; secs: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, secs: +p.hour! * 3600 + +p.minute! * 60 + +p.second! + (ms % 1000) / 1000 };
}
export const clock = (s: number, ap = true) => { const x = ((Math.round(s / 60) % 1440) + 1440) % 1440, h = Math.floor(x / 60); return `${h % 12 || 12}:${String(x % 60).padStart(2, '0')}${ap ? (h < 12 ? ' am' : ' pm') : ''}`; };
/** Leaving times round down and arrivals round to the minute, so the app never asks for a dash. */
export const leave = (s: number, ap = true) => clock(Math.floor(s / 60) * 60, ap);
export const mins = (s: number) => Math.max(0, Math.round(s / 60));
export const dur = (s: number) => { const m = mins(s); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
export const miles = (m: number) => m < 160 ? `${Math.round(m * 3.281 / 10) * 10} ft` : `${(m / 1609.34).toFixed(m < 16000 ? 1 : 0)} mi`;
export const dayName = (iso: string, today: string) => { const d = Math.round((Date.parse(iso) - Date.parse(today)) / 864e5); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(',', ''); };
/** Minutes between the two clock times shown, so "12:30 to 12:58" always says 28. */
export const spanMin = (a: number, b: number) => Math.round(b / 60) - Math.floor(a / 60);
