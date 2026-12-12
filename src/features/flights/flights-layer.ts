import type { DitherMap, FrameState, MapLayer } from "../../engine";
import { distanceToSegment, forEachWorldCopy, greatCircle, type Layout, type LonLat } from "../../geo";
import { PixelSprites, PLANE_SPRITE } from "./sprites";

export type Airports = Record<string, LonLat | { lon: number; lat: number }>;
/** A route between two airports (by key into `airports`), flown both ways. `count` (flights on it) makes it busier. */
export type Route = { from: string; to: string; count?: number };

export type Plane = {
	route: number;
	reverse: boolean;
	/** how far along, 0 to 1 (a fraction, so a resize doesn't move it) */
	progress: number;
	/** seconds until it takes off */
	wait: number;
	pace: number;
	alpha: number;
};

/** A route as a polyline in screen space. */
type RoutePath = {
	from: string;
	to: string;
	/** x, y pairs in CSS pixels, longitude unwrapped (so it can run past the map's edge) */
	points: Float32Array;
	distance: Float32Array;
	length: number;
};

type Sample = { x: number; y: number; heading: number };

export type FlightsOptions = {
	id?: string;
	planeCount?: number;
	/** how fast a plane crosses the screen, CSS pixels per second */
	planeSpeed?: number;
	/** CSS pixels per sprite pixel */
	planeScale?: number;
	planeColor?: string;
	/** `#` for a lit pixel, `.` for empty, nose up. Default: a plane. */
	sprite?: string[];
	/** length of the dotted trail behind a plane, CSS pixels (0 for none) */
	trailLength?: number;
	routeColor?: string;
	routeAlpha?: number;
	/** the route a plane is on (the part behind it is drawn at full strength) */
	activeRouteAlpha?: number;
	/** draw the airports as squares that pulse when a plane leaves or lands; `false` to leave them to a `PinsLayer` */
	airportMarkers?: { color?: string; size?: number } | false;
	/** a say in a plane's speed (1 is normal): slow the one under the cursor, say */
	pace?: (plane: Plane, index: number, dt: number) => number;
	onDepart?: (airport: string, plane: Plane) => void;
	onArrive?: (airport: string, plane: Plane) => void;
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const PULSE_SECONDS = 1.6;

/** A network of routes with pixel planes flying them at random, busier routes more often. Under reduced motion they're put mid-flight once and left there. */
export class FlightsLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private airports: Record<string, LonLat> = {};
	private routes: Route[] = [];
	private weights: number[] = [];
	private totalWeight = 0;
	private paths: RoutePath[] = [];
	private pathsFor: Layout | null = null;
	private sprites: PixelSprites;
	private opts: Required<Omit<FlightsOptions, "id" | "pace" | "onDepart" | "onArrive" | "sprite">> &
		Pick<FlightsOptions, "pace" | "onDepart" | "onArrive">;

	readonly planes: Plane[] = [];
	private pulses = new Map<string, number>();
	private prerolled = false;
	private time = 0;
	private scratch: Sample = { x: 0, y: 0, heading: 0 };

	constructor(airports: Airports, routes: Route[], opts: FlightsOptions = {}) {
		this.id = opts.id ?? "flights";
		this.sprites = new PixelSprites(opts.sprite ?? PLANE_SPRITE);
		this.opts = {
			planeCount: 6,
			planeSpeed: 70,
			planeScale: 2,
			planeColor: "#f3eeff",
			trailLength: 60,
			routeColor: "#b19eef",
			routeAlpha: 0.1,
			activeRouteAlpha: 0.55,
			airportMarkers: { color: "#d8ccff", size: 3 },
			...opts,
		};
		this.set(airports, routes);
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	setOptions(opts: Partial<FlightsOptions>) {
		Object.assign(this.opts, opts);
		this.map?.invalidate(this.id);
	}

	set(airports: Airports, routes: Route[]) {
		this.airports = Object.fromEntries(
			Object.entries(airports).map(([key, a]) => [key, Array.isArray(a) ? a : ([a.lon, a.lat] as LonLat)]),
		);
		this.routes = routes.filter((r) => this.airports[r.from] && this.airports[r.to]);
		this.weights = this.routes.map((r) => Math.sqrt(r.count ?? 1));
		this.totalWeight = this.weights.reduce((sum, w) => sum + w, 0);
		this.pathsFor = null;
		this.planes.length = 0;
		this.prerolled = false;
		this.map?.invalidate(this.id);
	}

	get routeList(): readonly Route[] {
		return this.routes;
	}

	private buildPaths(layout: Layout) {
		if (this.pathsFor === layout) return;
		this.pathsFor = layout;
		this.paths = this.routes.map((route) => {
			const arc = greatCircle(this.airports[route.from], this.airports[route.to]);
			const points = new Float32Array(arc.length * 2);
			const distance = new Float32Array(arc.length);
			arc.forEach(([lon, lat], i) => {
				const [x, y] = layout.project(lon, lat);
				points[i * 2] = x;
				points[i * 2 + 1] = y;
				if (i > 0) distance[i] = distance[i - 1] + Math.hypot(x - points[i * 2 - 2], y - points[i * 2 - 1]);
			});
			return { from: route.from, to: route.to, points, distance, length: distance[arc.length - 1] };
		});
	}

	update(state: FrameState) {
		this.time = state.time;
		this.buildPaths(state.layout);
		if (!this.paths.length) return false;

		if (state.frozen) {
			if (!this.prerolled) {
				for (let i = 0; i < 90; i++) this.step(0.1);
				this.prerolled = true;
			}
			return false;
		}
		this.prerolled = false;
		this.step(state.dt);
		return true;
	}

	private pickRoute(busy: Set<number>) {
		for (let attempt = 0; attempt < 8; attempt++) {
			let roll = Math.random() * this.totalWeight;
			for (let i = 0; i < this.weights.length; i++) {
				roll -= this.weights[i];
				if (roll <= 0) {
					if (!busy.has(i)) return i;
					break;
				}
			}
		}
		return Math.floor(Math.random() * this.routes.length);
	}

	private launch(plane: Plane, busy: Set<number>, wait: number) {
		plane.route = this.pickRoute(busy);
		plane.reverse = Math.random() < 0.5;
		plane.progress = 0;
		plane.pace = rand(0.85, 1.2);
		plane.wait = wait;
		plane.alpha = 0;
		busy.add(plane.route);
	}

	private step(dt: number) {
		const { paths, opts } = this;
		const busy = new Set(this.planes.map((p) => p.route));

		while (this.planes.length < opts.planeCount) {
			const plane: Plane = { route: 0, reverse: false, progress: 0, wait: 0, pace: 1, alpha: 0 };
			this.launch(plane, busy, rand(0, 4));
			this.planes.push(plane);
		}
		if (this.planes.length > opts.planeCount) this.planes.length = opts.planeCount;

		for (let index = 0; index < this.planes.length; index++) {
			const plane = this.planes[index];
			const path = paths[plane.route];

			if (plane.wait > 0) {
				plane.wait -= dt;
				if (plane.wait <= 0) this.pulse(path, plane, "from");
				continue;
			}

			const extra = opts.pace ? opts.pace(plane, index, dt) : 1;
			plane.progress += (dt * opts.planeSpeed * plane.pace * extra) / Math.max(path.length, 1);
			plane.alpha = Math.min(1, plane.progress / 0.04, (1 - plane.progress) / 0.04);

			if (plane.progress >= 1) {
				this.pulse(path, plane, "to");
				busy.delete(plane.route);
				this.launch(plane, busy, rand(0.6, 4));
			}
		}
	}

	private pulse(path: RoutePath, plane: Plane, end: "from" | "to") {
		const forward = end === "from" ? !plane.reverse : plane.reverse;
		const airport = forward ? path.from : path.to;
		this.pulses.set(airport, this.time);
		(end === "from" ? this.opts.onDepart : this.opts.onArrive)?.(airport, plane);
	}

	/** Where a plane is on screen, in CSS pixels, and which way it's heading (radians). */
	planePosition(index: number): Sample | null {
		const plane = this.planes[index];
		if (!plane || plane.wait > 0 || !this.paths[plane.route]) return null;
		const path = this.paths[plane.route];
		const out = { x: 0, y: 0, heading: 0 };
		samplePath(path, alongOf(path, plane), out);
		if (plane.reverse) out.heading += Math.PI;
		return out;
	}

	draw(ctx: CanvasRenderingContext2D, state: FrameState) {
		const { layout } = state;
		this.buildPaths(layout);
		this.drawRoutes(ctx, layout);
		this.drawAirports(ctx, layout);
		// sprites are placed on whole device pixels, so they're drawn without the scale
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		this.drawPlanes(ctx, layout);
	}

	private drawRoutes(ctx: CanvasRenderingContext2D, layout: Layout) {
		const { paths, opts } = this;
		const { worldWidth } = layout;
		ctx.lineWidth = 1;
		ctx.lineJoin = "round";
		ctx.strokeStyle = opts.routeColor;

		ctx.globalAlpha = opts.routeAlpha;
		ctx.beginPath();
		for (const path of paths) for (let k = -1; k <= 1; k++) this.trace(ctx, path, 0, path.length, k * worldWidth);
		ctx.stroke();

		for (const plane of this.planes) {
			if (plane.wait > 0) continue;
			const path = paths[plane.route];
			const flown = plane.progress * path.length;
			const [start, end] = plane.reverse ? [path.length - flown, path.length] : [0, flown];

			ctx.globalAlpha = Math.min(1, opts.activeRouteAlpha * 0.4 * plane.alpha);
			ctx.beginPath();
			for (let k = -1; k <= 1; k++) this.trace(ctx, path, 0, path.length, k * worldWidth);
			ctx.stroke();

			ctx.globalAlpha = Math.min(1, opts.activeRouteAlpha * plane.alpha);
			ctx.beginPath();
			for (let k = -1; k <= 1; k++) this.trace(ctx, path, start, end, k * worldWidth);
			ctx.stroke();
		}
	}

	private trace(ctx: CanvasRenderingContext2D, path: RoutePath, from: number, to: number, offset: number) {
		const { scratch } = this;
		const { points, distance } = path;
		samplePath(path, from, scratch);
		ctx.moveTo(scratch.x + offset, scratch.y);
		for (let i = 0; i < distance.length; i++) {
			if (distance[i] > from && distance[i] < to) ctx.lineTo(points[i * 2] + offset, points[i * 2 + 1]);
		}
		samplePath(path, to, scratch);
		ctx.lineTo(scratch.x + offset, scratch.y);
	}

	private drawAirports(ctx: CanvasRenderingContext2D, layout: Layout) {
		const style = this.opts.airportMarkers;
		if (!style) return;
		const color = style.color ?? "#d8ccff";
		const base = style.size ?? 3;
		const margin = 20;

		for (const [key, [lon, lat]] of Object.entries(this.airports)) {
			const [x, y] = layout.project(lon, lat);
			if (y < -margin || y > layout.height + margin) continue;

			const age = this.time - (this.pulses.get(key) ?? -Infinity);
			const glow = Math.max(0, 1 - age / PULSE_SECONDS);
			const size = base + Math.round(glow * 2);

			forEachWorldCopy(layout, x, margin, (px) => {
				ctx.fillStyle = color;
				ctx.globalAlpha = 0.5 + 0.5 * glow;
				ctx.fillRect(Math.round(px - size / 2), Math.round(y - size / 2), size, size);
				if (glow > 0) {
					const ring = size + (1 - glow) * 18;
					ctx.strokeStyle = color;
					ctx.globalAlpha = glow * 0.6;
					ctx.lineWidth = 1;
					ctx.strokeRect(Math.round(px - ring / 2) + 0.5, Math.round(y - ring / 2) + 0.5, ring, ring);
				}
			});
		}
	}

	private drawPlanes(ctx: CanvasRenderingContext2D, layout: Layout) {
		const { paths, scratch, opts } = this;
		const { dpr } = layout;
		this.sprites.build(opts.planeColor, opts.planeScale, dpr);
		const px = Math.max(1, Math.round(opts.planeScale * dpr));
		const margin = 24;

		for (const plane of this.planes) {
			if (plane.wait > 0) continue;
			const path = paths[plane.route];
			const travelled = plane.progress * path.length;

			samplePath(path, alongOf(path, plane), scratch);
			const heading = scratch.heading + (plane.reverse ? Math.PI : 0);
			const headX = scratch.x;
			const headY = scratch.y;

			const gap = Math.max(3, opts.planeScale * 2.5);
			const steps = Math.floor(opts.trailLength / gap);
			ctx.fillStyle = opts.planeColor;
			for (let i = 1; i <= steps; i++) {
				const back = travelled - opts.planeScale * 5 - i * gap;
				if (back < 0) break;
				samplePath(path, plane.reverse ? path.length - back : back, scratch);
				ctx.globalAlpha = Math.min(1, (1 - i / (steps + 1)) * 0.7 * plane.alpha);
				const ty = scratch.y;
				forEachWorldCopy(layout, scratch.x, margin, (x) => {
					ctx.fillRect(Math.round(x * dpr - px / 2), Math.round(ty * dpr - px / 2), px, px);
				});
			}

			forEachWorldCopy(layout, headX, margin, (x) => this.sprites.draw(ctx, x * dpr, headY * dpr, heading, plane.alpha));
		}
		ctx.globalAlpha = 1;
	}

	/** An airport (`airport:KEY`) or a route (`route:FROM-TO`) under a point. */
	hitTest(x: number, y: number, { layout }: FrameState): string | null {
		this.buildPaths(layout);
		for (const [key, [lon, lat]] of Object.entries(this.airports)) {
			const [ax, ay] = layout.project(lon, lat);
			let hit = false;
			forEachWorldCopy(layout, ax, 20, (px) => (hit ||= Math.hypot(px - x, ay - y) < 11));
			if (hit) return `airport:${key}`;
		}

		let best: string | null = null;
		let bestDistance = 7;
		for (const path of this.paths) {
			const { points } = path;
			for (let k = -1; k <= 1; k++) {
				const shift = k * layout.worldWidth;
				for (let i = 0; i + 3 < points.length; i += 2) {
					const d = distanceToSegment(x - shift, y, points[i], points[i + 1], points[i + 2], points[i + 3]);
					if (d < bestDistance) {
						bestDistance = d;
						best = `route:${path.from}-${path.to}`;
					}
				}
			}
		}
		return best;
	}
}

/** How far along its path (CSS pixels, from the path's start) a plane is: one flying it backwards counts from the other end. */
const alongOf = (path: RoutePath, plane: Plane) =>
	plane.reverse ? path.length - plane.progress * path.length : plane.progress * path.length;

/** The point `along` pixels from the start of the path (clamped), and which way the path is heading there. */
const samplePath = (path: RoutePath, along: number, out: Sample): Sample => {
	const { distance, points } = path;
	const d = Math.min(Math.max(along, 0), path.length);

	let lo = 0;
	let hi = distance.length - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (distance[mid] <= d) lo = mid;
		else hi = mid;
	}

	const span = distance[hi] - distance[lo] || 1;
	const f = (d - distance[lo]) / span;
	const dx = points[hi * 2] - points[lo * 2];
	const dy = points[hi * 2 + 1] - points[lo * 2 + 1];
	out.x = points[lo * 2] + dx * f;
	out.y = points[lo * 2 + 1] + dy * f;
	out.heading = Math.atan2(dy, dx);
	return out;
};
