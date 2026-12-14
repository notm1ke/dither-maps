'use client';
import { useState } from 'react';
import { DitherMap, Flights, heroHome } from 'dither-maps/react';
import { AIRPORTS, AirportTip, Frame, ROUTES, RouteTip, routesOf, Tip, useInk } from './shared';

const BOAT = ['....#....', '...###...', '..#####..', '..#####..', '#########', '.#######.'];

export interface FlightsDemoProps {
  /** planes in the air at once */
  planeCount?: number;
  /** how fast a plane crosses the screen, CSS pixels per second */
  planeSpeed?: number;
  /** CSS pixels per sprite pixel */
  planeScale?: number;
  /** length of the dotted trail behind a plane, CSS pixels */
  trailLength?: number;
  /** opacity of the routes */
  routeAlpha?: number;
  /** squares at the airports that pulse on departure and arrival */
  airportMarkers?: boolean;
  /** the sprite: a plane, or any rows of # and . drawn nose up */
  sprite?: 'plane' | 'boat';
  /** hover a route, an airport or a plane to single its routes out */
  highlightOnHover?: boolean;
  /** how far the other routes dim while some are singled out */
  dim?: number;
  /** planes near the pointer slow, get a ring, and step aside */
  pointerEmphasis?: boolean;
}

export function FlightsDemo({
  planeCount = 6,
  planeSpeed = 60,
  planeScale = 1.5,
  trailLength = 60,
  routeAlpha = 0.18,
  airportMarkers = true,
  sprite = 'plane',
  highlightOnHover = true,
  dim = 0.12,
  pointerEmphasis = true,
}: FlightsDemoProps) {
  const theme = useInk();
  const [hovered, setHovered] = useState<string | null>(null);
  // a route is singled out by its id; an airport by all of its routes
  const highlight = !highlightOnHover || !hovered
    ? null
    : hovered.startsWith('airport:')
      ? routesOf(hovered.slice('airport:'.length))
      : [hovered.slice('route:'.length)];

  return (
    <Frame height={360}>
      {/* not draggable, so the page scrolls; `rehover` notices a plane flying under a still pointer */}
      <DitherMap mapStyle="hero" home={heroHome} interactive={{ pan: false, zoom: false, rehover: true }} style={{ height: '100%' }}>
        <Flights
          airports={AIRPORTS}
          routes={ROUTES}
          planeCount={planeCount}
          planeSpeed={planeSpeed}
          planeScale={planeScale}
          trailLength={trailLength}
          routeAlpha={routeAlpha}
          planeColor={theme.ink}
          routeColor={theme.ink}
          airportMarkers={airportMarkers ? { color: theme.ink } : false}
          sprite={sprite === 'boat' ? BOAT : undefined}
          highlight={highlight}
          dim={dim}
          pointerEmphasis={pointerEmphasis ? {} : false}
          planeHitRadius={16}
          onHover={setHovered}
        />
        {/* a plane's hit is its route, so a plane passing under the pointer shows its route too */}
        <Tip layer="flights">
          {(hit) => (hit.id.startsWith('airport:') ? <AirportTip code={hit.id.slice(8)} /> : <RouteTip id={hit.id.slice(6)} />)}
        </Tip>
      </DitherMap>
    </Frame>
  );
}
