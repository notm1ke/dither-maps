import { describe, expect, test } from "vitest";
import { CountriesLayer, countryAt, countryFocus } from "../../src/features/countries";
import { countryBorders } from "../../src/features/countries/data";
import { frame, settle } from "../helpers";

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

	test("highlights fade in and out, then let the map rest", () => {
		const layer = new CountriesLayer({ fade: 0.25 });
		layer.set(["France"]);
		expect(layer.update(frame())).toBe(true);
		expect(settle(layer)).toBeLessThan(5);
		layer.set(null);
		expect(layer.update(frame())).toBe(true);
		expect(settle(layer)).toBeLessThan(5);
	});

	test("highlights appear at once under reduced motion", () => {
		const layer = new CountriesLayer();
		layer.set({ Japan: 0.5 });
		expect(layer.update(frame({ frozen: true, dt: 0 }))).toBe(false);
	});

	test("hitTest names the country under a point, unless it isn't pickable", () => {
		const state = frame();
		const [x, y] = state.layout.project(2.35, 46.5);
		expect(new CountriesLayer().hitTest(x, y, state)).toBe("France");
		expect(new CountriesLayer({ pickable: false }).hitTest(x, y, state)).toBeNull();
	});

	test("borders are each shared line once; with coastlines, many more lines", () => {
		const shared = countryBorders(false, false);
		const all = countryBorders(false, true);
		expect(shared.coordinates.length).toBeGreaterThan(100);
		expect(all.coordinates.length).toBeGreaterThan(shared.coordinates.length);
		// cached: the same object each time
		expect(countryBorders(false, false)).toBe(shared);
	});
});
