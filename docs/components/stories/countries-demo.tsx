'use client';
import { useState } from 'react';
import { countryFocus } from 'dither-maps/features';
import { Countries, DitherMap, useMap } from 'dither-maps/react';
import { Frame, Tip, useInk } from './shared';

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
  /** the borders between countries: dots in the dither grid, solid grid cells, a smooth line, or none */
  borders?: 'off' | 'dotted' | 'pixels' | 'line';
  /** the borders' opacity, 0 to 1; empty for the land's alpha × 2 */
  borderAlpha?: number;
  /** a `line` border's width, CSS pixels */
  borderWidth?: number;
  /** outline the coasts too, not only the lines between countries */
  coastlines?: boolean;
}

function Lit({ highlight, density, fade, hover, zoomOnClick, borders, borderAlpha, borderWidth, coastlines }: CountriesDemoProps & Required<Pick<CountriesDemoProps, 'highlight' | 'hover' | 'zoomOnClick'>>) {
  const map = useMap();
  const [hovered, setHovered] = useState<string | null>(null);
  const lit = hover && hovered ? [...highlight, hovered] : highlight;
  return (
    <>
      <Countries
        highlight={lit}
        density={density}
        fade={fade}
        borders={borders && borders !== 'off' ? { style: borders, alpha: borderAlpha, width: borderWidth, coastlines } : false}
        onHover={setHovered}
        onClick={(name) => zoomOnClick && map?.fitBounds(countryFocus(name) ?? [], { margin: 40 })}
      />
      <Tip layer="countries">{(hit) => hit.id}</Tip>
      <span className="pointer-events-none absolute left-3 top-2 font-mono text-xs text-fd-muted-foreground">hover a country</span>
    </>
  );
}

export function CountriesDemo({ highlight = ['United States of America'], density = 0.85, fade = 0.25, hover = true, zoomOnClick = true, borders = 'off', borderAlpha, borderWidth = 1, coastlines = true }: CountriesDemoProps) {
  const theme = useInk();
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: 0.45 }} interactive style={{ height: '100%' }}>
        <Lit highlight={highlight} density={density} fade={fade} hover={hover} zoomOnClick={zoomOnClick} borders={borders} borderAlpha={borderAlpha} borderWidth={borderWidth} coastlines={coastlines} />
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
