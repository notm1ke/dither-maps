'use client';
import { useState, type ReactNode } from 'react';
import { HERO_STYLE } from 'dither-maps';
import { Countries, DitherMap, Flights, Scrim, heroHome } from 'dither-maps/react';
import { AIRPORTS, ROUTES, useInk } from '../stories/shared';

/**
 * The home page's hero: the library drawing its own landing page. Planes fly the routes, the country under the pointer
 * lights up, and a scrim keeps the headline (`children`, marked `data-map-scrim`) readable over it.
 * Not `interactive`: the wheel scrolls the page here, it doesn't zoom the map.
 */
export function HeroMap({ children }: { children: ReactNode }) {
  const theme = useInk();
  const [hovered, setHovered] = useState<string | null>(null);
  return (
    <div className="relative overflow-hidden rounded-xl border">
      <div className="relative h-[22rem] sm:h-[clamp(26rem,68svh,40rem)]">
        <DitherMap
          mapStyle={{ ...HERO_STYLE, landColor: theme.land, landAlpha: theme.alpha + 0.12 }}
          home={heroHome}
          style={{ position: 'absolute', inset: 0 }}
        >
          <Countries highlight={hovered ? [hovered] : null} onHover={setHovered} />
          <Flights
            airports={AIRPORTS}
            routes={ROUTES}
            planeCount={7}
            planeColor={theme.ink}
            routeColor={theme.ink}
            airportMarkers={{ color: theme.ink }}
          />
          <Scrim color={theme.page} />
        </DitherMap>
        <span className="pointer-events-none absolute top-3 right-4 font-mono text-xs text-fd-muted-foreground">
          {hovered ?? 'hover a country'}
        </span>
      </div>
      {/* over the map from sm up, with the scrim behind it; under the map on a phone, where it would cover it all */}
      <div className="p-6 sm:pointer-events-none sm:absolute sm:inset-0 sm:flex sm:items-end sm:p-10">
        <div data-map-scrim className="max-w-xl sm:pointer-events-auto">
          {children}
        </div>
      </div>
    </div>
  );
}
