'use client';
import { useState } from 'react';
import { countryFocus } from 'dither-maps/features';
import { Countries, DitherMap, useMap } from 'dither-maps/react';
import { Frame, useInk } from './shared';

export interface CountriesDemoProps {
  /** countries lit from the start, by name */
  highlight?: string[];
  /** how many of a lit country's pixels are on, 0 to 1 */
  density?: number;
  /** seconds a highlight takes to fade in or out */
  fade?: number;
  /** light the country under the pointer */
  hover?: boolean;
  /** fly to a country when it's clicked */
  zoomOnClick?: boolean;
}

function Lit({ highlight, density, fade, hover, zoomOnClick }: Required<CountriesDemoProps>) {
  const map = useMap();
  const [hovered, setHovered] = useState<string | null>(null);
  const lit = hover && hovered ? [...highlight, hovered] : highlight;
  return (
    <>
      <Countries
        highlight={lit}
        density={density}
        fade={fade}
        onHover={setHovered}
        onClick={(name) => zoomOnClick && map?.fitBounds(countryFocus(name) ?? [], { margin: 40 })}
      />
      <span className="pointer-events-none absolute left-3 top-2 font-mono text-xs text-fd-muted-foreground">{hovered ?? 'hover a country'}</span>
    </>
  );
}

export function CountriesDemo({ highlight = ['Japan', 'Brazil'], density = 0.85, fade = 0.25, hover = true, zoomOnClick = true }: CountriesDemoProps) {
  const theme = useInk();
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: 0.45 }} interactive style={{ height: '100%' }}>
        <Lit highlight={highlight} density={density} fade={fade} hover={hover} zoomOnClick={zoomOnClick} />
        <HomeButton />
      </DitherMap>
    </Frame>
  );
}

function HomeButton() {
  const map = useMap();
  return (
    <button
      type="button"
      onClick={() => map?.goHome()}
      className="absolute right-2 top-2 rounded-md border bg-fd-background px-2 py-0.5 font-mono text-xs text-fd-muted-foreground hover:text-fd-foreground"
    >
      home
    </button>
  );
}
