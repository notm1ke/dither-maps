import { describe, expect, test } from "vitest";
import type { DitherMap } from "../../src/engine";
import { FlightsLayer, type RouteLook } from "../../src/features/flights";
import { frame, stubCanvas, stubDom } from "../helpers";

stubDom();

const ctx = () => stubCanvas().getContext() as CanvasRenderingContext2D;

/** A stand-in map that says where the pointer is. */
const pointerMap = (pointer: { x: number; y: number; amount: number } | null) =>
	({ invalidate() {}, pointer: pointer ?? { x: 0, y: 0, amount: 0 } }) as unknown as DitherMap;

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

	describe("highlight", () => {
		const routes = [
			{ from: "SFO", to: "JFK" },
			{ from: "JFK", to: "LHR" },
		];
		const hubs = { ...airports, LHR: [-0.45, 51.47] as [number, number] };

		/** Each route's look as drawn this frame. */
		const looks = (layer: FlightsLayer) => {
			const seen: Record<string, RouteLook> = {};
			layer.setOptions({ routeLook: (route, _i, look) => void (seen[`${route.from}-${route.to}`] = { ...look }) });
			layer.draw(ctx(), frame());
			return seen;
		};

		test("the rest dim and the highlighted glow, easing there", () => {
			const layer = new FlightsLayer(hubs, routes, { planeCount: 0, dim: 0.1, glow: 0.5 });
			layer.update(frame());
			layer.setHighlight(["SFO-JFK"]);
			layer.update(frame({ dt: 1 / 60 }));
			const early = looks(layer);
			expect(early["SFO-JFK"].add).toBeGreaterThan(0);
			expect(early["SFO-JFK"].add).toBeLessThan(0.5);
			expect(early["JFK-LHR"].fade).toBeLessThan(1);
			expect(early["JFK-LHR"].fade).toBeGreaterThan(0.1);

			for (let i = 0; i < 120; i++) layer.update(frame({ dt: 1 / 60 }));
			const settled = looks(layer);
			expect(settled["SFO-JFK"]).toEqual({ fade: 1, add: 0.5 });
			expect(settled["JFK-LHR"]).toEqual({ fade: 0.1, add: 0 });
		});

		test("a route matches either way round, and a call's own glow wins", () => {
			const layer = new FlightsLayer(hubs, routes, { planeCount: 0 });
			layer.setHighlight(["LHR-JFK"], { glow: 0.7 });
			layer.update(frame({ frozen: true }));
			expect(looks(layer)["JFK-LHR"]).toEqual({ fade: 1, add: 0.7 });
		});

		test("under reduced motion it's there at once; null lights them all again", () => {
			const layer = new FlightsLayer(hubs, routes, { planeCount: 0, highlight: ["SFO-JFK"] });
			layer.update(frame({ frozen: true }));
			expect(looks(layer)["JFK-LHR"].fade).toBe(0.12);
			layer.setOptions({ highlight: null });
			layer.update(frame({ frozen: true }));
			expect(looks(layer)["JFK-LHR"]).toEqual({ fade: 1, add: 0 });
		});

		test("routesOf lists an airport's routes", () => {
			const layer = new FlightsLayer(hubs, routes);
			expect(layer.routesOf("JFK")).toEqual(["SFO-JFK", "JFK-LHR"]);
		});
	});

	describe("planes", () => {
		/** A layer with one plane in the air, and where it is. */
		const flying = (opts: ConstructorParameters<typeof FlightsLayer>[2] = {}) => {
			const layer = new FlightsLayer(airports, [{ from: "SFO", to: "JFK" }], { planeCount: 1, ...opts });
			for (let i = 0; i < 400 && !layer.planePosition(0); i++) layer.update(frame());
			layer.planes[0].progress = 0.5;
			layer.planes[0].alpha = 1;
			return { layer, at: layer.planePosition(0)! };
		};

		test("planes aren't hit unless planeHitRadius is set", () => {
			const { layer, at } = flying();
			// the path runs under the plane, so it's the route either way: away from the arc tells them apart
			expect(layer.hitTest(at.x, at.y + 12, frame())).toBeNull();
			const hit = flying({ planeHitRadius: 16 });
			expect(hit.layer.hitTest(hit.at.x, hit.at.y + 12, frame())).toBe("route:SFO-JFK");
		});

		test("planeHits: \"plane\" reports the plane itself", () => {
			const { layer, at } = flying({ planeHitRadius: 16, planeHits: "plane" });
			expect(layer.hitTest(at.x, at.y + 12, frame())).toBe("plane:0");
		});

		test("pointerEmphasis slows the plane nearest the pointer", () => {
			const advance = (pointer: { x: number; y: number; amount: number } | null) => {
				const { layer, at } = flying({ pointerEmphasis: {} });
				layer.attach(pointerMap(pointer ? { ...pointer, x: at.x, y: at.y } : null));
				// each plane gets a random pace: pinned, so neither run lands (and starts over) while it's measured
				layer.planes[0].pace = 1;
				for (let i = 0; i < 20; i++) layer.update(frame({ dt: 1 / 60 }));
				const before = layer.planes[0].progress;
				for (let i = 0; i < 10; i++) layer.update(frame({ dt: 1 / 60 }));
				return layer.planes[0].progress - before;
			};
			const free = advance(null);
			const slowed = advance({ x: 0, y: 0, amount: 1 });
			expect(slowed).toBeLessThan(free * 0.5);
			expect(slowed).toBeGreaterThan(0);
		});

		test("a plane keeps to one side of a pointer wobbling over its path, and eases across when it's well over", () => {
			const { layer } = flying({ pointerEmphasis: {} });
			const pointer = { x: 0, y: 0, amount: 1 };
			layer.attach(pointerMap(pointer));
			const sides = (layer as unknown as { sideShown: number[] }).sideShown;
			/** Puts the pointer this far off the plane's path (along its normal) and runs a frame. */
			const at = (off: number) => {
				const p = layer.planePosition(0)!;
				pointer.x = p.x - Math.sin(p.heading) * off;
				pointer.y = p.y + Math.cos(p.heading) * off;
				layer.update(frame({ dt: 1 / 60 }));
				return sides[0];
			};
			for (let i = 0; i < 20; i++) at(3);
			const side = Math.sign(sides[0]);
			expect(side).toBe(-1);
			// a hand on the line wobbles a few pixels either way: it stays put
			for (let i = 0; i < 40; i++) expect(Math.sign(at(i % 2 ? -3 : 3))).toBe(side);
			// well over to the other side, it crosses, gradually
			const crossing = [at(-15), at(-15), at(-15)];
			expect(crossing[0]).toBeGreaterThan(-1);
			expect(crossing[0]).toBeLessThan(crossing[2]);
			for (let i = 0; i < 60; i++) at(-15);
			expect(sides[0]).toBeCloseTo(1, 2);
		});

		test("setOptions swaps the sprite, and back to the plane", () => {
			const { layer } = flying({});
			const sprites = () => (layer as unknown as { sprites: object }).sprites;
			const plane = sprites();
			layer.setOptions({ sprite: ["#", "#"] });
			const boat = sprites();
			expect(boat).not.toBe(plane);
			layer.setOptions({ sprite: ["#", "#"] });
			expect(sprites()).toBe(boat);
			layer.setOptions({ sprite: undefined });
			expect(sprites()).not.toBe(boat);
		});

		test("planeLook can move a plane and emphasize it", () => {
			const seen: number[] = [];
			const { layer } = flying({
				planeLook: (_plane, index) => {
					seen.push(index);
					return { emphasis: 1, offsetX: 4 };
				},
			});
			layer.draw(ctx(), frame());
			expect(seen).toEqual([0]);
		});
	});
});
