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
  const beacons = [{ id: 'sfo', lon: ll('SFO')[0], lat: ll('SFO')[1], label }];
  if (second) beacons.push({ id: 'den', lon: ll('DEN')[0], lat: ll('DEN')[1], label: 'next stop' });
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} home={{ zoom: 2.4, centerLon: -112, centerLat: 40 }} style={{ height: '100%' }}>
        <Beacons beacons={beacons} size={size} reach={reach} period={period} color={color || theme.ink} labelShadow={theme.page} />
      </DitherMap>
    </Frame>
  );
}
