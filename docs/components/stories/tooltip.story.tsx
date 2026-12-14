import { defineStory } from '@/lib/story';
import { TooltipDemo } from './tooltip-demo';

export const story = defineStory({
  Component: TooltipDemo,
  args: { initial: { look: 'default', layers: 'all' } },
});
