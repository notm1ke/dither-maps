import { hexToRgb } from "../../color";
import type { DitherMap, FrameState, MapLayer } from "../../engine";
import type { Layout, Padding } from "../../geo";
import { applyOptions } from "../../options";

export type Rect = { x: number; y: number; width: number; height: number };

/** How the area the content leaves free becomes padding: see `ScrimLayer.padding`. */
export type ScrimPadding = {
	/** CSS pixels between the content's right edge and the free area (default 32) */
	gap?: number;
	/** the free area is never narrower than this fraction of the map (default 0.4) */
	minFree?: number;
	/** the other sides, CSS pixels (default 0) */
	top?: number;
	right?: number;
	bottom?: number;
};

export type ScrimOptions = {
	id?: string;
	/** usually the page background */
	color?: string;
	/** 0 to 1 */
	strength?: number;
	/** how soft its far edges are, CSS pixels */
	blur?: number;
	/** how far past the right and bottom of the content it reaches before it starts to fade, CSS pixels */
	pad?: number;
	/**
	 * Keep the map's padding to the area right of the content (`true`, or how), so framing and the `wrap` limit stay
	 * clear of it. Default false.
	 */
	padding?: boolean | ScrimPadding;
};

/** what an option goes back to when it's not given */
const DEFAULTS = { color: "#000000", strength: 0.65, blur: 237, pad: 92, padding: false };

/**
 * A soft darkening from the map's top left corner out past the far edge of some content, so text over the map stands
 * out without a visible box. Put it last, so it dims planes and arcs too. Drawn once and kept until something changes.
 */
export class ScrimLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private canvas: HTMLCanvasElement | null = null;
	private key = "";
	private rects: Rect[] = [];
	private opts: Required<Omit<ScrimOptions, "id">>;
	private stopTracking: (() => void) | null = null;

	constructor(opts: ScrimOptions = {}) {
		this.id = opts.id ?? "scrim";
		this.opts = applyOptions({ ...DEFAULTS }, opts, DEFAULTS);
	}

	attach(map: DitherMap) {
		this.map = map;
		this.syncPadding();
	}

	detach() {
		this.stopTracking?.();
		this.map = null;
	}

	setOptions(opts: Partial<ScrimOptions>) {
		applyOptions(this.opts, opts, DEFAULTS);
		this.syncPadding();
		this.map?.invalidate(this.id);
	}

	/** The content to darken behind, in CSS pixels relative to the map's box. */
	setRects(rects: Rect[]) {
		this.rects = rects;
		this.syncPadding();
		this.map?.invalidate(this.id);
	}

	/**
	 * The padding that keeps clear of the content: everything left of its right edge plus `gap`, but never so much that
	 * less than `minFree` of the map is left.
	 */
	padding(opts: ScrimPadding = {}): Padding {
		const { gap = 32, minFree = 0.4, top = 0, right = 0, bottom = 0 } = opts;
		const width = this.map?.currentLayout?.width ?? this.map?.canvas.clientWidth ?? 0;
		const edge = this.rects.reduce((most, r) => Math.max(most, r.x + r.width), -Infinity);
		const left = this.rects.length ? Math.max(0, Math.min(width * (1 - minFree), edge + gap)) : 0;
		return { top, right, bottom, left };
	}

	private syncPadding() {
		const { padding } = this.opts;
		if (padding && this.map) this.map.setPadding(this.padding(padding === true ? {} : padding));
	}

	get contentRects(): readonly Rect[] {
		return this.rects;
	}

	/** Follows some elements (a selector, or the elements) as they and the map resize. Returns a stop function. */
	track(target: string | Element[]) {
		this.stopTracking?.();
		const map = this.map;
		if (!map || typeof ResizeObserver !== "function") return () => {};
		const elements = typeof target === "string" ? [...document.querySelectorAll(target)] : target;

		const measure = () => {
			const origin = map.canvas.getBoundingClientRect();
			this.setRects(
				elements.map((element) => {
					const rect = element.getBoundingClientRect();
					return { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height };
				}),
			);
		};
		const observer = new ResizeObserver(measure);
		// the map's width bounds the padding, so it's measured again as the map resizes too
		observer.observe(map.canvas);
		for (const element of elements) observer.observe(element);
		measure();
		this.stopTracking = () => observer.disconnect();
		return this.stopTracking;
	}

	draw(ctx: CanvasRenderingContext2D, { layout }: FrameState) {
		const { opts } = this;
		if (!this.rects.length || opts.strength <= 0) return;

		const { width, height, dpr } = layout;
		const key = [width, height, dpr, opts.color, opts.strength, opts.blur, opts.pad]
			.concat(this.rects.flatMap((r) => [r.x, r.y, r.width, r.height]))
			.join("|");
		if (key !== this.key || !this.canvas) {
			this.key = key;
			this.render(layout);
		}

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.drawImage(this.canvas!, 0, 0);
	}

	private render({ width, height, dpr }: Layout) {
		const canvas = (this.canvas ??= document.createElement("canvas"));
		canvas.width = Math.round(width * dpr);
		canvas.height = Math.round(height * dpr);

		const ctx = canvas.getContext("2d")!;
		const [r, g, b] = hexToRgb(this.opts.color);
		const pad = this.opts.pad * dpr;
		const blur = this.opts.blur * dpr;

		// The shape starts well off-screen, so the blur has nothing to fade against on the left and top.
		const origin = -blur * 3 - 50;
		// It's drawn far off to the side and only its shadow lands on the canvas: that's the blurred shape.
		const offset = canvas.width + blur * 4 + 200;
		ctx.shadowColor = `rgba(${r},${g},${b},${this.opts.strength})`;
		ctx.shadowBlur = blur;
		ctx.shadowOffsetX = offset;
		ctx.fillStyle = "#000";

		for (const rect of this.rects) {
			const right = (rect.x + rect.width) * dpr + pad;
			const bottom = (rect.y + rect.height) * dpr + pad;
			ctx.fillRect(origin - offset, origin, right - origin, bottom - origin);
		}
	}
}
