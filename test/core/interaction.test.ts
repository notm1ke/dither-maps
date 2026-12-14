import { describe, expect, test, vi } from "vitest";
import type { Hit } from "../../src/engine";
import { attachInteraction, type InteractionOptions } from "../../src/interaction";
import { PinsLayer } from "../../src/layers/pins";
import { makeMap, stubDom } from "../helpers";

stubDom();

type Listener = (event: Record<string, unknown>) => void;

/** An element that keeps its listeners, sits at the page's origin, and takes events as plain objects. */
const stubElement = (width = 1200, height = 700) => {
	const listeners = new Map<string, Set<Listener>>();
	return {
		style: {} as Record<string, string>,
		addEventListener: (type: string, fn: Listener) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn),
		removeEventListener: (type: string, fn: Listener) => void listeners.get(type)?.delete(fn),
		getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
		setPointerCapture() {},
		fire(type: string, event: Record<string, unknown> = {}) {
			for (const fn of listeners.get(type) ?? []) fn({ type, button: 0, pointerId: 1, pointerType: "mouse", preventDefault() {}, ...event });
		},
		count: (type: string) => listeners.get(type)?.size ?? 0,
	};
};

// hover waits a frame: run it at once
vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => (fn(0), 1));
vi.stubGlobal("cancelAnimationFrame", () => {});

/** A map with one pin, an element listening for it, and what hover and click reported. */
const setup = (opts: InteractionOptions = {}) => {
	const map = makeMap();
	map.addLayer(new PinsLayer([{ id: "JFK", lon: -73.78, lat: 40.64 }]));
	map.render();
	const [x, y] = map.project(-73.78, 40.64)!;
	const element = stubElement();
	const hovers: Array<Hit | null> = [];
	const clicks: Array<Hit | null> = [];
	const detach = attachInteraction(map, { onHover: (hit) => hovers.push(hit), onClick: (hit) => clicks.push(hit), ...opts }, element as never);
	const click = (at: { clientX: number; clientY: number }) => {
		element.fire("pointerdown", at);
		element.fire("pointerup", at);
	};
	return { map, element, pin: { clientX: x, clientY: y }, hovers, clicks, click, detach };
};

describe("interaction", () => {
	test("hovering and clicking a pin, and the pointer it reports to the map", () => {
		const { map, element, pin, hovers, clicks, click } = setup();
		element.fire("pointermove", pin);
		expect(hovers.at(-1)).toEqual({ layer: "pins", id: "JFK" });
		expect(element.style.cursor).toBe("pointer");
		expect(map.pointer).toMatchObject({ x: pin.clientX, y: pin.clientY });
		click(pin);
		expect(clicks).toEqual([{ layer: "pins", id: "JFK" }]);
	});

	test("ignore keeps hover and click off a part of the map", () => {
		const { element, pin, hovers, clicks, click } = setup({ ignore: (x) => x < 400 });
		expect(pin.clientX).toBeLessThan(400);
		element.fire("pointermove", pin);
		click(pin);
		expect(hovers.filter(Boolean)).toEqual([]);
		expect(clicks).toEqual([]);
	});

	test("ignore and a drag keep the pointer from layers: it eases off, and comes back after", () => {
		const { map, element, pin } = setup({ ignore: (x) => x < 100 });
		element.fire("pointermove", pin);
		expect((map as unknown as { pointerState: { to: number } }).pointerState.to).toBe(1);
		// over ignored content
		element.fire("pointermove", { clientX: 50, clientY: pin.clientY });
		expect((map as unknown as { pointerState: { to: number } }).pointerState.to).toBe(0);
		element.fire("pointermove", pin);
		expect((map as unknown as { pointerState: { to: number } }).pointerState.to).toBe(1);
		// a drag
		element.fire("pointerdown", pin);
		element.fire("pointermove", { clientX: pin.clientX + 30, clientY: pin.clientY });
		expect((map as unknown as { pointerState: { to: number } }).pointerState.to).toBe(0);
		element.fire("pointermove", { clientX: pin.clientX + 60, clientY: pin.clientY });
		expect((map as unknown as { pointerState: { to: number } }).pointerState.to).toBe(0);
		element.fire("pointerup", { clientX: pin.clientX + 60, clientY: pin.clientY });
		expect((map as unknown as { pointerState: { to: number } }).pointerState.to).toBe(1);
		expect(map.pointer.x).toBeCloseTo(pin.clientX + 60);
	});

	test("cursor as a function decides which hits get the pointer cursor", () => {
		const { element, pin, hovers } = setup({ cursor: (hit) => hit.layer !== "pins" });
		element.fire("pointermove", pin);
		expect(hovers.at(-1)).toEqual({ layer: "pins", id: "JFK" });
		expect(element.style.cursor).toBe("");
	});

	test("touch left out of pointerTypes: no touch-action, and a finger neither pans nor clicks", () => {
		const { map, element, pin, clicks, click } = setup({ pointerTypes: ["mouse", "pen"] });
		expect(element.style.touchAction).toBeUndefined();
		const before = { ...map.camera };
		element.fire("pointerdown", { ...pin, pointerType: "touch" });
		element.fire("pointermove", { clientX: pin.clientX + 200, clientY: pin.clientY, pointerType: "touch" });
		element.fire("pointerup", { clientX: pin.clientX + 200, clientY: pin.clientY, pointerType: "touch" });
		expect(map.camera).toEqual(before);
		element.fire("pointerdown", { ...pin, pointerType: "touch" });
		element.fire("pointerup", { ...pin, pointerType: "touch" });
		expect(clicks).toEqual([]);
		click(pin);
		expect(clicks).toEqual([{ layer: "pins", id: "JFK" }]);
		expect(setup().element.style.touchAction).toBe("none");
	});

	test("a drag pans and clears the hover, unless keepHoverWhileDragging", () => {
		for (const keep of [false, true]) {
			const { map, element, pin, hovers } = setup({ keepHoverWhileDragging: keep });
			element.fire("pointermove", pin);
			element.fire("pointerdown", pin);
			element.fire("pointermove", { clientX: pin.clientX + 50, clientY: pin.clientY });
			expect(map.camera.centerLon).not.toBe(10);
			expect(hovers.at(-1)).toEqual(keep ? { layer: "pins", id: "JFK" } : null);
		}
	});

	test("onDrag reports a drag starting and ending, and not for a click", () => {
		const drags: boolean[] = [];
		const { element, pin, click } = setup({ onDrag: (dragging) => drags.push(dragging) });
		click(pin);
		expect(drags).toEqual([]);
		element.fire("pointerdown", pin);
		element.fire("pointermove", { clientX: pin.clientX + 30, clientY: pin.clientY });
		element.fire("pointermove", { clientX: pin.clientX + 60, clientY: pin.clientY });
		element.fire("pointerup", { clientX: pin.clientX + 60, clientY: pin.clientY });
		expect(drags).toEqual([true, false]);
	});

	test("when enabled stops holding, the hover clears and the map goes home", () => {
		let on = true;
		const { map, element, pin, hovers } = setup({ enabled: () => on });
		element.fire("pointermove", pin);
		map.jumpTo({ zoom: 3, centerLon: 40 });
		on = false;
		element.fire("pointermove", pin);
		expect(hovers.at(-1)).toBeNull();
		expect(map.pointer.amount).toBeLessThan(1);
		expect(map.destination).toEqual(map.home);
	});

	test("a pinch zooms pinchSpeed times as much as scrolling; smoothing eases there", () => {
		const zoomAfter = (ctrlKey: boolean, opts: InteractionOptions = {}) => {
			const { map, element } = setup(opts);
			element.fire("wheel", { clientX: 600, clientY: 350, deltaY: -100, deltaMode: 0, ctrlKey });
			return { map, zoom: Math.log(map.destination.zoom) };
		};
		const scroll = zoomAfter(false, { pinchSpeed: 4 }).zoom;
		expect(zoomAfter(true, { pinchSpeed: 4 }).zoom).toBeCloseTo(scroll * 4);
		const smooth = zoomAfter(false, { smoothing: 10 }).map;
		expect(smooth.isMoving).toBe(true);
		expect(smooth.camera.zoom).toBe(1);
	});

	test("rehover tests a still pointer again after the view moves", () => {
		const { map, element, pin, hovers } = setup({ rehover: true });
		element.fire("pointermove", pin);
		expect(hovers.at(-1)).toEqual({ layer: "pins", id: "JFK" });
		map.jumpTo({ centerLon: 80 });
		map.render();
		expect(hovers.at(-1)).toBeNull();
	});

	test("rehover over ignored content keeps nothing hovered, even as layers animate", () => {
		const map = makeMap();
		// hits everywhere; animates (so the frame rehovers) once per `tick`
		let animating = 0;
		map.addLayer({ id: "everywhere", draw() {}, update: () => animating-- > 0, hitTest: (x) => `at ${Math.round(x / 100)}` });
		const tick = () => {
			animating = 1;
			map.render();
		};
		map.render();
		const element = stubElement();
		const hovers: Array<Hit | null> = [];
		attachInteraction(map, { rehover: true, ignore: (x) => x < 100, onHover: (hit) => hovers.push(hit) }, element as never);
		element.fire("pointermove", { clientX: 200, clientY: 50 });
		expect(hovers.at(-1)).toEqual({ layer: "everywhere", id: "at 2" });
		element.fire("pointermove", { clientX: 50, clientY: 50 });
		expect(hovers.at(-1)).toBeNull();
		const count = hovers.length;
		tick();
		tick();
		expect(hovers.length).toBe(count);

		// a drag let go over ignored content: the same
		element.fire("pointermove", { clientX: 300, clientY: 50 });
		expect(hovers.at(-1)).toEqual({ layer: "everywhere", id: "at 3" });
		element.fire("pointerdown", { clientX: 300, clientY: 50 });
		element.fire("pointermove", { clientX: 150, clientY: 50 });
		element.fire("pointermove", { clientX: 50, clientY: 50 });
		element.fire("pointerup", { clientX: 50, clientY: 50 });
		tick();
		tick();
		expect(hovers.at(-1)).toBeNull();
	});

	test("detaching removes every listener and forgets the pointer", () => {
		const { map, element, pin, detach } = setup({ rehover: true });
		element.fire("pointermove", pin);
		detach();
		expect(["pointerdown", "pointermove", "pointerup", "pointercancel", "pointerleave", "wheel"].map(element.count)).toEqual([0, 0, 0, 0, 0, 0]);
		expect(map.pointer.amount).toBeLessThan(1);
	});
});
