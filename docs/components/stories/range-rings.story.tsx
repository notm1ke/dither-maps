import { defineStory } from '@/lib/story';
import { RangeRingsDemo } from './range-rings-demo';

export const story = defineStory({
  Component: RangeRingsDemo,
  args: { initial: { km: 1500, rings: true } },
});
