import { geoMercator } from "d3-geo";
import type { Layout } from "./geo";

/** The layout's view as a d3 projection into cells `cell` device pixels wide. Rotated rather than shifted to the center's longitude, so the world wraps correctly on the antimeridian. */
export const layoutProjection = (layout: Layout, cell = 1) => {
	const cols = (layout.width * layout.dpr) / cell;
	const rows = (layout.height * layout.dpr) / cell;
	return geoMercator()
		.rotate([-layout.centerLon, 0])
		.center([0, layout.centerLat])
		.scale((layout.scale * layout.dpr) / cell)
		.translate([cols / 2, rows / 2])
		.clipExtent([[0, 0], [cols, rows]]);
};
