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
	minZoom?: number;
	maxZoom?: number;
	/** load the finer (1:50m) coastline once zoomed in far enough. Default true. */
	detail?: boolean;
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
		this._style = resolveStyle(options.style);
		this._home = typeof options.home === "function" ? DEFAULT_HOME : (options.home ?? DEFAULT_HOME);
		this._camera = { ...this._home };

		for (const layer of options.layers ?? []) this.addLayer(layer);
		this.watchMotion(options.reducedMotion ?? "auto");
		this.watchVisibility();

		const container = options.container === false ? null : (options.container ?? canvas.parentElement);
		if (container) this.watchSize(container);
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

	/** Nothing animates: reduced motion, or `setFrozen(true)`. */
	/** Whether it's on screen. Off screen it draws nothing until it scrolls back. */
	get isVisible() {
		return this.visible;
	}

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

	/** Changes the resting view. `move` flies there too (default: only if the camera is at the old home). In React, use the `home` prop. */
	setHome(home: DitherMapOptions["home"], move?: boolean) {
		const atHome = !this.tween && sameCamera(this._camera, this._home);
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
		if (first || (!this.tween && sameCamera(this._camera, this._home))) this._camera = { ...home };
		this._home = home;
		this.layoutDirty = true;
		this.fresh = true;
		if (this.frameListeners.size) this.causes.add("resize");
		this.render();
	}

	// ---- camera

	/** Sets the camera at once. */
	jumpTo(camera: Partial<Camera>) {
		this.tween = null;
		this._camera = this.constrain({ ...this._camera, ...camera });
		this.cameraChanged();
	}

	/** Eases the camera there, pulling back on the way when it's a long trip. Jumps under reduced motion. */
	flyTo(camera: Partial<Camera>, opts: { duration?: number } = {}) {
		const target = this.constrain({ ...this._camera, ...camera });
		if (this.frozen || this.size.width === 0 || opts.duration === 0) {
			this.jumpTo(target);
			return;
		}

		const { width, height } = this.size;
		// take the shortest way round the world
		const lon = target.centerLon + 360 * Math.round((this._camera.centerLon - target.centerLon) / 360);
		const from = { ...this._camera };
		const to = { ...target, centerLon: lon };

		// how far it travels, in screens (at the wider of the two zooms), decides how long it takes and how far it pulls back
		const dx = (to.centerLon - from.centerLon) * RAD;
		const dy = mercatorY(to.centerLat) - mercatorY(from.centerLat);
		const screens = (Math.hypot(dx, dy) * fitScale(width, height) * Math.min(from.zoom, to.zoom)) / Math.max(width, height, 1);
		const zoomChange = Math.abs(Math.log(to.zoom / from.zoom));
		const duration = opts.duration ?? Math.min(2.4, Math.max(0.9, 0.9 + 0.45 * screens + 0.2 * zoomChange));
		const dip = Math.min(1.1, 0.4 * Math.log1p(screens * 3));

		this.tween = { from, to, t: 0, duration, dip };
		this.invalidate("camera");
	}

	/** Flies to fit these `[lon, lat]` places, inside `padding` (space covered by other content), with `margin` CSS pixels around them. */
	fitBounds(
		points: LonLat[],
		opts: { padding?: Partial<Padding>; margin?: number; maxZoom?: number; duration?: number; singleZoom?: number } = {},
	) {
		const camera = cameraToFit(points, this.size.width, this.size.height, {
			...opts,
			minZoom: this.options.minZoom ?? 1,
			maxZoom: Math.min(opts.maxZoom ?? Infinity, this.options.maxZoom ?? 40),
		});
		if (camera) this.flyTo(camera, opts);
	}

	/** Flies back to the home view. */
	goHome(opts?: { duration?: number }) {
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

	/** Wheel: zooms by `factor` about a point (CSS pixels), keeping the place under it where it is. */
	zoomAt(x: number, y: number, factor: number) {
		const { width, height } = this.size;
		const base = fitScale(width, height);
		if (!base) return;
		const zoom = this.clampZoom(this._camera.zoom * factor);
		if (zoom === this._camera.zoom) return;

		const before = base * this._camera.zoom;
		const lon = this._camera.centerLon + (x - width / 2) / before / RAD;
		const merc = mercatorY(this._camera.centerLat) - (y - height / 2) / before;
		const after = base * zoom;
		this.jumpTo({
			zoom,
			centerLon: lon - (x - width / 2) / after / RAD,
			centerLat: latFromMercator(merc + (y - height / 2) / after),
		});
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

	private clampZoom(zoom: number) {
		return Math.min(this.options.maxZoom ?? 40, Math.max(this.options.minZoom ?? 1, zoom));
	}

	/** Zoom within limits, longitude wrapped, and no further north or south than the land goes (the home view is always allowed). */
	private constrain(camera: Camera): Camera {
		const zoom = this.clampZoom(camera.zoom);
		const { height } = this.size;
		let centerLat = camera.centerLat;
		if (height > 0) {
			const half = height / 2 / (fitScale(this.size.width, height) * zoom);
			const home = mercatorY(this._home.centerLat);
			const low = Math.min(MERCATOR_RANGE.min + half, home);
			const high = Math.max(MERCATOR_RANGE.max - half, home);
			centerLat = latFromMercator(Math.min(high, Math.max(low, mercatorY(centerLat))));
		}
		return { zoom, centerLon: wrap180(camera.centerLon), centerLat };
	}

	private resolveHome(): Camera {
		const { home } = this.options;
		if (typeof home !== "function") return home ?? DEFAULT_HOME;
		return this.size.width ? home(this.size.width, this.size.height) : DEFAULT_HOME;
	}

	private cameraChanged() {
		this.layoutDirty = true;
		for (const listener of this.cameraListeners) listener(this._camera);
		this.invalidate("camera");
	}

	private stepCamera(dt: number) {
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
				zoom: Math.max(this.options.minZoom ?? 1, Math.exp(logZoom)),
				centerLon: from.centerLon + (to.centerLon - from.centerLon) * e,
				centerLat: latFromMercator(y),
			};
		}
		this.layoutDirty = true;
		for (const listener of this.cameraListeners) listener(this._camera);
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
		const rebuilt = this.layoutDirty || !this.layout;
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
			moving: this.tween !== null,
			frozen: this.frozen,
		};

		const noise = !this.frozen && this._style.noiseSpeed > 0;
		let more = this.tween !== null || noise;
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
			if (this.tween) awake.unshift("camera");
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
			moving: this.tween !== null,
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
		if (frozen === this.frozen) return;
		this.frozen = frozen;
		if (frozen && this.tween) {
			this._camera = this.constrain(this.tween.to);
			this.tween = null;
			this.layoutDirty = true;
		}
		this.invalidate("motion");
	}

	private watchMotion(setting: boolean | "auto") {
		if (setting !== "auto") {
			this.frozen = setting;
			return;
		}
		if (typeof matchMedia !== "function") return;
		const query = matchMedia("(prefers-reduced-motion: reduce)");
		this.frozen = query.matches;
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
