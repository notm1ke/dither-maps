import type { DitherMap, FrameState, MapLayer } from "../engine";
import { greatCircle, type Layout, type LonLat } from "../geo";

export type Arc = {
	id: string;
	from: LonLat;
	to: LonLat;
	/** 0 to 1: how much it carries. Busier arcs are drawn stronger. */
	weight?: number;
	/** its stroke; the layer's color when absent */
	color?: string;
};

export type ArcsOptions = {
	id?: string;
	color?: string;
	/** line width, CSS pixels */
	width?: number;
	/** line width of a highlighted arc */
	activeWidth?: number;
	/** seconds a new arc takes to draw in; 0 shows it at once */
	drawIn?: number;
	/** new arcs wait for a camera flight to land before drawing in (default true) */
	waitForCamera?: boolean;
	/** an arc's alpha; the default dims everything but the highlight */
	alpha?: (arc: Arc, highlighted: boolean | null) => number;
	/** how close (CSS pixels) a point has to be to an arc to hit it */
	hitTolerance?: number;
};

type ArcState = { key: string; points: LonLat[]; progress: number };

const defaultAlpha = (arc: Arc, highlighted: boolean | null) => {
	if (highlighted === null) return 0.3 + 0.4 * (arc.weight ?? 0.5);
	return highlighted ? 1 : 0.1 + 0.06 * (arc.weight ?? 0.5);
};

/** Great-circle arcs that draw in, with highlighting and hit testing. Arcs over the antimeridian are drawn on both sides. */
export class ArcsLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private arcs: Arc[] = [];
	private state = new Map<string, ArcState>();
	private highlight: Set<string> | null = null;
	private highlightColors: Record<string, string> | null = null;
	private opts: Required<Omit<ArcsOptions, "id">>;

	constructor(arcs: Arc[] = [], opts: ArcsOptions = {}) {
		this.id = opts.id ?? "arcs";
		this.opts = {
			color: "#ffffff",
			width: 1.25,
			activeWidth: 2,
			drawIn: 0.9,
			waitForCamera: true,
			alpha: defaultAlpha,
			hitTolerance: 7,
			...opts,
		};
		this.set(arcs);
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	setOptions(opts: Partial<ArcsOptions>) {
		Object.assign(this.opts, opts);
		this.map?.invalidate();
	}

	/** Replaces the arcs. An arc that keeps its id and ends keeps its place in its draw-in. */
	set(arcs: Arc[]) {
		this.arcs = arcs;
		const next = new Map<string, ArcState>();
		for (const arc of arcs) {
			const key = `${arc.from}|${arc.to}`;
			const old = this.state.get(arc.id);
			const progress = this.opts.drawIn > 0 ? 0 : 1;
			next.set(arc.id, old && old.key === key ? old : { key, points: greatCircle(arc.from, arc.to), progress });
		}
		this.state = next;
		this.map?.invalidate();
	}

	get items(): readonly Arc[] {
		return this.arcs;
	}

	/** Dims every arc but these. `null` shows them all evenly. `colors` recolors highlighted arcs by id. */
	setHighlight(ids: Iterable<string> | null, colors: Record<string, string> | null = null) {
		this.highlight = ids ? new Set(ids) : null;
		this.highlightColors = colors;
		this.map?.invalidate();
	}

	/** The points along these arcs (all of them by default), for `map.fitBounds`. */
	points(ids?: Iterable<string> | null): LonLat[] {
		const wanted = ids ? new Set(ids) : null;
		const out: LonLat[] = [];
		for (const [id, s] of this.state) if (!wanted || wanted.has(id)) out.push(...s.points);
		return out;
	}

	update(state: FrameState) {
		let more = false;
		const waiting = this.opts.waitForCamera && state.moving;
		for (const s of this.state.values()) {
			if (s.progress >= 1) continue;
			if (state.frozen) s.progress = 1;
			else if (!waiting) s.progress = Math.min(1, s.progress + state.dt / this.opts.drawIn);
			if (s.progress < 1) more = true;
		}
		return more;
	}

	draw(ctx: CanvasRenderingContext2D, { layout }: FrameState) {
		const { opts } = this;
		ctx.lineJoin = "round";
		ctx.lineCap = "round";

		for (const arc of this.arcs) {
			const s = this.state.get(arc.id);
			if (!s || s.progress <= 0) continue;
			const { points } = s;
			const eased = 1 - Math.pow(1 - s.progress, 3);
			const last = (points.length - 1) * eased;
			const whole = Math.floor(last);
			const frac = last - whole;

			const active = this.highlight ? this.highlight.has(arc.id) : null;
			ctx.strokeStyle = (active && this.highlightColors?.[arc.id]) || arc.color || opts.color;
			ctx.globalAlpha = opts.alpha(arc, active);
			ctx.lineWidth = active ? opts.activeWidth : opts.width;

			for (let k = -1; k <= 1; k++) {
				const shift = k * layout.worldWidth;
				ctx.beginPath();
				for (let i = 0; i <= whole; i++) {
					const [x, y] = layout.project(points[i][0], points[i][1]);
					if (i === 0) ctx.moveTo(x + shift, y);
					else ctx.lineTo(x + shift, y);
				}
				const next = points[whole + 1];
				if (next && frac > 0) {
					const a = points[whole];
					const [x, y] = layout.project(a[0] + (next[0] - a[0]) * frac, a[1] + (next[1] - a[1]) * frac);
					ctx.lineTo(x + shift, y);
				}
				ctx.stroke();
			}
		}
		ctx.globalAlpha = 1;
	}

	/** The arc whose line passes within a few pixels of a point, the busiest if several are as close. */
	hitTest(x: number, y: number, { layout }: FrameState): string | null {
		return hitArcs(this.arcs, this.state, layout, x, y, this.opts.hitTolerance);
	}
}

const hitArcs = (arcs: Arc[], state: Map<string, ArcState>, layout: Layout, x: number, y: number, tolerance: number) => {
	let best: string | null = null;
	let bestDistance = tolerance;
	let bestWeight = -1;

	for (const arc of arcs) {
		const s = state.get(arc.id);
		if (!s || s.progress < 0.5) continue;
		const pts = s.points.map(([lon, lat]) => layout.project(lon, lat));
		const weight = arc.weight ?? 0;

		for (let k = -1; k <= 1; k++) {
			const shift = k * layout.worldWidth;
			for (let i = 0; i < pts.length - 1; i++) {
				const d = distanceToSegment(x - shift, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
				if (d < bestDistance || (d === bestDistance && weight > bestWeight)) {
					best = arc.id;
					bestDistance = d;
					bestWeight = weight;
				}
			}
		}
	}
	return best;
};

export const distanceToSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
	const dx = bx - ax;
	const dy = by - ay;
	const lengthSquared = dx * dx + dy * dy;
	const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
	return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
