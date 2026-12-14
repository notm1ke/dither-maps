import type { DitherMap, FrameReport, MapLayer } from "../../engine";
import type { LonLat } from "../../geo";
import { createPanel, panelModel, type History } from "./panel";
import { register, summarize, type DevtoolsEntry, type Recording } from "./registry";
import { DevtoolsStats, type DevtoolsSnapshot } from "./stats";
import { applyOptions } from "../../options";

export type DevtoolsOptions = {
	id?: string;
	/** where the panel sits (default `"bottom-right"`); written out, not aliased, so the docs' props table shows the choices */
	corner?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
	/**
	 * List the map on `window.__DITHER_MAPS__` while mounted, for agents and the console (default true). See the
	 * dither-maps-debug skill.
	 */
	expose?: boolean;
	/** open the panel, or fold it to the frame-rate pill (default `false`, folded). A click on the pill toggles it too */
	open?: boolean;
};

/** how often the panel updates, and takes a sample for its sparklines */
const TICK_MS = 250;
/** samples kept: 15 seconds */
const HISTORY = 60;
/** frames kept for `frames()` */
const FRAMES_KEPT = 200;

const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** what an option goes back to when it's not given */
const DEFAULTS: Required<Omit<DevtoolsOptions, "id">> = { corner: "bottom-right", open: false, expose: true };

/**
 * A panel of live numbers for debugging a map: frame rate and cost, why each frame was drawn and what keeps the map
 * awake, the renderer and pixel ratio, the camera, the pointer, hit tests, and each layer's time. It draws nothing on
 * the canvas and never asks for a frame, so it doesn't change what it measures. Its parent needs a CSS position.
 */
export class DevtoolsLayer implements MapLayer {
	readonly id: string;
	private opts: Required<Omit<DevtoolsOptions, "id">>;
	private map: DitherMap | null = null;
	private stats: DevtoolsStats;
	private panel: ReturnType<typeof createPanel> | null = null;
	private pointer: { x: number; y: number; at: LonLat | null } | null = null;
	private cleanups: Array<() => void> = [];
	private recent: FrameReport[] = [];
	/** the sparklines' samples, oldest first */
	readonly history: History = { fps: [], frameMs: [], hits: [] };

	constructor(opts: DevtoolsOptions = {}) {
		this.id = opts.id ?? "devtools";
		this.opts = applyOptions({ ...DEFAULTS }, opts, DEFAULTS);
		this.stats = new DevtoolsStats(new Set([this.id]));
	}

	attach(map: DitherMap) {
		this.map = map;
		this.stats = new DevtoolsStats(new Set([this.id]));
		this.recent = [];
		for (const key of ["fps", "frameMs", "hits"] as const) this.history[key].length = 0;
		this.cleanups.push(
			map.onFrame((frame) => {
				this.stats.addFrame(frame);
				this.recent.push(frame);
				if (this.recent.length > FRAMES_KEPT) this.recent.shift();
			}),
			map.onHitTest((report) => this.stats.addHit(report, clock())),
		);

		const canvas = map.canvas;
		const move = (e: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			const x = e.clientX - rect.left;
			const y = e.clientY - rect.top;
			this.pointer = { x, y, at: map.unproject(x, y) };
		};
		const leave = () => {
			this.pointer = null;
		};
		canvas.addEventListener("pointermove", move, { passive: true });
		canvas.addEventListener("pointerleave", leave);
		this.cleanups.push(() => {
			canvas.removeEventListener("pointermove", move);
			canvas.removeEventListener("pointerleave", leave);
		});

		if (this.opts.expose) this.expose(map);

		const parent = canvas.parentElement;
		if (parent) {
			const panel = createPanel(parent);
			panel.place(this.opts.corner);
			panel.setOpen(this.opts.open);
			this.panel = panel;
			const history = this.history;
			const tick = () => {
				const now = clock();
				const stats = this.stats.snapshot(now);
				// an idle map costs nothing: its samples are zero, not the last frame's cost
				const sample = { fps: stats.fps, frameMs: stats.fps ? stats.frameMs : 0, hits: stats.hits.perSecond };
				for (const key of ["fps", "frameMs", "hits"] as const) {
					history[key].push(sample[key]);
					if (history[key].length > HISTORY) history[key].shift();
				}
				panel.show(panelModel({ map, stats, now, pointer: this.pointer }), history, map.style.landColor);
			};
			tick();
			const timer = setInterval(tick, TICK_MS);
			this.cleanups.push(() => {
				clearInterval(timer);
				panel.remove();
			});
		}
	}

	private exposed: (() => void) | null = null;

	private expose(map: DitherMap) {
		const entry: DevtoolsEntry = {
			id: this.id,
			element: map.canvas,
			snapshot: () => this.snapshot(),
			history: this.history,
			frames: () => this.recent.map((f) => this.withoutSelf(f)),
			record: (ms) => this.record(ms),
			map,
		};
		this.exposed = register(entry);
	}

	/** A frame as the user's map drew it: devtools' own (empty) layer left out. */
	private withoutSelf(frame: FrameReport): FrameReport {
		return { ...frame, layers: frame.layers.filter((l) => l.id !== this.id) };
	}

	/** Every frame the map draws over the next `ms` milliseconds, with a summary: what an agent asks for. */
	record(ms: number): Promise<Recording> {
		const map = this.map;
		if (!map) return Promise.reject(new Error("devtools isn't on a map"));
		const frames: FrameReport[] = [];
		const stop = map.onFrame((frame) => frames.push(frame));
		return new Promise((resolve) => {
			setTimeout(() => {
				stop();
				const own = frames.map((f) => this.withoutSelf(f));
				resolve({ ms, frames: own, summary: summarize(own, ms) });
			}, ms);
		});
	}

	detach() {
		this.exposed?.();
		this.exposed = null;
		for (const cleanup of this.cleanups) cleanup();
		this.cleanups = [];
		this.panel = null;
		this.map = null;
	}

	setOptions(opts: Partial<Omit<DevtoolsOptions, "id">>) {
		const openChanged = opts.open !== undefined && opts.open !== this.opts.open;
		applyOptions(this.opts, opts, DEFAULTS);
		this.panel?.place(this.opts.corner);
		if (openChanged) this.panel?.setOpen(this.opts.open);
		if (this.map && this.opts.expose && !this.exposed) this.expose(this.map);
		if (!this.opts.expose && this.exposed) {
			this.exposed();
			this.exposed = null;
		}
	}

	/** The numbers the panel shows, to log or assert on. */
	snapshot(): DevtoolsSnapshot {
		return this.stats.snapshot(clock());
	}

	draw() {}
}
