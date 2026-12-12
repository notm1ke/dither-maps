import { describe, expect, test, vi } from "vitest";
import type { FrameReport } from "../../src/engine";
import { DevtoolsLayer, DevtoolsStats } from "../../src/features/devtools";
import { panelModel, readableAccent } from "../../src/features/devtools/panel";
import { makeMap, stubDom } from "../helpers";

stubDom();

const frame = (at: number, over: Partial<FrameReport> = {}): FrameReport => ({
	at,
	ms: 2,
	landMs: 1,
	rebuilt: false,
	reshaded: false,
	causes: ["noise"],
	awake: ["noise"],
	layers: [
		{ id: "arcs", updateMs: 0.1, drawMs: 0.5 },
		{ id: "devtools", updateMs: 0, drawMs: 0 },
	],
	...over,
});

describe("devtools: the numbers", () => {
	test("fps is the frames of the last second; causes are counted, most first", () => {
		const stats = new DevtoolsStats(new Set(["devtools"]));
		for (let i = 0; i < 30; i++) stats.addFrame(frame(i * 33, { causes: i === 0 ? ["resize"] : ["noise"] }));
		stats.addFrame(frame(1000, { ms: 9 }));
		const s = stats.snapshot(1500);
		// frames older than a second before 1500 (at 500 or earlier) have dropped out
		expect(s.fps).toBe(15);
		expect(s.frames).toBe(31);
		expect(s.maxFrameMs).toBe(9);
		expect(s.causes[0]).toEqual({ cause: "noise", count: 15 });
		expect(s.layers.map((l) => l.id)).toEqual(["arcs"]);
		expect(s.layers[0].updateMs).toBeCloseTo(0.1);
		expect(s.layers[0].drawMs).toBeCloseTo(0.5);
	});

	test("it keeps only the last second of frames, even when nothing reads them", () => {
		const stats = new DevtoolsStats();
		for (let i = 0; i < 5000; i++) stats.addFrame(frame(i * 16));
		expect((stats as unknown as { frames: unknown[] }).frames.length).toBeLessThanOrEqual(63);
		expect(stats.snapshot(5000 * 16).frames).toBe(5000);
	});

	test("idle, it keeps the latest frame: when and why, and its costs", () => {
		const stats = new DevtoolsStats();
		stats.addFrame(frame(100, { causes: ["visible"], awake: [], ms: 4 }));
		const s = stats.snapshot(5000);
		expect(s.fps).toBe(0);
		expect(s.awake).toEqual([]);
		expect(s.frameMs).toBe(4);
		expect(s.last).toEqual({ at: 100, causes: ["visible"] });
	});

	test("hits per second, their time, and the last one", () => {
		const stats = new DevtoolsStats();
		stats.addHit({ x: 0, y: 0, hit: null, ms: 0.2 }, 100);
		stats.addHit({ x: 0, y: 0, hit: { layer: "pins", id: "JFK" }, ms: 0.4 }, 900);
		const s = stats.snapshot(1500);
		expect(s.hits).toMatchObject({ perSecond: 1, total: 2, last: { layer: "pins", id: "JFK" } });
		expect(s.hits.ms).toBeCloseTo(0.4);
	});

	test("the panel names what keeps the map drawing, or that it's idle", () => {
		const map = makeMap();
		const stats = new DevtoolsStats(new Set(["devtools"]));
		stats.addFrame(frame(0, { awake: ["flights"], causes: ["flights"] }));
		const model = panelModel({ map, stats: stats.snapshot(10), now: 10, pointer: { x: 12, y: 30, at: [-73.78, 40.64] } });
		const row = (section: string, label: string) => model.sections.find((s) => s.title === section)!.rows.find((r) => r.label === label)!.value;
		expect(model.status).toBe("drawing");
		expect(row("frames", "state")).toBe("flights");
		expect(row("view", "cursor")).toBe("12, 30 · -73.8°, 40.6°");
		expect(row("map", "dpr")).toBe("1.00");
		expect(model.layers).toEqual([{ id: "arcs", update: "0.1", draw: "0.5", awake: false }]);

		const idle = new DevtoolsStats();
		idle.addFrame(frame(0, { awake: [] }));
		expect(panelModel({ map, stats: idle.snapshot(3000), now: 3000, pointer: null }).status).toBe("idle");
	});

	test("the accent follows the land's color, lifted until it reads on the dark panel", () => {
		expect(readableAccent("#b19eef")).toBe("rgb(177, 158, 239)");
		const [r, g, b] = readableAccent("#2a2350").match(/\d+/g)!.map(Number);
		expect((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255).toBeGreaterThanOrEqual(0.5);
	});
});

describe("devtools: the layer", () => {
	test("listens to the map while attached, never asks it for a frame, and lets go after", () => {
		const map = makeMap();
		const canvas = map.canvas as unknown as Record<string, unknown>;
		canvas.addEventListener = vi.fn();
		canvas.removeEventListener = vi.fn();
		const invalidate = vi.spyOn(map, "invalidate");
		const layer = new DevtoolsLayer();
		map.addLayer(layer);
		invalidate.mockClear();
		map.render(1 / 60);
		map.render(1 / 60);
		expect(layer.snapshot().frames).toBe(2);
		expect(layer.snapshot().layers).toEqual([]);
		expect(invalidate).not.toHaveBeenCalled();

		map.removeLayer(layer);
		map.render(1 / 60);
		expect(layer.snapshot().frames).toBe(2);
		expect(canvas.removeEventListener).toHaveBeenCalledTimes(2);
	});
});

describe("devtools: for agents", () => {
	const onMap = () => {
		const map = makeMap();
		const canvas = map.canvas as unknown as Record<string, unknown>;
		canvas.addEventListener = vi.fn();
		canvas.removeEventListener = vi.fn();
		return map;
	};

	test("lists the map on window while mounted, and takes the global away with the last one", () => {
		vi.stubGlobal("window", {});
		const host = window as unknown as { __DITHER_MAPS__?: import("../../src/features/devtools").DevtoolsGlobal };
		const map = onMap();
		const a = new DevtoolsLayer({ id: "a" });
		const b = new DevtoolsLayer({ id: "b", expose: true });
		map.addLayer(a);
		map.addLayer(b);
		expect(host.__DITHER_MAPS__!.maps.map((m) => m.id)).toEqual(["a", "b"]);
		map.render(1 / 60);
		expect(host.__DITHER_MAPS__!.maps[0].frames().length).toBe(1);
		expect(host.__DITHER_MAPS__!.maps[0].snapshot().frames).toBe(1);
		map.removeLayer(a);
		expect(host.__DITHER_MAPS__!.maps.map((m) => m.id)).toEqual(["b"]);
		map.removeLayer(b);
		expect(host.__DITHER_MAPS__).toBeUndefined();
		vi.unstubAllGlobals();
		stubDom();
	});

	test("expose: false keeps it off window", () => {
		vi.stubGlobal("window", {});
		const map = onMap();
		map.addLayer(new DevtoolsLayer({ expose: false }));
		expect((window as unknown as Record<string, unknown>).__DITHER_MAPS__).toBeUndefined();
		vi.unstubAllGlobals();
		stubDom();
	});

	test("record gives every frame drawn in that time, summed up", async () => {
		vi.useFakeTimers();
		const map = onMap();
		const layer = new DevtoolsLayer({ expose: false });
		map.addLayer(layer);
		const recording = layer.record(1000);
		map.setStyle({ landDensity: 0.4 });
		map.render(1 / 60);
		map.render(1 / 60);
		vi.advanceTimersByTime(1000);
		map.render(1 / 60); // after it ended: not counted
		const { frames, summary } = await recording;
		vi.useRealTimers();
		expect(frames).toHaveLength(2);
		expect(summary).toMatchObject({ count: 2, fps: 2, causes: { style: 1, render: 1 }, awakeAtEnd: [] });
		// devtools leaves itself out
		expect(summary.layers).toEqual({});
	});
});
