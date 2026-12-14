'use client';
import { useEffect, useRef, useState } from 'react';
import type { Hit } from 'dither-maps';
import { Countries, DitherMap, Flights, Scrim, heroHome, type DitherMapInstance } from 'dither-maps/react';
import { AIRPORTS, Frame, ROUTES, ll, routesOf, type Iata, AirportTip, RouteTip, Tip } from './shared';

export interface ExploreDemoProps {
  /** wheel zoom eases at this rate, per second; 0 jumps */
  smoothing?: number;
  /** degrees the view may pass the date line; 0 to pan round the world forever */
  wrapMargin?: number;
  /** zooming all the way out lands on the starting view */
  homeSnap?: boolean;
  /** planes near the pointer slow, get a ring, and step aside */
  pointerEmphasis?: boolean;
}

type Focus = { kind: 'route'; id: string } | { kind: 'airport'; iata: string } | null;

/** The places a focus is about, to frame. */
const placesOf = (focus: NonNullable<Focus>): [number, number][] => {
  if (focus.kind === 'airport') {
    const ids = routesOf(focus.iata);
    return [ll(focus.iata as Iata), ...ids.flatMap((id) => id.split('-').map((iata) => ll(iata as Iata)))];
  }
  return focus.id.split('-').map((iata) => ll(iata as Iata));
};

export function ExploreDemo({ smoothing = 10, wrapMargin = 20, homeSnap = true, pointerEmphasis = true }: ExploreDemoProps) {
  const map = useRef<DitherMapInstance>(null);
  const [hovered, setHovered] = useState<Hit | null>(null);
  const [focus, setFocus] = useState<Focus>(null);

  // what's lit: the focus, or what's under the pointer
  const routeIds = (target: Hit | Focus) => {
    if (!target) return null;
    if ('layer' in target) {
      if (target.layer !== 'flights') return null;
      const [kind, id] = [target.id.slice(0, target.id.indexOf(':')), target.id.slice(target.id.indexOf(':') + 1)];
      return kind === 'airport' ? routesOf(id) : [id];
    }
    return target.kind === 'airport' ? routesOf(target.iata) : [target.id];
  };
  const highlight = routeIds(focus) ?? routeIds(hovered);
  const country = hovered?.layer === 'countries' ? [hovered.id] : null;

  useEffect(() => {
    const engine = map.current;
    if (!engine) return;
    if (!focus) {
      engine.goHome({ easing: 'smooth', rate: 4 });
      return;
    }
    // framed only if it isn't already in view, and big enough
    engine.fitBounds(placesOf(focus), { fill: 0.8, maxZoom: 5, ifNeeded: { minFill: 0.4 }, easing: 'smooth', rate: 4 });
  }, [focus]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setFocus(null);
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);

  return (
    <Frame height={440}>
      <DitherMap
        ref={map}
        mapStyle="hero"
        background="#000000"
        home={heroHome}
        minZoom="home"
        homeSnap={homeSnap}
        wrap={wrapMargin > 0 ? { margin: wrapMargin } : true}
        interactive={{
          smoothing,
          pinchSpeed: 6.7,
          // a phone scrolls the page past the map
          pointerTypes: ['mouse', 'pen'],
          rehover: true,
          // a country stays lit while the map is dragged; the tooltip hides meanwhile
          keepHoverWhileDragging: true,
          // the pointer cursor only over what a click does something with
          cursor: (hit) => hit.layer === 'flights',
        }}
        style={{ position: 'absolute', inset: 0 }}
        onHover={setHovered}
        onClick={(hit) => {
          if (hit?.layer !== 'flights') return setFocus(null);
          const [kind, id] = [hit.id.slice(0, hit.id.indexOf(':')), hit.id.slice(hit.id.indexOf(':') + 1)];
          setFocus(kind === 'airport' ? { kind: 'airport', iata: id } : { kind: 'route', id });
        }}
      >
        <Countries highlight={country} fade={{ in: 14, out: 8, curve: 'exp' }} />
        <Flights
          airports={AIRPORTS}
          routes={ROUTES}
          planeCount={6}
          highlight={highlight}
          glow={focus ? 0.7 : 0.4}
          pointerEmphasis={pointerEmphasis ? { reach: 90, slow: 0.75, nudge: 5 } : false}
          planeHitRadius={16}
        />
        <Scrim target="[data-explore-text]" padding={{ top: 48, right: 32, bottom: 48 }} />
        <Tip>
          {(hit) =>
            hit.layer === 'countries' ? hit.id : hit.id.startsWith('airport:') ? <AirportTip code={hit.id.slice(8)} /> : <RouteTip id={hit.id.slice(6)} />
          }
        </Tip>
      </DitherMap>
      <div data-explore-text className="pointer-events-none absolute left-6 top-6 max-w-[15rem] text-white">
        <p className="text-xl font-semibold">Hover, click, drag and zoom</p>
        <p className="mt-1 text-sm opacity-80">Click a route, an airport or a plane to frame it. Escape or the sea goes back.</p>
      </div>
    </Frame>
  );
}
