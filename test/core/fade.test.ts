import { describe, expect, test } from "vitest";
import { fadeToward } from "../../src/fade";

describe("fadeToward", () => {
	test("a number is seconds, linear, the same each way", () => {
		expect(fadeToward(0, 1, 0.1, 0.4)).toBeCloseTo(0.25);
		expect(fadeToward(1, 0, 0.1, 0.4)).toBeCloseTo(0.75);
		expect(fadeToward(0.9, 1, 0.5, 0.4)).toBe(1);
	});

	test("in and out can differ", () => {
		const fade = { in: 0.2, out: 1 };
		expect(fadeToward(0, 1, 0.1, fade)).toBeCloseTo(0.5);
		expect(fadeToward(1, 0, 0.1, fade)).toBeCloseTo(0.9);
	});

	test('with curve "exp" the numbers are rates per second, and it lands exactly', () => {
		const fade = { in: 14, out: 8, curve: "exp" as const };
		expect(fadeToward(0, 1, 0.1, fade)).toBeCloseTo(1 - Math.exp(-1.4));
		expect(fadeToward(1, 0, 0.1, fade)).toBeCloseTo(Math.exp(-0.8));
		let value = 0;
		let frames = 0;
		while (value !== 1 && frames < 1000) (value = fadeToward(value, 1, 1 / 60, fade)), frames++;
		expect(value).toBe(1);
		expect(frames).toBeLessThan(60);
	});

	test("frozen, or with no fade, it's there at once", () => {
		expect(fadeToward(0, 1, 0.01, 0.4, true)).toBe(1);
		expect(fadeToward(0, 1, 0.01, 0)).toBe(1);
		expect(fadeToward(0, 1, 0.01, undefined)).toBe(1);
	});
});
