'use client';
import { HERO_STYLE, QUIET_STYLE } from 'dither-maps';
import { DitherMap } from 'dither-maps/react';
import { Frame, useDark } from './shared';

// the presets' values, so overriding one field keeps the rest of the chosen preset
const presetValues = { quiet: QUIET_STYLE, hero: HERO_STYLE };

// the quiet preset's pale land is made for dark pages and all but vanishes on a light one: there, unless the controls
// set them, use the page's own "a light page" recipe
const QUIET_ON_LIGHT = { landColor: '#4a5d86', landAlpha: 0.38 };

export interface StyleDemoProps {
  /** start from a preset; the fields below override it */
  preset?: 'quiet' | 'hero';
  /** the color of a lit pixel */
  landColor?: string;
  /** the opacity of a lit pixel, 0 to 1 */
  landAlpha?: number;
  /** how many land pixels are lit, 0 to 1 */
  landDensity?: number;
  /** a faint speckle on the sea, 0 for none */
  oceanDensity?: number;
  /** how soft the coastline is, in dither pixels */
  blur?: number;
  /** how patchy the land is, 0 to 1 */
  noiseAmount?: number;
  /** patch size: a bigger number makes smaller patches */
  noiseScale?: number;
  /** how fast the patches drift; 0 holds them still */
  noiseSpeed?: number;
  /** CSS pixels per dither pixel */
  pixelSize?: number;
  /** the dither matrix */
  bayer?: 2 | 4 | 8;
  /** fill under the land; empty for transparent */
  background?: string;
  /** the GPU shader or the CPU fallback: the same pixels */
  renderer?: 'auto' | 'gpu' | 'cpu';
}

export function StyleDemo({ preset = 'quiet', renderer = 'auto', background, ...overrides }: StyleDemoProps) {
  const dark = useDark();
  // a preset name alone, or the preset with the fields that were set
  const set = {
    ...(preset === 'quiet' && !dark ? QUIET_ON_LIGHT : {}),
    ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined && v !== '')),
  };
  return (
    <Frame>
      <DitherMap
        key={`${preset}:${renderer}`}
        mapStyle={Object.keys(set).length ? { ...presetValues[preset], ...set } : preset}
        renderer={renderer}
        background={background || null}
        interactive
        style={{ height: '100%' }}
      />
    </Frame>
  );
}
