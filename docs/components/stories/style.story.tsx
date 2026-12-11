import { defineStory } from '@/lib/story';
import { StyleDemo } from './style-demo';

export const story = defineStory({
  Component: StyleDemo,
  args: { initial: { preset: 'quiet', renderer: 'auto' } },
});
