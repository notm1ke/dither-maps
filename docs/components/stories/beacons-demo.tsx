'use client';
import { Beacons, DitherMap } from 'dither-maps/react';
import { Frame, ll, useInk } from './shared';

export interface BeaconsDemoProps {
  /** the label next to the beacon */
  label?: string;
  /** side of the core square, CSS pixels */
  size?: number;
  /** how far the ring grows past the core, CSS pixels */
  reach?: number;
  /** seconds per ring */
  period?: number;
  /** the core and ring; follows the docs theme when empty */
  color?: string;
  /** show a second beacon (it fades in and out as it comes and goes) */
  second?: boolean;
}

export function BeaconsDemo({ label = 'you are here', size = 6, reach = 30, period = 2.2, color, second = false }: BeaconsDemoProps) {
  const theme = useInk();
  const beacons = [{ id: 'zrh', lon: ll('ZRH')[0], lat: ll('ZRH')[1], label }];
  if (second) beacons.push({ id: 'ist', lon: ll('IST')[0], lat: ll('IST')[1], label: 'next stop' });
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} home={{ zoom: 2.4, centerLon: 16, centerLat: 46 }} style={{ height: '100%' }}>
        <Beacons beacons={beacons} size={size} reach={reach} period={period} color={color || theme.ink} labelShadow={theme.page} />
      </DitherMap>
    </Frame>
  );
}
