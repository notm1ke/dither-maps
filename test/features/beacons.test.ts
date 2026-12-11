import { describe, expect, test } from "vitest";
import { BeaconsLayer } from "../../src/features/beacons";
import { frame } from "../helpers";

describe("beacons", () => {
	test("fade in, keep pulsing, fade out and go", () => {
		const layer = new BeaconsLayer();
		layer.set([{ id: "a", lon: 0, lat: 0 }]);
		expect(layer.update(frame())).toBe(true);
		for (let i = 0; i < 10; i++) layer.update(frame());
		// fully in, but the ring keeps it animating
		expect(layer.update(frame())).toBe(true);
		expect(layer.hitTest(600, frame().layout.project(0, 0)[1], frame())).toBe("a");

		layer.set([]);
		for (let i = 0; i < 10; i++) layer.update(frame());
		expect(layer.update(frame())).toBe(false);
		expect(layer.hitTest(600, 350, frame())).toBeNull();
	});

	test("hold still under reduced motion", () => {
		const layer = new BeaconsLayer([{ id: "a", lon: 0, lat: 0 }]);
		expect(layer.update(frame({ frozen: true }))).toBe(false);
	});
});
