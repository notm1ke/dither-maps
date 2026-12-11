import { defineStory } from '@/lib/story';
import { ScrimDemo } from './scrim-demo';

export const story = defineStory({
  Component: ScrimDemo,
  args: { initial: { strength: 0.65, blur: 237, pad: 92, enabled: true } },
});
