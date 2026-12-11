import { defineStory } from '@/lib/story';
import { DaylightDemo } from './daylight-demo';

export const story = defineStory({
  Component: DaylightDemo,
  args: { initial: { live: true, hour: 12, day: 172, amount: 0.5, twilight: 12 } },
});
