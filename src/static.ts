/**
 * The map as SVG paths, with no DOM: for Open Graph images (Next's `ImageResponse`/satori takes `<path d>`), emails or
 * server rendering. The land is dithered the way the live map does it, coarser so it reads in a small preview.
 */
import { geoPath } from "d3-geo";
import { feature } from "topojson-client";
import land110 from "world-atlas/land-110m.json";
import { layoutProjection } from "./projection";
import { bayerMatrix, type BayerSize } from "./dither/bayer";
import { NOISE_SIZE, sharedNoise } from "./dither/noise";
import { createLayout, greatCircle, type Camera, type Layout, type LonLat } from "./geo";
import type { LandTopology } from "./land";
import { PLANE_SPRITE } from "./features/flights/sprites";

export { createLayout, greatCircle, type Camera, type Layout, type LonLat } from "./geo";
export { PLANE_SPRITE } from "./features/flights/sprites";

export type StaticLandOptions = {
	/** CSS pixels per dither pixel (default 3: coarse enough to read in a link preview) */
	cell?: number;
	landDensity?: number;
	oceanDensity?: number;
	noiseAmount?: number;
	bayer?: BayerSize;
	/** your own land TopoJSON (a `land` object); world-atlas's 1:110m by default */
	topology?: unknown;
};

/** A layout for a picture: `createLayout` at a device pixel ratio of 1. */
export const staticLayout = (width: number, height: number, camera: Camera = { zoom: 1, centerLon: 0, centerLat: 41 }) =>
	createLayout(width, height, 1, camera);

/** The land as a 1px-per-pixel mask: the projected rings filled with the even-odd rule, which leaves the lakes out. */
const rasterizeLand = (layout: Layout, topology: unknown) => {
	const { width, height } = layout;
	const t = topology as LandTopology;
	const land = feature(t, t.objects.land);
	const rings: Array<Array<[number, number]>> = [];
	let ring: Array<[number, number]> = [];

	const context = {
		moveTo: (x: number, y: number) => rings.push((ring = [[x, y]])),
		lineTo: (x: number, y: number) => ring.push([x, y]),
		closePath: () => {},
		arc: () => {},
	};
	geoPath(layoutProjection(layout, 1), context as unknown as CanvasRenderingContext2D)(land);

	const crossings: number[][] = Array.from({ length: height }, () => []);
	for (const points of rings) {
		for (let i = 0; i < points.length; i++) {
			const [x0, y0] = points[i];
			const [x1, y1] = points[(i + 1) % points.length];
			if (y0 === y1) continue;
			const first = Math.max(0, Math.ceil(Math.min(y0, y1) - 0.5));
			const last = Math.min(height - 1, Math.ceil(Math.max(y0, y1) - 0.5) - 1);
			for (let y = first; y <= last; y++) crossings[y].push(x0 + ((y + 0.5 - y0) * (x1 - x0)) / (y1 - y0));
		}
	}

	const mask = new Uint8Array(width * height);
	crossings.forEach((xs, y) => {
		xs.sort((a, b) => a - b);
		for (let i = 0; i + 1 < xs.length; i += 2) {
			const from = Math.max(0, Math.ceil(xs[i] - 0.5));
			const to = Math.min(width, Math.ceil(xs[i + 1] - 0.5));
			for (let x = from; x < to; x++) mask[y * width + x] = 1;
		}
	});
	return mask;
};

const blur3 = (data: Float32Array, cols: number, rows: number) => {
	const out = new Float32Array(data.length);
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			let sum = 0;
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					sum += data[Math.min(rows - 1, Math.max(0, y + dy)) * cols + Math.min(cols - 1, Math.max(0, x + dx))];
				}
			}
			out[y * cols + x] = sum / 9;
		}
	}
	return out;
};

/** The land, dithered (soft coast, patchy noise, Bayer matrix), as one SVG path of horizontal runs. Fill it with the land color. */
export const staticLandPath = (layout: Layout, opts: StaticLandOptions = {}) => {
	const { cell = 3, landDensity = 0.68, oceanDensity = 0.07, noiseAmount = 0.55, bayer = 2, topology = land110 } = opts;
	const width = Math.round(layout.width);
	const height = Math.round(layout.height);
	const cols = Math.ceil(width / cell);
	const rows = Math.ceil(height / cell);

	const mask = rasterizeLand({ ...layout, width, height }, topology);
	let coverage = new Float32Array(cols * rows);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) coverage[Math.floor(y / cell) * cols + Math.floor(x / cell)] += mask[y * width + x];
	}
	coverage = blur3(blur3(coverage.map((v) => v / (cell * cell)), cols, rows), cols, rows);

	const noise = sharedNoise();
	const matrix = bayerMatrix(bayer);
	const levels = bayer * bayer;

	let d = "";
	for (let y = 0; y < rows; y++) {
		let start = -1;
		const flush = (end: number) => {
			if (start >= 0) d += `M${start * cell} ${y * cell}h${(end - start) * cell}v${cell}h${-(end - start) * cell}z`;
			start = -1;
		};
		for (let x = 0; x < cols; x++) {
			const base = oceanDensity + (landDensity - oceanDensity) * coverage[y * cols + x];
			const n = noise[(y % NOISE_SIZE) * NOISE_SIZE + (x % NOISE_SIZE)];
			const tone = base * (1 + noiseAmount * (n - 0.5) * 2);
			const on = tone > (matrix[(y % bayer) * bayer + (x % bayer)] + 0.5) / levels;
			if (on && start < 0) start = x;
			if (!on) flush(x);
		}
		flush(cols);
	}
	return d;
};

const round = (n: number) => Math.round(n * 10) / 10;
type Line = Array<[number, number]>;
const toPath = (line: Line) => line.map(([x, y], i) => `${i === 0 ? "M" : "L"}${round(x)} ${round(y)}`).join("");

/** A great circle in pixels, and again a world's width either side wherever that's in the picture. */
export const staticArcLines = (layout: Layout, from: LonLat, to: LonLat): Line[] => {
	const points = greatCircle(from, to).map(([lon, lat]) => layout.project(lon, lat));
	return [-layout.worldWidth, 0, layout.worldWidth]
		.map((shift): Line => points.map(([x, y]) => [x + shift, y]))
		.filter((line) => line.some(([x]) => x >= 0 && x <= layout.width));
};

/** A great-circle arc as an SVG path (stroke it). */
export const staticArcPath = (layout: Layout, from: LonLat, to: LonLat) => staticArcLines(layout, from, to).map(toPath).join("");

/** A pixel sprite turned to `heading` (the way it's moving on screen) and centered on (x, y), as one path of 1px runs. Turning is done on the 1px grid, so a diagonal plane stays solid. */
export const staticSpritePath = (x: number, y: number, heading: number, pixel = 3, sprite: string[] = PLANE_SPRITE) => {
	const turn = heading + Math.PI / 2;
	const cos = Math.cos(turn);
	const sin = Math.sin(turn);
	const height = sprite.length;
	const width = Math.max(...sprite.map((row) => row.length));
	const half = Math.ceil((Math.hypot(width, height) * pixel) / 2);
	const halfX = (width * pixel) / 2;
	const halfY = (height * pixel) / 2;
	const cx = Math.round(x);
	const cy = Math.round(y);

	let d = "";
	for (let row = -half; row < half; row++) {
		let start: number | null = null;
		for (let col = -half; col <= half; col++) {
			const sx = Math.floor(((col + 0.5) * cos + (row + 0.5) * sin + halfX) / pixel);
			const sy = Math.floor((-(col + 0.5) * sin + (row + 0.5) * cos + halfY) / pixel);
			const on = col < half && sprite[sy]?.[sx] === "#";
			if (on && start === null) start = col;
			if (!on && start !== null) {
				d += `M${cx + start} ${cy + row}h${col - start}v1h${start - col}z`;
				start = null;
			}
		}
	}
	return d;
};

/**
 * A plane `along` (0 to 1) a route, nose toward where it's going: its sprite, and the stretch it has flown (stroke that
 * stronger than the route). `null` when it would be off the picture or within `inset` of its edge.
 */
export const staticPlane = (layout: Layout, from: LonLat, to: LonLat, along: number, opts: { pixel?: number; inset?: number; sprite?: string[] } = {}) => {
	const inset = opts.inset ?? 40;
	for (const line of staticArcLines(layout, from, to)) {
		const at = Math.min(line.length - 2, Math.max(1, Math.round((line.length - 1) * along)));
		const [x, y] = line[at];
		if (x < inset || x > layout.width - inset || y < inset || y > layout.height - inset) continue;
		const [x0, y0] = line[at - 1];
		const [x1, y1] = line[at + 1];
		return { plane: staticSpritePath(x, y, Math.atan2(y1 - y0, x1 - x0), opts.pixel, opts.sprite), flown: toPath(line.slice(0, at + 1)) };
	}
	return null;
};

export type StaticMapOptions = StaticLandOptions & {
	width: number;
	height: number;
	camera?: Camera;
	background?: string | null;
	landColor?: string;
	landAlpha?: number;
	arcs?: Array<{ from: LonLat; to: LonLat }>;
	arcColor?: string;
	arcAlpha?: number;
	planes?: Array<{ from: LonLat; to: LonLat; along: number }>;
	planeColor?: string;
	pins?: Array<{ lon: number; lat: number; size?: number }>;
	pinColor?: string;
};

/** The whole picture as an SVG document string. For satori, use the pieces (`staticLandPath`, …) in your own JSX instead. */
export const renderStaticSvg = (opts: StaticMapOptions) => {
	const { width, height } = opts;
	const layout = staticLayout(width, height, opts.camera);
	const landColor = opts.landColor ?? "#b19eef";
	const arcColor = opts.arcColor ?? landColor;
	const planeColor = opts.planeColor ?? "#f3eeff";
	const pinColor = opts.pinColor ?? "#d8ccff";

	const parts: string[] = [];
	if (opts.background) parts.push(`<rect width="${width}" height="${height}" fill="${opts.background}"/>`);
	parts.push(`<path d="${staticLandPath(layout, opts)}" fill="${landColor}" fill-opacity="${opts.landAlpha ?? 0.55}"/>`);
	for (const arc of opts.arcs ?? []) {
		parts.push(`<path d="${staticArcPath(layout, arc.from, arc.to)}" fill="none" stroke="${arcColor}" stroke-opacity="${opts.arcAlpha ?? 0.25}" stroke-width="1.5"/>`);
	}
	for (const p of opts.planes ?? []) {
		const plane = staticPlane(layout, p.from, p.to, p.along, { pixel: opts.cell ?? 3 });
		if (!plane) continue;
		parts.push(`<path d="${plane.flown}" fill="none" stroke="${arcColor}" stroke-opacity="0.7" stroke-width="1.5"/>`);
		parts.push(`<path d="${plane.plane}" fill="${planeColor}"/>`);
	}
	for (const pin of opts.pins ?? []) {
		const [x, y] = layout.project(pin.lon, pin.lat);
		const s = pin.size ?? 5;
		parts.push(`<rect x="${round(x - s / 2)}" y="${round(y - s / 2)}" width="${s}" height="${s}" fill="${pinColor}"/>`);
	}

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">${parts.join("")}</svg>`;
};
