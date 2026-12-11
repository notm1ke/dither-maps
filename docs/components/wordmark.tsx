// The project mark, E4-short from the icon lab (design/icon-lab, round 3): a folded map, solid sea with dithered land.
// '#' is lit, '+' is a 50% checker (lit where x + y is even, as the lab draws it), '.' is empty.
const MARK = `
...##.##.......##
..###.###.....###
##++#.#++##.#####
#++++.#++##.+++##
#++++.#####.++++#
##++#.#+++#.+++##
###++.#+++#.#####
###++.##++#.#####
###+#.##+##.#++##
###+#.#####.#+++#
###.....###.###..
##.......##.##...`
  .trim()
  .split('\n');

// one rect per horizontal run of lit pixels, so the mark is a few dozen rects rather than one per pixel
const RUNS = MARK.flatMap((row, y) => {
  const runs: { x: number; y: number; w: number }[] = [];
  let start = -1;
  for (let x = 0; x <= row.length; x++) {
    const c = row[x];
    const lit = c === '#' || (c === '+' && (x + y) % 2 === 0);
    if (lit && start < 0) start = x;
    if (!lit && start >= 0) {
      runs.push({ x: start, y, w: x - start });
      start = -1;
    }
  }
  return runs;
});

const W = MARK[0].length;
const H = MARK.length;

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
