import { afterEach, describe, expect, test, vi } from "vitest";
import type { DitherMap } from "../../src/engine";
import { DaylightLayer, subsolarPoint, sunAltitude } from "../../src/features/daylight";
import { wrap180 } from "../../src/geo";
import { frame, painted, stubDom } from "../helpers";

stubDom();

describe("daylight: the sun", () => {
	test("overhead at the tropics on the solstices and the equator on the equinoxes", () => {
		expect(subsolarPoint(Date.UTC(2024, 5, 20, 20, 51))[1]).toBeCloseTo(23.44, 1);
		expect(subsolarPoint(Date.UTC(2024, 11, 21, 9, 21))[1]).toBeCloseTo(-23.44, 1);
		expect(Math.abs(subsolarPoint(Date.UTC(2024, 2, 20, 3, 6))[1])).toBeLessThan(0.05);
	});

	test("near Greenwich at noon UTC, and 15° further west each hour", () => {
		const noon = subsolarPoint(Date.UTC(2024, 2, 20, 12));
		expect(Math.abs(noon[0])).toBeLessThan(5); // the equation of time moves it a few degrees through the year
		const later = subsolarPoint(Date.UTC(2024, 2, 20, 13));
		expect(wrap180(noon[0] - later[0])).toBeCloseTo(15, 1);
	});

	test("up at the subsolar point, down on the far side of the earth", () => {
		const sun = subsolarPoint(Date.UTC(2024, 8, 1, 6));
		expect(sunAltitude(sun, sun[0], sun[1])).toBeCloseTo(90, 5);
		expect(sunAltitude(sun, sun[0] + 180, -sun[1])).toBeCloseTo(-90, 5);
		expect(sunAltitude(sun, sun[0] + 90, 0)).toBeLessThan(1);
	});
});

describe("daylight: the layer", () => {
	afterEach(() => vi.useRealTimers());
	const fakeMap = () => ({ invalidate: vi.fn(), background: null }) as unknown as DitherMap & { invalidate: ReturnType<typeof vi.fn> };

	test("with no time it redraws once a minute while attached, and not after", () => {
		vi.useFakeTimers();
		const map = fakeMap();
		const layer = new DaylightLayer();
		layer.attach(map);
		vi.advanceTimersByTime(60_000 * 3);
		expect(map.invalidate).toHaveBeenCalledTimes(3);
		layer.detach();
		vi.advanceTimersByTime(60_000 * 3);
		expect(map.invalidate).toHaveBeenCalledTimes(3);
	});

	test("a fixed time stops the clock; taking it away starts it again", () => {
		vi.useFakeTimers();
		const map = fakeMap();
		const layer = new DaylightLayer({ time: Date.UTC(2026, 5, 21, 12) });
		layer.attach(map);
		vi.advanceTimersByTime(120_000);
		expect(map.invalidate).not.toHaveBeenCalled();
		layer.setOptions({ time: undefined });
		map.invalidate.mockClear();
		vi.advanceTimersByTime(60_000);
		expect(map.invalidate).toHaveBeenCalledTimes(1);
		layer.detach();
	});

	test("noon at Greenwich: day over Africa, night over the Pacific", () => {
		const layer = new DaylightLayer({ time: Date.UTC(2026, 2, 20, 12), amount: 1, twilight: 1 });
		const state = frame();
		painted.length = 0;
		layer.draw(stubCanvasContext(), state);
		const image = painted.at(-1)!;
		const cols = image.width;
		const at = (lon: number, lat: number) => {
			const [x, y] = state.layout.project(lon, lat);
			const i = (Math.floor(y / state.cell) * cols + Math.floor(x / state.cell)) * 4 + 3;
			return image.data[i];
		};
		// with amount 1 every night cell is marked; by day none are
		let day = 0;
		let night = 0;
		for (let dx = 0; dx < 6; dx++) {
			if (at(10 + dx, 5)) day++;
			if (at(-170 + dx, 5)) night++;
		}
		expect(day).toBe(0);
		expect(night).toBe(6);
	});
});

/** A context for a layer to draw into: drawing does nothing, compositing settings are kept. */
const stubCanvasContext = () => (document.createElement("canvas") as unknown as HTMLCanvasElement).getContext("2d")!;
