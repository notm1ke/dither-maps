import type { Airports, Route } from 'dither-maps/features';

// the airports and routes the examples fly, in a plain module so server code can read them too
export const AIRPORTS = {
  SFO: [-122.38, 37.62], LAX: [-118.41, 33.94], JFK: [-73.78, 40.64], BOS: [-71.01, 42.36], ORD: [-87.9, 41.98],
  DEN: [-104.67, 39.86], YYZ: [-79.63, 43.68], CUN: [-86.88, 21.04], NRT: [140.39, 35.77], IST: [28.81, 40.98],
  WAW: [20.97, 52.17], ZRH: [8.55, 47.46], LHR: [-0.45, 51.47], SIN: [103.99, 1.36], SYD: [151.18, -33.95], GRU: [-46.47, -23.43],
} satisfies Airports;

export type Iata = keyof typeof AIRPORTS;

/** each airport's city, for tooltips */
export const CITIES: Record<Iata, string> = {
  SFO: 'San Francisco', LAX: 'Los Angeles', JFK: 'New York', BOS: 'Boston', ORD: 'Chicago', DEN: 'Denver',
  YYZ: 'Toronto', CUN: 'Cancún', NRT: 'Tokyo', IST: 'Istanbul', WAW: 'Warsaw', ZRH: 'Zürich', LHR: 'London',
  SIN: 'Singapore', SYD: 'Sydney', GRU: 'São Paulo',
};

/** the great-circle distance between two places, rounded to 10 km */
export const distanceKm = ([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]) => {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return Math.round((2 * 6371 * Math.asin(Math.sqrt(a))) / 10) * 10;
};

export const ROUTES: Route[] = [
  { from: 'SFO', to: 'JFK', count: 8 }, { from: 'BOS', to: 'SFO', count: 5 }, { from: 'NRT', to: 'SFO', count: 2 },
  { from: 'JFK', to: 'WAW', count: 3 }, { from: 'IST', to: 'LAX', count: 1 }, { from: 'NRT', to: 'YYZ', count: 1 },
  { from: 'JFK', to: 'LHR', count: 4 }, { from: 'LHR', to: 'ZRH', count: 2 }, { from: 'ORD', to: 'DEN', count: 3 },
  { from: 'CUN', to: 'JFK', count: 2 }, { from: 'LHR', to: 'SIN', count: 1 }, { from: 'SIN', to: 'SYD', count: 1 },
  { from: 'GRU', to: 'JFK', count: 1 },
];

export const ll = (iata: Iata) => AIRPORTS[iata] as [number, number];

/** An airport's routes, as ids (`FROM-TO`), for a flights highlight. */
export const routesOf = (airport: string) => ROUTES.filter((r) => r.from === airport || r.to === airport).map((r) => `${r.from}-${r.to}`);
