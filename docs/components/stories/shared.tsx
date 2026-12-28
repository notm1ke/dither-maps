'use client';
import { createContext, useContext, useId, useSyncExternalStore, type ReactNode } from 'react';
import { Scrim, Tooltip, type TooltipProps } from 'dither-maps/react';
import { AIRPORTS, CITIES, distanceKm, type Iata } from './data';

export { AIRPORTS, CITIES, ROUTES, distanceKm, ll, routesOf, type Iata } from './data';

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

// the tooltip's second-rank text: the box's own text color, fainter. A theme grey would be wrong on the library's default box,
// which is dark in both themes (the light theme's muted grey all but vanished on it)
const TIP_MUTED = 'opacity-60';

/** `<Tooltip>` in the docs' own look: `unstyled`, and a class instead */
export const Tip = (props: Omit<TooltipProps, 'unstyled' | 'className'>) => (
  <Tooltip unstyled className="rounded-md border bg-fd-popover px-2 py-1 font-mono text-xs text-fd-popover-foreground shadow-md" {...props} />
);

const isIata = (code: string): code is Iata => code in AIRPORTS;

/** an airport: its code and city */
export const AirportTip = ({ code }: { code: string }) => (
  <>
    <span className="font-semibold">{code}</span> <span className={TIP_MUTED}>{isIata(code) ? CITIES[code] : ''}</span>
  </>
);

/** a route (`FROM-TO`): its ends and how far apart they are */
export const RouteTip = ({ id }: { id: string }) => {
  const [from, to] = id.split('-');
  if (!isIata(from) || !isIata(to)) return <>{id}</>;
  return (
    <>
      <span className="font-semibold">
        {from} → {to}
      </span>{' '}
      <span className={TIP_MUTED}>{distanceKm(AIRPORTS[from], AIRPORTS[to]).toLocaleString('en-US')} km</span>
    </>
  );
};

/**
 * A demo's hint in a corner, over a small scrim in the page's color so it reads over busy land. Goes inside
 * `<DitherMap>`: the scrim is a layer, kept to this hint by its own id.
 */
export const Hint = ({ children, className = 'left-3 top-2' }: { children: ReactNode; className?: string }) => {
  const id = useId();
  const theme = useInk();
  return (
    <>
      <Scrim id={`hint${id}`} target={`[data-hint="${id}"]`} color={theme.page} strength={0.85} blur={16} pad={10} />
      <span data-hint={id} className={`pointer-events-none absolute font-mono text-xs text-fd-muted-foreground ${className}`}>
        {children}
      </span>
    </>
  );
};
