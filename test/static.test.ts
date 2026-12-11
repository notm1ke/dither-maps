import { expect, test } from "bun:test";
import { renderStaticSvg, staticLandPath, staticLayout, staticPlane } from "../src/static";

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
