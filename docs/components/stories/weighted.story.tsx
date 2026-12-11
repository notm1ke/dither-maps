import { defineStory } from '@/lib/story';
import { WeightedDemo } from './weighted-demo';

export const story = defineStory({
  Component: WeightedDemo,
  args: { initial: { radius: 900, landOnly: true } },
});
