'use client';
import { DitherMap, Daylight } from 'dither-maps/react';
import { Frame, useInk } from './shared';

export interface DaylightDemoProps {
  /** follow the clock; off to set the moment below */
  live?: boolean;
  /** hour of the day, UTC, 0 to 24 */
  hour?: number;
  /** day of the year, 1 to 365: 80 and 266 are the equinoxes, 172 and 355 the solstices */
  day?: number;
  /** how many land dots go dark at full night, 0 to 1 */
  amount?: number;
  /** degrees the sun sinks before it's full night */
  twilight?: number;
  /** shade the night in this color instead of thinning the land */
  color?: string;
}

export function DaylightDemo({ live = true, hour = 12, day = 172, amount = 0.5, twilight = 12, color }: DaylightDemoProps) {
  const theme = useInk();
  const time = live ? undefined : Date.UTC(2026, 0, 1) + (day - 1) * 86_400_000 + hour * 3_600_000;
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} interactive style={{ height: '100%' }}>
        <Daylight time={time} amount={amount} twilight={twilight} color={color || undefined} />
      </DitherMap>
    </Frame>
  );
}
