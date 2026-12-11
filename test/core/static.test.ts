import { expect, test } from "vitest";
import { renderStaticSvg, staticLandPath, staticLayout, staticPlane, staticSpritePath } from "../../src/static";

test("static land is a path of runs, and the same each time", () => {
	const layout = staticLayout(600, 315);
	const a = staticLandPath(layout, { cell: 3 });
	expect(a.length).toBeGreaterThan(1000);
	expect(a).toMatch(/^M\d+ \d+h\d+v3h-\d+z/);
	expect(staticLandPath(layout, { cell: 3 })).toBe(a);
});

test("a whole svg", () => {
	const svg = renderStaticSvg({
		width: 1200,
		height: 630,
		background: "#000",
		arcs: [{ from: [-122.38, 37.62], to: [-71.0, 42.36] }],
		planes: [{ from: [-122.38, 37.62], to: [-71.0, 42.36], along: 0.5 }],
		pins: [{ lon: -122.38, lat: 37.62 }],
	});
	expect(svg.startsWith("<svg")).toBe(true);
	expect(svg.match(/<path/g)!.length).toBe(4);
});

test("a plane off the picture is skipped", () => {
	const layout = staticLayout(400, 200, { zoom: 6, centerLon: 0, centerLat: 0 });
	expect(staticPlane(layout, [-122, 37], [-71, 42], 0.5)).toBeNull();
});

test("a non-square sprite stays centered and whole", () => {
	const wide = ["#########", ".#######.", "..#####.."];
	// heading 0 is east: the sprite turns a quarter, so its 9 columns run down and its 3 rows across
	const d = staticSpritePath(100, 100, 0, 1, wide);
	const runs = [...d.matchAll(/M(-?\d+) (-?\d+)h(\d+)/g)].map(([, x, y, w]) => ({ x: +x, y: +y, w: +w }));
	const ys = runs.map((r) => r.y);
	const xs = runs.flatMap((r) => [r.x, r.x + r.w]);
	expect(Math.max(...ys) - Math.min(...ys) + 1).toBe(9);
	expect(Math.max(...xs) - Math.min(...xs)).toBe(3);
	// centered on (100, 100) within a pixel
	expect(Math.abs((Math.max(...ys) + Math.min(...ys)) / 2 - 100)).toBeLessThanOrEqual(1);
	expect(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2 - 100)).toBeLessThanOrEqual(1);
});
