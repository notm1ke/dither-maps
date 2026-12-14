/**
 * How something fades in and out: over this many seconds (linear), or `{ in, out }` for each way. With
 * `curve: "exp"` the numbers are rates per second instead: quick to start, slow to finish.
 */
export type Fade = number | { in: number; out: number; curve?: "linear" | "exp" };

/** One step of a fade from `from` toward `to` (0 to 1), `dt` seconds on. Lands on `to` exactly once it's close. */
export const fadeToward = (from: number, to: number, dt: number, fade: Fade | undefined, frozen = false): number => {
	if (frozen || from === to) return to;
	const rising = to > from;
	if (typeof fade === "object" && fade.curve === "exp") {
		const rate = rising ? fade.in : fade.out;
		if (!(rate > 0)) return to;
		const next = from + (to - from) * (1 - Math.exp(-dt * rate));
		return Math.abs(to - next) < 0.002 ? to : next;
	}
	const seconds = typeof fade === "object" ? (rising ? fade.in : fade.out) : fade;
	if (!seconds) return to;
	const step = dt / seconds;
	return rising ? Math.min(to, from + step) : Math.max(to, from - step);
};
