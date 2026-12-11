import { CpuDitherRenderer } from "./cpu";
import { GpuDitherRenderer } from "./gpu";
import type { DitherRenderer } from "./renderer";

export type RendererChoice = "auto" | "gpu" | "cpu";

/** The GPU renderer where there's WebGL 2 (unless `cpu` is asked for), the CPU one otherwise. */
export const createDitherRenderer = (choice: RendererChoice = "auto"): DitherRenderer =>
	(choice !== "cpu" && GpuDitherRenderer.create()) || new CpuDitherRenderer();

export { bayerMatrix, ditherCell, type BayerSize } from "./bayer";
export { cellGrid, ditherAmounts, ditherLines, type CellLineStyle } from "./cells";
export { boxBlur, CpuDitherRenderer } from "./cpu";
export { noiseFrame, toneOf, type NoiseFrame } from "./frame";
export { GpuDitherRenderer } from "./gpu";
export { buildNoise, NOISE_SIZE, sharedNoise } from "./noise";
export type { DitherRenderer } from "./renderer";
