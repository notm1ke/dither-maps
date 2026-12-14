import type { DitherMap, FrameState, MapLayer } from "../../engine";
import { distanceToSegment, forEachWorldCopy, greatCircle, type Layout, type LonLat } from "../../geo";
import { PixelSprites, PLANE_SPRITE } from "./sprites";
import { applyOptions } from "../../options";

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

/** How a route is drawn this frame: its alpha is multiplied by `fade` and has `add` added. */
export type RouteLook = { fade: number; add: number };

/** How a plane is drawn this frame: `emphasis` 0–1 (a ring, a longer and brighter trail) and an offset in CSS pixels. */
export type PlaneLook = { emphasis?: number; offsetX?: number; offsetY?: number };

export type PointerEmphasis = {
	/** how close the pointer has to be, CSS pixels (default 90) */
	reach?: number;
	/** how much the nearest plane slows, 0 (not at all) to 1 (stops) (default 0.75) */
	slow?: number;
	/** how far it steps aside from the pointer, CSS pixels (default 5) */
	nudge?: number;
	/** a square ring around it (default true) */
	ring?: boolean;
	/** alpha added to its route at full emphasis (default: `glow`) */
	routeGlow?: number;
};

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
	/** route ids (`FROM-TO`, as in hit results, either way round) to single out: the rest dim. `null` or empty: none. */
	highlight?: string[] | null;
	/** alpha multiplier for routes (and their planes) not singled out while some are (default 0.12) */
	dim?: number;
	/** alpha added to the routes singled out (default 0.4) */
	glow?: number;
	/** how fast dimming and glowing ease, per second (default 9) */
	highlightRate?: number;
	/** the last word on how each route is drawn, every frame, after `highlight`: change `look` in place */
	routeLook?: (route: Route, index: number, look: RouteLook) => void;
	/** planes near the pointer slow, get a ring and a longer trail, and step aside. `false` (default): none. */
	pointerEmphasis?: false | PointerEmphasis;
	/** the last word on how each plane is drawn, every frame, after `pointerEmphasis` */
	planeLook?: (plane: Plane, index: number, at: { x: number; y: number; heading: number }) => PlaneLook | void;
	/** how close (CSS pixels) a plane is hit, checked between airports and routes; 0 (default) for never */
	planeHitRadius?: number;
	/** what a plane hit reports: its route (`route:FROM-TO`, default, as if its arc was hit) or itself (`plane:INDEX`) */
	planeHits?: "route" | "plane";
	onDepart?: (airport: string, plane: Plane) => void;
	onArrive?: (airport: string, plane: Plane) => void;
};

type Hooks = "pace" | "onDepart" | "onArrive" | "routeLook" | "planeLook";

const smoothstep = (t: number) => {
	const x = Math.min(1, Math.max(0, t));
	return x * x * (3 - 2 * x);
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const PULSE_SECONDS = 1.6;

/** what an option goes back to when it's not given */
const DEFAULTS: Required<Omit<FlightsOptions, Hooks | "id" | "sprite" | "highlight">> = {
	planeCount: 6,
	planeSpeed: 70,
	planeScale: 2,
	planeColor: "#f3eeff",
	trailLength: 60,
	routeColor: "#b19eef",
	routeAlpha: 0.1,
	activeRouteAlpha: 0.55,
	airportMarkers: { color: "#d8ccff", size: 3 },
	dim: 0.12,
	glow: 0.4,
	highlightRate: 9,
	pointerEmphasis: false,
	planeHitRadius: 0,
	planeHits: "route",
};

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
	private spriteRows: string[];
	private opts: Required<Omit<FlightsOptions, Hooks | "id" | "sprite" | "highlight">> & Pick<FlightsOptions, Hooks>;
	private lit = new Set<string>();
	private litGlow: number | null = null;
	/** per route, eased toward what `highlight` asks for */
	private fade: number[] = [];
	private add: number[] = [];
	/** per plane, how near the pointer it is (eased), and per route the most of its planes' */
	private excite: number[] = [];
	/**
	 * Per plane, which side of its path it steps to, away from the pointer (1 or -1; 0 before it's chosen), and where it
	 * is on its way between the two. Chosen once and only changed when the pointer is well across, then eased: a pointer
	 * near the path would otherwise flip it from side to side every frame.
	 */
	private side: number[] = [];
	private sideShown: number[] = [];
	private routeExcite: number[] = [];
	private look: RouteLook = { fade: 1, add: 0 };

	readonly planes: Plane[] = [];
	private pulses = new Map<string, number>();
	private prerolled = false;
	private time = 0;
	private scratch: Sample = { x: 0, y: 0, heading: 0 };

	constructor(airports: Airports, routes: Route[], opts: FlightsOptions = {}) {
		this.id = opts.id ?? "flights";
		this.spriteRows = opts.sprite ?? PLANE_SPRITE;
		this.sprites = new PixelSprites(this.spriteRows);
		this.opts = applyOptions({ ...DEFAULTS }, opts, DEFAULTS);
		this.set(airports, routes);
		this.setHighlight(opts.highlight ?? null);
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	setOptions(opts: Partial<FlightsOptions>) {
		const { highlight, sprite, ...rest } = opts;
		applyOptions(this.opts, rest, DEFAULTS);
		if ("highlight" in opts) this.setHighlight(highlight ?? null);
		// given (even as undefined, for the default plane) and different: drawn anew
		if ("sprite" in opts) {
			const rows = sprite ?? PLANE_SPRITE;
			if (rows.join("\n") !== this.spriteRows.join("\n")) {
				this.spriteRows = rows;
				this.sprites = new PixelSprites(rows);
			}
		}
		this.map?.invalidate(this.id);
	}

	/**
	 * Singles out these routes (`FROM-TO`, either way round): the rest dim, and these glow. They ease there. `glow` is for
	 * this call only (brighter for a route that was clicked than for one hovered, say). `null` or empty lights them all again.
	 */
	setHighlight(ids: readonly string[] | null, opts: { glow?: number } = {}) {
		this.lit = new Set(ids ?? []);
		this.litGlow = opts.glow ?? null;
		this.map?.invalidate(this.id);
	}

	/** The ids (`FROM-TO`) of the routes to and from an airport, for `highlight`. */
	routesOf(airport: string): string[] {
		return this.routes.filter((r) => r.from === airport || r.to === airport).map((r) => `${r.from}-${r.to}`);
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
		this.excite.length = 0;
		this.side.length = 0;
		this.sideShown.length = 0;
		this.fade = this.routes.map(() => 1);
		this.add = this.routes.map(() => 0);
		this.routeExcite = this.routes.map(() => 0);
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
			this.easeLooks(0, true);
			return false;
		}
		this.prerolled = false;
		this.step(state.dt);
		this.easeLooks(state.dt, false);
		return true;
	}

	private isLit(index: number) {
		const { from, to } = this.routes[index];
		return this.lit.has(`${from}-${to}`) || this.lit.has(`${to}-${from}`);
	}

	/** Eases each route's fade and glow toward what the highlight asks for. Returns whether any is still on its way. */
	private easeLooks(dt: number, snap: boolean) {
		const { opts } = this;
		const any = this.lit.size > 0;
		const glow = this.litGlow ?? opts.glow;
		const t = snap ? 1 : 1 - Math.exp(-dt * opts.highlightRate);
		let moving = false;
		for (let i = 0; i < this.routes.length; i++) {
			const lit = any && this.isLit(i);
			const fade = any && !lit ? opts.dim : 1;
			const add = lit ? glow : 0;
			this.fade[i] += (fade - this.fade[i]) * t;
			this.add[i] += (add - this.add[i]) * t;
			if (Math.abs(fade - this.fade[i]) < 0.002 && Math.abs(add - this.add[i]) < 0.002) {
				this.fade[i] = fade;
				this.add[i] = add;
			} else moving = true;
		}
		return moving;
	}

	/** A route's look this frame: its eased highlight, its planes' emphasis, then `routeLook`. */
	private routeLookOf(index: number): RouteLook {
		const { look, opts } = this;
		const emphasis = opts.pointerEmphasis;
		look.fade = this.fade[index] ?? 1;
		look.add = (this.add[index] ?? 0) + (emphasis ? (this.routeExcite[index] ?? 0) * (emphasis.routeGlow ?? opts.glow) : 0);
		opts.routeLook?.(this.routes[index], index, look);
		return look;
	}

	/** The pointer's offset from a point on a path, taken to the nearest world copy. */
	private offsetFrom(x: number, y: number, pointer: { x: number; y: number }, worldWidth: number) {
		let dx = x - pointer.x;
		dx = ((((dx + worldWidth / 2) % worldWidth) + worldWidth) % worldWidth) - worldWidth / 2;
		return { dx, dy: y - pointer.y };
	}

	/** How near the pointer a flying plane is (0 to 1, eased), for `pointerEmphasis`. */
	private exciteOf(plane: Plane, index: number, path: RoutePath, dt: number) {
		const emphasis = this.opts.pointerEmphasis;
		const pointer = this.map?.pointer;
		const layout = this.pathsFor;
		let target = 0;
		// which side of the path the pointer is on, CSS pixels from it along the path's normal
		let across = 0;
		if (emphasis && pointer && layout && pointer.amount > 0.01) {
			samplePath(path, alongOf(path, plane), this.scratch);
			const { dx, dy } = this.offsetFrom(this.scratch.x, this.scratch.y, pointer, layout.worldWidth);
			target = smoothstep(1 - Math.hypot(dx, dy) / (emphasis.reach ?? 90)) * Math.min(1, pointer.amount * 2);
			const heading = this.scratch.heading + (plane.reverse ? Math.PI : 0);
			across = Math.sin(heading) * dx - Math.cos(heading) * dy;
		}
		const e = (this.excite[index] ?? 0) + (target - (this.excite[index] ?? 0)) * (1 - Math.exp(-dt * 10));
		this.excite[index] = e < 0.001 && target === 0 ? 0 : e;

		if (this.excite[index] === 0) {
			// left alone: it chooses afresh next time
			this.side[index] = 0;
			this.sideShown[index] = 0;
		} else if (target > 0) {
			const side = this.side[index] ?? 0;
			// away from the pointer; switched only once the pointer is well over to the other side
			if (side === 0) this.side[index] = across >= 0 ? -1 : 1;
			else if (across * side > 8) this.side[index] = -side;
			const shown = this.sideShown[index] || this.side[index];
			this.sideShown[index] = shown + (this.side[index] - shown) * (1 - Math.exp(-dt * 6));
		}
		this.routeExcite[plane.route] = Math.max(this.routeExcite[plane.route] ?? 0, this.excite[index]);
		return this.excite[index];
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
		this.routeExcite.fill(0);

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
				this.excite[index] = 0;
				if (plane.wait <= 0) this.pulse(path, plane, "from");
				continue;
			}

			let extra = opts.pace ? opts.pace(plane, index, dt) : 1;
			if (opts.pointerEmphasis) extra *= 1 - (opts.pointerEmphasis.slow ?? 0.75) * this.exciteOf(plane, index, path, dt);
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

		if (this.plain()) {
			// all alike: one stroke for the lot
			ctx.globalAlpha = opts.routeAlpha;
			ctx.beginPath();
			for (const path of paths) for (let k = -1; k <= 1; k++) this.trace(ctx, path, 0, path.length, k * worldWidth);
			ctx.stroke();
		} else {
			paths.forEach((path, i) => {
				const { fade, add } = this.routeLookOf(i);
				const alpha = opts.routeAlpha * fade + add;
				if (alpha < 0.003) return;
				ctx.globalAlpha = Math.min(1, alpha);
				ctx.beginPath();
				for (let k = -1; k <= 1; k++) this.trace(ctx, path, 0, path.length, k * worldWidth);
				ctx.stroke();
			});
		}

		for (const plane of this.planes) {
			if (plane.wait > 0) continue;
			const path = paths[plane.route];
			const flown = plane.progress * path.length;
			const [start, end] = plane.reverse ? [path.length - flown, path.length] : [0, flown];
			const { fade, add } = this.routeLookOf(plane.route);

			// the whole route faintly, then the part flown
			ctx.globalAlpha = Math.min(1, (opts.activeRouteAlpha * 0.4 * fade + add * 0.5) * plane.alpha);
			ctx.beginPath();
			for (let k = -1; k <= 1; k++) this.trace(ctx, path, 0, path.length, k * worldWidth);
			ctx.stroke();

			ctx.globalAlpha = Math.min(1, (opts.activeRouteAlpha * fade + add) * plane.alpha);
			ctx.beginPath();
			for (let k = -1; k <= 1; k++) this.trace(ctx, path, start, end, k * worldWidth);
			ctx.stroke();
		}
	}

	/** Every route looks the same this frame (nothing singled out, nothing near the pointer, no `routeLook`). */
	private plain() {
		if (this.opts.routeLook) return false;
		for (let i = 0; i < this.routes.length; i++) {
			if (this.fade[i] !== 1 || this.add[i] !== 0 || (this.routeExcite[i] ?? 0) > 0) return false;
		}
		return true;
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

		const emphasisOn = opts.pointerEmphasis;
		const ring = emphasisOn ? emphasisOn.ring !== false : false;

		this.planes.forEach((plane, index) => {
			if (plane.wait > 0) return;
			const path = paths[plane.route];
			const travelled = plane.progress * path.length;

			samplePath(path, alongOf(path, plane), scratch);
			const heading = scratch.heading + (plane.reverse ? Math.PI : 0);
			const headX = scratch.x;
			const headY = scratch.y;
			const alpha = plane.alpha * (this.fade[plane.route] ?? 1);

			let emphasis = emphasisOn ? (this.excite[index] ?? 0) : 0;
			let ox = 0;
			let oy = 0;
			if (emphasisOn) {
				// off to its side, along the path's normal
				const distance = emphasis * (emphasisOn.nudge ?? 5) * (this.sideShown[index] ?? 0);
				ox = -Math.sin(heading) * distance;
				oy = Math.cos(heading) * distance;
			}
			if (opts.planeLook) {
				const look = opts.planeLook(plane, index, { x: headX, y: headY, heading });
				if (look) {
					emphasis = look.emphasis ?? emphasis;
					ox = look.offsetX ?? ox;
					oy = look.offsetY ?? oy;
				}
			}

			const gap = Math.max(3, opts.planeScale * 2.5);
			const steps = Math.floor((opts.trailLength * (1 + emphasis * 0.6)) / gap);
			ctx.fillStyle = opts.planeColor;
			for (let i = 1; i <= steps; i++) {
				const back = travelled - opts.planeScale * 5 - i * gap;
				if (back < 0) break;
				samplePath(path, plane.reverse ? path.length - back : back, scratch);
				ctx.globalAlpha = Math.min(1, (1 - i / (steps + 1)) * 0.7 * (1 + emphasis * 0.7) * alpha);
				const ty = (scratch.y + oy) * dpr;
				forEachWorldCopy(layout, scratch.x + ox, margin, (x) => {
					ctx.fillRect(Math.round(x * dpr - px / 2), Math.round(ty - px / 2), px, px);
				});
			}

			const y = (headY + oy) * dpr;
			forEachWorldCopy(layout, headX + ox, margin, (x) => {
				this.sprites.draw(ctx, x * dpr, y, heading, alpha);
				if (emphasis > 0.02 && (ring || opts.planeLook)) {
					const size = px * 9 + emphasis * px * 3;
					ctx.strokeStyle = opts.planeColor;
					ctx.globalAlpha = Math.min(1, emphasis * 0.65 * alpha);
					ctx.lineWidth = 1;
					ctx.strokeRect(Math.round(x * dpr - size / 2) + 0.5, Math.round(y - size / 2) + 0.5, size, size);
				}
			});
		});
		ctx.globalAlpha = 1;
	}

	/** An airport (`airport:KEY`), a plane (as its route, or `plane:INDEX`; see `planeHitRadius`) or a route (`route:FROM-TO`) under a point. */
	hitTest(x: number, y: number, { layout }: FrameState): string | null {
		this.buildPaths(layout);
		for (const [key, [lon, lat]] of Object.entries(this.airports)) {
			const [ax, ay] = layout.project(lon, lat);
			let hit = false;
			forEachWorldCopy(layout, ax, 20, (px) => (hit ||= Math.hypot(px - x, ay - y) < 11));
			if (hit) return `airport:${key}`;
		}

		const plane = this.planeAt(x, y, layout);
		if (plane !== null) {
			if (this.opts.planeHits === "plane") return `plane:${plane}`;
			const path = this.paths[this.planes[plane].route];
			return `route:${path.from}-${path.to}`;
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

	/** The nearest flying plane within `planeHitRadius` of a point, by index. Measured on its path, before any nudge. */
	private planeAt(x: number, y: number, layout: Layout): number | null {
		let best: number | null = null;
		let bestDistance = this.opts.planeHitRadius;
		if (bestDistance <= 0) return null;
		this.planes.forEach((plane, index) => {
			if (plane.wait > 0 || plane.alpha < 0.3) return;
			const path = this.paths[plane.route];
			samplePath(path, alongOf(path, plane), this.scratch);
			const { dx, dy } = this.offsetFrom(this.scratch.x, this.scratch.y, { x, y }, layout.worldWidth);
			const d = Math.hypot(dx, dy);
			if (d < bestDistance) {
				bestDistance = d;
				best = index;
			}
		});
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
