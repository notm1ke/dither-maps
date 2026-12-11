'use client';
import { useState } from 'react';
import { DitherMap, Weighted } from 'dither-maps/react';
import { AIRPORTS, Frame, useInk, type Iata } from './shared';

// made-up visitors per airport, for something to look at
const VISITS: Partial<Record<Iata, number>> = {
  JFK: 9, BOS: 4, ORD: 5, YYZ: 3, SFO: 7, LAX: 6, DEN: 2, CUN: 2,
  LHR: 8, ZRH: 4, WAW: 3, IST: 4, NRT: 6, SIN: 5, SYD: 3, GRU: 4,
};
const POINTS = Object.entries(VISITS).map(([iata, weight]) => {
  const [lon, lat] = AIRPORTS[iata as Iata];
  return { id: iata, lon, lat, weight };
});

export interface WeightedDemoProps {
  /** how far each place's warmth reaches, km */
  radius?: number;
  /** the dots' opacity, 0 to 1; empty for the land's alpha × 2 */
  alpha?: number;
  /** light only land; off to light the sea too */
  landOnly?: boolean;
  /** the dots' color; follows the docs theme when empty */
  color?: string;
}

export function WeightedDemo({ radius = 900, alpha, landOnly = true, color }: WeightedDemoProps) {
  const theme = useInk();
  const [hovered, setHovered] = useState<string | null>(null);
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} interactive style={{ height: '100%' }}>
        <Weighted points={POINTS} radius={radius} alpha={alpha} landOnly={landOnly} color={color || theme.ink} onHover={setHovered} />
        <span className="pointer-events-none absolute left-3 top-2 font-mono text-xs text-fd-muted-foreground">
          {hovered ? `${hovered}: ${VISITS[hovered as Iata]} visits` : 'hover the warm spots'}
        </span>
      </DitherMap>
    </Frame>
  );
}
