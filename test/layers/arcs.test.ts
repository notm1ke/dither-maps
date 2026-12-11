import { describe, expect, test } from "vitest";
import { ArcsLayer } from "../../src/layers/arcs";
import { frame, settle } from "../helpers";

const SFO: [number, number] = [-122.38, 37.62];
const JFK: [number, number] = [-73.78, 40.64];
const NRT: [number, number] = [140.39, 35.77];

describe("arcs", () => {
	test("draw in, then stop asking for frames", () => {
		const layer = new ArcsLayer([{ id: "a", from: SFO, to: JFK }], { drawIn: 0.5 });
		expect(layer.update(frame())).toBe(true);
		expect(settle(layer)).toBeLessThan(10);
	});

	test("wait for the camera to land before drawing in", () => {
		const layer = new ArcsLayer([{ id: "a", from: SFO, to: JFK }], { drawIn: 0.5, waitForCamera: true });
		const [x, y] = frame().layout.project(...layer.points(["a"])[32]);
		for (let i = 0; i < 20; i++) layer.update(frame({ moving: true }));
		// still waiting, so not drawn and not hittable
		expect(layer.hitTest(x, y, frame())).toBeNull();
		settle(layer);
		expect(layer.hitTest(x, y, frame())).toBe("a");
	});

	test("show at once under reduced motion", () => {
		const layer = new ArcsLayer([{ id: "a", from: SFO, to: JFK }]);
		expect(layer.update(frame({ frozen: true }))).toBe(false);
	});

	test("hit the arc whose line passes the point", () => {
		const layer = new ArcsLayer([{ id: "us", from: SFO, to: JFK }, { id: "pacific", from: NRT, to: SFO }], { drawIn: 0 });
		const state = frame();
		const mid = layer.points(["us"])[32];
		const [x, y] = state.layout.project(mid[0], mid[1]);
		expect(layer.hitTest(x, y, state)).toBe("us");
		expect(layer.hitTest(x, y + 40, state)).toBeNull();
	});

	test("an arc over the antimeridian hits on either side of the map", () => {
		const layer = new ArcsLayer([{ id: "pacific", from: NRT, to: SFO }], { drawIn: 0 });
		const state = frame();
		const points = layer.points();
		// the arc's points run past 180°; one past it projects off the right edge and is hit a world's width to the left
		const far = points.find(([lon]) => lon > 190)!;
		const [x, y] = state.layout.project(far[0], far[1]);
		expect(x).toBeGreaterThan(state.layout.width);
		expect(layer.hitTest(x - state.layout.worldWidth, y, state)).toBe("pacific");
	});

	test("changing data keeps an unchanged arc as drawn and draws a new one in", () => {
		const layer = new ArcsLayer([{ id: "a", from: SFO, to: JFK }], { drawIn: 0.5 });
		settle(layer);
		layer.set([{ id: "a", from: SFO, to: JFK }, { id: "b", from: JFK, to: NRT }]);
		expect(layer.update(frame({ dt: 0 }))).toBe(true);
		expect(layer.items.map((a) => a.id)).toEqual(["a", "b"]);
	});

	test("points gives what fitBounds needs, for some arcs or all", () => {
		const layer = new ArcsLayer([{ id: "a", from: SFO, to: JFK }, { id: "b", from: JFK, to: NRT }]);
		expect(layer.points(["a"]).length).toBeGreaterThan(10);
		expect(layer.points().length).toBeGreaterThan(layer.points(["a"]).length);
		const [lon, lat] = layer.points(["a"])[0];
		expect(lon).toBeCloseTo(SFO[0], 6);
		expect(lat).toBeCloseTo(SFO[1], 6);
	});
});
