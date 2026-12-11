import { defineStory } from '@/lib/story';
import { ControlsDemo } from './controls-demo';

export const story = defineStory({
  Component: ControlsDemo,
  args: { initial: { zoom: 4, instant: false } },
});
