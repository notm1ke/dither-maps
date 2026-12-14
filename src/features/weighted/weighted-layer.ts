import { cellGrid, ditherAmounts } from "../../dither/cells";
import type { DitherMap, FrameState, MapLayer } from "../../engine";
import { wrap180, type Layout } from "../../geo";
import { DETAIL_SCALE, drawLandCoverage } from "../../land";
import { applyOptions } from "../../options";

export type WeightedPoint = {
	/** names the point in hits; points without one aren't hit-tested */
	id?: string;
	lon: number;
	lat: number;
	/** how much it counts (default 1) */
	weight?: number;
};

export type WeightedOptions = {
	id?: string;
	/** how far a point's warmth reaches, km (default 600); never less than a couple of dither pixels */
	radius?: number;
	/** the summed weight that lights the land fully; by default the peakWeight place in the data */
	max?: number;
	/** the dots' color; the land's by default */
	color?: string;
	/** opacity of a lit dot; the land's alpha × 2 by default */
	alpha?: number;
	/** light only land (default true); false lights the sea too */
	landOnly?: boolean;
};

const EARTH_KM = 6371;
const RAD = Math.PI / 180;

/** A point's warmth at a distance, 1 at the point to 0 at the radius: smooth, and with nothing past the edge to add up. */
const kernel = (d2: number, r2: number) => (d2 >= r2 ? 0 : (1 - d2 / r2) ** 2);

/** The highest summed weight at any point of the data (distances on a flat earth, close enough within a radius). */
export const peakWeight = (points: readonly WeightedPoint[], radiusKm: number) => {
	const r2 = (radiusKm / EARTH_KM) ** 2;
	let max = 0;
	for (const p of points) {
		let sum = 0;
		for (const q of points) {
			const dx = wrap180(q.lon - p.lon) * RAD * Math.cos(((p.lat + q.lat) / 2) * RAD);
			const dy = (q.lat - p.lat) * RAD;
			sum += (q.weight ?? 1) * kernel(dx * dx + dy * dy, r2);
		}
		max = Math.max(max, sum);
	}
	return max;
};

/**
 * Weighted places as warmth on the land: the dots around them light up, denser where more of them are close together.
 * A heatmap in the map's own dither.
 */
export class WeightedLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private points: WeightedPoint[] = [];
	private opts: WeightedOptions;
	private max = 1;
	private version = 0;
	private raster: { layout: Layout; key: string; canvas: HTMLCanvasElement } | null = null;
	private mask: { layout: Layout; cell: number; land: Uint8Array } | null = null;

	constructor(points: WeightedPoint[] = [], opts: WeightedOptions = {}) {
		this.id = opts.id ?? "weighted";
		this.opts = applyOptions({}, opts);
		this.set(points);
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	set(points: WeightedPoint[]) {
		this.points = points.filter((p) => (p.weight ?? 1) > 0);
		this.version++;
		this.rescale();
	}

	setOptions(opts: Partial<WeightedOptions>) {
		applyOptions(this.opts, opts);
		this.rescale();
	}

	private rescale() {
		this.max = this.opts.max ?? (peakWeight(this.points, this.opts.radius ?? 600) || 1);
		this.raster = null;
		this.map?.invalidate(this.id);
	}

	draw(ctx: CanvasRenderingContext2D, { layout, style, cell }: FrameState) {
		if (this.points.length === 0) return;
		const color = this.opts.color ?? style.landColor;
		const landOnly = this.opts.landOnly !== false;
		const key = [this.version, color, cell, style.bayer, landOnly].join("|");
		if (this.raster?.layout !== layout || this.raster.key !== key) {
			this.raster = { layout, key, canvas: this.paint(layout, cell, style.bayer, color, landOnly) };
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = Math.min(1, this.opts.alpha ?? style.landAlpha * 2);
		ctx.drawImage(this.raster.canvas, 0, 0);
	}

	/** The radius at a latitude in cells: Mercator stretches distance by 1 / cos(latitude). At least two cells. */
	private radiusCells(layout: Layout, cell: number, lat: number) {
		const km = this.opts.radius ?? 600;
		return Math.max(2, ((km / EARTH_KM) * layout.scale * layout.dpr) / cell / Math.cos(lat * RAD));
	}

	private paint(layout: Layout, cell: number, bayer: 2 | 4 | 8, color: string, landOnly: boolean) {
		const { cols, rows } = cellGrid(layout, cell);
		const sums = new Float32Array(cols * rows);
		const toCells = layout.dpr / cell;

		for (const p of this.points) {
			const weight = p.weight ?? 1;
			const r = this.radiusCells(layout, cell, p.lat);
			const r2 = r * r;
			const [px, py] = layout.project(p.lon, p.lat);
			const cy = py * toCells;
			const y0 = Math.max(0, Math.floor(cy - r));
			const y1 = Math.min(rows - 1, Math.ceil(cy + r));
			// the copies a world's width either side, for points near the antimeridian
			for (let k = -1; k <= 1; k++) {
				const cx = (px + k * layout.worldWidth) * toCells;
				const x0 = Math.max(0, Math.floor(cx - r));
				const x1 = Math.min(cols - 1, Math.ceil(cx + r));
				if (x0 > x1) continue;
				for (let y = y0; y <= y1; y++) {
					const dy = y + 0.5 - cy;
					for (let x = x0; x <= x1; x++) {
						const dx = x + 0.5 - cx;
						const warmth = kernel(dx * dx + dy * dy, r2);
						if (warmth > 0) sums[y * cols + x] += weight * warmth;
					}
				}
			}
		}

		const land = landOnly ? this.landMask(layout, cell, cols, rows) : null;
		for (let i = 0; i < sums.length; i++) sums[i] = land && !land[i] ? 0 : Math.min(1, sums[i] / this.max);
		return ditherAmounts(sums, cols, rows, cell, bayer, color, this.raster?.canvas);
	}

	/** Which cells are land, drawn the way the land layer draws it. Kept while the view stays put. */
	private landMask(layout: Layout, cell: number, cols: number, rows: number) {
		if (this.mask?.layout === layout && this.mask.cell === cell) return this.mask.land;
		const canvas = document.createElement("canvas");
		canvas.width = cols;
		canvas.height = rows;
		const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
		drawLandCoverage(ctx, cols, rows, layout, cell, layout.scale > DETAIL_SCALE);
		const px = ctx.getImageData(0, 0, cols, rows).data;
		const land = new Uint8Array(cols * rows);
		for (let i = 0; i < land.length; i++) land[i] = px[i * 4] > 127 ? 1 : 0;
		this.mask = { layout, cell, land };
		return land;
	}

	hitTest(x: number, y: number, { layout, cell }: FrameState): string | null {
		let best: string | null = null;
		let bestD = Infinity;
		for (const p of this.points) {
			if (!p.id) continue;
			const r = (this.radiusCells(layout, cell, p.lat) * cell) / layout.dpr;
			const [px, py] = layout.project(p.lon, p.lat);
			for (let k = -1; k <= 1; k++) {
				const d = Math.hypot(x - px - k * layout.worldWidth, y - py);
				if (d < r && d < bestD) {
					bestD = d;
					best = p.id;
				}
			}
		}
		return best;
	}
}
