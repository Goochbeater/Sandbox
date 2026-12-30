/** What differs from city to city in the interface. The data itself comes from public/data/<id>/. */
export interface Place { lat: number; lon: number; name: string }
export interface CityDef { id: string; name: string; area: string; size: number; near: { lat: number; lon: number }; rail: string; share: string | null; own: string; fold: string; live: string; samples: [Place, Place, string][] }
const KENS_G = { name: 'Ken’s Market, Greenwood', lat: 47.68159, lon: -122.35552 }, KENS_Q = { name: 'Ken’s Market, Queen Anne', lat: 47.63979, lon: -122.36453 }, BOEING = { name: 'Boeing Renton', lat: 47.49563, lon: -122.20708 };
export const CITIES: CityDef[] = [
  {
    id: 'seattle', name: 'Seattle', area: 'Seattle to Renton and SeaTac, Bellevue and Kirkland', size: 2200000, near: { lat: 47.61, lon: -122.33 }, rail: 'Link', share: null,
    own: 'Every bus has a rack on the front, and Link takes bikes all day. Metro racks hold bikes up to 55 lb, so check a heavy e-bike.', fold: 'Rides inside, folded.', live: 'King County Metro and Sound Transit',
    samples: [[KENS_G, BOEING, 'E Line down Aurora, then the 101'], [KENS_Q, BOEING, 'Downhill to the 101'], [KENS_G, { name: 'Downtown Kirkland', lat: 47.67690, lon: -122.20600 }, 'Over the 520 bridge by bus'], [{ name: 'Ballard', lat: 47.66870, lon: -122.38470 }, { name: 'Sea-Tac Airport', lat: 47.44470, lon: -122.29720 }, 'Bike, then Link']],
  },
  {
    id: 'boston', name: 'Boston', area: 'Boston, Cambridge, Somerville, Brookline and neighbours', size: 1340000, near: { lat: 42.36, lon: -71.08 }, rail: 'Subway', share: 'Bluebikes',
    own: 'Goes on the front rack of buses. On the subway it depends on the hour: Route knows the rules line by line.', fold: 'Allowed on everything, all day, when folded.', live: 'the MBTA',
    samples: [
      [{ name: 'Bellingham Square, Chelsea', lat: 42.39365, lon: -71.03336 }, { name: 'Congress Street, Seaport', lat: 42.35118, lon: -71.04523 }, 'The bus crosses a bridge bikes can’t'],
      [{ name: 'Brighton Center', lat: 42.34898, lon: -71.15316 }, { name: 'Roslindale Village', lat: 42.28716, lon: -71.13003 }, 'Ride, bus, ride'],
      [{ name: 'Jamaica Pond', lat: 42.31721, lon: -71.12042 }, { name: 'Terminal A, Logan Airport', lat: 42.36530, lon: -71.02010 }, 'Two trains and a ride each end'],
      [{ name: 'Arlington Center', lat: 42.41553, lon: -71.15650 }, { name: 'Museum of Fine Arts', lat: 42.33939, lon: -71.09403 }, 'Bike path, then the Red Line']],
  },
];
