import Link from 'fumadocs-core/link';
import { Card, Cards } from 'fumadocs-ui/components/card';
import { ServerCodeBlock } from 'fumadocs-ui/components/codeblock.rsc';
import { HeroMap } from './home/hero-map';
import { LayerGallery } from './home/layer-gallery';
import { ArcsDemo } from './stories/arcs-demo';

// the same sample as the introduction, beside the map it draws
const SAMPLE = `import { Arcs, DitherMap, FitBounds, Pins } from 'dither-maps/react';

export function Trip() {
  return (
    <DitherMap interactive style={{ height: 320 }}>
      <Arcs arcs={arcs} highlight={hovered} onHover={setHovered} />
      <Pins pins={pins} />
      <FitBounds arcs={arcs} />
    </DitherMap>
  );
}`;

const GUIDES = [
  { title: 'Quick start', href: '/docs/quick-start', description: 'Install it and put a map on a page.' },
  { title: 'Customization', href: '/docs/customization', description: 'Colors, dither, presets, themes and the view.' },
  { title: 'Controlling the map', href: '/docs/controlling-the-map', description: 'Fly the camera from your own code.' },
  { title: 'Writing your own layers', href: '/docs/writing-layers', description: 'Draw anything else on top of the map.' },
];

function Section({ title, description, children }: { title: string; description: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-pixel pixel-bold text-[26.32px] leading-tight">{title}</h2>
        <p className="max-w-[72ch] text-fd-muted-foreground text-pretty">{description}</p>
      </div>
      {children}
    </section>
  );
}

export function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-(--fd-layout-width) flex-1 flex-col gap-24 px-4 pt-6 pb-24 md:pt-10">
      <HeroMap>
        <h1 className="font-pixel pixel-bold text-[26.32px] leading-[1.15] text-balance sm:text-[39.48px]">
          Dithered world maps for React and the canvas.
        </h1>
        <p className="mt-4 max-w-[48ch] text-fd-muted-foreground text-pretty">
          An ordered dither of the world on a canvas, with routes, pins, planes and highlights composed on top as React
          components.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/docs/quick-start"
            className="inline-flex h-10 items-center rounded-md bg-fd-primary px-4 text-sm font-medium text-fd-primary-foreground transition-opacity hover:opacity-90"
          >
            Get started
          </Link>
          <a
            href="https://www.npmjs.com/package/dither-maps"
            data-track="npm_click"
            className="inline-flex h-10 items-center gap-2.5 rounded-md border bg-fd-background/70 px-4 font-mono text-sm backdrop-blur transition-colors hover:bg-fd-accent"
          >
            <svg viewBox="0 0 2500 2500" className="size-4 shrink-0 rounded-[2px]" aria-hidden="true">
              <path fill="#c00" d="M0 0h2500v2500H0z" />
              <path fill="#fff" d="M1241.5 268.5h-973v1962.9h972.9V763.5h495v1467.9h495V268.5z" />
            </svg>
            dither-maps
          </a>
        </div>
      </HeroMap>

      <Section
        title="A map is layers"
        description={
          <>
            A <code className="font-mono text-[0.9em]">{'<DitherMap>'}</code> holds layer components, drawn in the order
            you write them. Hover an arc.
          </>
        }
      >
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <ServerCodeBlock lang="tsx" code={SAMPLE} codeblock={{ className: 'my-0' }} />
          <div className="overflow-hidden rounded-lg border">
            <ArcsDemo />
          </div>
        </div>
      </Section>

      <Section title="Built-in layers" description="Each one has a page with live controls. These are the same maps.">
        <LayerGallery />
      </Section>

      <Section title="Guides" description="Make it yours, move it from code, or draw something new on it.">
        <Cards>
          {GUIDES.map((guide) => (
            <Card key={guide.href} {...guide} />
          ))}
        </Cards>
      </Section>
    </main>
  );
}
