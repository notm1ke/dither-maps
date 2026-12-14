import type { Camera } from "../geo";

/** A home view for a hero map: the world, or North America on a phone. Pass it as `home`. */
export const heroHome = (width: number, height: number): Camera =>
	width / height < 0.9 ? { zoom: 1.35, centerLon: -97, centerLat: 50 } : { zoom: 1, centerLon: 0, centerLat: 41 };
