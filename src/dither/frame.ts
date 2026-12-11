import { fitScale, mercatorY, type Camera, type Layout } from "../geo";
import type { DitherStyle } from "../style";
import { NOISE_SIZE } from "./noise";

const RAD = Math.PI / 180;

export type NoiseFrame = {
	/** the view's zoom relative to the anchor view */
	zoom: number;
	/** how far the view has moved from the anchor view, in cells of the anchor view */
	offset: [number, number];
	/** noise texels per anchor-view cell */
	step: number;
};

/**
 * Ties the noise patches to the world: they're sampled at each pixel's place in the world, measured in the cells of an
 * anchor view (the map's home camera). The fine Bayer dots stay fixed to the screen: a dot pattern two cells wide moving
 * across the screen flips most of its pixels on every frame, which is a flicker.
 */
export const noiseFrame = (layout: Layout, cell: number, anchor: Camera, style: Pick<DitherStyle, "noiseScale">): NoiseFrame => {
	const a0 = (fitScale(layout.width, layout.height) * anchor.zoom * layout.dpr) / cell;
	const a = (layout.scale * layout.dpr) / cell;
	const cx = layout.centerLon * RAD;
	const cy = mercatorY(layout.centerLat);
	const worldWidth = a0 * Math.PI * 2;

	// whole repeats of the noise around the world, or the pattern would have a seam at the antimeridian
	const usual = 0.35 * style.noiseScale;
	const repeats = Math.max(1, Math.round((worldWidth * usual) / NOISE_SIZE));

	return {
		zoom: Math.max(1e-3, a / a0),
		offset: [(cx - anchor.centerLon * RAD) * a0, (mercatorY(anchor.centerLat) - cy) * a0],
		step: (NOISE_SIZE * repeats) / worldWidth,
	};
};

/** The tone formula's three numbers: land is patchy where the noise says so, the sea gets a faint speckle. */
export const toneOf = (style: DitherStyle) => ({
	landBase: style.landDensity * (1 - style.noiseAmount),
	landSwing: style.landDensity * style.noiseAmount * 1.6,
	seaSwing: style.oceanDensity * 2,
});
