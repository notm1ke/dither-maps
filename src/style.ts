import type { BayerSize } from "./dither/bayer";

/** How the land is dithered. Flat and serializable, so it can be tuned live and saved as a preset. */
export type DitherStyle = {
	landColor: string;
	/** opacity of a lit dither pixel, 0 to 1 */
	landAlpha: number;
	/** how many of the land's pixels are lit, 0 to 1 */
	landDensity: number;
	/** a faint speckle on the sea, 0 to 1 (0 leaves it empty) */
	oceanDensity: number;
	/** how soft the coastline is, in dither pixels */
	blur: number;
	/** how patchy the land is, 0 (even) to 1 */
	noiseAmount: number;
	/** the size of the patches: bigger is finer */
	noiseScale: number;
	/** how fast the patches drift, 0 freezes them */
	noiseSpeed: number;
	/** size of one dither pixel, in CSS pixels */
	pixelSize: number;
	bayer: BayerSize;
};

/** Quiet: sits behind content (skyfares' route map). */
export const QUIET_STYLE: DitherStyle = {
	landColor: "#b8c6dc",
	landAlpha: 0.28,
	landDensity: 0.5,
	oceanDensity: 0,
	blur: 1.5,
	noiseAmount: 0.55,
	noiseScale: 1,
	noiseSpeed: 0,
	pixelSize: 2,
	bayer: 2,
};

/** Vivid, drifting, fine-grained: a hero background (m1ke.co's flight map). */
export const HERO_STYLE: DitherStyle = {
	landColor: "#b19eef",
	landAlpha: 0.55,
	landDensity: 0.68,
	oceanDensity: 0.07,
	blur: 1.5,
	noiseAmount: 0.55,
	noiseScale: 1,
	noiseSpeed: 0.35,
	pixelSize: 1,
	bayer: 2,
};

export const PRESETS = { quiet: QUIET_STYLE, hero: HERO_STYLE } as const;
export type PresetName = keyof typeof PRESETS;

/** The fields that change the dithered pixels, as one string, so a renderer knows when to shade again. */
export const styleKey = (s: DitherStyle) =>
	[s.landColor, s.landAlpha, s.bayer, s.landDensity, s.oceanDensity, s.noiseAmount, s.noiseScale].join("|");
