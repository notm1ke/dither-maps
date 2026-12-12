import { hexToRgb } from "../../color";
import type { DitherMap } from "../../engine";
import type { LonLat } from "../../geo";
import type { DevtoolsOptions } from "./devtools-layer";
import type { DevtoolsSnapshot } from "./stats";

/** The recent past, one sample a tick, oldest first. */
export type History = { fps: number[]; frameMs: number[]; hits: number[] };

/** Everything the panel shows, read fresh on each tick. */
export type PanelInput = {
	map: DitherMap;
	stats: DevtoolsSnapshot;
	now: number;
	pointer: { x: number; y: number; at: LonLat | null } | null;
};

type Spark = keyof History;
export type PanelRow = { label: string; value: string; spark?: Spark };
export type PanelModel = {
	status: "drawing" | "idle" | "paused";
	fps: number;
	sections: Array<{ title: string; rows: PanelRow[] }>;
	layers: Array<{ id: string; update: string; draw: string; awake: boolean }>;
};

const ms = (n: number) => (n < 0.05 ? "<.1" : n < 10 ? n.toFixed(1) : String(Math.round(n)));
const deg = (n: number) => `${n.toFixed(1)}°`;
const ago = (seconds: number) => (seconds < 1 ? "just now" : seconds < 60 ? `${seconds.toFixed(1)}s ago` : `${Math.round(seconds / 60)}m ago`);

/** What the panel says, as data: the DOM below only lays it out, and tests read this. */
export const panelModel = ({ map, stats, now, pointer }: PanelInput): PanelModel => {
	const layout = map.currentLayout;
	const status = !map.isVisible ? "paused" : stats.awake.length ? "drawing" : "idle";
	const { zoom, centerLon, centerLat } = map.camera;
	const style = map.style;
	const { hits } = stats;

	return {
		status,
		fps: stats.fps,
		sections: [
			{
				title: "frames",
				rows: [
					{ label: "fps", value: String(stats.fps), spark: "fps" },
					{ label: "cost", value: `${ms(stats.frameMs)} ms`, spark: "frameMs" },
					{
						label: "state",
						value: status === "paused" ? "off screen" : status === "drawing" ? stats.awake.join(", ") : map.isFrozen ? "idle · reduced motion" : "idle",
					},
					{ label: "why", value: stats.causes.length ? stats.causes.map((c) => `${c.cause} ${c.count}`).join(" · ") : "—" },
					{ label: "last", value: stats.last ? `${ago((now - stats.last.at) / 1000)} · ${stats.last.causes.join(", ")}` : "—" },
				],
			},
			{
				title: "map",
				rows: [
					{ label: "renderer", value: layout ? `${map.rendererKind} · ${Math.round(layout.width)}×${Math.round(layout.height)}` : map.rendererKind },
					// two decimals: a fractional ratio (1.25, 1.75 from browser zoom) is worth seeing exactly
					{ label: "dpr", value: layout ? layout.dpr.toFixed(2) : "—" },
					{ label: "land", value: `${ms(stats.landMs)} ms` },
					{ label: "style", value: `px ${style.pixelSize} · bayer ${style.bayer} · noise ${+style.noiseSpeed.toFixed(2)}` },
					{ label: "frames", value: `${stats.frames} · layout ${stats.rebuilds} · shade ${stats.reshades}` },
				],
			},
			{
				title: "view",
				rows: [
					{ label: "camera", value: `${zoom.toFixed(2)}× · ${deg(centerLon)}, ${deg(centerLat)}` },
					{
						label: "cursor",
						value: pointer ? `${Math.round(pointer.x)}, ${Math.round(pointer.y)}${pointer.at ? ` · ${deg(pointer.at[0])}, ${deg(pointer.at[1])}` : ""}` : "—",
					},
				],
			},
			{
				title: "hits",
				rows: [
					{ label: "rate", value: hits.total ? `${hits.perSecond}/s · ${ms(hits.ms)} ms` : "—", spark: "hits" },
					{ label: "last", value: hits.last ? `${hits.last.layer}: ${hits.last.id}` : "—" },
				],
			},
		],
		layers: stats.layers.map((l) => ({ id: l.id, update: ms(l.updateMs), draw: ms(l.drawMs), awake: l.awake })),
	};
};

// ---- the look

const SURFACE = "rgba(18, 18, 18, 0.92)";
const VALUE = "#ececef";
const LABEL = "#8e8e96";
const HEADING = "#5f5f68";
const IDLE = "#6b6b73";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** The map's land color, lifted toward white until it reads on the dark panel (a light page's land is dark). */
export const readableAccent = (color: string) => {
	if (!/^#[0-9a-f]{3,8}$/i.test(color)) return "#b19eef";
	let [r, g, b] = hexToRgb(color);
	const luminance = () => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
	for (let i = 0; i < 8 && luminance() < 0.5; i++) {
		r += (255 - r) * 0.25;
		g += (255 - g) * 0.25;
		b += (255 - b) * 0.25;
	}
	return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
};

/**
 * A sparkline in the map's own idiom: a column per sample, a solid pixel on top and a checkerboard below, drawn in
 * whole device pixels so it stays crisp.
 */
const drawSpark = (canvas: HTMLCanvasElement, values: number[], floor: number, color: string) => {
	const columns = Number(canvas.dataset.columns);
	const cssHeight = Number(canvas.dataset.height);
	const unit = Math.max(1, Math.round(typeof devicePixelRatio === "number" ? devicePixelRatio : 1));
	const width = columns * 2 * unit;
	const height = cssHeight * unit;
	if (canvas.width !== width) canvas.width = width;
	if (canvas.height !== height) canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	ctx.clearRect(0, 0, width, height);
	ctx.fillStyle = color;

	const recent = values.slice(-columns);
	const top = Math.max(floor, ...recent);
	const rows = cssHeight;
	recent.forEach((value, i) => {
		const x = (columns - recent.length + i) * 2;
		const lit = value > 0 ? Math.max(1, Math.round((value / top) * rows)) : 0;
		for (let row = 0; row < lit; row++) {
			const y = rows - 1 - row;
			for (let dx = 0; dx < 2; dx++) {
				// the top pixel of a column is solid; below it, every other pixel, as a 50% dither
				if (row === lit - 1 || (x + dx + y) % 2 === 0) ctx.fillRect((x + dx) * unit, y * unit, unit, unit);
			}
		}
		// a resting baseline, so an idle stretch reads as zero rather than missing
		if (!lit) {
			ctx.globalAlpha = 0.35;
			ctx.fillRect(x * unit, (rows - 1) * unit, unit, unit);
			ctx.globalAlpha = 1;
		}
	});
};

const FLOORS: Record<Spark, number> = { fps: 60, frameMs: 4, hits: 10 };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration> = {}, text?: string) => {
	const node = document.createElement(tag);
	Object.assign(node.style, style);
	if (text !== undefined) node.textContent = text;
	return node;
};

const sparkCanvas = (columns: number, height: number) => {
	const canvas = el("canvas", { width: `${columns * 2}px`, height: `${height}px`, imageRendering: "pixelated", display: "block", flex: "none" });
	canvas.dataset.columns = String(columns);
	canvas.dataset.height = String(height);
	return canvas;
};

type Placement = Record<NonNullable<DevtoolsOptions["corner"]>, Partial<CSSStyleDeclaration>>;
const PLACE: Placement = {
	"top-left": { top: "8px", left: "8px" },
	"top-right": { top: "8px", right: "8px" },
	"bottom-left": { bottom: "8px", left: "8px" },
	"bottom-right": { bottom: "8px", right: "8px" },
};

/**
 * The panel over the map, in plain DOM: a pill with the frame rate and its sparkline, which opens into sections. It's
 * absolutely positioned, so its parent needs a position (the React wrapper has one). Updating it never touches the map,
 * so it can't cause the redraws it counts.
 */
export const createPanel = (parent: HTMLElement) => {
	let open = false;
	const root = el("div", {
		position: "absolute",
		zIndex: "10",
		boxSizing: "border-box",
		maxHeight: "calc(100% - 16px)",
		overflow: "auto",
		background: SURFACE,
		border: "1px solid rgba(255, 255, 255, 0.08)",
		borderRadius: "8px",
		boxShadow: "0 4px 16px rgba(0, 0, 0, 0.35)",
		backdropFilter: "blur(6px)",
		color: VALUE,
		font: `11px/1.35 ${MONO}`,
		fontVariantNumeric: "tabular-nums",
	});

	// the pill: always shown, and the toggle
	const head = el("button", {
		display: "flex",
		alignItems: "center",
		gap: "8px",
		width: "100%",
		padding: "5px 9px",
		border: "0",
		background: "transparent",
		color: "inherit",
		font: "inherit",
		cursor: "pointer",
		textAlign: "left",
	});
	head.type = "button";
	head.title = "dither-maps devtools";
	const dot = el("span", { width: "6px", height: "6px", borderRadius: "1px", flex: "none" });
	const fps = el("span", { fontSize: "13px", fontWeight: "600", minWidth: "2ch", textAlign: "right" });
	const fpsUnit = el("span", { fontSize: "10px", color: LABEL, letterSpacing: "0.04em" }, "FPS");
	const pillSpark = sparkCanvas(30, 14);
	const chevron = el("span", { marginLeft: "auto", color: HEADING, fontSize: "10px" });
	head.append(dot, fps, fpsUnit, pillSpark, chevron);

	const body = el("div", { padding: "0 10px 7px", width: "236px", boxSizing: "content-box" });
	root.append(head, body);
	parent.append(root);

	const sparks = new Map<string, HTMLCanvasElement>();
	const sparkFor = (key: string) => {
		let canvas = sparks.get(key);
		if (!canvas) sparks.set(key, (canvas = sparkCanvas(40, 12)));
		return canvas;
	};

	const setOpen = (next: boolean) => {
		open = next;
		body.style.display = open ? "block" : "none";
		chevron.textContent = open ? "▾" : "";
	};
	head.addEventListener("click", () => setOpen(!open));
	setOpen(false);

	return {
		place(corner: keyof Placement) {
			for (const side of ["top", "right", "bottom", "left"] as const) root.style[side] = "";
			Object.assign(root.style, PLACE[corner]);
		},
		setOpen,
		show(model: PanelModel, history: History, landColor: string) {
			const accent = readableAccent(landColor);
			dot.style.background = model.status === "drawing" ? accent : model.status === "idle" ? IDLE : "transparent";
			dot.style.boxShadow = model.status === "paused" ? `inset 0 0 0 1px ${IDLE}` : "none";
			fps.textContent = String(model.fps);
			fps.style.color = accent;
			drawSpark(pillSpark, history.fps, FLOORS.fps, accent);
			if (!open) return;

			const parts: HTMLElement[] = [];
			for (const section of model.sections) {
				parts.push(heading(section.title));
				for (const row of section.rows) {
					const line = el("div", { display: "flex", alignItems: "center", gap: "8px", minHeight: "15px" });
					line.append(el("span", { color: LABEL, width: "56px", flex: "none" }, row.label));
					if (row.spark) {
						const canvas = sparkFor(row.spark);
						drawSpark(canvas, history[row.spark], FLOORS[row.spark], accent);
						line.append(canvas);
					}
					line.append(el("span", { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: "0" }, row.value));
					parts.push(line);
				}
			}
			if (model.layers.length) {
				const title = heading("layers");
				title.append(el("span", { marginLeft: "auto", width: "44px", textAlign: "right" }, "update"), el("span", { width: "40px", textAlign: "right" }, "draw"));
				parts.push(title);
				for (const layer of model.layers) {
					const line = el("div", { display: "flex", alignItems: "center", gap: "6px", minHeight: "15px" });
					line.append(
						el("span", { width: "6px", height: "6px", borderRadius: "1px", flex: "none", background: layer.awake ? accent : "transparent" }),
						el("span", { color: LABEL, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: "0", flex: "1" }, layer.id),
						el("span", { width: "44px", textAlign: "right" }, layer.update),
						el("span", { width: "40px", textAlign: "right" }, layer.draw),
					);
					line.title = layer.awake ? `${layer.id} is animating: it keeps the map drawing` : layer.id;
					parts.push(line);
				}
			}
			body.replaceChildren(...parts);
		},
		remove() {
			root.remove();
		},
	};
};

const heading = (title: string) =>
	el(
		"div",
		{
			display: "flex",
			gap: "6px",
			marginTop: "6px",
			paddingTop: "4px",
			borderTop: "1px solid rgba(255, 255, 255, 0.06)",
			color: HEADING,
			fontSize: "9.5px",
			letterSpacing: "0.08em",
			textTransform: "uppercase",
		},
		title,
	);
