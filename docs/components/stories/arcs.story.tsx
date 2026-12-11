import { defineStory } from '@/lib/story';
import { ArcsDemo } from './arcs-demo';

export const story = defineStory({
  Component: ArcsDemo,
  args: { initial: { width: 1, activeWidth: 2, drawIn: 1.2, highlightOnHover: true } },
});
