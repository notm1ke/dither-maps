'use client';
import { DitherMap, Flights, heroHome } from 'dither-maps/react';
import { AIRPORTS, Frame, ROUTES, useInk } from './shared';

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
}

export function FlightsDemo({ planeCount = 6, planeSpeed = 60, planeScale = 1.5, trailLength = 60, routeAlpha = 0.18, airportMarkers = true, sprite = 'plane' }: FlightsDemoProps) {
  const theme = useInk();
  return (
    <Frame height={360}>
      <DitherMap mapStyle="hero" home={heroHome} style={{ height: '100%' }}>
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
        />
      </DitherMap>
    </Frame>
  );
}
