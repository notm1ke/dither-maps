import type { DitherMap, FrameReport } from "../../engine";
import type { History } from "./panel";
import type { DevtoolsSnapshot } from "./stats";

/** What `record(ms)` gives back: every frame drawn in that time, and a summary of them. */
export type Recording = {
	/** how long it recorded, ms */
	ms: number;
	frames: FrameReport[];
	summary: {
		/** frames drawn, and the rate over the recording */
		count: number;
		fps: number;
		/** how many frames each cause asked for */
		causes: Record<string, number>;
		/** what was still asking for frames when it ended; empty if the map went idle */
		awakeAtEnd: string[];
		/** the slowest frame's cost, and the average, ms */
		slowestMs: number;
		averageMs: number;
		/** frames that laid the map out again, and that shaded the land from scratch */
		rebuilds: number;
		reshades: number;
		/** each layer's average update and draw time a frame, ms */
		layers: Record<string, { updateMs: number; drawMs: number }>;
	};
};

/** One map, as `window.__DITHER_MAPS__.maps` lists it while its devtools are mounted. */
export type DevtoolsEntry = {
	/** the devtools layer's id */
	id: string;
	/** the map's canvas, to tell maps apart on a page (`entry.element.closest('section')`, its size, …) */
	element: HTMLCanvasElement;
	/** what the panel shows now */
	snapshot(): DevtoolsSnapshot;
	/** the panel's sparklines: four samples a second for the last 15 seconds, oldest first */
	history: History;
	/** the most recent frames, oldest first (up to 200) */
	frames(): FrameReport[];
	/** every frame drawn over the next `ms` milliseconds, with a summary */
	record(ms: number): Promise<Recording>;
	/** the engine itself: camera moves, `setStyle`, `render` */
	map: DitherMap;
};

/** `window.__DITHER_MAPS__`: present while any map on the page has devtools mounted. */
export type DevtoolsGlobal = { version: 1; maps: DevtoolsEntry[] };

const KEY = "__DITHER_MAPS__";

/** Lists a map on `window` and returns a function that takes it off; the global goes when its last map does. */
export const register = (entry: DevtoolsEntry) => {
	if (typeof window === "undefined") return () => {};
	const host = window as unknown as Record<string, DevtoolsGlobal | undefined>;
	const global = (host[KEY] ??= { version: 1, maps: [] });
	global.maps.push(entry);
	return () => {
		const current = host[KEY];
		if (!current) return;
		current.maps = current.maps.filter((m) => m !== entry);
		if (!current.maps.length) delete host[KEY];
	};
};

/** Milliseconds to the microsecond: timers aren't finer than that, and the summary is read by people and agents. */
const round = (ms: number) => Math.round(ms * 1000) / 1000;

/** Sums up frames the way `record` reports them. */
export const summarize = (frames: FrameReport[], ms: number): Recording["summary"] => {
	const causes: Record<string, number> = {};
	const layerTotals: Record<string, { updateMs: number; drawMs: number; n: number }> = {};
	for (const frame of frames) {
		for (const cause of frame.causes) causes[cause] = (causes[cause] ?? 0) + 1;
		for (const layer of frame.layers) {
			const t = (layerTotals[layer.id] ??= { updateMs: 0, drawMs: 0, n: 0 });
			t.updateMs += layer.updateMs;
			t.drawMs += layer.drawMs;
			t.n++;
		}
	}
	const layers: Recording["summary"]["layers"] = {};
	for (const [id, t] of Object.entries(layerTotals)) layers[id] = { updateMs: round(t.updateMs / t.n), drawMs: round(t.drawMs / t.n) };
	const total = frames.reduce((sum, f) => sum + f.ms, 0);
	return {
		count: frames.length,
		fps: ms > 0 ? Math.round((frames.length / ms) * 1000 * 10) / 10 : 0,
		causes,
		awakeAtEnd: frames.at(-1)?.awake ?? [],
		slowestMs: round(frames.reduce((max, f) => Math.max(max, f.ms), 0)),
		averageMs: frames.length ? round(total / frames.length) : 0,
		rebuilds: frames.filter((f) => f.rebuilt).length,
		reshades: frames.filter((f) => f.reshaded).length,
		layers,
	};
};
