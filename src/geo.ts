import { geoDistance, geoInterpolate } from "d3-geo";

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

/** Mercator height of the world as drawn (54.6 S to 83.5 N), in radians. */
const MERCATOR_SPAN = 3.94;

export type LonLat = [lon: number, lat: number];

/** Where the map looks: `zoom` multiplies the scale that fits the whole world to the box (1 is the whole world). */
export type Camera = { zoom: number; centerLon: number; centerLat: number };

export const mercatorY = (latDeg: number) => Math.log(Math.tan(Math.PI / 4 + (latDeg * RAD) / 2));

export const latFromMercator = (y: number) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / RAD;

export const MERCATOR_RANGE = { min: mercatorY(-54.6), max: mercatorY(83.5) };

/** Pixels per radian that fits the world to a box at zoom 1 (what `zoom` multiplies). */
export const fitScale = (width: number, height: number) => Math.max(width / TAU, height / MERCATOR_SPAN);

/** Longitude into [-180, 180). */
export const wrap180 = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export type Layout = {
	width: number;
	height: number;
	dpr: number;
	centerLon: number;
	centerLat: number;
	/** pixels per radian: the Mercator scale */
	scale: number;
	/** how wide the whole world is, in css pixels (a route that crosses the antimeridian re-enters this far over) */
	worldWidth: number;
	/** longitude and latitude, in degrees, to css pixels. Longitude may be outside [-180, 180]: it isn't wrapped. */
	project: (lon: number, lat: number) => [number, number];
	/** css pixels back to longitude and latitude, in degrees. Longitude is not wrapped. */
	unproject: (x: number, y: number) => [lon: number, lat: number];
};

/** Where the world sits in a box. Every layer projects through this one function, so they can't drift apart. */
export const createLayout = (width: number, height: number, dpr: number, camera: Camera): Layout => {
	const scale = fitScale(width, height) * camera.zoom;
	const { centerLon, centerLat } = camera;
	const centerX = centerLon * RAD;
	const centerY = mercatorY(centerLat);

	return {
		width,
		height,
		dpr,
		centerLon,
		centerLat,
		scale,
		worldWidth: TAU * scale,
		project: (lon, lat) => [width / 2 + scale * (lon * RAD - centerX), height / 2 - scale * (mercatorY(lat) - centerY)],
		unproject: (x, y) => [centerLon + (x - width / 2) / scale / RAD, latFromMercator(centerY - (y - height / 2) / scale)],
	};
};

/** Points along the great circle between two places, with longitude unwrapped so it never jumps by 360 (NRT to SFO runs 140, 170, 200, 238). It leaves the map's edge as one line; drawing it again a world's width over covers the re-entry. */
export const greatCircle = (from: LonLat, to: LonLat): LonLat[] => {
	const steps = Math.max(16, Math.ceil(geoDistance(from, to) * 64));
	const interpolate = geoInterpolate(from, to);
	const points: LonLat[] = [];

	let previous = from[0];
	for (let i = 0; i <= steps; i++) {
		const [lon, lat] = interpolate(i / steps);

		let unwrapped = lon;
		while (unwrapped - previous > 180) unwrapped -= 360;
		while (unwrapped - previous < -180) unwrapped += 360;

		previous = unwrapped;
		points.push([unwrapped, lat]);
	}

	return points;
};

/** Calls `draw` with x, and again with x shifted a world's width either way, wherever that lands inside the box. */
export const forEachWorldCopy = (layout: Layout, x: number, margin: number, draw: (x: number) => void) => {
	for (let k = -1; k <= 1; k++) {
		const shifted = x + k * layout.worldWidth;
		if (shifted >= -margin && shifted <= layout.width + margin) draw(shifted);
	}
};

export type Padding = { top: number; right: number; bottom: number; left: number };

/**
 * The camera that fits these points in a box, inside `padding` (space covered by other content) and a further `margin`.
 * Longitude is unwrapped relative to the first point, so a set over the antimeridian is one span.
 */
export const cameraToFit = (
	points: LonLat[],
	width: number,
	height: number,
	opts: { padding?: Partial<Padding>; margin?: number; fill?: number; minZoom?: number; maxZoom?: number; singleZoom?: number } = {},
): Camera | null => {
	if (points.length === 0) return null;
	const { top = 0, right = 0, bottom = 0, left = 0 } = opts.padding ?? {};
	const freeW = width - left - right;
	const freeH = height - top - bottom;
	// a fraction of the padded box, or the box less a margin all round
	const margin = opts.margin ?? 110;
	const availW = Math.max(120, opts.fill ? freeW * opts.fill : freeW - margin * 2);
	const availH = Math.max(120, opts.fill ? freeH * opts.fill : freeH - margin * 2);

	const first = points[0][0];
	let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
	for (const [lon, lat] of points) {
		let l = lon;
		while (l - first > 180) l -= 360;
		while (l - first < -180) l += 360;
		const x = l * RAD;
		const y = mercatorY(Math.max(-80, Math.min(83, lat)));
		minX = Math.min(minX, x); maxX = Math.max(maxX, x);
		minY = Math.min(minY, y); maxY = Math.max(maxY, y);
	}

	const base = fitScale(width, height);
	const spanX = Math.max(maxX - minX, 0.02);
	const spanY = Math.max(maxY - minY, 0.02);
	const wanted = Math.min(availW / spanX, availH / spanY);
	const single = points.length === 1 ? (opts.singleZoom ?? 4) : 0;
	const zoom = Math.min(opts.maxZoom ?? 40, Math.max(opts.minZoom ?? 1, wanted / base, single));
	const scale = base * zoom;

	// the bounds' center belongs at the middle of what's left after the padding, not of the whole box
	const cx = (minX + maxX) / 2 - (left - right) / 2 / scale;
	const cy = (minY + maxY) / 2 + (top - bottom) / 2 / scale;
	return { zoom, centerLon: wrap180(cx / RAD), centerLat: latFromMercator(cy) };
};

/** Distance from a point to a line segment, in the same units. */
export const distanceToSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
	const dx = bx - ax;
	const dy = by - ay;
	const lengthSquared = dx * dx + dy * dy;
	const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
	return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
