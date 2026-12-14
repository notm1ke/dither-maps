import { defineStory } from '@/lib/story';
import { ExploreDemo } from './explore-demo';

export const story = defineStory({
  Component: ExploreDemo,
  args: { initial: { smoothing: 10, wrapMargin: 20, homeSnap: true, pointerEmphasis: true } },
});
