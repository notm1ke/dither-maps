import { expect, test } from "vitest";
// the helpers the add-ons skill points to, from the public entries
import { cellGrid, distanceToSegment, ditherAmounts, ditherLines, greatCircle, mercatorY, wrap180 } from "dither-maps";
import * as features from "dither-maps/features";
import * as react from "dither-maps/react";

test("the helpers the add-ons skill names are public", () => {
	expect(wrap180(190)).toBe(-170);
	expect(mercatorY(0)).toBeCloseTo(0);
	expect(greatCircle([0, 0], [10, 0]).length).toBeGreaterThan(2);
	expect(distanceToSegment(0, 1, 0, 0, 10, 0)).toBe(1);
	expect([cellGrid, ditherAmounts, ditherLines].every((f) => typeof f === "function")).toBe(true);
});

test("every feature's layer comes from dither-maps/features", () => {
	for (const name of ["BeaconsLayer", "CountriesLayer", "DaylightLayer", "DevtoolsLayer", "FlightsLayer", "GraticuleLayer", "ScrimLayer", "WeightedLayer"]) {
		expect(typeof (features as Record<string, unknown>)[name], name).toBe("function");
	}
});

test("the tooltip and hover hooks come from dither-maps/react", () => {
	for (const name of ["Tooltip", "useTooltip", "useHover", "placeTooltip", "useMap"]) {
		expect(typeof (react as Record<string, unknown>)[name], name).toBe("function");
	}
});
