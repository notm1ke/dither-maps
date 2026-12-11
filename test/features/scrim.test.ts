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
});
