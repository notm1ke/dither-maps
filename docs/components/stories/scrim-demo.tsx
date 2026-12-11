'use client';
import { DitherMap, Flights, Scrim, heroHome } from 'dither-maps/react';
import { AIRPORTS, Frame, ROUTES } from './shared';

export interface ScrimDemoProps {
  /** how dark it gets behind the text, 0 to 1 */
  strength?: number;
  /** how soft its far edges are, CSS pixels */
  blur?: number;
  /** how far past the text it reaches before it fades, CSS pixels */
  pad?: number;
  /** turn the scrim off to compare */
  enabled?: boolean;
}

export function ScrimDemo({ strength = 0.65, blur = 237, pad = 92, enabled = true }: ScrimDemoProps) {
  return (
    <Frame height={360}>
      <DitherMap mapStyle="hero" background="#000000" home={heroHome} style={{ position: 'absolute', inset: 0 }}>
        <Flights airports={AIRPORTS} routes={ROUTES} planeCount={5} />
        {enabled && <Scrim target="[data-scrim-demo]" strength={strength} blur={blur} pad={pad} />}
      </DitherMap>
      <div data-scrim-demo className="absolute left-6 top-6 max-w-[16rem] text-white">
        <p className="text-2xl font-semibold">A headline over the map</p>
        <p className="mt-1 text-sm opacity-80">The scrim darkens the map behind this block, wherever it is.</p>
      </div>
    </Frame>
  );
}
