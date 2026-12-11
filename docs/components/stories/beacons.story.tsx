import { defineStory } from '@/lib/story';
import { BeaconsDemo } from './beacons-demo';

export const story = defineStory({
  Component: BeaconsDemo,
  args: { initial: { label: 'you are here', size: 6, reach: 30, period: 2.2, second: false } },
});
