import { defineStory } from '@/lib/story';
import { PinsDemo } from './pins-demo';

export const story = defineStory({
  Component: PinsDemo,
  args: { initial: { size: 5, shape: 'square', labels: true, halo: true } },
});
