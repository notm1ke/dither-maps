import { describe, expect, test } from "vitest";
import type { DitherMap, FrameState } from "../src/engine";
import { BeaconsLayer } from "../src/features/beacons";
import { countryAt, countryFocus } from "../src/features/countries";
import { FlightsLayer } from "../src/features/flights";
import { createLayout } from "../src/geo";
import { QUIET_STYLE } from "../src/style";
// the helpers the add-ons skill points to, from the public entry
import { distanceToSegment, greatCircle, mercatorY, wrap180 } from "dither-maps";

const frame = (over: Partial<FrameState> = {}): FrameState => ({
	map: {} as DitherMap,
	layout: createLayout(1200, 700, 1, { zoom: 1, centerLon: 0, centerLat: 30 }),
	time: 0,
	dt: 0.1,
	style: QUIET_STYLE,
	cell: 2,
	moving: false,
	frozen: false,
	...over,
});

test("the helpers the add-ons skill names are public", () => {
	expect(wrap180(190)).toBe(-170);
	expect(mercatorY(0)).toBeCloseTo(0);
	expect(greatCircle([0, 0], [10, 0]).length).toBeGreaterThan(2);
	expect(distanceToSegment(0, 1, 0, 0, 10, 0)).toBe(1);
});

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

describe("countries", () => {
	test("countryAt names the land and not the sea", () => {
		expect(countryAt(2.35, 48.85)?.name).toBe("France");
		expect(countryAt(-100, 40)?.name).toBe("United States of America");
		expect(countryAt(-40, 30)).toBeNull();
	});

	test("countryFocus leaves out far-flung pieces", () => {
		const points = countryFocus("United States of America")!;
		// the lower 48, not Alaska
		expect(Math.min(...points.map((p) => p[0]))).toBeGreaterThan(-130);
	});
});
