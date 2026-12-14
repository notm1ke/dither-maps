import type { DitherMap, Hit } from "./engine";
import type { LonLat } from "./geo";

export type PointerType = "mouse" | "pen" | "touch";

export type InteractionOptions = {
	/** drag to pan (default true) */
	pan?: boolean;
	/** wheel to zoom (default true) */
	zoom?: boolean;
	/** how much one wheel notch zooms (default 1) */
	zoomSpeed?: number;
	/** how much more a trackpad pinch (a wheel with ctrl held) zooms than scrolling, per pixel (default 1) */
	pinchSpeed?: number;
	/** wheel zoom eases there at this rate (per second) instead of jumping; 0 (default) jumps */
	smoothing?: number;
	/** which pointers it answers (default all). Leave out `"touch"` and a phone scrolls the page over the map. */
	pointerTypes?: PointerType[];
	/**
	 * Only while this holds: a function, or a media query (`"(hover: hover) and (pointer: fine)"`). When it stops holding,
	 * the hover is cleared and the map flies home. Default: always.
	 */
	enabled?: (() => boolean) | string;
	/** points (CSS pixels in the map's box) to treat as not over the map, for hover, click and `map.pointer`: content laid over it, say */
	ignore?: (x: number, y: number) => boolean;
	/** `cursor: pointer` over anything hit (default true), or only over the hits this returns true for */
	cursor?: boolean | ((hit: Hit) => boolean);
	/** keep what's hovered while dragging instead of clearing it (default false) */
	keepHoverWhileDragging?: boolean;
	/**
	 * Where to follow the pointer from (default: the map's element). `window` when content covers the map and takes its
	 * pointer events: the map still knows where the pointer is (`map.pointer`) and what's under it.
	 */
	trackPointer?: HTMLElement | Window;
	/**
	 * Test again what's under a still pointer after a frame where the view moved or a layer animated, so a plane flying
	 * under it, or the map flying under it, updates the hover. Default false: only when the pointer moves.
	 */
	rehover?: boolean;
	/** what's under the pointer changed (`null`: nothing). `at` is where, in longitude and latitude. */
	onHover?: (hit: Hit | null, at: LonLat | null) => void;
	/** a drag started (`true`) or ended (`false`): a tooltip hides meanwhile, even with `keepHoverWhileDragging` */
	onDrag?: (dragging: boolean) => void;
	/** a click that wasn't a drag. `hit` is `null` on bare map. */
	onClick?: (hit: Hit | null, at: LonLat | null) => void;
};

const DRAG_THRESHOLD = 4;
const SCROLL_SPEED = 0.0015;

/**
 * Mouse and touch on a map: drag to pan, wheel to zoom about the cursor, hover and click through the layers' hit tests.
 * Listens on `element` (default: the map's canvas). Returns a function that removes it all.
 */
export const attachInteraction = (map: DitherMap, opts: InteractionOptions = {}, element: HTMLElement = map.canvas) => {
	const { pan = true, zoom = true, zoomSpeed = 1, pinchSpeed = 1, smoothing = 0, cursor = true, rehover = false } = opts;
	const types = new Set<string>(opts.pointerTypes ?? ["mouse", "pen", "touch"]);
	const tracker = opts.trackPointer ?? element;
	let last: { x: number; y: number } | null = null;
	let moved = 0;
	let dragging = false;
	let hoverKey = "";
	let pending = 0;
	let over = false;
	// where the pointer is in the map's box, ignored or not: `map.pointer` keeps the last point layers were given, which
	// over ignored content is stale, so rehovering from it would light up what's under that old point
	let at: { x: number; y: number } | null = null;
	const cleanups: Array<() => void> = [];
	const listen = <E extends Event>(target: EventTarget, type: string, handler: (e: E) => void, options?: AddEventListenerOptions) => {
		target.addEventListener(type, handler as EventListener, options);
		cleanups.push(() => target.removeEventListener(type, handler as EventListener, options));
	};

	// ---- enabled

	const query = typeof opts.enabled === "string" && typeof matchMedia === "function" ? matchMedia(opts.enabled) : null;
	const isEnabled = () => (typeof opts.enabled === "function" ? opts.enabled() : query ? query.matches : true);
	let enabled = isEnabled();
	/** Notices `enabled` turning off: forgets the hover and the pointer, and goes home. */
	const checkEnabled = () => {
		const now = isEnabled();
		if (now === enabled) return now;
		enabled = now;
		if (!now) {
			last = null;
			over = false;
			at = null;
			setHover(null, null);
			map.setPointer(null);
			map.goHome();
		}
		return now;
	};
	if (query) listen(query, "change", checkEnabled);
	if (typeof opts.enabled === "function" && typeof window !== "undefined") listen(window, "resize", checkEnabled);

	// with touch left out, a finger scrolls the page as usual
	if (pan && types.has("touch")) element.style.touchAction = "none";

	const answers = (e: PointerEvent) => types.has(e.pointerType || "mouse") && checkEnabled();

	const local = (e: { clientX: number; clientY: number }) => {
		const rect = element.getBoundingClientRect();
		const x = e.clientX - rect.left;
		const y = e.clientY - rect.top;
		return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
	};

	const cursorFor = (hit: Hit | null) => Boolean(hit && (typeof cursor === "function" ? cursor(hit) : cursor));

	const setHover = (hit: Hit | null, at: LonLat | null) => {
		const key = hit ? `${hit.layer}:${hit.id}` : "";
		if (key === hoverKey) return;
		hoverKey = key;
		if (cursor && element.style.cursor !== "grabbing") element.style.cursor = cursorFor(hit) ? "pointer" : "";
		opts.onHover?.(hit, at);
	};

	/** What's under a point, unless it's somewhere `ignore` covers. */
	const hitAt = (x: number, y: number) => (opts.ignore?.(x, y) ? null : map.hitTest(x, y));
	const testHover = (x: number, y: number) => setHover(hitAt(x, y), opts.ignore?.(x, y) ? null : map.unproject(x, y));

	// one hit test per frame however many moves come in: they're not free on detailed shapes
	const hover = (x: number, y: number) => {
		cancelAnimationFrame(pending);
		pending = requestAnimationFrame(() => testHover(x, y));
	};

	const leave = () => {
		over = false;
		at = null;
		cancelAnimationFrame(pending);
		map.setPointer(null);
		if (!last) setHover(null, null);
	};

	// ---- pointer

	const down = (e: PointerEvent) => {
		if (e.button !== 0 || !answers(e)) return;
		last = { x: e.clientX, y: e.clientY };
		moved = 0;
		element.setPointerCapture(e.pointerId);
	};
	/** A move anywhere `trackPointer` listens: where the pointer is, and what it's over. */
	const track = (e: PointerEvent) => {
		if (!answers(e)) return;
		const { x, y, inside } = local(e);
		if (!inside) {
			if (over) leave();
			return;
		}
		over = true;
		at = { x, y };
		// over content `ignore` covers, or while dragging, layers don't follow the pointer either (planes stop reacting
		// to it), easing off as they would when it leaves
		map.setPointer(dragging || opts.ignore?.(x, y) ? null : { x, y });
		if (!last && e.pointerType !== "touch") hover(x, y);
	};
	const move = (e: PointerEvent) => {
		if (!last || !answers(e)) return;
		const dx = e.clientX - last.x;
		const dy = e.clientY - last.y;
		moved += Math.abs(dx) + Math.abs(dy);
		if (pan && moved > DRAG_THRESHOLD) {
			if (!dragging) {
				dragging = true;
				map.setPointer(null);
				opts.onDrag?.(true);
			}
			if (!opts.keepHoverWhileDragging) setHover(null, null);
			if (cursor) element.style.cursor = "grabbing";
			map.panBy(dx, dy);
		}
		last = { x: e.clientX, y: e.clientY };
	};
	const up = (e: PointerEvent) => {
		const wasClick = last !== null && moved <= DRAG_THRESHOLD;
		last = null;
		if (dragging) {
			dragging = false;
			opts.onDrag?.(false);
			// back to following the pointer where the drag let go, if that's over the map
			const at = local(e);
			if (at.inside && over && e.type !== "pointercancel" && !opts.ignore?.(at.x, at.y)) map.setPointer({ x: at.x, y: at.y });
		}
		if (cursor && element.style.cursor === "grabbing") element.style.cursor = "";
		if (!wasClick || e.type === "pointercancel" || !answers(e)) return;
		const { x, y } = local(e);
		if (opts.ignore?.(x, y)) return;
		opts.onClick?.(map.hitTest(x, y), map.unproject(x, y));
	};
	const wheel = (e: WheelEvent) => {
		if (!checkEnabled()) return;
		e.preventDefault();
		const { x, y } = local(e);
		// pixels, lines or pages: a line is about 16 pixels. A trackpad pinch is a wheel with ctrl held.
		const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
		const speed = SCROLL_SPEED * zoomSpeed * (e.ctrlKey ? pinchSpeed : 1);
		map.zoomAt(x, y, Math.exp(-delta * speed), smoothing ? { rate: smoothing } : {});
	};

	listen(element, "pointerdown", down);
	listen(tracker, "pointermove", track);
	if (tracker !== element) listen(element, "pointermove", move);
	else listen(element, "pointermove", (e: PointerEvent) => (last ? move(e) : undefined));
	listen(element, "pointerup", up);
	listen(element, "pointercancel", up);
	if (tracker === element) listen(element, "pointerleave", leave);
	else {
		// tracking the whole page: the pointer leaves when it leaves the page or the window loses focus
		listen(document.documentElement, "pointerleave", leave);
		listen(window, "blur", leave);
	}
	if (zoom) listen(element, "wheel", wheel, { passive: false });

	// ---- rehover

	if (rehover) {
		cleanups.push(
			map.onFrame((frame) => {
				if (!over || last || !enabled || !at) return;
				// the view moved, or a layer animated (not just the noise drifting)
				if (!frame.rebuilt && !frame.awake.some((reason) => reason !== "noise")) return;
				// from the real point, not `map.pointer`: over ignored content this clears the hover, as it should
				testHover(at.x, at.y);
			}),
		);
	}

	return () => {
		cancelAnimationFrame(pending);
		for (const cleanup of cleanups) cleanup();
		map.setPointer(null);
		if (cursor) element.style.cursor = "";
	};
};
