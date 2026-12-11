import { defineStory } from '@/lib/story';
import { FitBoundsDemo } from './fit-bounds-demo';

export const story = defineStory({
  Component: FitBoundsDemo,
  args: { initial: { trip: 'JFK → SIN via IST', paddingLeft: 0, margin: 40 } },
});
