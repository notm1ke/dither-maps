'use client';
import { useState } from 'react';
import type { Arc } from 'dither-maps';
import { Arcs, DitherMap, FitBounds, Pins } from 'dither-maps/react';
import { Frame, ll, RouteTip, Tip, useInk } from './shared';

const ARCS: Arc[] = [
  { id: 'JFK-IST', from: ll('JFK'), to: ll('IST'), weight: 0.8 },
  { id: 'IST-SIN', from: ll('IST'), to: ll('SIN'), weight: 0.5 },
  { id: 'SFO-NRT', from: ll('SFO'), to: ll('NRT'), weight: 0.3 },
];

export interface ArcsDemoProps {
  /** stroke color; follows the docs theme when empty */
  color?: string;
  /** line width, CSS pixels */
  width?: number;
  /** line width of a highlighted arc */
  activeWidth?: number;
  /** seconds a new arc takes to draw in; 0 shows it at once */
  drawIn?: number;
  /** highlight the hovered arc and dim the rest */
  highlightOnHover?: boolean;
}

export function ArcsDemo({ color, width = 1, activeWidth = 2, drawIn = 1.2, highlightOnHover = true }: ArcsDemoProps) {
  const theme = useInk();
  const [hovered, setHovered] = useState<string | null>(null);
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} interactive style={{ height: '100%' }}>
        <Arcs
          arcs={ARCS}
          color={color || theme.ink}
          width={width}
          activeWidth={activeWidth}
          drawIn={drawIn}
          highlight={highlightOnHover && hovered ? [hovered] : null}
          onHover={setHovered}
        />
        <Pins
          pins={(['JFK', 'IST', 'SIN', 'SFO', 'NRT'] as const).map((id) => ({ id, label: id, lon: ll(id)[0], lat: ll(id)[1] }))}
          ink={color || theme.ink}
          halo={theme.halo}
        />
        <FitBounds arcs={ARCS} margin={24} />
        <Tip layer="arcs">{(hit) => <RouteTip id={hit.id} />}</Tip>
      </DitherMap>
      <span className="pointer-events-none absolute left-3 top-2 font-mono text-xs text-fd-muted-foreground">hover an arc</span>
    </Frame>
  );
}
