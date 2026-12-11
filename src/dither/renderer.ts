import type { Camera, Layout } from "../geo";
import type { DitherStyle } from "../style";

/** Draws the dithered land for a view. The GPU and CPU versions draw the same pixels. */
export interface DitherRenderer {
	readonly kind: "gpu" | "cpu";
	/** device pixels per dither pixel */
	readonly cellSize: number;
	/** The view or size changed. `anchor` is the view the noise is anchored to (the map's home). */
	build(layout: Layout, style: DitherStyle, anchor: Camera, detailed: boolean): void;
	/** Draws in device pixels: the context must have no transform. `force` shades again even if nothing seems to have changed. */
	draw(ctx: CanvasRenderingContext2D, time: number, style: DitherStyle, force: boolean): void;
	dispose(): void;
}

export const canvas2d = (width = 1, height = 1, willReadFrequently = false) => {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return { canvas, ctx: canvas.getContext("2d", { willReadFrequently })! };
};
