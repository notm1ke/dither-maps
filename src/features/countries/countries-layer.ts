import { geoPath } from "d3-geo";
import { hexToRgb } from "../../color";
import { countryAt, countryShape, hasCountryDetail, loadCountryDetail } from "./data";
import { layoutProjection } from "../../projection";
import { bayerMatrix } from "../../dither/bayer";
import type { DitherMap, FrameState, MapLayer } from "../../engine";
import type { Layout } from "../../geo";
import { DETAIL_SCALE } from "../../land";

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
};

type Pattern = { key: string; value: CanvasPattern };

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
		if (this.shown.size === 0) return;
		const { layout, style } = state;

		const wantsDetail = this.opts.detail !== false && layout.scale > DETAIL_SCALE;
		if (wantsDetail && !hasCountryDetail()) loadCountryDetail().then(() => this.map?.invalidate());
		const detailed = wantsDetail && hasCountryDetail();

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.fillStyle = this.patternFor(ctx, state);
		if (this.projection?.layout !== layout) this.projection = { layout, value: layoutProjection(layout, 1) };
		const path = geoPath(this.projection.value, ctx);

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
		ctx.globalAlpha = 1;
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
