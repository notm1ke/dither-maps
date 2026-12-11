'use client';
import { DitherMap, Graticule } from 'dither-maps/react';
import { Frame, useInk } from './shared';

export interface GraticuleDemoProps {
  /** degrees between lines; empty to follow the zoom */
  step?: number;
  /** when following the zoom, the least CSS pixels between lines */
  spacing?: number;
  /** dots in the dither grid, solid grid cells, or a smooth line */
  lineStyle?: 'dotted' | 'pixels' | 'line';
  /** the lines' opacity, 0 to 1; empty for the land's alpha × 1.5 */
  alpha?: number;
  /** a `line`'s width, CSS pixels */
  width?: number;
}

export function GraticuleDemo({ step, spacing = 56, lineStyle = 'dotted', alpha, width = 1 }: GraticuleDemoProps) {
  const theme = useInk();
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} interactive style={{ height: '100%' }}>
        <Graticule step={step} spacing={spacing} style={lineStyle} alpha={alpha} width={width} />
      </DitherMap>
    </Frame>
  );
}
