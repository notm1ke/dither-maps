'use client';
import type { Arc } from 'dither-maps';
import { Arcs, Countries, DitherMap, FitBounds, Pins, Tooltip, useTooltip } from 'dither-maps/react';
import type { Hit } from 'dither-maps';
import { AirportTip, Frame, Hint, ll, RouteTip, Tip, useDark, useInk } from './shared';

const ARCS: Arc[] = [
  { id: 'JFK-LHR', from: ll('JFK'), to: ll('LHR'), weight: 0.7 },
  { id: 'LHR-SIN', from: ll('LHR'), to: ll('SIN'), weight: 0.5 },
  { id: 'SFO-NRT', from: ll('SFO'), to: ll('NRT'), weight: 0.4 },
];
const PINS = (['JFK', 'LHR', 'SIN', 'SFO', 'NRT'] as const).map((id) => ({ id, label: id, lon: ll(id)[0], lat: ll(id)[1] }));

export interface TooltipDemoProps {
  /** the built-in box, the box restyled with a class, or a component of your own (`useTooltip`) */
  look?: 'default' | 'class' | 'custom';
  /** which layers' hits get a tooltip */
  layers?: 'all' | 'pins' | 'arcs' | 'countries';
}

/** what each layer's hits say */
const Content = ({ hit }: { hit: Hit }) =>
  hit.layer === 'pins' ? <AirportTip code={hit.id} /> : hit.layer === 'arcs' ? <RouteTip id={hit.id} /> : <>{hit.id}</>;

// the built-in box is dark unless told otherwise. On the light theme it gets light colors through its own props, so it
// follows the page like the other demos' tooltips do
const LIGHT_BOX = { background: 'rgba(255, 255, 255, 0.94)', color: '#171717', style: { border: '1px solid rgba(0, 0, 0, 0.1)' } };

/** a tooltip of your own: `useTooltip` keeps it by the pointer and says when to show it */
function CustomTooltip({ layer }: { layer?: string }) {
  const { ref, visible, hit } = useTooltip({ layer });
  if (!hit) return null;
  return (
    <div
      ref={ref}
      className="flex items-center gap-2 rounded-full border border-fd-primary/40 bg-fd-primary px-3 py-1 text-xs font-medium text-fd-primary-foreground shadow-lg transition-[opacity,scale] duration-150"
      style={{ opacity: visible ? 1 : 0, scale: visible ? 1 : 0.9 }}
    >
      <span className="size-1.5 rounded-full bg-fd-primary-foreground" />
      {hit.layer}: {hit.id}
    </div>
  );
}

export function TooltipDemo({ look = 'default', layers = 'all' }: TooltipDemoProps) {
  const theme = useInk();
  const box = useDark() ? {} : LIGHT_BOX;
  const layer = layers === 'all' ? undefined : layers;
  return (
    <Frame>
      <DitherMap mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }} interactive style={{ height: '100%' }}>
        <Countries />
        <Arcs arcs={ARCS} color={theme.ink} />
        <Pins pins={PINS} ink={theme.ink} halo={theme.halo} />
        <FitBounds arcs={ARCS} margin={24} />
        {look === 'default' && <Tooltip layer={layer} {...box}>{(hit) => <Content hit={hit} />}</Tooltip>}
        {look === 'class' && <Tip layer={layer}>{(hit) => <Content hit={hit} />}</Tip>}
        {look === 'custom' && <CustomTooltip layer={layer} />}
        <Hint>hover a pin, an arc or a country</Hint>
      </DitherMap>
    </Frame>
  );
}

