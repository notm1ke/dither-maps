import { cellGrid, ditherAmounts } from "../../dither/cells";
import type { DitherMap, FrameState, MapLayer } from "../../engine";
import type { Layout } from "../../geo";
import { subsolarPoint } from "./sun";

export type DaylightOptions = {
	id?: string;
	/** the moment to show, ms since 1970 (`Date.now()`, `date.getTime()`); by default now, following the clock */
	time?: number;
	/** how many of the land's dots go dark at full night, 0 to 1 (default 0.5) */
	amount?: number;
	/** degrees below the horizon the sun goes before it's full night: the width of dusk (default 12) */
	twilight?: number;
	/** shade the night side with dots of this color instead of thinning the land; the sea darkens too */
	color?: string;
	/** opacity of the `color` dots (default 0.5) */
	alpha?: number;
};

const RAD = Math.PI / 180;
/** with no `time`, how often the line moves: about a quarter of a degree a minute, under a pixel at world zoom */
const LIVE_EVERY_MS = 60_000;

/**
 * Daylight: where the sun has set, the land's dots thin out (or a color is dithered over it), with a soft dusk between.
 * Put it first, right over the land: thinning erases whatever is under it.
 */
export class DaylightLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private opts: DaylightOptions;
	private timer: ReturnType<typeof setInterval> | null = null;
	private raster: { layout: Layout; key: string; canvas: HTMLCanvasElement } | null = null;

	constructor(opts: DaylightOptions = {}) {
		this.id = opts.id ?? "daylight";
		this.opts = { ...opts };
	}

	attach(map: DitherMap) {
		this.map = map;
		this.follow();
	}

	detach() {
		this.map = null;
		this.follow();
	}

	setOptions(opts: Partial<DaylightOptions>) {
		// `time: undefined` passed on purpose goes back to following the clock
		if ("time" in opts && opts.time === undefined) delete this.opts.time;
		Object.assign(this.opts, opts);
		this.raster = null;
		this.follow();
		this.map?.invalidate(this.id);
	}

	/** With no fixed time, a redraw a minute; a timer rather than frames, so a still map stays idle in between. */
	private follow() {
		const live = this.map !== null && this.opts.time === undefined;
		if (live && !this.timer) this.timer = setInterval(() => this.map?.invalidate(`${this.id} (clock)`), LIVE_EVERY_MS);
		if (!live && this.timer) {
			clearInterval(this.timer);
			this.timer = null;
		}
	}

	draw(ctx: CanvasRenderingContext2D, { layout, style, cell, map }: FrameState) {
		const time = this.opts.time ?? Math.floor(Date.now() / LIVE_EVERY_MS) * LIVE_EVERY_MS;
		const amount = this.opts.amount ?? 0.5;
		const twilight = Math.max(0.1, this.opts.twilight ?? 12);
		const color = this.opts.color;
		const key = [time, amount, twilight, color, cell, style.bayer].join("|");
		if (this.raster?.layout !== layout || this.raster.key !== key) {
			this.raster = { layout, key, canvas: this.shade(layout, cell, style.bayer, time, amount, twilight, color) };
		}

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		if (color) {
			ctx.globalAlpha = Math.min(1, this.opts.alpha ?? 0.5);
			ctx.drawImage(this.raster.canvas, 0, 0);
			return;
		}
		ctx.globalCompositeOperation = "destination-out";
		ctx.drawImage(this.raster.canvas, 0, 0);
		// erased dots would show the page through an opaque map: put its background back under them
		const background = map.background;
		if (background) {
			ctx.globalCompositeOperation = "destination-over";
			ctx.fillStyle = background;
			ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
		}
		ctx.globalCompositeOperation = "source-over";
	}

	/** How dark each cell is, dithered. Latitude depends only on the row and longitude only on the column. */
	private shade(layout: Layout, cell: number, bayer: 2 | 4 | 8, time: number, amount: number, twilight: number, color?: string) {
		const { cols, rows } = cellGrid(layout, cell);
		const [sunLon, sunLat] = subsolarPoint(time);
		const sinSun = Math.sin(sunLat * RAD);
		const cosSun = Math.cos(sunLat * RAD);
		const step = cell / layout.dpr;

		const hour = new Float32Array(cols);
		for (let x = 0; x < cols; x++) hour[x] = Math.cos((layout.unproject((x + 0.5) * step, 0)[0] - sunLon) * RAD);

		const amounts = new Float32Array(cols * rows);
		for (let y = 0; y < rows; y++) {
			const lat = layout.unproject(0, (y + 0.5) * step)[1] * RAD;
			const a = Math.sin(lat) * sinSun;
			const b = Math.cos(lat) * cosSun;
			for (let x = 0; x < cols; x++) {
				const altitude = Math.asin(Math.max(-1, Math.min(1, a + b * hour[x]))) / RAD;
				if (altitude >= 0) continue;
				const dark = Math.min(1, -altitude / twilight);
				// smoothstep, so dusk eases in rather than starting with a hard edge
				amounts[y * cols + x] = amount * dark * dark * (3 - 2 * dark);
			}
		}
		// thinning scatters: on the land's own thresholds it would take exactly the dots the land lit
		return ditherAmounts(amounts, cols, rows, cell, bayer, color ?? "#000000", this.raster?.canvas, !color);
	}
}
