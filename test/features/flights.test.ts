import { describe, expect, test } from "vitest";
import { FlightsLayer } from "../../src/features/flights";
import { frame } from "../helpers";

describe("flights", () => {
	const airports = { SFO: [-122.38, 37.62] as [number, number], JFK: [-73.78, 40.64] as [number, number] };

	test("routes to unknown airports are dropped", () => {
		const layer = new FlightsLayer(airports, [{ from: "SFO", to: "JFK" }, { from: "SFO", to: "XXX" }]);
		expect(layer.routeList).toHaveLength(1);
	});

	test("under reduced motion the planes are put mid-flight once", () => {
		const layer = new FlightsLayer(airports, [{ from: "SFO", to: "JFK", count: 3 }], { planeCount: 3 });
		expect(layer.update(frame({ frozen: true, dt: 0 }))).toBe(false);
		expect(layer.planes).toHaveLength(3);
		const before = layer.planes.map((p) => p.progress);
		layer.update(frame({ frozen: true, dt: 0 }));
		expect(layer.planes.map((p) => p.progress)).toEqual(before);
	});

	test("planes take off and report it", () => {
		const departed: string[] = [];
		const layer = new FlightsLayer(airports, [{ from: "SFO", to: "JFK" }], { planeCount: 1, onDepart: (a) => departed.push(a) });
		// planes wait up to 4 seconds before their first takeoff
		for (let i = 0; i < 60 && departed.length === 0; i++) layer.update(frame());
		expect(departed).toEqual([expect.stringMatching(/SFO|JFK/)]);
		expect(layer.planePosition(0)).not.toBeNull();
	});
});
