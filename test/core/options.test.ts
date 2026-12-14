import { expect, test } from "vitest";
import { ArcsLayer } from "../../src/layers/arcs";
import { applyOptions } from "../../src/options";

test("an option given as undefined goes back to its default, or is dropped without one", () => {
	const defaults = { color: "#fff", width: 1 };
	const opts: Record<string, unknown> = applyOptions({ ...defaults }, { color: "#000", step: 10 }, defaults);
	expect(opts).toEqual({ color: "#000", width: 1, step: 10 });
	applyOptions(opts, { color: undefined, step: undefined }, defaults);
	expect(opts).toEqual({ color: "#fff", width: 1 });
});

test("a layer made with an undefined option still has its default", () => {
	const layer = new ArcsLayer([], { color: undefined });
	expect((layer as unknown as { opts: { color: string } }).opts.color).toBe("#ffffff");
	layer.setOptions({ color: "#123456" });
	layer.setOptions({ color: undefined });
	expect((layer as unknown as { opts: { color: string } }).opts.color).toBe("#ffffff");
});
