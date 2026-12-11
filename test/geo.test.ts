import { describe, expect, test } from "bun:test";
import { cameraToFit, createLayout, greatCircle, mercatorY, latFromMercator, wrap180 } from "../src/geo";
import { bayerMatrix } from "../src/dither/bayer";
import { buildNoise, NOISE_SIZE } from "../src/dither/noise";
import { noiseFrame } from "../src/dither/frame";
import { boxBlur } from "../src/dither/cpu";

describe("geo", () => {
	test("mercator round-trips", () => {
		for (const lat of [-60, -10, 0, 33.3, 80]) expect(latFromMercator(mercatorY(lat))).toBeCloseTo(lat, 9);
	});

	test("project and unproject are inverses", () => {
		const layout = createLayout(1200, 700, 2, { zoom: 3.2, centerLon: -40, centerLat: 35 });
		for (const [lon, lat] of [[-74, 40.7], [139.7, 35.7], [-40, 35], [10, -30]] as const) {
			const [x, y] = layout.project(lon, lat);
			const [lon2, lat2] = layout.unproject(x, y);
			expect(lon2).toBeCloseTo(lon, 9);
			expect(lat2).toBeCloseTo(lat, 9);
		}
		expect(layout.project(-40, 35)).toEqual([600, 350]);
	});

	test("great circles over the antimeridian don't jump", () => {
		const points = greatCircle([140.39, 35.77], [-122.38, 37.62]); // NRT to SFO
		for (let i = 1; i < points.length; i++) {
			expect(Math.abs(points[i][0] - points[i - 1][0])).toBeLessThan(10);
			expect(points[i][0]).toBeGreaterThan(points[i - 1][0]);
		}
		expect(points.at(-1)![0]).toBeCloseTo(-122.38 + 360, 6);
	});

	test("wrap180", () => {
		expect(wrap180(190)).toBe(-170);
		expect(wrap180(-190)).toBe(170);
		expect(wrap180(540)).toBe(-180);
	});

	test("cameraToFit centers on the points", () => {
		const camera = cameraToFit([[-74, 40.7], [-0.45, 51.47]], 1200, 800)!;
		expect(camera.zoom).toBeGreaterThan(1);
		const layout = createLayout(1200, 800, 1, camera);
		for (const p of [[-74, 40.7], [-0.45, 51.47]] as const) {
			const [x, y] = layout.project(p[0], p[1]);
			expect(x).toBeGreaterThan(0);
			expect(x).toBeLessThan(1200);
			expect(y).toBeGreaterThan(0);
			expect(y).toBeLessThan(800);
		}
	});

	test("cameraToFit leaves the padding clear", () => {
		const camera = cameraToFit([[-74, 40.7], [-0.45, 51.47]], 1200, 800, { padding: { left: 400 }, margin: 0 })!;
		const layout = createLayout(1200, 800, 1, camera);
		expect(layout.project(-74, 40.7)[0]).toBeGreaterThanOrEqual(399);
	});
});

describe("dither", () => {
	test("bayer matrices hold every level once", () => {
		for (const n of [2, 4, 8] as const) {
			const m = bayerMatrix(n);
			expect([...m].sort((a, b) => a - b)).toEqual(Array.from({ length: n * n }, (_, i) => i));
		}
		expect([...bayerMatrix(2)]).toEqual([0, 2, 3, 1]);
	});

	test("noise is deterministic and in range", () => {
		const a = buildNoise();
		const b = buildNoise();
		expect(a.length).toBe(NOISE_SIZE * NOISE_SIZE);
		expect(a).toEqual(b);
		expect(Math.min(...a)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...a)).toBeLessThanOrEqual(1);
	});

	test("noise repeats a whole number of times around the world", () => {
		const anchor = { zoom: 1, centerLon: 0, centerLat: 41 };
		for (const noiseScale of [0.5, 1, 1.7]) {
			const layout = createLayout(1440, 900, 2, anchor);
			const { step } = noiseFrame(layout, 2, anchor, { noiseScale });
			const worldCells = (layout.worldWidth * 2) / 2;
			const repeats = (step * worldCells) / NOISE_SIZE;
			expect(Math.abs(repeats - Math.round(repeats))).toBeLessThan(1e-6);
		}
	});

	test("noise anchoring is unchanged by a whole turn of the world", () => {
		const anchor = { zoom: 1, centerLon: 0, centerLat: 41 };
		const a = noiseFrame(createLayout(1000, 600, 1, { zoom: 2, centerLon: 20, centerLat: 10 }), 1, anchor, { noiseScale: 1 });
		const b = noiseFrame(createLayout(1000, 600, 1, { zoom: 2, centerLon: 380, centerLat: 10 }), 1, anchor, { noiseScale: 1 });
		const shift = (b.offset[0] - a.offset[0]) * a.step;
		expect(Math.abs(shift / NOISE_SIZE - Math.round(shift / NOISE_SIZE))).toBeLessThan(1e-6);
	});

	test("box blur keeps the total and softens an edge", () => {
		const w = 20;
		const h = 3;
		const data = new Float32Array(w * h);
		for (let y = 0; y < h; y++) for (let x = 10; x < w; x++) data[y * w + x] = 1;
		boxBlur(data, w, h, 2);
		expect(data[1 * w + 0]).toBeCloseTo(0, 6);
		expect(data[1 * w + 19]).toBeCloseTo(1, 6);
		expect(data[1 * w + 10]).toBeGreaterThan(0.3);
		expect(data[1 * w + 10]).toBeLessThan(0.7);
	});
});
