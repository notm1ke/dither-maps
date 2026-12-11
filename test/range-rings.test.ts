import { expect, test } from "vitest";
import type { DitherMap, FrameState } from "../src/engine";
import { createLayout } from "../src/geo";
import { QUIET_STYLE } from "../src/style";
import { RangeRingsLayer } from "./fixtures/range-rings-layer";

// the add-ons skill's worked example, and the way it says to test a layer: a fake FrameState, no DOM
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

test("a new ring grows in, then stops asking for frames", () => {
	const layer = new RangeRingsLayer([{ id: "bos", center: [-71.06, 42.36], km: 500 }]);
	expect(layer.update(frame())).toBe(true);
	for (let i = 0; i < 10; i++) layer.update(frame());
	expect(layer.update(frame())).toBe(false);
});

test("reduced motion shows it at once", () => {
	const layer = new RangeRingsLayer([{ id: "bos", center: [-71.06, 42.36], km: 500 }]);
	expect(layer.update(frame({ frozen: true }))).toBe(false);
});

test("a point inside the ring hits it, one outside doesn't", () => {
	const layer = new RangeRingsLayer([{ id: "bos", center: [-71.06, 42.36], km: 500 }]);
	const state = frame();
	const [x, y] = state.layout.project(-71.06, 42.36);
	expect(layer.hitTest(x, y, state)).toBe("bos");
	const [fx, fy] = state.layout.project(-100, 30);
	expect(layer.hitTest(fx, fy, state)).toBeNull();
});
