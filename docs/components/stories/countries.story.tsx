import { defineStory } from '@/lib/story';
import { CountriesDemo } from './countries-demo';

export const story = defineStory({
  Component: CountriesDemo,
  args: { initial: { highlight: ['Japan', 'Brazil'], density: 0.85, fade: 0.25, hover: true, zoomOnClick: true, borders: 'dotted', borderWidth: 1, coastlines: true } },
});
