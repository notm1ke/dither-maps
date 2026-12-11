import type { DitherMap, FrameState, MapLayer } from "../engine";
import { forEachWorldCopy } from "../geo";

export type Pin = {
	id: string;
	lon: number;
	lat: number;
	label?: string;
	/** a filled square (default) or a square outline */
	shape?: "square" | "outline";
	/** side of the square, CSS pixels (default 5) */
	size?: number;
	/** 0 to 1 */
	alpha?: number;
	/** when labels collide the lower number wins (default 0) */
	priority?: number;
	/** a ring pulses out of it continuously: a "you are here" marker */
	beacon?: boolean;
	/** its color, in place of the layer's ink */
	color?: string;
};

export type PinsOptions = {
	id?: string;
	/** pins and labels */
	ink?: string;
	/** a ring around pins and an outline around labels so they read over the land and arcs: usually the page background. `null` for none. */
	halo?: string | null;
	font?: string;
	/** seconds a `pulse` lasts */
	pulseSeconds?: number;
	/** seconds per beacon ring */
	beaconSeconds?: number;
	/** how close (CSS pixels) a point has to be to a pin to hit it */
	hitTolerance?: number;
	labels?: boolean;
};

type Placed = { pin: Pin; x: number; y: number; size: number; alpha: number };

/** Square pins with labels that skip any that would collide, a one-off pulse (`pulse(id)`) and an always-on beacon. */
export class PinsLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private pins: Pin[] = [];
	private pulses = new Map<string, number>();
	private opts: Required<Omit<PinsOptions, "id">>;
	private time = 0;

	constructor(pins: Pin[] = [], opts: PinsOptions = {}) {
		this.id = opts.id ?? "pins";
		this.opts = {
			ink: "#ffffff",
			halo: "#000000",
			font: "500 11px ui-monospace, SFMono-Regular, Menlo, monospace",
			pulseSeconds: 1.6,
			beaconSeconds: 2.2,
			hitTolerance: 6,
			labels: true,
			...opts,
		};
		this.pins = pins;
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	set(pins: Pin[]) {
		this.pins = pins;
		this.map?.invalidate();
	}

	get items(): readonly Pin[] {
		return this.pins;
	}

	setOptions(opts: Partial<PinsOptions>) {
		Object.assign(this.opts, opts);
		this.map?.invalidate();
	}

	/** A ring flashes out of the pin once (a plane left or landed). */
	pulse(id: string) {
		this.pulses.set(id, this.time);
		this.map?.invalidate();
	}

	update(state: FrameState) {
		this.time = state.time;
		if (state.frozen) return false;
		for (const [id, at] of this.pulses) {
			if (state.time - at > this.opts.pulseSeconds) this.pulses.delete(id);
		}
		return this.pulses.size > 0 || this.pins.some((p) => p.beacon);
	}

	private place(state: FrameState): Placed[] {
		const { layout } = state;
		const placed: Placed[] = [];
		for (const pin of this.pins) {
			const [x, y] = layout.project(pin.lon, pin.lat);
			if (y < -40 || y > layout.height + 40) continue;
			const size = pin.size ?? 5;
			forEachWorldCopy(layout, x, 40, (px) => placed.push({ pin, x: px, y, size, alpha: pin.alpha ?? 1 }));
		}
		return placed;
	}

	draw(ctx: CanvasRenderingContext2D, state: FrameState) {
		const { opts } = this;
		const placed = this.place(state);

		for (const p of placed) {
			const color = p.pin.color ?? opts.ink;
			const left = Math.round(p.x - p.size / 2);
			const top = Math.round(p.y - p.size / 2);

			const age = state.time - (this.pulses.get(p.pin.id) ?? -Infinity);
			const glow = Math.max(0, 1 - age / opts.pulseSeconds);
			if (glow > 0) {
				const ring = p.size + (1 - glow) * 18;
				ctx.strokeStyle = color;
				ctx.globalAlpha = glow * 0.6 * p.alpha;
				ctx.lineWidth = 1;
				ctx.strokeRect(Math.round(p.x - ring / 2) + 0.5, Math.round(p.y - ring / 2) + 0.5, ring, ring);
			}

			if (p.pin.beacon) {
				const phase = state.frozen ? 0.35 : (state.time % opts.beaconSeconds) / opts.beaconSeconds;
				const ring = p.size + 3 + phase * 30;
				ctx.strokeStyle = color;
				ctx.globalAlpha = (1 - phase) * 0.7 * p.alpha;
				ctx.lineWidth = 1;
				ctx.strokeRect(Math.round(p.x - ring / 2) + 0.5, Math.round(p.y - ring / 2) + 0.5, ring, ring);
			}

			// a ring in the page color keeps them legible over land and arcs
			if (opts.halo) {
				ctx.globalAlpha = p.alpha;
				ctx.fillStyle = opts.halo;
				ctx.fillRect(left - 2, top - 2, p.size + 4, p.size + 4);
			}

			ctx.globalAlpha = p.alpha * (0.85 + 0.15 * glow);
			if (p.pin.shape === "outline") {
				ctx.strokeStyle = color;
				ctx.lineWidth = 1;
				ctx.strokeRect(left - 1.5, top - 1.5, p.size + 3, p.size + 3);
			} else {
				ctx.fillStyle = color;
				ctx.fillRect(left, top, p.size, p.size);
			}
		}

		if (opts.labels) this.drawLabels(ctx, placed);
		ctx.globalAlpha = 1;
	}

	/** In priority order, skipping any that would land on one already placed. */
	private drawLabels(ctx: CanvasRenderingContext2D, placed: Placed[]) {
		const { opts } = this;
		ctx.font = opts.font;
		ctx.textBaseline = "middle";
		ctx.textAlign = "left";
		ctx.lineJoin = "round";

		const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
		const sorted = placed.filter((p) => p.pin.label).sort((a, b) => (a.pin.priority ?? 0) - (b.pin.priority ?? 0));
		for (const p of sorted) {
			const label = p.pin.label!;
			const width = ctx.measureText(label).width;
			const x = p.x + p.size / 2 + 6;
			const y = p.y - p.size / 2 - 4;
			const box = { x0: x - 2, y0: y - 8, x1: x + width + 2, y1: y + 8 };
			if (taken.some((t) => box.x0 < t.x1 && box.x1 > t.x0 && box.y0 < t.y1 && box.y1 > t.y0)) continue;
			taken.push(box);

			ctx.globalAlpha = p.alpha;
			if (opts.halo) {
				ctx.lineWidth = 3;
				ctx.strokeStyle = opts.halo;
				ctx.strokeText(label, x, y);
			}
			ctx.fillStyle = p.pin.color ?? opts.ink;
			ctx.fillText(label, x, y);
		}
	}

	hitTest(x: number, y: number, state: FrameState): string | null {
		let best: string | null = null;
		let bestDistance = Infinity;
		for (const p of this.place(state)) {
			const reach = p.size / 2 + this.opts.hitTolerance;
			const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
			if (d <= reach && d < bestDistance) {
				best = p.pin.id;
				bestDistance = d;
			}
		}
		return best;
	}
}
