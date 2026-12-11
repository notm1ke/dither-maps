'use client';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { Airports, Route } from 'dither-maps/features';

export const AIRPORTS = {
  SFO: [-122.38, 37.62], LAX: [-118.41, 33.94], JFK: [-73.78, 40.64], BOS: [-71.01, 42.36], ORD: [-87.9, 41.98],
  DEN: [-104.67, 39.86], YYZ: [-79.63, 43.68], CUN: [-86.88, 21.04], NRT: [140.39, 35.77], IST: [28.81, 40.98],
  WAW: [20.97, 52.17], ZRH: [8.55, 47.46], LHR: [-0.45, 51.47], SIN: [103.99, 1.36], SYD: [151.18, -33.95], GRU: [-46.47, -23.43],
} satisfies Airports;

export type Iata = keyof typeof AIRPORTS;

export const ROUTES: Route[] = [
  { from: 'SFO', to: 'JFK', count: 8 }, { from: 'BOS', to: 'SFO', count: 5 }, { from: 'NRT', to: 'SFO', count: 2 },
  { from: 'JFK', to: 'WAW', count: 3 }, { from: 'IST', to: 'LAX', count: 1 }, { from: 'NRT', to: 'YYZ', count: 1 },
  { from: 'JFK', to: 'LHR', count: 4 }, { from: 'LHR', to: 'ZRH', count: 2 }, { from: 'ORD', to: 'DEN', count: 3 },
  { from: 'CUN', to: 'JFK', count: 2 }, { from: 'LHR', to: 'SIN', count: 1 }, { from: 'SIN', to: 'SYD', count: 1 },
  { from: 'GRU', to: 'JFK', count: 1 },
];

export const ll = (iata: Iata) => AIRPORTS[iata] as [number, number];

// the docs switch themes with a class on <html>; follow it so the maps' colors match the page
const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
};

export const useDark = () =>
  useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains('dark'),
    () => true,
  );

/** colors that read on the docs' light or dark background. `page` is the docs' own background (fd-background) */
export const useInk = () => {
  const dark = useDark();
  return dark
    ? { land: '#9d8ce0', alpha: 0.32, ink: '#eeeaff', halo: '#0a0a0a', page: '#121212' }
    : { land: '#5b4bb0', alpha: 0.42, ink: '#1d1830', halo: '#ffffff', page: '#f5f5f5' };
};

// lets a page show the story demos smaller (the home page's gallery) without a height control on every story
const FrameHeight = createContext<number | null>(null);
export const FrameHeightProvider = FrameHeight.Provider;

/** a box with a height for the map to fill */
export const Frame = ({ children, height = 320 }: { children: ReactNode; height?: number }) => (
  <div className="not-prose relative w-full overflow-hidden rounded-lg" style={{ height: useContext(FrameHeight) ?? height }}>
    {children}
  </div>
);
