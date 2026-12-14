// the types the reference tables are generated from. A table shows a union by its alias's name, if it has one (any
// alias of the same union counts): write unions out in the option types, without an alias, so the table lists the choices
import type { ComponentPropsWithoutRef } from 'react';
import type { DitherMapProps as AllMapProps } from 'dither-maps/react';

export type {
  ArcsProps,
  BeaconsProps,
  CountriesProps,
  FitBoundsProps,
  FlightsProps,
  GraticuleProps,
  WeightedProps,
  DaylightProps,
  DevtoolsProps,
  LayerProps,
  PinsProps,
  ScrimProps,
  TooltipProps,
  UseTooltipOptions,
  TooltipPlacement,
  HoverState,
} from 'dither-maps/react';
export type { DitherStyle, FrameReport, FrameState, InteractionOptions, MapLayer } from 'dither-maps';

// the map's own props: the <div>'s other attributes (aria-*, data-*, id…) pass through, and would bury them in the table
export type DitherMapProps = Omit<AllMapProps, Exclude<keyof ComponentPropsWithoutRef<'div'>, 'className' | 'style' | 'children' | 'onClick'>>;
export type { BorderOptions } from 'dither-maps/features';

// the engine (a ref or useMap() gives it), split into the API reference's tables
import type { DitherMapInstance } from 'dither-maps/react';

export type CameraMethods = Pick<DitherMapInstance, 'flyTo' | 'jumpTo' | 'fitBounds' | 'goHome' | 'panBy' | 'zoomAt' | 'setHome' | 'setPadding'>;
export type ReadingMembers = Pick<
  DitherMapInstance,
  | 'camera' | 'destination' | 'isMoving' | 'home' | 'minZoom' | 'padding' | 'onCamera' | 'project' | 'unproject' | 'hitTest'
  | 'style' | 'layers' | 'rendererKind' | 'isFrozen' | 'isVisible' | 'homeScale' | 'currentLayout' | 'clock' | 'canvas'
>;
export type PointerMembers = Pick<DitherMapInstance, 'pointer' | 'setPointer'>;
export type LookMethods = Pick<DitherMapInstance, 'background' | 'setStyle' | 'setBackground' | 'setFrozen'>;
export type LayerMethods = Pick<DitherMapInstance, 'addLayer' | 'removeLayer' | 'setLayers' | 'invalidate' | 'refresh' | 'render' | 'onFrame' | 'onHitTest'>;
export type LifecycleMethods = Pick<DitherMapInstance, 'resize' | 'destroy'>;

// a public member added to the engine fails the docs build until it's in one of the tables above
type Listed = keyof (CameraMethods & ReadingMembers & PointerMembers & LookMethods & LayerMethods & LifecycleMethods);
type Unlisted = Exclude<keyof DitherMapInstance, Listed>;
const everyMemberListed: [Unlisted] extends [never] ? true : Unlisted = true;
void everyMemberListed;
