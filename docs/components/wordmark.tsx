import { H, RUNS, W } from './mark-pixels';

/** The mark alone, in the current text color. 1.5 CSS px per pixel by default, the wordmark font's own pixel. */
export function Mark({ scale = 1.5, ...props }: { scale?: number } & React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={W * scale}
      height={H * scale}
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      {...props}
    >
      {RUNS.map((r) => (
        <rect key={`${r.x},${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
      ))}
    </svg>
  );
}

/** The mark and the name in Geist Pixel, sized so the font's pixels and the mark's match (1.5 CSS px). */
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <Mark />
      <span className="font-pixel text-[19.74px] leading-[20px] font-medium">dither-maps</span>
    </span>
  );
}
