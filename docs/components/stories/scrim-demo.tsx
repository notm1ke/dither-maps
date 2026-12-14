'use client';
import { HERO_STYLE } from 'dither-maps';
import { DitherMap, Flights, Scrim, heroHome } from 'dither-maps/react';
import { AIRPORTS, Frame, ROUTES, useInk } from './shared';

export interface ScrimDemoProps {
  /** how strongly it covers the map behind the text, 0 to 1 */
  strength?: number;
  /** how soft its far edges are, CSS pixels */
  blur?: number;
  /** how far past the text it reaches before it fades, CSS pixels */
  pad?: number;
  /** turn the scrim off to compare */
  enabled?: boolean;
}

export function ScrimDemo({ strength = 0.65, blur = 237, pad = 92, enabled = true }: ScrimDemoProps) {
  // the docs theme's colors, as on the home page: the page shows through, and the scrim is the page's own color
  const theme = useInk();
  return (
    <Frame height={360}>
      <DitherMap
        mapStyle={{ ...HERO_STYLE, landColor: theme.land, landAlpha: theme.alpha + 0.12 }}
        home={heroHome}
        style={{ position: 'absolute', inset: 0 }}
      >
        <Flights airports={AIRPORTS} routes={ROUTES} planeCount={5} planeColor={theme.ink} routeColor={theme.ink} airportMarkers={{ color: theme.ink }} />
        {enabled && <Scrim target="[data-scrim-demo]" color={theme.page} strength={strength} blur={blur} pad={pad} />}
      </DitherMap>
      <div data-scrim-demo className="absolute left-6 top-6 max-w-[16rem] text-fd-foreground">
        <p className="text-2xl font-semibold">A headline over the map</p>
        <p className="mt-1 text-sm opacity-80">The scrim fades the map behind this block, wherever it is.</p>
      </div>
    </Frame>
  );
}
