'use client';
import type { Arc } from 'dither-maps';
import { Arcs, DitherMap, FitBounds, Pins } from 'dither-maps/react';
import { Frame, type Iata, ll, useInk } from './shared';

const TRIPS = {
  'SFO → LHR': ['SFO', 'LHR'],
  'JFK → SIN via IST': ['JFK', 'IST', 'SIN'],
  'NRT → GRU via LAX': ['NRT', 'LAX', 'GRU'],
  'SYD → SIN': ['SYD', 'SIN'],
} satisfies Record<string, Iata[]>;

export interface FitBoundsDemoProps {
  /** the trip to frame */
  trip?: keyof typeof TRIPS;
  /** space a sidebar covers on the left, CSS pixels: framing avoids it */
  paddingLeft?: number;
  /** room around the trip, CSS pixels */
  margin?: number;
}

export function FitBoundsDemo({ trip = 'JFK → SIN via IST', paddingLeft = 0, margin = 40 }: FitBoundsDemoProps) {
  const theme = useInk();
  const stops: Iata[] = TRIPS[trip];
  const arcs: Arc[] = stops.slice(1).map((to, i) => ({ id: `${stops[i]}-${to}`, from: ll(stops[i]), to: ll(to) }));
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} style={{ height: '100%' }}>
        <Arcs arcs={arcs} color={theme.ink} />
        <Pins
          pins={stops.map((id, i) => ({ id, label: id, lon: ll(id)[0], lat: ll(id)[1], shape: i === stops.length - 1 ? 'outline' : 'square' }))}
          ink={theme.ink}
          halo={theme.halo}
        />
        <FitBounds arcs={arcs} padding={{ left: paddingLeft }} margin={margin} />
      </DitherMap>
      {paddingLeft > 0 && (
        <div className="pointer-events-none absolute inset-y-0 left-0 border-r border-dashed border-fd-primary/60 bg-fd-primary/10" style={{ width: paddingLeft }} />
      )}
    </Frame>
  );
}
