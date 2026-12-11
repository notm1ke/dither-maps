import { describe, expect, test } from "vitest";
import { WeightedLayer, peakWeight } from "../../src/features/weighted";
import { frame, painted, stubDom } from "../helpers";

stubDom();

describe("weighted", () => {
	test("the peakWeight place sums the points near it", () => {
		expect(peakWeight([{ lon: 0, lat: 0 }], 600)).toBe(1);
		expect(peakWeight([{ lon: 0, lat: 0, weight: 3 }, { lon: 100, lat: 0 }], 600)).toBe(3);
		// two points a hair apart count almost twice; across the antimeridian too
		expect(peakWeight([{ lon: 179.99, lat: 10 }, { lon: -179.99, lat: 10 }], 600)).toBeGreaterThan(1.99);
	});

	test("hit the nearest point within its reach; points without an id aren't hit", () => {
		const layer = new WeightedLayer([{ id: "nyc", lon: -74, lat: 40.7 }, { lon: -0.1, lat: 51.5 }], { radius: 600 });
		const state = frame();
		const [x, y] = state.layout.project(-74, 40.7);
		expect(layer.hitTest(x + 3, y, state)).toBe("nyc");
		const [lx, ly] = state.layout.project(-0.1, 51.5);
		expect(layer.hitTest(lx, ly, state)).toBeNull();
		expect(layer.hitTest(x + 300, y, state)).toBeNull();
	});

	test("warmth is strongest at a point and gone past its radius", () => {
		const layer = new WeightedLayer([{ lon: 20, lat: 0 }], { radius: 1500, landOnly: false });
		const state = frame();
		painted.length = 0;
		layer.draw((document.createElement("canvas") as unknown as HTMLCanvasElement).getContext("2d")!, state);
		const image = painted.at(-1)!;
		const litAround = (lon: number) => {
			const [cx, cy] = state.layout.project(lon, 0);
			let n = 0;
			for (let dy = -2; dy < 2; dy++)
				for (let dx = -2; dx < 2; dx++) {
					const i = ((Math.floor(cy / state.cell) + dy) * image.width + Math.floor(cx / state.cell) + dx) * 4 + 3;
					if (image.data[i]) n++;
				}
			return n;
		};
		expect(litAround(20)).toBe(16);
		expect(litAround(60)).toBe(0);
	});

	test("zero weights count for nothing", () => {
		const layer = new WeightedLayer([{ id: "a", lon: 0, lat: 0, weight: 0 }]);
		const state = frame();
		const [x, y] = state.layout.project(0, 0);
		expect(layer.hitTest(x, y, state)).toBeNull();
	});
});
