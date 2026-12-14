import { expect, test } from "vitest";
import { createHoverStore } from "../../src/react/hover";
import { placeTooltip } from "../../src/react/tooltip";

const window = { width: 1000, height: 800, box: { width: 120, height: 40 } };
const at = (x: number, y: number) =>
	placeTooltip({ x, y, width: window.box.width, height: window.box.height, viewportWidth: window.width, viewportHeight: window.height });

test("a tooltip sits below and right of the pointer", () => {
	expect(at(100, 100)).toEqual({ left: 116, top: 116 });
});

test("near the right or bottom edge it flips to the other side of the pointer", () => {
	expect(at(900, 100)).toEqual({ left: 900 - 16 - 120, top: 116 });
	expect(at(100, 780)).toEqual({ left: 116, top: 780 - 16 - 40 });
	expect(at(900, 780)).toEqual({ left: 764, top: 724 });
});

test("it stays inside the window when it can't fit either side", () => {
	const wide = placeTooltip({ x: 60, y: 10, width: 980, height: 40, viewportWidth: 1000, viewportHeight: 800 });
	expect(wide.left).toBe(8);
	expect(wide.top).toBe(26);
});

test("the hover store tells readers of changes only, and counts them as listeners", () => {
	let watchers = 0;
	const store = createHoverStore((delta) => (watchers += delta));
	let calls = 0;
	const stop = store.subscribe(() => calls++);
	expect(watchers).toBe(1);
	const hit = { layer: "pins", id: "JFK" };
	store.set({ hit, at: [0, 0] });
	store.set({ dragging: false });
	expect(calls).toBe(1);
	expect(store.get().hit).toBe(hit);
	stop();
	expect(watchers).toBe(0);
});
