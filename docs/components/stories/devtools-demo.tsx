'use client';
import { useState } from 'react';
import { Arcs, DitherMap, Devtools, Flights } from 'dither-maps/react';
import { AIRPORTS, Frame, ROUTES, ll, useInk, type Iata } from './shared';

export interface DevtoolsDemoProps {
  /** the land's preset: `hero` drifts, so it never stops drawing; `quiet` rests */
  preset?: 'quiet' | 'hero';
  /** planes flying the routes: an animation that keeps the map drawing */
  flights?: boolean;
  /** arcs to hover, for hit tests */
  arcs?: boolean;
  /** open the panel; folded, it's a pill with the frame rate */
  open?: boolean;
  /** where the panel sits */
  corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
}

const ARCS = ROUTES.slice(0, 6).map((r) => ({ id: `${r.from}-${r.to}`, from: ll(r.from as Iata), to: ll(r.to as Iata) }));

export function DevtoolsDemo({ preset = 'quiet', flights = false, arcs = true, open = true, corner = 'bottom-right' }: DevtoolsDemoProps) {
  const theme = useInk();
  const [hovered, setHovered] = useState<string | null>(null);
  return (
    <Frame height={420}>
      <DitherMap interactive mapStyle={preset} style={{ position: 'absolute', inset: 0 }}>
        {arcs && <Arcs arcs={ARCS} color={theme.ink} highlight={hovered ? [hovered] : null} onHover={setHovered} />}
        {flights && <Flights airports={AIRPORTS} routes={ROUTES} planeCount={5} planeColor={theme.ink} routeColor={theme.ink} />}
        <Devtools open={open} corner={corner} />
      </DitherMap>
    </Frame>
  );
}
