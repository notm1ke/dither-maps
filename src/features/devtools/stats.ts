import type { FrameReport, Hit, HitReport } from "../../engine";

/** Rates and averages cover the last second. */
const WINDOW_MS = 1000;

export type DevtoolsSnapshot = {
	/** frames drawn in the last second: 0 when the map is idle */
	fps: number;
	/** frames drawn since it started watching */
	frames: number;
	/** milliseconds per frame over the last second (the latest frame's when idle) */
	frameMs: number;
	/** the slowest frame in the last second */
	maxFrameMs: number;
	/** milliseconds per frame spent shading the land */
	landMs: number;
	/** how many frames built the layout again, and shaded the land from scratch, since it started */
	rebuilds: number;
	reshades: number;
	/** what asked for the frames of the last second, most first */
	causes: Array<{ cause: string; count: number }>;
	/** what asked for the next frame after the latest; empty when the map went idle */
	awake: string[];
	/** the latest frame: when (`performance.now()`) and why */
	last: { at: number; causes: string[] } | null;
	/** milliseconds per frame for each layer, in draw order */
	layers: Array<{ id: string; updateMs: number; drawMs: number; awake: boolean }>;
	hits: { perSecond: number; ms: number; last: Hit | null; total: number };
};

/** Collects frame and hit reports and sums them up. Knows nothing of the DOM, so it can be tested and logged. */
export class DevtoolsStats {
	private frames: FrameReport[] = [];
	private hits: Array<{ at: number; ms: number }> = [];
	private latest: FrameReport | null = null;
	private lastHit: HitReport | null = null;
	private count = 0;
	private hitCount = 0;
	private rebuilds = 0;
	private reshades = 0;

	/** `ignore`: layer ids to leave out (the devtools layer itself) */
	constructor(private ignore: ReadonlySet<string> = new Set()) {}

	addFrame(frame: FrameReport) {
		// dropped as they age, not only when read: a folded panel never reads, and a drifting map adds 60 a second
		while (this.frames.length && this.frames[0].at <= frame.at - WINDOW_MS) this.frames.shift();
		this.frames.push(frame);
		this.latest = frame;
		this.count++;
		if (frame.rebuilt) this.rebuilds++;
		if (frame.reshaded) this.reshades++;
	}

	/** `at`: when it happened (`performance.now()`) */
	addHit(report: HitReport, at: number) {
		while (this.hits.length && this.hits[0].at <= at - WINDOW_MS) this.hits.shift();
		this.hits.push({ at, ms: report.ms });
		this.lastHit = report;
		this.hitCount++;
	}

	snapshot(now: number): DevtoolsSnapshot {
		const since = now - WINDOW_MS;
		this.frames = this.frames.filter((f) => f.at > since);
		this.hits = this.hits.filter((h) => h.at > since);
		const recent = this.frames.length ? this.frames : this.latest ? [this.latest] : [];
		const average = (pick: (f: FrameReport) => number) => (recent.length ? recent.reduce((sum, f) => sum + pick(f), 0) / recent.length : 0);

		const counts = new Map<string, number>();
		for (const frame of this.frames) for (const cause of frame.causes) counts.set(cause, (counts.get(cause) ?? 0) + 1);

		const layerTimes = new Map<string, { update: number; draw: number; n: number }>();
		for (const frame of recent) {
			for (const layer of frame.layers) {
				if (this.ignore.has(layer.id)) continue;
				const t = layerTimes.get(layer.id) ?? { update: 0, draw: 0, n: 0 };
				t.update += layer.updateMs;
				t.draw += layer.drawMs;
				t.n++;
				layerTimes.set(layer.id, t);
			}
		}
		const awake = (this.latest?.awake ?? []).filter((id) => !this.ignore.has(id));
		const isAwake = new Set(awake);

		return {
			fps: this.frames.length,
			frames: this.count,
			frameMs: average((f) => f.ms),
			maxFrameMs: recent.reduce((max, f) => Math.max(max, f.ms), 0),
			landMs: average((f) => f.landMs),
			rebuilds: this.rebuilds,
			reshades: this.reshades,
			causes: [...counts].map(([cause, count]) => ({ cause, count })).sort((a, b) => b.count - a.count),
			awake,
			last: this.latest ? { at: this.latest.at, causes: this.latest.causes } : null,
			layers: [...layerTimes].map(([id, t]) => ({ id, updateMs: t.update / t.n, drawMs: t.draw / t.n, awake: isAwake.has(id) })),
			hits: {
				perSecond: this.hits.length,
				ms: this.hits.length ? this.hits.reduce((sum, h) => sum + h.ms, 0) / this.hits.length : (this.lastHit?.ms ?? 0),
				last: this.lastHit?.hit ?? null,
				total: this.hitCount,
			},
		};
	}
}
