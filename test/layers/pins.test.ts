import { describe, expect, test } from "vitest";
import { PinsLayer } from "../../src/layers/pins";
import { frame } from "../helpers";

describe("pins", () => {
	const pins = [
		{ id: "sfo", lon: -122.38, lat: 37.62 },
		{ id: "big", lon: 0, lat: 0, size: 20 },
	];

	test("hit within the square plus the tolerance, and not past it", () => {
		const layer = new PinsLayer(pins);
		const state = frame();
		const [x, y] = state.layout.project(-122.38, 37.62);
		expect(layer.hitTest(x + 7, y, state)).toBe("sfo");
		expect(layer.hitTest(x + 12, y, state)).toBeNull();
		const [bx, by] = state.layout.project(0, 0);
		expect(layer.hitTest(bx + 14, by - 14, state)).toBe("big");
	});

	test("a pin near the antimeridian is hit on its copy across the map", () => {
		const layer = new PinsLayer([{ id: "fiji", lon: 178, lat: -18 }]);
		const state = frame({}, { zoom: 1, centerLon: -150, centerLat: 0 });
		const [x, y] = state.layout.project(178, -18);
		const copy = x < 0 ? x + state.layout.worldWidth : x - state.layout.worldWidth;
		expect(layer.hitTest(copy, y, state)).toBe("fiji");
	});

	test("a pulse animates, then lets the map rest", () => {
		const layer = new PinsLayer(pins, { pulseSeconds: 1 });
		layer.update(frame({ time: 0 }));
		layer.pulse("sfo");
		expect(layer.update(frame({ time: 0.5 }))).toBe(true);
		expect(layer.update(frame({ time: 1.5 }))).toBe(false);
	});

	test("nothing pulses under reduced motion", () => {
		const layer = new PinsLayer(pins);
		layer.pulse("sfo");
		expect(layer.update(frame({ frozen: true }))).toBe(false);
	});

	test("set replaces the pins", () => {
		const layer = new PinsLayer(pins);
		layer.set([{ id: "x", lon: 1, lat: 1 }]);
		expect(layer.items.map((p) => p.id)).toEqual(["x"]);
	});
});
