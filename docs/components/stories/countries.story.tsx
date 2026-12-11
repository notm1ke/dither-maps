import { defineStory } from '@/lib/story';
import { CountriesDemo } from './countries-demo';

export const story = defineStory({
  Component: CountriesDemo,
  args: { initial: { highlight: ['United States of America'], density: 0.85, fade: 0.25, hover: true, zoomOnClick: true, borders: 'off', borderWidth: 1, coastlines: true } },
});
