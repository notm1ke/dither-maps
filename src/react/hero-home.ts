import type { Camera } from "../geo";

/** m1ke.co's home view: the world, or North America on a phone. Pass it as `home`. */
export const heroHome = (width: number, height: number): Camera =>
	width / height < 0.9 ? { zoom: 1.35, centerLon: -97, centerLat: 50 } : { zoom: 1, centerLon: 0, centerLat: 41 };
