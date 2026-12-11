import { describe, expect, test } from "vitest";
import { subsolarPoint, sunAltitude } from "../src/features/daylight";
import { graticuleLines, graticuleStep } from "../src/features/graticule";
import { peakWeight } from "../src/features/weighted";
import { wrap180 } from "../src/geo";

describe("daylight: the sun", () => {
	test("overhead at the tropics on the solstices and the equator on the equinoxes", () => {
		expect(subsolarPoint(Date.UTC(2024, 5, 20, 20, 51))[1]).toBeCloseTo(23.44, 1);
		expect(subsolarPoint(Date.UTC(2024, 11, 21, 9, 21))[1]).toBeCloseTo(-23.44, 1);
		expect(Math.abs(subsolarPoint(Date.UTC(2024, 2, 20, 3, 6))[1])).toBeLessThan(0.05);
	});

	test("near Greenwich at noon UTC, and 15° further west each hour", () => {
		const noon = subsolarPoint(Date.UTC(2024, 2, 20, 12));
		expect(Math.abs(noon[0])).toBeLessThan(5); // the equation of time moves it a few degrees through the year
		const later = subsolarPoint(Date.UTC(2024, 2, 20, 13));
		expect(wrap180(noon[0] - later[0])).toBeCloseTo(15, 1);
	});

	test("up at the subsolar point, down on the far side of the earth", () => {
		const sun = subsolarPoint(Date.UTC(2024, 8, 1, 6));
		expect(sunAltitude(sun, sun[0], sun[1])).toBeCloseTo(90, 5);
		expect(sunAltitude(sun, sun[0] + 180, -sun[1])).toBeCloseTo(-90, 5);
		expect(sunAltitude(sun, sun[0] + 90, 0)).toBeLessThan(1);
	});
});

describe("graticule", () => {
	test("wider steps zoomed out, finer zoomed in, always the spacing apart", () => {
		const steps = [100, 400, 2000, 10000].map((scale) => graticuleStep(scale, 56));
		expect(steps).toEqual([...steps].sort((a, b) => b - a));
		// 30° is the widest step, so on a tiny map the lines may sit closer
		expect(graticuleStep(100, 56)).toBe(30);
		for (const scale of [400, 2000]) expect(graticuleStep(scale, 56) * (Math.PI / 180) * scale).toBeGreaterThanOrEqual(56);
	});

	test("lines every step, inside the land's latitudes", () => {
		const lines = graticuleLines(30);
		const lats = lines.coordinates.flat().map(([, lat]) => lat);
		expect(Math.min(...lats)).toBeGreaterThanOrEqual(-80);
		expect(Math.max(...lats)).toBeLessThanOrEqual(84.001);
		expect(lines.coordinates.length).toBeGreaterThan(12);
	});
});

describe("weighted", () => {
	test("the peakWeight place sums the points near it", () => {
		expect(peakWeight([{ lon: 0, lat: 0 }], 600)).toBe(1);
		expect(peakWeight([{ lon: 0, lat: 0, weight: 3 }, { lon: 100, lat: 0 }], 600)).toBe(3);
		// two points a hair apart count almost twice; across the antimeridian too
		expect(peakWeight([{ lon: 179.99, lat: 10 }, { lon: -179.99, lat: 10 }], 600)).toBeGreaterThan(1.99);
	});
});
