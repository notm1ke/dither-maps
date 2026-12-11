'use client';
import Link from 'fumadocs-core/link';
import type { ComponentType } from 'react';
import { ArcsDemo } from '../stories/arcs-demo';
import { BeaconsDemo } from '../stories/beacons-demo';
import { CountriesDemo } from '../stories/countries-demo';
import { DaylightDemo } from '../stories/daylight-demo';
import { FitBoundsDemo } from '../stories/fit-bounds-demo';
import { FlightsDemo } from '../stories/flights-demo';
import { GraticuleDemo } from '../stories/graticule-demo';
import { PinsDemo } from '../stories/pins-demo';
import { WeightedDemo } from '../stories/weighted-demo';
import { FrameHeightProvider } from '../stories/shared';

// each tile is the layer's own story demo, at its defaults, a little shorter
const LAYERS: { name: string; href: string; description: string; Demo: ComponentType }[] = [
  { name: 'Arcs', href: '/docs/layers/arcs', description: 'Great-circle routes that draw in and highlight on hover.', Demo: ArcsDemo },
  { name: 'Flights', href: '/docs/layers/flights', description: 'Pixel planes flying a network of routes.', Demo: FlightsDemo },
  { name: 'Countries', href: '/docs/layers/countries', description: 'Light up countries by name, on hover or click.', Demo: CountriesDemo },
  { name: 'Weighted', href: '/docs/layers/weighted', description: 'Weighted places as warmth on the land.', Demo: WeightedDemo },
  { name: 'Daylight', href: '/docs/layers/daylight', description: 'Day and night, following the sun.', Demo: DaylightDemo },
  { name: 'Graticule', href: '/docs/layers/graticule', description: 'Lines of longitude and latitude in the dither.', Demo: GraticuleDemo },
  { name: 'Pins', href: '/docs/layers/pins', description: 'Labelled markers in a few pixel shapes.', Demo: PinsDemo },
  { name: 'Beacons', href: '/docs/layers/beacons', description: 'A pulsing "you are here".', Demo: BeaconsDemo },
  { name: 'FitBounds', href: '/docs/layers/fit-bounds', description: 'Frame places, clear of your UI.', Demo: FitBoundsDemo },
];

export function LayerGallery() {
  return (
    <FrameHeightProvider value={220}>
      <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {LAYERS.map(({ name, href, description, Demo }) => (
          <figure key={name} className="flex min-w-0 flex-col gap-3">
            <div className="overflow-hidden rounded-lg border">
              <Demo />
            </div>
            <figcaption className="flex flex-col gap-1">
              <Link href={href} className="w-fit font-medium hover:text-fd-primary">
                {name} →
              </Link>
              <span className="text-sm text-fd-muted-foreground">{description}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </FrameHeightProvider>
  );
}
