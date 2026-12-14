import { createDitherRenderer, type RendererChoice } from "./dither";
import type { DitherRenderer } from "./dither/renderer";
import {
	cameraToFit,
	createLayout,
	fitScale,
	latFromMercator,
	MERCATOR_RANGE,
	mercatorY,
	wrap180,
	type Camera,
	type Layout,
	type LonLat,
	type Padding,
} from "./geo";
import { DETAIL_SCALE, fineRings, loadLandDetail } from "./land";
import { PRESETS, QUIET_STYLE, type DitherStyle, type PresetName } from "./style";

const RAD = Math.PI / 180;

/** What a layer gets each frame. */
export type FrameState = {
	map: DitherMap;
	layout: Layout;
	/** seconds the map has been animating (stands still while frozen) */
	time: number;
	/** seconds since the last frame (0 while frozen) */
	dt: number;
	style: DitherStyle;
	/** device pixels per dither pixel, for drawing anything that should line up with the dither */
	cell: number;
	/** the camera is flying somewhere */
	moving: boolean;
	/** reduced motion: nothing should animate */
	frozen: boolean;
};

/** Something drawn over the land. Layers are drawn in order, so later ones are on top. */
export interface MapLayer {
	/** names the layer in hit results */
	readonly id: string;
	attach?(map: DitherMap): void;
	detach?(): void;
	/** Advance any animation. Return `true` to ask for another frame. */
	update?(state: FrameState): boolean | void;
	/** Draw. The context is scaled to CSS pixels; a layer that wants device pixels resets the transform (the engine restores it). */
	draw(ctx: CanvasRenderingContext2D, state: FrameState): void;
	/** What's under a point (CSS pixels in the map's box), by id, if anything. */
	hitTest?(x: number, y: number, state: FrameState): string | null;
}

export type Hit = { layer: string; id: string };

/** One frame, as `onFrame` reports it. Times are milliseconds. */
export type FrameReport = {
	/** when it was drawn (`performance.now()`) */
	at: number;
	/** the whole frame */
	ms: number;
	/** shading the land */
	landMs: number;
	/** the layout was built again (a camera move or resize) */
	rebuilt: boolean;
	/** the land was shaded from scratch, not just redrawn */
	reshaded: boolean;
	/**
	 * What asked for this frame: a layer's id (its data changed, or it's animating), or the engine's own reasons:
	 * `camera`, `noise`, `style`, `background`, `home`, `layers`, `resize`, `visible` (back on screen), `detail` (finer
	 * coastline loaded), `motion` (reduced motion switched), `refresh`, and `invalidate` for a call that gave no reason.
	 */
	causes: string[];
	/** what asked for the next frame; empty when the map goes idle */
	awake: string[];
	/** each layer, in draw order */
	layers: Array<{ id: string; updateMs: number; drawMs: number }>;
};

/** One hit test, as `onHitTest` reports it. */
export type HitReport = { x: number; y: number; hit: Hit | null; ms: number };

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

const smoothstep = (t: number) => {
	const x = Math.min(1, Math.max(0, t));
	return x * x * (3 - 2 * x);
};

/** Where the pointer is over the map (CSS pixels in its box), and `amount`: 1 while it's there, easing to 0 once it leaves. */
export type Pointer = { x: number; y: number; amount: number };

/** How `flyTo` moves: a timed `"tween"` (default) that pulls back on long trips, or a `"smooth"` exponential approach at `rate` per second. */
export type FlyOptions = {
	/** seconds, for a tween (default: from the distance). 0 jumps. */
	duration?: number;
	easing?: "tween" | "smooth";
	/** per second, for `"smooth"` (default 4) */
	rate?: number;
	/** put the camera's center at this point of the box (CSS pixels) rather than its middle */
	at?: { x: number; y: number };
};

export type FitOptions = FlyOptions & {
	/** space covered by other content, CSS pixels (default: the map's `padding`) */
	padding?: Partial<Padding>;
	/** CSS pixels kept clear around the places (default 110); ignored with `fill` */
	margin?: number;
	/** the fraction of the padded box the places fill, in place of `margin` */
	fill?: number;
	maxZoom?: number;
	/** the zoom for a single place (default 4), or `"keep"` to only bring it to the middle of the padded box */
	singleZoom?: number | "keep";
	/** don't move if the places are already in the padded box (and, with `minFill`, take up at least that fraction of it) */
	ifNeeded?: boolean | { minFill: number };
};

export type DitherMapOptions = {
	/** a preset name, or overrides on the quiet preset */
	style?: PresetName | Partial<DitherStyle>;
	/**
	 * The resting view, and what the noise is anchored to. A function gets the box's size, so a phone can get its own view:
	 * `(w, h) => w / h < 0.9 ? { zoom: 1.35, centerLon: -97, centerLat: 50 } : { zoom: 1, centerLon: 0, centerLat: 41 }`.
	 */
	home?: Camera | ((width: number, height: number) => Camera);
	/** fills the canvas under the land; `null` (default) leaves it transparent */
	background?: string | null;
	renderer?: RendererChoice;
	/** the furthest out (default 1), or `"home"`: no further out than the home view */
	minZoom?: number | "home";
	maxZoom?: number;
	/**
	 * `true` (default): pan round the world forever. `{ margin }`: stop `margin` degrees past the date line (measured at
	 * the padded box's edges), with longitude left unwrapped, so the camera can report e.g. 195.
	 */
	wrap?: true | { margin: number };
	/**
	 * Near the minimum zoom, pull the center toward home, so zooming all the way out lands on the home view. The number
	 * is how far above the minimum it starts, as a fraction of it (`true` is 0.25). Default off.
	 */
	homeSnap?: boolean | number;
	/** space over the map covered by other content (a sidebar, a heading), CSS pixels: framing and `wrap` keep clear of it */
	padding?: Partial<Padding>;
	/** load the finer (1:50m) coastline once zoomed in far enough (default true), or `"idle"`: fetch it early, when the browser is idle */
	detail?: boolean | "idle";
	/** without WebGL 2 (drawing on the CPU), hold still as under reduced motion. Default false. */
	freezeOnCpu?: boolean;
	/** `"auto"` (default) follows `prefers-reduced-motion`. Frozen, nothing animates and camera moves jump. */
	reducedMotion?: boolean | "auto";
	layers?: MapLayer[];
	/**
	 * Size the map to this element (default: the canvas's parent) and follow it as it resizes. `false` to call `resize` yourself.
	 * Measured with `getBoundingClientRect`, so the element needs a size of its own.
	 */
	container?: HTMLElement | false;
	/** the highest device pixel ratio drawn at (default 2) */
	maxDpr?: number;
};

type Tween = { from: Camera; to: Camera; t: number; duration: number; dip: number };

const DEFAULT_HOME: Camera = { zoom: 1, centerLon: 10, centerLat: 30 };

const resolveStyle = (style: DitherMapOptions["style"]): DitherStyle =>
	typeof style === "string" ? { ...PRESETS[style] } : { ...QUIET_STYLE, ...style };

/**
 * A dithered world map on a canvas. It draws only while something moves (the camera, drifting noise, a layer's
 * animation) and otherwise holds still, so it costs nothing at rest. It also stops while scrolled out of view.
 */
export class DitherMap {
	/** The canvas it draws into. */
	readonly canvas: HTMLCanvasElement;
	private ctx: CanvasRenderingContext2D;
	private renderer: DitherRenderer;
	private options: DitherMapOptions;
	private _style: DitherStyle;
	private _layers: MapLayer[] = [];

	private size = { width: 0, height: 0, dpr: 1 };
	private layout: Layout | null = null;
	private _camera: Camera;
	private _home: Camera;
	private tween: Tween | null = null;
	/** a smooth flight's destination, approached exponentially at `rate` */
	private target: Camera | null = null;
	private rate = 4;
	/** the camera the layout was last built for: small moves in a smooth flight don't rebuild it */
	private layoutCamera: Camera | null = null;
	private cameraDirty = false;
	private _padding: Padding;
	private pointerState = { x: 0, y: 0, from: 0, to: 0, since: 0 };
	private cpuFrozen = false;

	private time = 0;
	private lastNow: number | null = null;
	private raf = 0;
	private layoutDirty = true;
	private fresh = true;
	private visible = true;
	private destroyed = false;
	private frozen = false;

	private cleanups: Array<() => void> = [];
	private cameraListeners = new Set<(camera: Camera) => void>();
	private frameListeners = new Set<(frame: FrameReport) => void>();
	private hitListeners = new Set<(report: HitReport) => void>();
	/** why the next frame was asked for; only kept while something listens to frames */
	private causes = new Set<string>();

	constructor(canvas: HTMLCanvasElement, options: DitherMapOptions = {}) {
		this.canvas = canvas;
		this.options = options;
		this.ctx = canvas.getContext("2d")!;
		// The canvas is sized in whole device pixels, but at a fractional devicePixelRatio (0.9, 1.8: browser zoom, scaled
		// displays) its box is a fraction of a pixel off that size and it sits at fractional device positions, so the browser
		// resamples it. Smoothing turns a dither of one- or two-pixel dots grey; nearest neighbour keeps every dot whole.
		canvas.style.imageRendering = "pixelated";
		this.renderer = createDitherRenderer(options.renderer);
		this.cpuFrozen = Boolean(options.freezeOnCpu) && this.renderer.kind === "cpu";
		this._style = resolveStyle(options.style);
		this._home = typeof options.home === "function" ? DEFAULT_HOME : (options.home ?? DEFAULT_HOME);
		this._camera = { ...this._home };
		this._padding = { top: 0, right: 0, bottom: 0, left: 0, ...options.padding };

		for (const layer of options.layers ?? []) this.addLayer(layer);
		this.watchMotion(options.reducedMotion ?? "auto");
		this.watchVisibility();

		const container = options.container === false ? null : (options.container ?? canvas.parentElement);
		if (container) this.watchSize(container);
		if (options.detail === "idle") this.prefetchDetail();
	}

	// ---- state

	/** The style in use, with the preset's values filled in. */
	get style(): Readonly<DitherStyle> {
		return this._style;
	}

	/** The current camera: `{ zoom, centerLon, centerLat }`. */
	get camera(): Readonly<Camera> {
		return this._camera;
	}

	/** The resting view, which `goHome` flies back to. */
	get home(): Readonly<Camera> {
		return this._home;
	}

	/** Where the camera is headed: the end of the current flight, or where it is. */
	get destination(): Readonly<Camera> {
		return this.target ?? this.tween?.to ?? this._camera;
	}

	/** The camera is flying (a `flyTo`, or a smoothed zoom). */
	get isMoving() {
		return this.tween !== null || this.target !== null;
	}

	/** Space over the map covered by other content, CSS pixels. */
	get padding(): Readonly<Padding> {
		return this._padding;
	}

	/** Where the pointer is, as the interaction reports it. `amount` is 0 with no pointer over the map, and eases (8/s). */
	get pointer(): Pointer {
		const { x, y, from, to, since } = this.pointerState;
		return { x, y, amount: to + (from - to) * Math.exp((-8 * (now() - since)) / 1000) };
	}

	/** The layers, in draw order. */
	get layers(): readonly MapLayer[] {
		return this._layers;
	}

	/** The fill under the land, or `null` for a transparent canvas. */
	get background(): string | null {
		return this.options.background ?? null;
	}

	/** `"gpu"` or `"cpu"`: which renderer is drawing the land. */
	get rendererKind() {
		return this.renderer.kind;
	}

	/** The last frame's projection (`null` before the first), for layers. */
	get currentLayout() {
		return this.layout;
	}

	/** Whether it's on screen. Off screen it draws nothing until it scrolls back. */
	get isVisible() {
		return this.visible;
	}

	/** Nothing animates: reduced motion, `setFrozen(true)`, or `freezeOnCpu` on the CPU renderer. */
	get isFrozen() {
		return this.frozen;
	}

	/** Pixels per radian of the home view. */
	get homeScale() {
		return fitScale(this.size.width, this.size.height) * this._home.zoom;
	}

	/** Seconds the map has been animating; stands still while frozen. */
	get clock() {
		return this.time;
	}

	/** Longitude and latitude to CSS pixels in the map's box (`null` before it has a size). */
	project(lon: number, lat: number) {
		return this.layout?.project(lon, lat) ?? null;
	}

	/** The `[lon, lat]` under a point in CSS pixels (`null` before the map has a size). */
	unproject(x: number, y: number): LonLat | null {
		if (!this.layout) return null;
		const [lon, lat] = this.layout.unproject(x, y);
		return [wrap180(lon), lat];
	}

	// ---- setup

	/** A preset name, or overrides on the current style. In React, use the `mapStyle` prop. */
	setStyle(style: PresetName | Partial<DitherStyle>) {
		const next = typeof style === "string" ? { ...PRESETS[style] } : { ...this._style, ...style };
		if (next.pixelSize !== this._style.pixelSize) this.layoutDirty = true;
		this._style = next;
		this.fresh = true;
		this.invalidate("style");
	}

	/** The fill under the land; `null` leaves it transparent. In React, use the `background` prop. */
	setBackground(background: string | null) {
		this.options.background = background;
		this.invalidate("background");
	}

	/** The space covered by other content (a sidebar), CSS pixels: `fitBounds` and the `wrap` limit keep clear of it. */
	setPadding(padding: Partial<Padding>) {
		this._padding = { top: 0, right: 0, bottom: 0, left: 0, ...padding };
	}

	/**
	 * The interaction reports the pointer here (CSS pixels in the map's box); `null` when it leaves, is over content
	 * `ignore` covers, or is dragging the map. Layers read `pointer`.
	 */
	setPointer(at: { x: number; y: number } | null) {
		const state = this.pointerState;
		const to = at ? 1 : 0;
		if (at) {
			state.x = at.x;
			state.y = at.y;
		}
		if (to === state.to) return;
		state.from = this.pointer.amount;
		state.to = to;
		state.since = now();
	}

	/** Changes the resting view. `move` flies there too (default: only if the camera is at the old home). In React, use the `home` prop. */
	setHome(home: DitherMapOptions["home"], move?: boolean) {
		const atHome = !this.isMoving && sameCamera(this._camera, this._home);
		this.options.home = home;
		this._home = this.resolveHome();
		this.layoutDirty = true;
		if (move ?? atHome) this.flyTo(this._home);
		else this.invalidate("home");
	}

	/** Adds a layer, on top unless `index` says where. In React, use layer components. */
	addLayer(layer: MapLayer, index = this._layers.length) {
		this._layers.splice(index, 0, layer);
		layer.attach?.(this);
		this.invalidate("layers");
	}

	/** Takes a layer off the map. */
	removeLayer(layer: MapLayer) {
		const i = this._layers.indexOf(layer);
		if (i < 0) return;
		this._layers.splice(i, 1);
		layer.detach?.();
		this.invalidate("layers");
	}

	/** Replaces the layer list, in draw order. */
	setLayers(layers: MapLayer[]) {
		const next = new Set(layers);
		const before = new Set(this._layers);
		for (const layer of this._layers) if (!next.has(layer)) layer.detach?.();
		this._layers = [...layers];
		for (const layer of layers) if (!before.has(layer)) layer.attach?.(this);
		this.invalidate("layers");
	}

	/** Sets the size in CSS pixels and draws straight away (a resized canvas is blank until it's drawn again). */
	resize(width: number, height: number, dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1) {
		dpr = Math.min(dpr || 1, this.options.maxDpr ?? 2);
		if (width === this.size.width && height === this.size.height && dpr === this.size.dpr) return;

		const first = this.size.width === 0;
		this.size = { width, height, dpr };
		// assigning a canvas's size clears it, even to the same value, which is a blank frame until the next draw
		const w = Math.round(width * dpr);
		const h = Math.round(height * dpr);
		if (this.canvas.width !== w) this.canvas.width = w;
		if (this.canvas.height !== h) this.canvas.height = h;

		const home = this.resolveHome();
		if (first || (!this.isMoving && sameCamera(this._camera, this._home))) this._camera = { ...home };
		this._home = home;
		this._camera = this.constrain(this._camera);
		this.layoutDirty = true;
		this.fresh = true;
		if (this.frameListeners.size) this.causes.add("resize");
		this.render();
	}

	// ---- camera

	/** Sets the camera at once. */
	jumpTo(camera: Partial<Camera>) {
		this.tween = null;
		this.target = null;
		this._camera = this.constrain(this.pullHome({ ...this._camera, ...camera }));
		this.cameraChanged();
	}

	/**
	 * Moves the camera there: a tween that pulls back on long trips (default), or with `easing: "smooth"` an exponential
	 * approach. `at` puts the center at a point of the box instead of its middle. Jumps under reduced motion.
	 */
	flyTo(camera: Partial<Camera>, opts: FlyOptions = {}) {
		let next: Camera = { ...this._camera, ...camera };
		if (opts.at) next = this.centeredAt(next, opts.at);
		if (this.wrapMargin !== null) next.centerLon = this.reachableLon(next);
		const target = this.constrain(this.pullHome(next));
		if (this.frozen || this.size.width === 0 || opts.duration === 0) {
			this.jumpTo(target);
			return;
		}

		if (opts.easing === "smooth") {
			this.tween = null;
			this.target = target;
			this.rate = opts.rate ?? 4;
			this.invalidate("camera");
			return;
		}

		const { width, height } = this.size;
		// take the shortest way round the world
		const lon = this.wrapMargin === null ? target.centerLon + 360 * Math.round((this._camera.centerLon - target.centerLon) / 360) : target.centerLon;
		const from = { ...this._camera };
		const to = { ...target, centerLon: lon };

		// how far it travels, in screens (at the wider of the two zooms), decides how long it takes and how far it pulls back
		const dx = (to.centerLon - from.centerLon) * RAD;
		const dy = mercatorY(to.centerLat) - mercatorY(from.centerLat);
		const screens = (Math.hypot(dx, dy) * fitScale(width, height) * Math.min(from.zoom, to.zoom)) / Math.max(width, height, 1);
		const zoomChange = Math.abs(Math.log(to.zoom / from.zoom));
		const duration = opts.duration ?? Math.min(2.4, Math.max(0.9, 0.9 + 0.45 * screens + 0.2 * zoomChange));
		const dip = Math.min(1.1, 0.4 * Math.log1p(screens * 3));

		this.target = null;
		this.tween = { from, to, t: 0, duration, dip };
		this.invalidate("camera");
	}

	/**
	 * Flies to fit these `[lon, lat]` places inside the padding (space covered by other content), with `margin` CSS pixels
	 * around them or filling `fill` of the box. `ifNeeded` leaves the camera alone when they're already in view.
	 */
	fitBounds(points: LonLat[], opts: FitOptions = {}) {
		if (points.length === 0) return;
		const { width, height } = this.size;
		const padding = { ...this._padding, ...opts.padding };
		if (opts.ifNeeded && this.inView(points, padding, opts.ifNeeded === true ? 0 : opts.ifNeeded.minFill)) return;

		if (points.length === 1 && opts.singleZoom === "keep") {
			const [lon, lat] = points[0];
			const at = { x: (padding.left + width - padding.right) / 2, y: (padding.top + height - padding.bottom) / 2 };
			this.flyTo({ zoom: this.destination.zoom, centerLon: lon, centerLat: lat }, { ...opts, at });
			return;
		}

		const camera = cameraToFit(points, width, height, {
			padding,
			margin: opts.margin,
			fill: opts.fill,
			singleZoom: opts.singleZoom === "keep" ? undefined : opts.singleZoom,
			minZoom: this.minZoom,
			maxZoom: Math.min(opts.maxZoom ?? Infinity, this.options.maxZoom ?? 40),
		});
		if (camera) this.flyTo(camera, { duration: opts.duration, easing: opts.easing, rate: opts.rate });
	}

	/** Flies back to the home view. */
	goHome(opts?: FlyOptions) {
		this.flyTo(this._home, opts);
	}

	/** Drag: moves the map under the cursor by this many CSS pixels. Takes effect at once and cancels a flight. */
	panBy(dx: number, dy: number) {
		const scale = fitScale(this.size.width, this.size.height) * this._camera.zoom;
		if (!scale) return;
		this.jumpTo({
			centerLon: this._camera.centerLon - dx / scale / RAD,
			centerLat: latFromMercator(mercatorY(this._camera.centerLat) + dy / scale),
		});
	}

	/**
	 * Wheel: zooms by `factor` about a point (CSS pixels), keeping the place under it where it is. With `rate`, it eases
	 * there (per second) instead of jumping, and zooms in a row add up.
	 */
	zoomAt(x: number, y: number, factor: number, opts: { rate?: number } = {}) {
		const { width, height } = this.size;
		const base = fitScale(width, height);
		if (!base) return;
		const smooth = Boolean(opts.rate) && !this.frozen;
		// smoothed, each step starts from where the last one was going, so a quick run of wheel ticks adds up
		const from = smooth ? (this.target ?? this._camera) : this._camera;
		const zoom = this.clampZoom(from.zoom * factor);
		if (zoom === from.zoom) return;

		const before = base * from.zoom;
		const lon = from.centerLon + (x - width / 2) / before / RAD;
		const merc = mercatorY(from.centerLat) - (y - height / 2) / before;
		const after = base * zoom;
		const next = { zoom, centerLon: lon - (x - width / 2) / after / RAD, centerLat: latFromMercator(merc + (y - height / 2) / after) };
		if (!smooth) {
			this.jumpTo(next);
			return;
		}
		this.tween = null;
		this.target = this.constrain(this.pullHome(next));
		this.rate = opts.rate!;
		this.invalidate("camera");
	}

	/** Called with the camera each time it changes (every frame of a flight). Returns an unsubscribe. */
	onCamera(listener: (camera: Camera) => void): () => void {
		this.cameraListeners.add(listener);
		// a block, not `() => set.delete()`: an unsubscribe that returns a boolean can't be returned from a React effect
		return () => {
			this.cameraListeners.delete(listener);
		};
	}

	/**
	 * Called after every frame with what it cost and why it was drawn: for finding out what keeps a map redrawing. The
	 * map only times its frames while something listens. Returns an unsubscribe.
	 */
	onFrame(listener: (frame: FrameReport) => void): () => void {
		this.frameListeners.add(listener);
		return () => {
			this.frameListeners.delete(listener);
			if (!this.frameListeners.size) this.causes.clear();
		};
	}

	/** Called after every `hitTest` (each hover and click) with what was hit and how long it took. Returns an unsubscribe. */
	onHitTest(listener: (report: HitReport) => void): () => void {
		this.hitListeners.add(listener);
		return () => {
			this.hitListeners.delete(listener);
		};
	}

	/** The furthest out the camera goes. */
	get minZoom() {
		const { minZoom } = this.options;
		return minZoom === "home" ? this._home.zoom : (minZoom ?? 1);
	}

	private get wrapMargin(): number | null {
		const { wrap } = this.options;
		return typeof wrap === "object" ? wrap.margin : null;
	}

	private clampZoom(zoom: number) {
		return Math.min(this.options.maxZoom ?? 40, Math.max(this.minZoom, zoom));
	}

	/**
	 * `homeSnap`: near the minimum zoom, the center is pulled toward home. Only for a camera asked for (a jump, a
	 * flight's target, a zoom), not one being clamped again: pulled twice, it would be pulled further.
	 */
	private pullHome(camera: Camera): Camera {
		const { homeSnap } = this.options;
		const snap = homeSnap === true ? 0.25 : homeSnap || 0;
		if (snap <= 0) return camera;
		const zoom = this.clampZoom(camera.zoom);
		const home = this._home;
		// 0 at the minimum zoom, 1 from `snap` above it
		const free = smoothstep((zoom / this.minZoom - 1) / snap);
		if (free === 1) return camera;
		if (free === 0) return { zoom, centerLon: home.centerLon, centerLat: home.centerLat };
		const away = this.wrapMargin === null ? wrap180(camera.centerLon - home.centerLon) : camera.centerLon - home.centerLon;
		const homeY = mercatorY(home.centerLat);
		return {
			zoom,
			centerLon: home.centerLon + away * free,
			centerLat: latFromMercator(homeY + (mercatorY(camera.centerLat) - homeY) * free),
		};
	}

	/** With `wrap: { margin }`, the longitudes the center may take at a zoom: the margin past the date line, measured at the padded box's edges. */
	private lonLimits(zoom: number): [number, number] {
		const margin = this.wrapMargin ?? 0;
		const home = this._home.centerLon;
		const perDegree = fitScale(this.size.width, this.size.height) * zoom * RAD;
		if (!perDegree) return [-Infinity, Infinity];
		const { left, right } = this._padding;
		const half = this.size.width / 2;
		const west = -180 - margin + (half - left) / perDegree;
		const east = 180 + margin - (half - right) / perDegree;
		// the home view is always allowed
		return [Math.min(west, home), Math.max(east, home)];
	}

	/**
	 * With `wrap: { margin }`, which of the world's copies of a longitude to head for: the nearest one the limits allow,
	 * so a flight goes the short way when it can, and never toward a copy it would be stopped short of.
	 */
	private reachableLon(camera: Camera) {
		const [low, high] = this.lonLimits(this.clampZoom(camera.zoom));
		const from = this._camera.centerLon;
		let best = camera.centerLon;
		let bestCost = Infinity;
		for (let k = -2; k <= 2; k++) {
			const lon = camera.centerLon + 360 * k;
			// one the limits allow wins over any they don't; among those, the nearest
			const outside = lon < low ? low - lon : lon > high ? lon - high : 0;
			const cost = outside * 1e6 + Math.abs(lon - from);
			if (cost < bestCost) {
				bestCost = cost;
				best = lon;
			}
		}
		return best;
	}

	/**
	 * Zoom within limits; longitude wrapped, or kept within `wrap`'s margin; and no further north or south than the land
	 * goes. The home view is always allowed. Clamping a clamped camera leaves it as it is.
	 */
	private constrain(camera: Camera): Camera {
		const zoom = this.clampZoom(camera.zoom);
		const { width, height } = this.size;
		const margin = this.wrapMargin;
		if (!width || !height) return { zoom, centerLon: margin === null ? wrap180(camera.centerLon) : camera.centerLon, centerLat: camera.centerLat };

		let lon = camera.centerLon;
		if (margin === null) lon = wrap180(lon);
		else {
			const [low, high] = this.lonLimits(zoom);
			lon = Math.min(high, Math.max(low, lon));
		}

		const scale = fitScale(width, height) * zoom;
		const homeY = mercatorY(this._home.centerLat);
		const y = mercatorY(camera.centerLat);
		const half = height / 2 / scale;
		const low = Math.min(MERCATOR_RANGE.min + half, homeY);
		const high = Math.max(MERCATOR_RANGE.max - half, homeY);
		const clampedY = Math.min(high, Math.max(low, y));
		// unchanged, the latitude is passed through rather than round-tripped through Mercator
		const centerLat = clampedY === y ? camera.centerLat : latFromMercator(clampedY);
		return { zoom, centerLon: lon, centerLat };
	}

	/** The camera that puts `camera`'s center at a point of the box, at its zoom. */
	private centeredAt(camera: Camera, at: { x: number; y: number }): Camera {
		const { width, height } = this.size;
		const scale = fitScale(width, height) * camera.zoom;
		if (!scale) return camera;
		return {
			zoom: camera.zoom,
			centerLon: camera.centerLon - (at.x - width / 2) / scale / RAD,
			centerLat: latFromMercator(mercatorY(camera.centerLat) - (height / 2 - at.y) / scale),
		};
	}

	/** Whether every place is inside the padded box at the camera's destination, and together fill at least `minFill` of it. */
	private inView(points: LonLat[], padding: Padding, minFill: number) {
		const { width, height } = this.size;
		const dest = this.destination;
		const scale = fitScale(width, height) * dest.zoom;
		if (!scale) return false;
		const box = { left: padding.left, right: width - padding.right, top: padding.top, bottom: height - padding.bottom };
		let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
		for (const [lon, lat] of points) {
			const x = width / 2 + wrap180(lon - dest.centerLon) * RAD * scale;
			const y = height / 2 - (mercatorY(lat) - mercatorY(dest.centerLat)) * scale;
			if (x < box.left || x > box.right || y < box.top || y > box.bottom) return false;
			minX = Math.min(minX, x); maxX = Math.max(maxX, x);
			minY = Math.min(minY, y); maxY = Math.max(maxY, y);
		}
		if (points.length < 2 || minFill <= 0) return true;
		const taken = Math.max((maxX - minX) / (box.right - box.left), (maxY - minY) / (box.bottom - box.top));
		return taken >= minFill;
	}

	private resolveHome(): Camera {
		const { home } = this.options;
		if (typeof home !== "function") return home ?? DEFAULT_HOME;
		return this.size.width ? home(this.size.width, this.size.height) : DEFAULT_HOME;
	}

	private cameraChanged() {
		this.cameraDirty = true;
		for (const listener of this.cameraListeners) listener(this._camera);
		this.invalidate("camera");
	}

	private stepCamera(dt: number) {
		if (this.target) {
			this.stepToward(this.target, dt);
			return;
		}
		const tween = this.tween;
		if (!tween) return;

		tween.t = Math.min(1, tween.t + dt / tween.duration);
		if (tween.t >= 1) {
			this._camera = this.constrain(tween.to);
			this.tween = null;
		} else {
			const t = tween.t;
			const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
			const { from, to } = tween;
			const logZoom = Math.log(from.zoom) + (Math.log(to.zoom) - Math.log(from.zoom)) * e - tween.dip * Math.sin(Math.PI * t);
			const y = mercatorY(from.centerLat) + (mercatorY(to.centerLat) - mercatorY(from.centerLat)) * e;
			this._camera = {
				zoom: Math.max(this.minZoom, Math.exp(logZoom)),
				centerLon: from.centerLon + (to.centerLon - from.centerLon) * e,
				centerLat: latFromMercator(y),
			};
		}
		this.cameraDirty = true;
		for (const listener of this.cameraListeners) listener(this._camera);
	}

	/** One step of a smooth flight: an exponential approach in longitude, Mercator y and log zoom, landing once within a quarter pixel. */
	private stepToward(target: Camera, dt: number) {
		if (dt <= 0) return;
		const cur = this._camera;
		const t = 1 - Math.exp(-dt * this.rate);
		const wrapping = this.wrapMargin === null;
		const dLon = wrapping ? wrap180(target.centerLon - cur.centerLon) : target.centerLon - cur.centerLon;
		const y0 = mercatorY(cur.centerLat);
		const dY = mercatorY(target.centerLat) - y0;
		const z0 = Math.log(cur.zoom);
		const dZ = Math.log(target.zoom) - z0;

		const scale = fitScale(this.size.width, this.size.height) * cur.zoom;
		const left = 1 - t;
		const settled = Math.abs(dLon * left) * RAD * scale < 0.25 && Math.abs(dY * left) * scale < 0.25 && Math.abs(dZ * left) < 0.002;
		if (settled) {
			this._camera = { ...target };
			this.target = null;
		} else {
			const lon = cur.centerLon + dLon * t;
			this._camera = {
				zoom: Math.exp(z0 + dZ * t),
				centerLon: wrapping ? wrap180(lon) : lon,
				centerLat: latFromMercator(y0 + dY * t),
			};
		}
		this.cameraDirty = true;
		for (const listener of this.cameraListeners) listener(this._camera);
	}

	/**
	 * Whether the camera moved enough since the layout was built to build it again. In flight, under a third of a pixel
	 * (or a tiny zoom) waits for the next frame: the long tail of a smooth flight would otherwise rebuild every frame for
	 * nothing. At rest any change counts, so it always ends up exact.
	 */
	private cameraMoved() {
		const a = this.layoutCamera;
		const b = this._camera;
		if (!a) return true;
		if (!this.isMoving) return a.zoom !== b.zoom || a.centerLon !== b.centerLon || a.centerLat !== b.centerLat;
		const scale = fitScale(this.size.width, this.size.height) * b.zoom;
		const dx = Math.abs(wrap180(b.centerLon - a.centerLon)) * RAD * scale;
		const dy = Math.abs(mercatorY(b.centerLat) - mercatorY(a.centerLat)) * scale;
		return dx > 0.35 || dy > 0.35 || Math.abs(Math.log(b.zoom / a.zoom)) > 0.002;
	}

	// ---- frames

	/** Asks for a frame. Layers call this when their data changes, with their `id` as the reason, which `onFrame` reports. */
	invalidate(reason = "invalidate") {
		if (this.destroyed || this.size.width === 0) return;
		if (this.frameListeners.size) this.causes.add(reason);
		this.schedule();
	}

	private schedule() {
		if (!this.raf && this.visible && typeof requestAnimationFrame === "function") this.raf = requestAnimationFrame(this.loop);
	}

	/** Shade the land again on the next frame even if nothing seems to have changed (after changing a color by hand). */
	refresh() {
		this.fresh = true;
		this.invalidate("refresh");
	}

	private loop = (now: number) => {
		this.raf = 0;
		// after a pause the clock has a long gap in it: start from zero, or the first frame would leap ahead
		const dt = this.lastNow === null ? 0 : Math.min(0.1, (now - this.lastNow) / 1000);
		this.lastNow = now;
		// what keeps it going is already noted as the next frame's cause, by render
		if (this.render(dt)) this.schedule();
		else this.lastNow = null;
	};

	/** Advances by `dt` seconds and draws now. Returns whether anything is still moving. You rarely need this: the map schedules its own frames. */
	render(dt = 0): boolean {
		if (this.destroyed || this.size.width === 0) return false;
		// timing costs a little: only while something is listening
		const timing = this.frameListeners.size > 0;
		const start = timing ? now() : 0;
		if (this.frozen) dt = 0;
		this.time += dt;

		this.stepCamera(dt);
		const rebuilt = this.layoutDirty || !this.layout || (this.cameraDirty && this.cameraMoved());
		if (rebuilt) this.rebuild();
		const layout = this.layout!;
		const reshaded = this.fresh;

		const state: FrameState = {
			map: this,
			layout,
			time: this.time,
			dt,
			style: this._style,
			cell: this.renderer.cellSize,
			moving: this.isMoving,
			frozen: this.frozen,
		};

		const noise = !this.frozen && this._style.noiseSpeed > 0;
		let more = this.isMoving || noise;
		const awake: string[] = [];
		const updateMs: number[] = [];
		for (const layer of this._layers) {
			const t = timing ? now() : 0;
			if (layer.update?.(state)) {
				more = true;
				if (timing) awake.push(layer.id);
			}
			if (timing) updateMs.push(now() - t);
		}

		const { ctx } = this;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		if (this.options.background) {
			ctx.fillStyle = this.options.background;
			ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
		} else ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

		const landStart = timing ? now() : 0;
		this.renderer.draw(ctx, this.time, this._style, this.fresh);
		const landMs = timing ? now() - landStart : 0;
		this.fresh = false;

		const drawMs: number[] = [];
		for (const layer of this._layers) {
			const t = timing ? now() : 0;
			ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
			ctx.globalAlpha = 1;
			layer.draw(ctx, state);
			if (timing) drawMs.push(now() - t);
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;

		if (timing) {
			if (this.isMoving) awake.unshift("camera");
			if (noise) awake.unshift("noise");
			const causes = this.causes.size ? [...this.causes] : ["render"];
			this.causes.clear();
			// what keeps the map going is the next frame's cause
			if (more) for (const reason of awake) this.causes.add(reason);
			const report: FrameReport = {
				at: start,
				ms: now() - start,
				landMs,
				rebuilt,
				reshaded,
				causes,
				awake,
				layers: this._layers.map((layer, i) => ({ id: layer.id, updateMs: updateMs[i], drawMs: drawMs[i] })),
			};
			for (const listener of this.frameListeners) listener(report);
		}

		return more;
	}

	private rebuild() {
		const { width, height, dpr } = this.size;
		this.layout = createLayout(width, height, dpr, this._camera);
		this.layoutCamera = { ...this._camera };
		this.cameraDirty = false;

		const wantsDetail = this.options.detail !== false && this.layout.scale > DETAIL_SCALE;
		if (wantsDetail && !fineRings()) {
			loadLandDetail().then(() => {
				this.layoutDirty = true;
				this.fresh = true;
				this.invalidate("detail");
			});
		}

		this.renderer.build(this.layout, this._style, this._home, wantsDetail && fineRings() !== null);
		this.layoutDirty = false;
		this.fresh = true;
	}

	/** The topmost layer item under a point (CSS pixels in the map's box). */
	hitTest(x: number, y: number): Hit | null {
		if (!this.layout) return null;
		if (this.hitListeners.size) {
			const start = now();
			const hit = this.findHit(x, y);
			const report: HitReport = { x, y, hit, ms: now() - start };
			for (const listener of this.hitListeners) listener(report);
			return hit;
		}
		return this.findHit(x, y);
	}

	private findHit(x: number, y: number): Hit | null {
		if (!this.layout) return null;
		const state: FrameState = {
			map: this,
			layout: this.layout,
			time: this.time,
			dt: 0,
			style: this._style,
			cell: this.renderer.cellSize,
			moving: this.isMoving,
			frozen: this.frozen,
		};
		for (let i = this._layers.length - 1; i >= 0; i--) {
			const layer = this._layers[i];
			const id = layer.hitTest?.(x, y, state);
			if (id != null) return { layer: layer.id, id };
		}
		return null;
	}

	// ---- environment

	/** Stops or restarts animation; a flight in progress lands at once. In React, use the `reducedMotion` prop. */
	setFrozen(frozen: boolean) {
		frozen ||= this.cpuFrozen;
		if (frozen === this.frozen) return;
		this.frozen = frozen;
		if (frozen && this.isMoving) {
			this._camera = this.constrain(this.destination);
			this.tween = null;
			this.target = null;
			this.cameraDirty = true;
		}
		this.invalidate("motion");
	}

	private watchMotion(setting: boolean | "auto") {
		if (setting !== "auto") {
			this.frozen = setting || this.cpuFrozen;
			return;
		}
		this.frozen = this.cpuFrozen;
		if (typeof matchMedia !== "function") return;
		const query = matchMedia("(prefers-reduced-motion: reduce)");
		this.frozen = query.matches || this.cpuFrozen;
		const change = () => this.setFrozen(query.matches);
		query.addEventListener("change", change);
		this.cleanups.push(() => query.removeEventListener("change", change));
	}

	private watchVisibility() {
		if (typeof IntersectionObserver !== "function") return;
		const observer = new IntersectionObserver((entries) => {
			const visible = entries[entries.length - 1].isIntersecting;
			if (visible === this.visible) return;
			this.visible = visible;
			if (visible) this.invalidate("visible");
			else {
				cancelAnimationFrame(this.raf);
				this.raf = 0;
				this.lastNow = null;
			}
		});
		observer.observe(this.canvas);
		this.cleanups.push(() => observer.disconnect());
	}

	/** Fetches the finer coastline once the browser is idle (or after 4 s), so the first zoom in is already sharp. */
	private prefetchDetail() {
		if (typeof window === "undefined") return;
		const load = () => {
			if (!this.destroyed) void loadLandDetail();
		};
		if (typeof requestIdleCallback === "function") {
			const id = requestIdleCallback(load, { timeout: 4000 });
			this.cleanups.push(() => cancelIdleCallback(id));
		} else {
			const id = setTimeout(load, 1500);
			this.cleanups.push(() => clearTimeout(id));
		}
	}

	private watchSize(container: HTMLElement) {
		const measure = () => {
			const { width, height } = container.getBoundingClientRect();
			if (width > 0 && height > 0) this.resize(width, height);
		};
		if (typeof ResizeObserver === "function") {
			const observer = new ResizeObserver(measure);
			observer.observe(container);
			this.cleanups.push(() => observer.disconnect());
		}
		measure();
	}

	/** Stops drawing, removes its listeners and observers, and detaches the layers. `<DitherMap>` calls it for you. */
	destroy() {
		if (this.destroyed) return;
		this.destroyed = true;
		// a frame is only ever asked for where requestAnimationFrame exists
		if (this.raf) cancelAnimationFrame(this.raf);
		for (const cleanup of this.cleanups) cleanup();
		for (const layer of this._layers) layer.detach?.();
		this.renderer.dispose();
	}
}

const sameCamera = (a: Camera, b: Camera) =>
	Math.abs(a.zoom - b.zoom) < 1e-6 && Math.abs(wrap180(a.centerLon - b.centerLon)) < 1e-6 && Math.abs(a.centerLat - b.centerLat) < 1e-6;
