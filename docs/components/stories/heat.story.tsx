import { defineStory } from '@/lib/story';
import { HeatDemo } from './heat-demo';

export const story = defineStory({
  Component: HeatDemo,
  args: { initial: { radius: 900, landOnly: true } },
});
