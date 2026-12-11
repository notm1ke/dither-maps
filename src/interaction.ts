import type { DitherMap, Hit } from "./engine";
import type { LonLat } from "./geo";

export type InteractionOptions = {
	/** drag to pan (default true) */
	pan?: boolean;
	/** wheel to zoom (default true) */
	zoom?: boolean;
	/** how much one wheel notch zooms (default 1) */
	zoomSpeed?: number;
	/** what's under the pointer changed (`null`: nothing). `at` is where, in longitude and latitude. */
	onHover?: (hit: Hit | null, at: LonLat | null) => void;
	/** a click that wasn't a drag. `hit` is `null` on bare map. */
	onClick?: (hit: Hit | null, at: LonLat | null) => void;
	/** sets `cursor: pointer` over anything hit (default true) */
	cursor?: boolean;
};

const DRAG_THRESHOLD = 4;

/**
 * Mouse and touch on a map: drag to pan, wheel to zoom about the cursor, hover and click through the layers' hit tests.
 * Listens on `element` (default: the map's canvas). Returns a function that removes it all.
 */
export const attachInteraction = (map: DitherMap, opts: InteractionOptions = {}, element: HTMLElement = map.canvas) => {
	const { pan = true, zoom = true, zoomSpeed = 1, cursor = true } = opts;
	let last: { x: number; y: number } | null = null;
	let moved = 0;
	let hoverKey = "";
	let pending = 0;

	if (pan) element.style.touchAction = "none";

	const local = (e: PointerEvent | WheelEvent) => {
		const rect = element.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	};

	const setHover = (hit: Hit | null, at: LonLat | null) => {
		const key = hit ? `${hit.layer}:${hit.id}` : "";
		if (key === hoverKey) return;
		hoverKey = key;
		if (cursor) element.style.cursor = hit ? "pointer" : "";
		opts.onHover?.(hit, at);
	};

	// one hit test per frame however many moves come in: they're not free on detailed shapes
	const hover = (e: PointerEvent) => {
		const { x, y } = local(e);
		cancelAnimationFrame(pending);
		pending = requestAnimationFrame(() => setHover(map.hitTest(x, y), map.unproject(x, y)));
	};

	const down = (e: PointerEvent) => {
		if (e.button !== 0) return;
		last = { x: e.clientX, y: e.clientY };
		moved = 0;
		element.setPointerCapture(e.pointerId);
	};
	const move = (e: PointerEvent) => {
		if (!last) {
			if (e.pointerType !== "touch") hover(e);
			return;
		}
		const dx = e.clientX - last.x;
		const dy = e.clientY - last.y;
		moved += Math.abs(dx) + Math.abs(dy);
		if (pan && moved > DRAG_THRESHOLD) {
			setHover(null, null);
			if (cursor) element.style.cursor = "grabbing";
			map.panBy(dx, dy);
		}
		last = { x: e.clientX, y: e.clientY };
	};
	const up = (e: PointerEvent) => {
		const wasClick = last !== null && moved <= DRAG_THRESHOLD;
		last = null;
		if (cursor && element.style.cursor === "grabbing") element.style.cursor = "";
		if (!wasClick || e.type === "pointercancel") return;
		const { x, y } = local(e);
		opts.onClick?.(map.hitTest(x, y), map.unproject(x, y));
	};
	const leave = () => {
		cancelAnimationFrame(pending);
		if (!last) setHover(null, null);
	};
	const wheel = (e: WheelEvent) => {
		e.preventDefault();
		const { x, y } = local(e);
		// pixels, lines or pages: a line is about 16 pixels
		const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
		map.zoomAt(x, y, Math.exp(-delta * 0.0015 * zoomSpeed));
	};

	element.addEventListener("pointerdown", down);
	element.addEventListener("pointermove", move);
	element.addEventListener("pointerup", up);
	element.addEventListener("pointercancel", up);
	element.addEventListener("pointerleave", leave);
	if (zoom) element.addEventListener("wheel", wheel, { passive: false });

	return () => {
		cancelAnimationFrame(pending);
		element.removeEventListener("pointerdown", down);
		element.removeEventListener("pointermove", move);
		element.removeEventListener("pointerup", up);
		element.removeEventListener("pointercancel", up);
		element.removeEventListener("pointerleave", leave);
		element.removeEventListener("wheel", wheel);
		if (cursor) element.style.cursor = "";
	};
};
