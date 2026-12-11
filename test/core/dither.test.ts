import { describe, expect, test } from "vitest";
import { createLayout } from "../../src/geo";
import { bayerMatrix } from "../../src/dither/bayer";
import { cellGrid, ditherAmounts } from "../../src/dither/cells";
import { buildNoise, NOISE_SIZE } from "../../src/dither/noise";
import { noiseFrame } from "../../src/dither/frame";
import { boxBlur } from "../../src/dither/cpu";
import { painted, stubDom } from "../helpers";

describe("dither", () => {
	test("bayer matrices hold every level once", () => {
		for (const n of [2, 4, 8] as const) {
			const m = bayerMatrix(n);
			expect([...m].sort((a, b) => a - b)).toEqual(Array.from({ length: n * n }, (_, i) => i));
		}
		expect([...bayerMatrix(2)]).toEqual([0, 2, 3, 1]);
	});

	test("noise is deterministic and in range", () => {
		const a = buildNoise();
		const b = buildNoise();
		expect(a.length).toBe(NOISE_SIZE * NOISE_SIZE);
		expect(a).toEqual(b);
		expect(Math.min(...a)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...a)).toBeLessThanOrEqual(1);
	});

	test("noise repeats a whole number of times around the world", () => {
		const anchor = { zoom: 1, centerLon: 0, centerLat: 41 };
		for (const noiseScale of [0.5, 1, 1.7]) {
			const layout = createLayout(1440, 900, 2, anchor);
			const { step } = noiseFrame(layout, 2, anchor, { noiseScale });
			const worldCells = (layout.worldWidth * 2) / 2;
			const repeats = (step * worldCells) / NOISE_SIZE;
			expect(Math.abs(repeats - Math.round(repeats))).toBeLessThan(1e-6);
		}
	});

	test("noise anchoring is unchanged by a whole turn of the world", () => {
		const anchor = { zoom: 1, centerLon: 0, centerLat: 41 };
		const a = noiseFrame(createLayout(1000, 600, 1, { zoom: 2, centerLon: 20, centerLat: 10 }), 1, anchor, { noiseScale: 1 });
		const b = noiseFrame(createLayout(1000, 600, 1, { zoom: 2, centerLon: 380, centerLat: 10 }), 1, anchor, { noiseScale: 1 });
		const shift = (b.offset[0] - a.offset[0]) * a.step;
		expect(Math.abs(shift / NOISE_SIZE - Math.round(shift / NOISE_SIZE))).toBeLessThan(1e-6);
	});

	test("box blur keeps the total and softens an edge", () => {
		const w = 20;
		const h = 3;
		const data = new Float32Array(w * h);
		for (let y = 0; y < h; y++) for (let x = 10; x < w; x++) data[y * w + x] = 1;
		boxBlur(data, w, h, 2);
		expect(data[1 * w + 0]).toBeCloseTo(0, 6);
		expect(data[1 * w + 19]).toBeCloseTo(1, 6);
		expect(data[1 * w + 10]).toBeGreaterThan(0.3);
		expect(data[1 * w + 10]).toBeLessThan(0.7);
	});
});

describe("cells in the land's grid", () => {
	stubDom();
	const lit = (image: ImageData) => {
		let n = 0;
		for (let i = 3; i < image.data.length; i += 4) if (image.data[i] > 0) n++;
		return n;
	};
	const paint = (amount: number | ((i: number) => number), scatter = false) => {
		const amounts = new Float32Array(16 * 16).map((_, i) => (typeof amount === "number" ? amount : amount(i)));
		painted.length = 0;
		ditherAmounts(amounts, 16, 16, 2, 2, "#ff0000", null, scatter);
		return painted[0];
	};

	test("the grid is the land's: whole cells across and down", () => {
		const layout = createLayout(101, 50, 2, { zoom: 1, centerLon: 0, centerLat: 0 });
		expect(cellGrid(layout, 4)).toEqual({ cols: 51, rows: 25 });
	});

	test("an amount lights that share of cells, in the land's Bayer pattern", () => {
		expect(lit(paint(0))).toBe(0);
		expect(lit(paint(1))).toBe(256);
		const half = paint(0.5);
		expect(lit(half)).toBe(128);
		// Bayer 2 at 0.5 is a checkerboard from the canvas origin: (0,0) on, (1,0) off
		expect(half.data[3]).toBe(255);
		expect(half.data[4 + 3]).toBe(0);
	});

	test("lit cells are the color asked for", () => {
		const image = paint(1);
		expect([...image.data.slice(0, 4)]).toEqual([255, 0, 0, 255]);
	});

	test("scattered thresholds take a fair share, not the land's own dots", () => {
		const scattered = paint(0.5, true);
		expect(lit(scattered)).toBeGreaterThan(100);
		expect(lit(scattered)).toBeLessThan(156);
		// the land's checkerboard cells: a scatter covers some of them, not all and not none
		let onChecker = 0;
		for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + y) % 2 === 0 && scattered.data[(y * 16 + x) * 4 + 3]) onChecker++;
		expect(onChecker).toBeGreaterThan(30);
		expect(onChecker).toBeLessThan(98);
	});

	test("the same cells every time, so nothing flickers between frames", () => {
		const a = [...paint(0.4, true).data];
		expect([...paint(0.4, true).data]).toEqual(a);
	});
});
