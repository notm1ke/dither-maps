import { geoGraticule, geoPath } from "d3-geo";
import type { MultiLineString } from "geojson";
import { ditherLines, type CellLineStyle } from "../../dither/cells";
import type { DitherMap, FrameState, MapLayer } from "../../engine";
import type { Layout } from "../../geo";
import { layoutProjection } from "../../projection";
import { applyOptions } from "../../options";

export type GraticuleOptions = {
	id?: string;
	/** degrees between lines; by default it follows the zoom, so the lines stay about `spacing` CSS pixels or more apart */
	step?: number;
	/** CSS pixels the lines keep apart at least, when `step` follows the zoom (default 56) */
	spacing?: number;
	/**
	 * `"dotted"` (default): every other cell of the land's dither grid. `"pixels"`: every cell. `"line"`: a smooth
	 * stroke, `width` CSS pixels wide.
	 */
	style?: CellLineStyle | "line";
	/** the land's color by default */
	color?: string;
	/** opacity; the land's alpha × 1.5 by default */
	alpha?: number;
	/** CSS pixels, for `"line"` (default 1) */
	width?: number;
};

/** the steps a graticule may follow the zoom through, degrees */
const STEPS = [1, 2, 5, 10, 15, 30];
const RAD = Math.PI / 180;

/** The degrees between lines that keeps them `spacing` CSS pixels apart or more at this zoom. */
export const graticuleStep = (scale: number, spacing: number) => STEPS.find((step) => step * RAD * scale >= spacing) ?? 30;

/** The lines of a graticule `step` degrees apart, from 80°S to 84°N (as far as the land goes). */
export const graticuleLines = (step: number): MultiLineString =>
	geoGraticule()
		.extent([
			[-180, -80],
			[180, 84 + 1e-6],
		])
		.step([step, step])
		.precision(step / 4)() as MultiLineString;

/** Lines of longitude and latitude, in the land's dither grid or as smooth strokes. */
export class GraticuleLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private opts: GraticuleOptions;
	private lines: { step: number; value: MultiLineString } | null = null;
	private raster: { layout: Layout; key: string; canvas: HTMLCanvasElement } | null = null;

	constructor(opts: GraticuleOptions = {}) {
		this.id = opts.id ?? "graticule";
		this.opts = applyOptions({}, opts);
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	setOptions(opts: Partial<GraticuleOptions>) {
		applyOptions(this.opts, opts);
		this.raster = null;
		this.map?.invalidate(this.id);
	}

	draw(ctx: CanvasRenderingContext2D, { layout, style, cell }: FrameState) {
		const step = this.opts.step ?? graticuleStep(layout.scale, this.opts.spacing ?? 56);
		if (this.lines?.step !== step) this.lines = { step, value: graticuleLines(step) };
		const color = this.opts.color ?? style.landColor;
		const kind = this.opts.style ?? "dotted";

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = Math.min(1, this.opts.alpha ?? style.landAlpha * 1.5);
		if (kind === "line") {
			ctx.strokeStyle = color;
			ctx.lineWidth = (this.opts.width ?? 1) * layout.dpr;
			ctx.beginPath();
			geoPath(layoutProjection(layout, 1), ctx)(this.lines.value);
			ctx.stroke();
			return;
		}

		const key = [kind, color, cell, step].join("|");
		if (this.raster?.layout !== layout || this.raster.key !== key) {
			this.raster = { layout, key, canvas: ditherLines(this.lines.value, layout, cell, kind, color, this.raster?.canvas) };
		}
		ctx.drawImage(this.raster.canvas, 0, 0);
	}
}
