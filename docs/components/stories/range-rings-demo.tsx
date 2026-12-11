'use client';
import { useEffect, useState } from 'react';
import { Beacons, Countries, DitherMap, Layer } from 'dither-maps/react';
import { RangeRingsLayer, type RangeRing } from '../../../test/fixtures/range-rings-layer';
import { Frame, ll, useInk } from './shared';

// the "Writing your own layers" example: a class from the library's tests, wrapped in a component
function RangeRings({ rings, color }: { rings: RangeRing[]; color?: string }) {
  const [layer] = useState(() => new RangeRingsLayer(rings, { color }));
  useEffect(() => layer.set(rings), [layer, rings]);
  useEffect(() => layer.setOptions({ color }), [layer, color]);
  return <Layer layer={layer} />;
}

export interface RangeRingsDemoProps {
  /** the radius of the ring, kilometres */
  km?: number;
  /** draw it (it grows in again when switched back on) */
  rings?: boolean;
}

export function RangeRingsDemo({ km = 1500, rings = true }: RangeRingsDemoProps) {
  const theme = useInk();
  const zrh = ll('ZRH');
  const ringList = [{ id: `zrh-${km}`, center: zrh, km }];
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} home={{ zoom: 1.6, centerLon: 12, centerLat: 48 }} interactive style={{ height: '100%' }}>
        <Countries highlight={['Switzerland']} />
        {rings && <RangeRings rings={ringList} color={theme.ink} />}
        <Beacons beacons={[{ id: 'zrh', lon: zrh[0], lat: zrh[1], label: 'Zürich' }]} color={theme.ink} labelShadow={theme.page} />
      </DitherMap>
    </Frame>
  );
}
