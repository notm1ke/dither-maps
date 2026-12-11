import type { GeoPermissibleObjects } from "d3-geo";
import { geoPath } from "d3-geo";
import { hexToRgb } from "../color";
import type { Layout } from "../geo";
import { layoutProjection } from "../projection";
import { bayerMatrix, type BayerSize } from "./bayer";

/** The cells across and down a layout, `cell` device pixels each: the land's own grid. */
export const cellGrid = (layout: Layout, cell: number) => ({
	cols: Math.ceil((layout.width * layout.dpr) / cell),
	rows: Math.ceil((layout.height * layout.dpr) / cell),
});

/** A canvas of the given size, reusing `canvas` if there is one (assigning an unchanged size would clear it for nothing). */
const sized = (canvas: HTMLCanvasElement | null | undefined, width: number, height: number) => {
	const out = canvas ?? document.createElement("canvas");
	if (out.width !== width) out.width = width;
	if (out.height !== height) out.height = height;
	return out;
};

/** A fixed threshold from 0 to 1 for a cell: an integer hash, the same cell always gets the same value. */
const speckle = (x: number, y: number) => {
	let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
	h ^= h >>> 13;
	return (h >>> 0) / 4294967296;
};

/**
 * Paints, in `color`, each cell whose amount (0 to 1, row by row) beats its Bayer threshold, into a canvas `cell` device
 * pixels per cell. The thresholds count from the canvas origin, so the cells are the land's grid and its dither: a 0.5
 * lights the same pattern of dots the land would. `into` is reused when given.
 *
 * `scatter` takes the thresholds from a fixed speckle instead, independent of the land's dither: thinning the land with
 * its own thresholds would remove exactly the dots it lit, all of them at once, where a speckle removes a fair share.
 */
export const ditherAmounts = (
	amounts: Float32Array,
	cols: number,
	rows: number,
	cell: number,
	bayer: BayerSize,
	color: string,
	into?: HTMLCanvasElement | null,
	scatter = false,
): HTMLCanvasElement => {
	const matrix = bayerMatrix(bayer);
	const levels = bayer * bayer;
	const [r, g, b] = hexToRgb(color);
	const image = new ImageData(cols, rows);
	const px = image.data;
	for (let y = 0; y < rows; y++) {
		const row = (y % bayer) * bayer;
		for (let x = 0; x < cols; x++) {
			const i = y * cols + x;
			const threshold = scatter ? speckle(x, y) : (matrix[row + (x % bayer)] + 0.5) / levels;
			if (amounts[i] <= threshold) continue;
			px[i * 4] = r;
			px[i * 4 + 1] = g;
			px[i * 4 + 2] = b;
			px[i * 4 + 3] = 255;
		}
	}

	// a pixel per cell, then scaled up without smoothing: one draw instead of a rect per cell
	const small = sized(null, cols, rows);
	small.getContext("2d")!.putImageData(image, 0, 0);
	const out = sized(into, cols * cell, rows * cell);
	const ctx = out.getContext("2d")!;
	ctx.clearRect(0, 0, out.width, out.height);
	ctx.imageSmoothingEnabled = false;
	ctx.drawImage(small, 0, 0, out.width, out.height);
	return out;
};

export type CellLineStyle = "dotted" | "pixels";

/**
 * Lines (country borders, a graticule) as cells of the land's grid: stroked one cell wide into a canvas a pixel per
 * cell, kept where mostly covered, then for `"dotted"` thinned so no two lit cells touch, which leaves every other cell
 * along a line whatever its angle. `into` is reused when given.
 */
export const ditherLines = (
	lines: GeoPermissibleObjects,
	layout: Layout,
	cell: number,
	style: CellLineStyle,
	color: string,
	into?: HTMLCanvasElement | null,
): HTMLCanvasElement => {
	const { cols, rows } = cellGrid(layout, cell);
	const mask = sized(null, cols, rows);
	const m = mask.getContext("2d", { willReadFrequently: true })!;
	m.strokeStyle = "#000";
	m.lineWidth = 1;
	m.beginPath();
	geoPath(layoutProjection(layout, cell), m)(lines);
	m.stroke();
	const coverage = m.getImageData(0, 0, cols, rows).data;

	const lit = new Uint8Array(cols * rows);
	const out = sized(into, cols * cell, rows * cell);
	const ctx = out.getContext("2d")!;
	ctx.clearRect(0, 0, out.width, out.height);
	ctx.fillStyle = color;
	const at = (x: number, y: number) => x >= 0 && x < cols && y >= 0 && lit[y * cols + x] === 1;
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			if (coverage[(y * cols + x) * 4 + 3] < 100) continue;
			// in scan order, skip a cell touching one already lit
			if (style === "dotted" && (at(x - 1, y) || at(x - 1, y - 1) || at(x, y - 1) || at(x + 1, y - 1))) continue;
			lit[y * cols + x] = 1;
			ctx.fillRect(x * cell, y * cell, cell, cell);
		}
	}
	return out;
};
