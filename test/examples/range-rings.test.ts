import { expect, test } from "vitest";
import { RangeRingsLayer } from "../fixtures/range-rings-layer";
import { frame } from "../helpers";

// the add-ons skill's worked example, and the way it says to test a layer: a fake FrameState, no DOM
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
