import { defineStory } from '@/lib/story';
import { GraticuleDemo } from './graticule-demo';

export const story = defineStory({
  Component: GraticuleDemo,
  args: { initial: { spacing: 56, lineStyle: 'dotted', width: 1 } },
});
