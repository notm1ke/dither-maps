// The project mark: a folded map, solid sea with dithered land.
// '#' is lit, '+' is a 50% checker (lit where x + y is even), '.' is empty.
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
export const RUNS = MARK.flatMap((row, y) => {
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

export const W = MARK[0].length;
export const H = MARK.length;
