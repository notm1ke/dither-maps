import { describe, expect, test, vi } from "vitest";
import { ScrimLayer } from "../../src/features/scrim";
import { frame, stubDom } from "../helpers";

stubDom();

const context = () => ({ setTransform: vi.fn(), drawImage: vi.fn(), globalAlpha: 1 }) as unknown as CanvasRenderingContext2D & { drawImage: ReturnType<typeof vi.fn> };

describe("scrim", () => {
	test("draws nothing until it has content to darken behind", () => {
		const layer = new ScrimLayer();
		const ctx = context();
		layer.draw(ctx, frame());
		expect(ctx.drawImage).not.toHaveBeenCalled();
		layer.setRects([{ x: 20, y: 20, width: 300, height: 120 }]);
		layer.draw(ctx, frame());
		expect(ctx.drawImage).toHaveBeenCalledTimes(1);
	});

	test("draws its shape once and reuses it until something changes", () => {
		const create = vi.spyOn(document, "createElement");
		const layer = new ScrimLayer();
		layer.setRects([{ x: 20, y: 20, width: 300, height: 120 }]);
		const draw = () => layer.draw(context(), frame());
		draw();
		draw();
		expect(create).toHaveBeenCalledTimes(1);
		create.mockClear();
		layer.setOptions({ strength: 0.3 });
		draw();
		// the same canvas, drawn again: no new one
		expect(create).not.toHaveBeenCalled();
		create.mockRestore();
	});

	test("strength 0 hides it", () => {
		const layer = new ScrimLayer({ strength: 0 });
		layer.setRects([{ x: 0, y: 0, width: 10, height: 10 }]);
		const ctx = context();
		layer.draw(ctx, frame());
		expect(ctx.drawImage).not.toHaveBeenCalled();
	});

	test("padding keeps clear of the content, but leaves some of the map free", () => {
		const layer = new ScrimLayer();
		const map = { invalidate() {}, currentLayout: { width: 1000 }, setPadding: vi.fn() };
		layer.attach(map as never);
		expect(layer.padding()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
		layer.setRects([{ x: 20, y: 20, width: 300, height: 120 }]);
		expect(layer.padding()).toEqual({ top: 0, right: 0, bottom: 0, left: 352 });
		expect(layer.padding({ gap: 0, top: 48 })).toEqual({ top: 48, right: 0, bottom: 0, left: 320 });
		layer.setRects([{ x: 0, y: 0, width: 900, height: 100 }]);
		expect(layer.padding().left).toBe(600);
	});

	test("the padding option keeps the map's padding up to date", () => {
		const setPadding = vi.fn();
		const layer = new ScrimLayer({ padding: { gap: 10 } });
		layer.attach({ invalidate() {}, currentLayout: { width: 1000 }, setPadding } as never);
		layer.setRects([{ x: 0, y: 0, width: 200, height: 100 }]);
		expect(setPadding).toHaveBeenLastCalledWith({ top: 0, right: 0, bottom: 0, left: 210 });
	});
});
