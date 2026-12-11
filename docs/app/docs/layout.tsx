import { source } from '@/lib/source';
import { DocsLayout } from 'fumadocs-ui/layouts/notebook';
import { baseOptions } from '@/lib/layout.shared';

// the notebook layout, as on fumadocs.dev: a navbar across the top and a sidebar of its own width under it, rather than
// a sidebar column that grows to fill a wide screen
export default function Layout({ children }: LayoutProps<'/docs'>) {
  const { nav, ...base } = baseOptions();
  return (
    <DocsLayout {...base} nav={{ ...nav, mode: 'top' }} tree={source.getPageTree()}>
      {children}
    </DocsLayout>
  );
}
