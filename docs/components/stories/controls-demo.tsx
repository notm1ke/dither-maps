'use client';
import type { Camera } from 'dither-maps';
import { DitherMap, Pins, useMap, type DitherMapInstance } from 'dither-maps/react';
import { useEffect, useRef, useState } from 'react';
import { AIRPORTS, Frame, type Iata, ll, useInk } from './shared';

const CITIES: Iata[] = ['SFO', 'JFK', 'LHR', 'IST', 'SIN', 'SYD'];

export interface ControlsDemoProps {
  /** the zoom to fly to a city at */
  zoom?: number;
  /** jump instead of flying (`duration: 0`) */
  instant?: boolean;
}

/** Inside the map: follows the camera with useMap() and onCamera. */
function CameraReadout() {
  const map = useMap();
  const [camera, setCamera] = useState<Camera | null>(null);
  useEffect(() => {
    if (!map) return;
    setCamera({ ...map.camera });
    return map.onCamera((next) => setCamera({ ...next }));
  }, [map]);
  if (!camera) return null;
  return (
    <div className="pointer-events-none absolute top-2 left-3 font-mono text-xs text-fd-muted-foreground">
      zoom {camera.zoom.toFixed(2)} · {camera.centerLon.toFixed(1)}°, {camera.centerLat.toFixed(1)}°
    </div>
  );
}

export function ControlsDemo({ zoom = 4, instant = false }: ControlsDemoProps) {
  const theme = useInk();
  // outside the map: the ref is the engine, filled in once the map exists
  const map = useRef<DitherMapInstance>(null);
  const duration = instant ? 0 : undefined;
  const button = 'rounded-md border bg-fd-background/80 px-2 py-1 font-mono text-xs backdrop-blur hover:bg-fd-accent';

  return (
    <Frame height={360}>
      <DitherMap
        ref={map}
        interactive
        mapStyle={{ landColor: theme.land, landAlpha: theme.alpha }}
        style={{ height: '100%' }}
        onClick={(hit, at) => at && map.current?.flyTo({ centerLon: at[0], centerLat: at[1], zoom: map.current.camera.zoom * 1.5 }, { duration })}
      >
        <Pins
          pins={CITIES.map((id) => ({ id, label: id, lon: ll(id)[0], lat: ll(id)[1] }))}
          ink={theme.ink}
          halo={theme.halo}
        />
        <CameraReadout />
      </DitherMap>
      <div className="absolute right-3 bottom-3 left-3 flex flex-wrap gap-1.5">
        {CITIES.map((id) => (
          <button
            key={id}
            type="button"
            className={button}
            onClick={() => map.current?.flyTo({ centerLon: AIRPORTS[id][0], centerLat: AIRPORTS[id][1], zoom }, { duration })}
          >
            {id}
          </button>
        ))}
        <button type="button" className={button} onClick={() => map.current?.fitBounds(CITIES.map(ll), { margin: 40, duration })}>
          fit all
        </button>
        <button type="button" className={button} onClick={() => map.current?.goHome({ duration })}>
          home
        </button>
      </div>
    </Frame>
  );
}
