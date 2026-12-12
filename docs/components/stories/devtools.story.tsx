import { defineStory } from '@/lib/story';
import { DevtoolsDemo } from './devtools-demo';

export const story = defineStory({
  Component: DevtoolsDemo,
  args: { initial: { preset: 'quiet', flights: false, arcs: true, open: true, corner: 'bottom-right' } },
});
