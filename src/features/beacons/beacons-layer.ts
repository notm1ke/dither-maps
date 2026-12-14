import type { DitherMap, FrameState, MapLayer } from "../../engine";
import { fadeToward, type Fade } from "../../fade";
import { forEachWorldCopy } from "../../geo";
import { applyOptions } from "../../options";

export type Beacon = {
	id: string;
	lon: number;
	lat: number;
	label?: string;
	/** the core square's color, in place of the layer's */
	color?: string;
};

export type BeaconsOptions = {
	id?: string;
	/** the core square */
	color?: string;
	/** the pulsing ring; the core's color by default */
	ringColor?: string;
	/** side of the core square, CSS pixels */
	size?: number;
	/** how far the ring grows past the core, CSS pixels */
	reach?: number;
	/** seconds per ring */
	period?: number;
	/** seconds a beacon takes to fade in or out (default 0.4), each way, or rates with `curve: "exp"` */
	fade?: Fade;
	/** the label's font; the canvas's inherited font family at 13px by default */
	font?: string;
	/** behind the label so it reads over anything */
	labelShadow?: string;
};

type Shown = { beacon: Beacon; amount: number; leaving: boolean };

/** what an option goes back to when it's not given */
const DEFAULTS = { color: "#f3eeff", size: 6, reach: 30, period: 2.2, fade: 0.4, labelShadow: "rgba(0, 0, 0, 0.9)" };

/**
 * "You are here" markers: a square with a ring pulsing out of it and a label that flips to the left near the right edge.
 * Beacons fade in when added and out when removed. Under reduced motion the ring holds still.
 */
export class BeaconsLayer implements MapLayer {
	readonly id: string;
	private map: DitherMap | null = null;
	private shown = new Map<string, Shown>();
	private opts: Required<Omit<BeaconsOptions, "id" | "ringColor" | "font">> & Pick<BeaconsOptions, "ringColor" | "font">;

	constructor(beacons: Beacon[] = [], opts: BeaconsOptions = {}) {
		this.id = opts.id ?? "beacons";
		this.opts = applyOptions({ ...DEFAULTS }, opts, DEFAULTS);
		for (const beacon of beacons) this.shown.set(beacon.id, { beacon, amount: 1, leaving: false });
	}

	attach(map: DitherMap) {
		this.map = map;
	}

	detach() {
		this.map = null;
	}

	setOptions(opts: Partial<BeaconsOptions>) {
		applyOptions(this.opts, opts, DEFAULTS);
		this.map?.invalidate(this.id);
	}

	/** Replaces the beacons: new ones fade in, missing ones fade out. */
	set(beacons: Beacon[]) {
		const next = new Set(beacons.map((b) => b.id));
		for (const [id, shown] of this.shown) if (!next.has(id)) shown.leaving = true;
		for (const beacon of beacons) {
			const old = this.shown.get(beacon.id);
			this.shown.set(beacon.id, { beacon, amount: old?.amount ?? 0, leaving: false });
		}
		this.map?.invalidate(this.id);
	}

	update(state: FrameState) {
		let fading = false;
		for (const [id, shown] of this.shown) {
			shown.amount = fadeToward(shown.amount, shown.leaving ? 0 : 1, state.dt, this.opts.fade, state.frozen);
			if (shown.leaving && shown.amount === 0) this.shown.delete(id);
			else if (shown.amount < 1 || shown.leaving) fading = true;
		}
		// the ring pulses for as long as there's a beacon, except under reduced motion
		return fading || (!state.frozen && this.shown.size > 0);
	}

	draw(ctx: CanvasRenderingContext2D, state: FrameState) {
		if (this.shown.size === 0) return;
		const { layout } = state;
		const { opts } = this;
		const { dpr } = layout;
		const phase = state.frozen ? 0.35 : (state.time % opts.period) / opts.period;

		// whole device pixels, so the squares stay crisp
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		const core = Math.round(opts.size * dpr);
		const ring = Math.round((opts.size + 2 + phase * opts.reach) * dpr);
		const line = Math.max(1, Math.round(dpr));
		ctx.font = opts.font ?? `${Math.round(13 * dpr)}px ${getComputedStyle(state.map.canvas).fontFamily || "sans-serif"}`;
		ctx.textBaseline = "middle";

		for (const { beacon, amount } of this.shown.values()) {
			const [x, y] = layout.project(beacon.lon, beacon.lat);
			const color = beacon.color ?? opts.color;
			const labelWidth = beacon.label ? ctx.measureText(beacon.label).width / dpr : 0;

			forEachWorldCopy(layout, x, 160, (px) => {
				const cx = Math.round(px * dpr);
				const cy = Math.round(y * dpr);

				ctx.strokeStyle = opts.ringColor ?? color;
				ctx.lineWidth = line;
				ctx.globalAlpha = amount * (1 - phase) * 0.7;
				ctx.strokeRect(cx - Math.round(ring / 2) + 0.5, cy - Math.round(ring / 2) + 0.5, ring, ring);

				ctx.globalAlpha = amount;
				ctx.fillStyle = color;
				ctx.fillRect(cx - Math.round(core / 2), cy - Math.round(core / 2), core, core);

				if (beacon.label) {
					const right = px + 16 + labelWidth + 12 < layout.width;
					ctx.textAlign = right ? "left" : "right";
					ctx.shadowColor = opts.labelShadow;
					ctx.shadowBlur = 6 * dpr;
					ctx.fillText(beacon.label, cx + (right ? 16 : -16) * dpr, cy);
					ctx.shadowBlur = 0;
				}
			});
		}
		ctx.globalAlpha = 1;
		ctx.textAlign = "left";
	}

	hitTest(x: number, y: number, { layout }: FrameState): string | null {
		for (const { beacon, leaving } of this.shown.values()) {
			if (leaving) continue;
			const [bx, by] = layout.project(beacon.lon, beacon.lat);
			let hit = false;
			forEachWorldCopy(layout, bx, 20, (px) => (hit ||= Math.max(Math.abs(px - x), Math.abs(by - y)) <= this.opts.size / 2 + 8));
			if (hit) return beacon.id;
		}
		return null;
	}
}
