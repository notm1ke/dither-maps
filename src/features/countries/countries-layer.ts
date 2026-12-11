import { geoPath } from "d3-geo";
import { hexToRgb } from "../../color";
import { countryAt, countryBorders, countryShape, hasCountryDetail, loadCountryDetail } from "./data";
import { layoutProjection } from "../../projection";
import { bayerMatrix } from "../../dither/bayer";
import type { DitherMap, FrameState, MapLayer } from "../../engine";
import type { Layout } from "../../geo";
import { DETAIL_SCALE } from "../../land";

export type BorderOptions = {
	/**
	 * `"dotted"` (default): every other cell of the land's dither grid along the border. `"pixels"`: every cell, a solid
	 * stepped line in the grid. `"line"`: a smooth stroke, `width` CSS pixels wide.
	 */
	style?: "dotted" | "pixels" | "line";
	/** the layer's `color` by default, else the land's */
	color?: string;
	/** opacity; the land's alpha × 2 by default */
	alpha?: number;
	/** CSS pixels, for `"line"` (default 1) */
	width?: number;
	/** outline the coasts too, so every country is closed (default true); false for only the lines between countries */
	coastlines?: boolean;
};

export type CountriesOptions = {
	id?: string;
	/** the fill's color; the land's color by default */
	color?: string;
	/** how many of a lit country's pixels are on, 0 to 1 */
	density?: number;
	/** opacity of a lit pixel at full highlight; the land's alpha × 1.2 by default */
	alpha?: number;
	/** seconds a highlight takes to fade in or out */
	fade?: number;
	/** `hitTest` reports the country under a point (default true) */
	pickable?: boolean;
	/** load the finer outlines once zoomed in (default true) */
	detail?: boolean;
	/** outline every country, coasts included (or with `coastlines: false` only the lines between them), over any highlights. Default off. */
	borders?: boolean | BorderOptions;
};

type Pattern = { key: string; value: CanvasPattern };
/** borders drawn in the dither grid, kept until the view or the look changes */
type BorderRaster = { layout: Layout; key: string; canvas: HTMLCanvasElement };

/**
 * Lights countries with a denser dither, in the land's own pixel grid so it reads as the land lighting up. Highlights
 * fade in and out. `hitTest` names the country under a point.
 */
export class CountriesLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private target = new Map<string, number>();
	private shown = new Map<string, number>();
	private pattern: Pattern | null = null;
	private projection: { layout: Layout; value: ReturnType<typeof layoutProjection> } | null = null;
	private borderRaster: BorderRaster | null = null;
	private opts: CountriesOptions;

	constructor(opts: CountriesOptions = {}) {
		this.id = opts.id ?? "countries";
		this.opts = { density: 0.85, fade: 0.25, pickable: true, detail: true, ...opts };
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	setOptions(opts: Partial<CountriesOptions>) {
		Object.assign(this.opts, opts);
		this.pattern = null;
		this.borderRaster = null;
		this.map?.invalidate();
	}

	/** The countries to light (world-atlas names), or a strength for each, 0 to 1. Others fade out. */
	set(highlight: Iterable<string> | Record<string, number> | null) {
		this.target.clear();
		if (highlight) {
			const entries = Symbol.iterator in highlight
				? [...(highlight as Iterable<string>)].map((name) => [name, 1] as const)
				: Object.entries(highlight);
			for (const [name, amount] of entries) if (amount > 0) this.target.set(name, Math.min(1, amount));
		}
		this.map?.invalidate();
	}

	update(state: FrameState) {
		const step = state.frozen || !this.opts.fade ? 1 : state.dt / this.opts.fade;
		let more = false;
		for (const name of new Set([...this.shown.keys(), ...this.target.keys()])) {
			const to = this.target.get(name) ?? 0;
			const from = this.shown.get(name) ?? 0;
			const next = from < to ? Math.min(to, from + step) : Math.max(to, from - step);
			if (next <= 0) this.shown.delete(name);
			else this.shown.set(name, next);
			if (next !== to) more = true;
		}
		return more;
	}

	draw(ctx: CanvasRenderingContext2D, state: FrameState) {
		const borders = this.borderOptions();
		if (this.shown.size === 0 && !borders) return;
		const { layout, style } = state;

		const wantsDetail = this.opts.detail !== false && layout.scale > DETAIL_SCALE;
		if (wantsDetail && !hasCountryDetail()) loadCountryDetail().then(() => this.map?.invalidate());
		const detailed = wantsDetail && hasCountryDetail();

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		if (this.projection?.layout !== layout) this.projection = { layout, value: layoutProjection(layout, 1) };
		const path = geoPath(this.projection.value, ctx);

		if (this.shown.size > 0) {
			ctx.fillStyle = this.patternFor(ctx, state);
			// zoomed in, the country is most of the screen, and a full-strength light on all of it is just a wash
			const calm = 1 / (1 + Math.max(0, layout.scale / state.map.homeScale - 1) * 0.3);
			const alpha = this.opts.alpha ?? Math.min(1, style.landAlpha * 1.2);

			for (const [name, amount] of this.shown) {
				const shape = countryShape(name, detailed);
				if (!shape) continue;
				ctx.globalAlpha = Math.min(1, amount * alpha * calm);
				ctx.beginPath();
				path(shape);
				ctx.fill();
			}
		}

		if (borders) {
			const color = borders.color ?? this.opts.color ?? style.landColor;
			const coast = borders.coastlines !== false;
			ctx.globalAlpha = Math.min(1, borders.alpha ?? style.landAlpha * 2);
			if (borders.style === "line") {
				ctx.strokeStyle = color;
				ctx.lineWidth = (borders.width ?? 1) * layout.dpr;
				ctx.lineJoin = "round";
				ctx.beginPath();
				path(countryBorders(detailed, coast));
				ctx.stroke();
			} else {
				ctx.drawImage(this.rasterBorders(state, borders.style ?? "dotted", color, detailed, coast), 0, 0);
			}
		}
		ctx.globalAlpha = 1;
	}

	private borderOptions(): BorderOptions | null {
		const { borders } = this.opts;
		if (!borders) return null;
		return borders === true ? {} : borders;
	}

	/**
	 * The borders as cells of the land's dither grid: stroked one cell wide into a canvas a pixel per cell, kept where
	 * mostly covered, then (dotted) thinned so no two lit cells touch. Cells are `cell` device pixels from the canvas
	 * origin, the same grid as the land's dots.
	 */
	private rasterBorders({ layout, cell }: FrameState, style: "dotted" | "pixels", color: string, detailed: boolean, coast: boolean) {
		const key = [style, color, cell, detailed, coast].join("|");
		const cached = this.borderRaster;
		if (cached && cached.layout === layout && cached.key === key) return cached.canvas;

		const cols = Math.ceil((layout.width * layout.dpr) / cell);
		const rows = Math.ceil((layout.height * layout.dpr) / cell);
		const mask = document.createElement("canvas");
		mask.width = cols;
		mask.height = rows;
		const m = mask.getContext("2d", { willReadFrequently: true })!;
		m.strokeStyle = "#000";
		m.lineWidth = 1;
		m.beginPath();
		geoPath(layoutProjection(layout, cell), m)(countryBorders(detailed, coast));
		m.stroke();
		const coverage = m.getImageData(0, 0, cols, rows).data;

		const lit = new Uint8Array(cols * rows);
		const canvas = cached?.canvas ?? document.createElement("canvas");
		if (canvas.width !== cols * cell) canvas.width = cols * cell;
		if (canvas.height !== rows * cell) canvas.height = rows * cell;
		const out = canvas.getContext("2d")!;
		out.clearRect(0, 0, canvas.width, canvas.height);
		out.fillStyle = color;
		const at = (x: number, y: number) => x >= 0 && x < cols && y >= 0 && lit[y * cols + x] === 1;
		for (let y = 0; y < rows; y++) {
			for (let x = 0; x < cols; x++) {
				if (coverage[(y * cols + x) * 4 + 3] < 100) continue;
				// in scan order, skip a cell touching one already lit: every other cell along a line, whatever its angle
				if (style === "dotted" && (at(x - 1, y) || at(x - 1, y - 1) || at(x, y - 1) || at(x + 1, y - 1))) continue;
				lit[y * cols + x] = 1;
				out.fillRect(x * cell, y * cell, cell, cell);
			}
		}

		this.borderRaster = { layout, key, canvas };
		return canvas;
	}

	/** The dither pattern a highlight is filled with, aligned to the base layer's grid. */
	private patternFor(ctx: CanvasRenderingContext2D, { style, cell }: FrameState) {
		const color = this.opts.color ?? style.landColor;
		const density = this.opts.density ?? 0.85;
		const key = [style.bayer, cell, color, density].join("|");
		if (this.pattern?.key === key) return this.pattern.value;

		const n = style.bayer;
		const matrix = bayerMatrix(n);
		const tile = document.createElement("canvas");
		tile.width = tile.height = n * cell;
		const t = tile.getContext("2d")!;
		const [r, g, b] = hexToRgb(color);
		t.fillStyle = `rgb(${r},${g},${b})`;
		for (let y = 0; y < n; y++) {
			for (let x = 0; x < n; x++) {
				if ((matrix[y * n + x] + 0.5) / (n * n) < density) t.fillRect(x * cell, y * cell, cell, cell);
			}
		}

		const value = ctx.createPattern(tile, "repeat")!;
		this.pattern = { key, value };
		return value;
	}

	hitTest(x: number, y: number, { layout }: FrameState): string | null {
		if (!this.opts.pickable) return null;
		const [lon, lat] = layout.unproject(x, y);
		return countryAt(lon, lat, hasCountryDetail() && layout.scale > DETAIL_SCALE)?.name ?? null;
	}
}
