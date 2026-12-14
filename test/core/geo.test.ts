import { describe, expect, test } from "vitest";
import { cameraToFit, createLayout, greatCircle, mercatorY, latFromMercator, wrap180 } from "../../src/geo";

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

	test("cameraToFit with fill fills that fraction of the padded box", () => {
		const points: [number, number][] = [
			[-20, 0],
			[20, 0],
		];
		const half = cameraToFit(points, 1200, 800, { fill: 0.5 })!;
		const whole = cameraToFit(points, 1200, 800, { fill: 1 })!;
		expect(whole.zoom / half.zoom).toBeCloseTo(2);
		// 40° of longitude across half of 1200 pixels
		const layout = createLayout(1200, 800, 1, half);
		expect(layout.project(20, 0)[0] - layout.project(-20, 0)[0]).toBeCloseTo(600, 3);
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
