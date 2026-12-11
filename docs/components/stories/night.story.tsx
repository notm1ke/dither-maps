import { defineStory } from '@/lib/story';
import { NightDemo } from './night-demo';

export const story = defineStory({
  Component: NightDemo,
  args: { initial: { live: true, hour: 12, day: 172, amount: 0.5, twilight: 12 } },
});
