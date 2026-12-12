import { hexToRgb } from "../../color";
import type { DitherMap, FrameState, MapLayer } from "../../engine";
import type { Layout } from "../../geo";

export type Rect = { x: number; y: number; width: number; height: number };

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
};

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
		this.opts = { color: "#000000", strength: 0.65, blur: 237, pad: 92, ...opts };
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.stopTracking?.();
		this.map = null;
	}

	setOptions(opts: Partial<ScrimOptions>) {
		Object.assign(this.opts, opts);
		this.map?.invalidate(this.id);
	}

	/** The content to darken behind, in CSS pixels relative to the map's box. */
	setRects(rects: Rect[]) {
		this.rects = rects;
		this.map?.invalidate(this.id);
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
