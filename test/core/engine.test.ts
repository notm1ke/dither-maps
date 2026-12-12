import { describe, expect, test, vi } from "vitest";
import type { FrameState, MapLayer } from "../../src/engine";
import { HERO_STYLE, QUIET_STYLE } from "../../src/style";
import { makeMap, stubDom } from "../helpers";

stubDom();

/** A layer that writes down what the map does with it. */
const spyLayer = (id: string, log: string[] = [], hit: string | null = null, frames = 0): MapLayer & { frames: number } => ({
	id,
	frames,
	attach: () => log.push(`attach ${id}`),
	detach: () => log.push(`detach ${id}`),
	update(this: { frames: number }) {
		log.push(`update ${id}`);
		return this.frames-- > 0;
	},
	draw: () => log.push(`draw ${id}`),
	hitTest: () => hit,
});

/** Renders until nothing is moving, as the frame loop would. */
const run = (map: ReturnType<typeof makeMap>, dt = 1 / 60, limit = 1000) => {
	for (let i = 0; i < limit; i++) if (!map.render(dt)) return i;
	return limit;
};

describe("camera", () => {
	test("jumpTo keeps zoom inside the limits and wraps longitude", () => {
		const map = makeMap({ maxZoom: 10 });
		map.jumpTo({ zoom: 99, centerLon: 190, centerLat: 0 });
		expect(map.camera.zoom).toBe(10);
		expect(map.camera.centerLon).toBeCloseTo(-170);
		map.jumpTo({ zoom: 0.1 });
		expect(map.camera.zoom).toBe(1);
	});

	test("the view never goes past the land's north and south edges", () => {
		const map = makeMap();
		map.jumpTo({ zoom: 4, centerLat: 89 });
		expect(map.camera.centerLat).toBeLessThan(84);
		const [, top] = map.unproject(600, 0)!;
		expect(top).toBeLessThanOrEqual(83.6);
	});

	test("flyTo eases there over frames and tells listeners each step", () => {
		const map = makeMap();
		const seen: number[] = [];
		map.onCamera((camera) => seen.push(camera.zoom));
		map.flyTo({ zoom: 4, centerLon: 10, centerLat: 40 }, { duration: 0.5 });
		expect(map.camera.zoom).toBe(1);
		run(map);
		expect(map.camera.zoom).toBe(4);
		expect(map.camera.centerLon).toBeCloseTo(10, 6);
		expect(map.camera.centerLat).toBeCloseTo(40, 6);
		expect(seen.length).toBeGreaterThan(5);
		expect(seen.at(-1)).toBe(4);
	});

	test("under reduced motion a flight lands at once", () => {
		const map = makeMap({ reducedMotion: true });
		map.flyTo({ zoom: 3, centerLon: 20 });
		map.render(0);
		expect(map.camera.zoom).toBe(3);
		expect(map.isFrozen).toBe(true);
	});

	test("goHome flies back to the home view", () => {
		const map = makeMap({ home: { zoom: 1.5, centerLon: -40, centerLat: 30 } });
		map.jumpTo({ zoom: 5, centerLon: 100 });
		map.goHome({ duration: 0.2 });
		run(map);
		expect(map.camera.zoom).toBe(1.5);
		expect(map.camera.centerLon).toBeCloseTo(-40, 6);
		expect(map.camera.centerLat).toBeCloseTo(30, 6);
	});

	test("fitBounds centers on the places, zoomed in", () => {
		const map = makeMap();
		map.fitBounds([[-10, 40], [10, 50]], { duration: 0.2 });
		run(map);
		expect(map.camera.zoom).toBeGreaterThan(3);
		expect(map.camera.centerLon).toBeCloseTo(0, 0);
	});

	test("panBy moves the map under the cursor", () => {
		const map = makeMap();
		map.jumpTo({ zoom: 3, centerLon: 0, centerLat: 20 });
		map.render(0);
		const before = map.project(0, 20)!;
		map.panBy(50, 0);
		map.render(0);
		expect(map.project(0, 20)![0]).toBeCloseTo(before[0] + 50, 5);
	});

	test("zoomAt keeps the place under the point where it is", () => {
		const map = makeMap();
		map.jumpTo({ zoom: 2, centerLon: 0, centerLat: 20 });
		map.render(0);
		const place = map.unproject(300, 200)!;
		map.zoomAt(300, 200, 2);
		map.render(0);
		expect(map.camera.zoom).toBeCloseTo(4);
		const [x, y] = map.project(place[0], place[1])!;
		expect(x).toBeCloseTo(300, 3);
		expect(y).toBeCloseTo(200, 3);
	});

	test("an unsubscribed listener hears nothing more", () => {
		const map = makeMap();
		const listener = vi.fn();
		const stop = map.onCamera(listener);
		map.jumpTo({ zoom: 2 });
		stop();
		map.jumpTo({ zoom: 3 });
		expect(listener).toHaveBeenCalledTimes(1);
	});
});

describe("before it has a size", () => {
	test("project and unproject have nothing to say, and nothing renders", () => {
		const map = makeMap({}, 0, 0);
		expect(map.project(0, 0)).toBeNull();
		expect(map.unproject(0, 0)).toBeNull();
		expect(map.render(0.1)).toBe(false);
	});
});

describe("layers", () => {
	test("are attached on the way in and detached on the way out", () => {
		const log: string[] = [];
		const a = spyLayer("a", log);
		const b = spyLayer("b", log);
		const map = makeMap({ layers: [a] });
		map.addLayer(b);
		map.removeLayer(a);
		map.setLayers([b, a]);
		expect(log.filter((l) => !l.startsWith("update") && !l.startsWith("draw"))).toEqual(["attach a", "attach b", "detach a", "attach a"]);
		expect(map.layers.map((l) => l.id)).toEqual(["b", "a"]);
	});

	test("update every layer, then draw them in order", () => {
		const log: string[] = [];
		const map = makeMap({ layers: [spyLayer("a", log), spyLayer("b", log)] });
		log.length = 0;
		map.render(0);
		expect(log).toEqual(["update a", "update b", "draw a", "draw b"]);
	});

	test("addLayer at an index draws it there", () => {
		const map = makeMap({ layers: [spyLayer("a"), spyLayer("c")] });
		map.addLayer(spyLayer("b"), 1);
		expect(map.layers.map((l) => l.id)).toEqual(["a", "b", "c"]);
	});

	test("a layer that's animating keeps frames coming; once it stops, they stop", () => {
		const map = makeMap();
		map.addLayer(spyLayer("a", [], null, 3));
		expect(run(map)).toBe(3);
	});

	test("each layer is handed the frame: the view, the dither cell, the time", () => {
		let state: FrameState | null = null;
		const map = makeMap({ layers: [{ id: "a", draw: (_ctx, s) => (state = s) }] });
		map.render(0.25);
		expect(state!.layout.width).toBe(1200);
		expect(state!.cell).toBe(2);
		expect(state!.time).toBeCloseTo(0.25);
		expect(state!.map).toBe(map);
	});

	test("hitTest asks from the top down and names the layer", () => {
		const map = makeMap({ layers: [spyLayer("under", [], "u1"), spyLayer("over", [], "o1"), spyLayer("empty", [], null)] });
		expect(map.hitTest(10, 10)).toEqual({ layer: "over", id: "o1" });
		map.removeLayer(map.layers[1]);
		expect(map.hitTest(10, 10)).toEqual({ layer: "under", id: "u1" });
	});
});

describe("look and lifecycle", () => {
	test("a preset name gives its whole style; overrides start from the quiet preset, then from the current style", () => {
		expect(makeMap({ style: "hero" }).style).toEqual(HERO_STYLE);
		expect(makeMap({ style: { pixelSize: 4 } }).style).toEqual({ ...QUIET_STYLE, pixelSize: 4 });
		const map = makeMap({ style: "hero" });
		map.setStyle({ pixelSize: 4 });
		expect(map.style).toEqual({ ...HERO_STYLE, pixelSize: 4 });
	});

	test("the background reads back as set", () => {
		const map = makeMap();
		expect(map.background).toBeNull();
		map.setBackground("#101010");
		expect(map.background).toBe("#101010");
	});

	test("drifting noise keeps the map rendering; still noise lets it rest", () => {
		expect(makeMap({ style: "hero" }).render(1 / 60)).toBe(true);
		expect(makeMap({ style: "quiet" }).render(1 / 60)).toBe(false);
	});

	test("the canvas is drawn pixelated, in whole device pixels", () => {
		const map = makeMap({}, 301, 151);
		map.resize(301, 151, 1.5);
		expect(map.canvas.style.imageRendering).toBe("pixelated");
		expect(map.canvas.width).toBe(Math.round(301 * 1.5));
	});

	test("destroy detaches the layers and stops rendering", () => {
		const log: string[] = [];
		const map = makeMap({ layers: [spyLayer("a", log)] });
		map.destroy();
		expect(log).toContain("detach a");
		expect(map.render(0.1)).toBe(false);
	});
});

describe("frame and hit reports", () => {
	test("each frame says why it was drawn and what keeps the map going", () => {
		const map = makeMap();
		const frames: import("../../src/engine").FrameReport[] = [];
		map.onFrame((f) => frames.push(f));
		const layer = spyLayer("planes", [], null, 2);
		map.addLayer(layer);
		map.render(1 / 60);
		expect(frames[0].causes).toEqual(["layers"]);
		expect(frames[0].awake).toEqual(["planes"]);
		expect(frames[0].layers.map((l) => l.id)).toEqual(["planes"]);
		// the animation that asked for the next frame is that frame's cause
		map.render(1 / 60);
		expect(frames[1].causes).toEqual(["planes"]);
		run(map);
		expect(frames.at(-1)!.awake).toEqual([]);
	});

	test("a resize is a cause, and so is drifting noise; a direct render with no reason says so", () => {
		const map = makeMap({ style: "hero" });
		const frames: import("../../src/engine").FrameReport[] = [];
		map.onFrame((f) => frames.push(f));
		map.resize(800, 600, 1);
		expect(frames[0].causes).toEqual(["resize"]);
		expect(frames[0].rebuilt && frames[0].reshaded).toBe(true);
		expect(frames[0].awake).toEqual(["noise"]);
		map.render(1 / 60);
		expect(frames[1].causes).toEqual(["noise"]);
		expect(frames[1].rebuilt).toBe(false);

		const still = makeMap();
		const more: import("../../src/engine").FrameReport[] = [];
		still.onFrame((f) => more.push(f));
		still.render();
		expect(more[0].causes).toEqual(["render"]);
	});

	test("a layer names itself when its data changes; an unnamed invalidate is 'invalidate'", () => {
		const map = makeMap();
		const frames: import("../../src/engine").FrameReport[] = [];
		map.onFrame((f) => frames.push(f));
		map.invalidate("arcs");
		map.invalidate();
		map.setStyle({ landDensity: 0.5 });
		map.render();
		expect(frames[0].causes).toEqual(["arcs", "invalidate", "style"]);
	});

	test("nothing is timed or kept once no one listens", () => {
		const map = makeMap();
		const frames: unknown[] = [];
		const stop = map.onFrame((f) => frames.push(f));
		stop();
		map.invalidate("arcs");
		map.render();
		expect(frames).toEqual([]);
		const again = map.onFrame((f) => frames.push(f));
		map.render();
		expect((frames[0] as { causes: string[] }).causes).toEqual(["render"]);
		again();
	});

	test("hit tests are reported with what they found", () => {
		const map = makeMap();
		map.addLayer(spyLayer("pins", [], "JFK"));
		const hits: import("../../src/engine").HitReport[] = [];
		map.onHitTest((r) => hits.push(r));
		expect(map.hitTest(10, 20)).toEqual({ layer: "pins", id: "JFK" });
		expect(hits).toHaveLength(1);
		expect(hits[0]).toMatchObject({ x: 10, y: 20, hit: { layer: "pins", id: "JFK" } });
		expect(hits[0].ms).toBeGreaterThanOrEqual(0);
	});
});
