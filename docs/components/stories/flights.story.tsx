import { defineStory } from '@/lib/story';
import { FlightsDemo } from './flights-demo';

export const story = defineStory({
  Component: FlightsDemo,
  args: {
    initial: {
      planeCount: 6,
      planeSpeed: 60,
      planeScale: 1.5,
      trailLength: 60,
      routeAlpha: 0.18,
      airportMarkers: true,
      sprite: 'plane',
      highlightOnHover: true,
      dim: 0.12,
      pointerEmphasis: true,
    },
  },
});
