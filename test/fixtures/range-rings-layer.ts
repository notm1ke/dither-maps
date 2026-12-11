// The worked example in .agents/skills/dither-maps-addons/SKILL.md. Kept here so it's type-checked and tested,
// and it imports the way an app would, so the names the skill uses are proven to be public.
import { forEachWorldCopy, type DitherMap, type FrameState, type LonLat, type MapLayer } from "dither-maps";

export type RangeRing = { id: string; center: LonLat; km: number };

export type RangeRingsOptions = {
	id?: string;
	color?: string;
	/** seconds a new ring takes to grow to full size; 0 for none */
	growIn?: number;
};

const RAD = Math.PI / 180;
const EARTH_KM = 6371;

/** Points on the circle `km` from a center, along the ground (it looks stretched toward the poles on Mercator, as it should). */
const circle = ([lon, lat]: LonLat, km: number, steps = 96): LonLat[] => {
	const d = km / EARTH_KM;
	const φ1 = lat * RAD;
	const λ1 = lon * RAD;
	const out: LonLat[] = [];
	for (let i = 0; i <= steps; i++) {
		const θ = (i / steps) * Math.PI * 2;
		const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
		const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
		// keep longitude continuous with the center, so a ring over the antimeridian is one shape
		out.push([lon + (((λ2 / RAD - lon + 540) % 360) - 180), φ2 / RAD]);
	}
	return out;
};

/** Rings of a given radius around places, that grow in when added. */
export class RangeRingsLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private rings: Array<RangeRing & { points: LonLat[]; grown: number }> = [];
	private opts: Required<Omit<RangeRingsOptions, "id">>;

	constructor(rings: RangeRing[] = [], opts: RangeRingsOptions = {}) {
		this.id = opts.id ?? "range-rings";
		this.opts = { color: "#ffffff", growIn: 0.6, ...opts };
		this.set(rings);
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	setOptions(opts: Partial<Omit<RangeRingsOptions, "id">>) {
		Object.assign(this.opts, opts);
		this.map?.invalidate();
	}

	set(rings: RangeRing[]) {
		const old = new Map(this.rings.map((r) => [r.id, r]));
		this.rings = rings.map((r) => ({
			...r,
			points: circle(r.center, r.km),
			// a ring that was already there keeps its progress
			grown: old.get(r.id)?.grown ?? (this.opts.growIn > 0 ? 0 : 1),
		}));
		this.map?.invalidate();
	}

	update(state: FrameState) {
		let more = false;
		for (const ring of this.rings) {
			if (ring.grown >= 1) continue;
			ring.grown = state.frozen ? 1 : Math.min(1, ring.grown + state.dt / this.opts.growIn);
			if (ring.grown < 1) more = true;
		}
		return more;
	}

	draw(ctx: CanvasRenderingContext2D, { layout }: FrameState) {
		ctx.strokeStyle = this.opts.color;
		ctx.lineWidth = 1;
		for (const ring of this.rings) {
			const eased = 1 - (1 - ring.grown) ** 3;
			const [cx, cy] = layout.project(ring.center[0], ring.center[1]);
			ctx.globalAlpha = 0.8 * eased;
			forEachWorldCopy(layout, cx, layout.width, (x) => {
				const shift = x - cx;
				ctx.beginPath();
				ring.points.forEach(([lon, lat], i) => {
					const [px, py] = layout.project(lon, lat);
					// grow from the center
					const gx = cx + (px - cx) * eased + shift;
					const gy = cy + (py - cy) * eased;
					if (i === 0) ctx.moveTo(gx, gy);
					else ctx.lineTo(gx, gy);
				});
				ctx.stroke();
			});
		}
	}

	hitTest(x: number, y: number, { layout }: FrameState): string | null {
		// a click inside a ring hits it; the smallest wins
		const [lon, lat] = layout.unproject(x, y);
		let best: string | null = null;
		let bestKm = Infinity;
		for (const ring of this.rings) {
			const km = distanceKm(ring.center, [lon, lat]);
			if (km <= ring.km && ring.km < bestKm) {
				best = ring.id;
				bestKm = ring.km;
			}
		}
		return best;
	}
}

const distanceKm = ([lon1, lat1]: LonLat, [lon2, lat2]: LonLat) => {
	const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
	return 2 * EARTH_KM * Math.asin(Math.sqrt(a));
};
