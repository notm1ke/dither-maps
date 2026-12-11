import { describe, expect, test } from "vitest";
import { graticuleLines, graticuleStep } from "../../src/features/graticule";

describe("graticule", () => {
	test("wider steps zoomed out, finer zoomed in, always the spacing apart", () => {
		const steps = [100, 400, 2000, 10000].map((scale) => graticuleStep(scale, 56));
		expect(steps).toEqual([...steps].sort((a, b) => b - a));
		// 30° is the widest step, so on a tiny map the lines may sit closer
		expect(graticuleStep(100, 56)).toBe(30);
		for (const scale of [400, 2000]) expect(graticuleStep(scale, 56) * (Math.PI / 180) * scale).toBeGreaterThanOrEqual(56);
	});

	test("lines every step, inside the land's latitudes", () => {
		const lines = graticuleLines(30);
		const lats = lines.coordinates.flat().map(([, lat]) => lat);
		expect(Math.min(...lats)).toBeGreaterThanOrEqual(-80);
		expect(Math.max(...lats)).toBeLessThanOrEqual(84.001);
		expect(lines.coordinates.length).toBeGreaterThan(12);
	});
});
