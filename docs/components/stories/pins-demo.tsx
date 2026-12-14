'use client';
import { useRef } from 'react';
import type { Pin, PinsLayer } from 'dither-maps';
import { DitherMap, Pins } from 'dither-maps/react';
import { AIRPORTS, AirportTip, Frame, type Iata, Tip, useInk } from './shared';

export interface PinsDemoProps {
  /** pins and labels; follows the docs theme when empty */
  ink?: string;
  /** side of a pin, CSS pixels */
  size?: number;
  /** a filled square or a square outline */
  shape?: 'square' | 'outline';
  /** draw the labels (colliding ones are dropped) */
  labels?: boolean;
  /** a ring around pins and labels so they read over the land */
  halo?: boolean;
}

export function PinsDemo({ ink, size = 5, shape = 'square', labels = true, halo = true }: PinsDemoProps) {
  const theme = useInk();
  const layer = useRef<PinsLayer>(null);
  // the biggest airports win label collisions: a lower priority number wins
  const pins: Pin[] = (Object.keys(AIRPORTS) as Iata[]).map((id, i) => ({
    id,
    label: id,
    lon: AIRPORTS[id][0],
    lat: AIRPORTS[id][1],
    shape,
    size,
    priority: i,
  }));
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} home={{ zoom: 1.1, centerLon: -20, centerLat: 30 }} interactive style={{ height: '100%' }}>
        <Pins ref={layer} pins={pins} ink={ink || theme.ink} halo={halo ? theme.halo : null} labels={labels} onClick={(id) => layer.current?.pulse(id)} />
        <Tip>{(hit) => <AirportTip code={hit.id} />}</Tip>
      </DitherMap>
      <span className="pointer-events-none absolute left-3 top-2 font-mono text-xs text-fd-muted-foreground">hover a pin, click it to pulse it</span>
    </Frame>
  );
}
