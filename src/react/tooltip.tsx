import { useContext, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Hit } from "../engine";
import type { LonLat } from "../geo";
import { MapContext } from "./context";
import { useHover } from "./hover";
import { useIsomorphicLayoutEffect } from "./use-latest";

export type TooltipPlacement = {
	/** the pointer, in the window's pixels (`clientX`, `clientY`) */
	x: number;
	y: number;
	/** the tooltip's size */
	width: number;
	height: number;
	/** the window's size */
	viewportWidth: number;
	viewportHeight: number;
	/** the gap from the pointer (default 16) */
	offset?: number;
	/** the closest it comes to the window's edge (default 8) */
	margin?: number;
};

/**
 * Where a tooltip goes: below and right of the pointer, flipped to the left or above where it would run off the window,
 * and kept inside it. The top-left corner, in the window's pixels.
 */
export const placeTooltip = ({ x, y, width, height, viewportWidth, viewportHeight, offset = 16, margin = 8 }: TooltipPlacement) => {
	const left = x + offset + width > viewportWidth - margin ? x - offset - width : x + offset;
	const top = y + offset + height > viewportHeight - margin ? y - offset - height : y + offset;
	return {
		left: Math.max(margin, Math.min(left, viewportWidth - margin - width)),
		top: Math.max(margin, Math.min(top, viewportHeight - margin - height)),
	};
};

export type UseTooltipOptions = {
	/** only hits in these layers (their `id`s, such as `"flights"`); default every layer */
	layer?: string | string[];
	/** the gap from the pointer, CSS pixels (default 16) */
	offset?: number;
	/** the closest it comes to the window's edge, CSS pixels (default 8) */
	margin?: number;
};

const keyOf = (hit: Hit | null) => (hit ? `${hit.layer}:${hit.id}` : "");

/**
 * The workings of `<Tooltip>`, for an element of your own: attach `ref` to it, and it's kept by the pointer (fixed to
 * the window, so out of the map's clipping) and flipped at the window's edges. `visible` is whether to show it: off
 * the map, over nothing, or while dragging it's `false`, and `hit` stays the last thing shown so it can fade out.
 */
export const useTooltip = <T extends HTMLElement = HTMLDivElement>(opts: UseTooltipOptions = {}) => {
	const { offset = 16, margin = 8 } = opts;
	const map = useContext(MapContext).map;
	const hover = useHover();
	const ref = useRef<T>(null);
	const layers = opts.layer === undefined ? null : Array.isArray(opts.layer) ? opts.layer : [opts.layer];
	const hit = hover.hit && (!layers || layers.includes(hover.hit.layer)) ? hover.hit : null;
	const visible = hit !== null && !hover.dragging;

	// the last hit shown, kept while it fades out (state adjusted during render, so it's never a frame behind)
	const [shown, setShown] = useState<{ hit: Hit; at: LonLat | null } | null>(null);
	if (visible && keyOf(hit) !== keyOf(shown?.hit ?? null)) setShown({ hit, at: hover.at });

	const shownKey = keyOf(shown?.hit ?? null);
	useIsomorphicLayoutEffect(() => {
		const element = ref.current;
		if (!element || !visible || !map) return;
		Object.assign(element.style, { position: "fixed", left: "0", top: "0", pointerEvents: "none" });
		const place = (x: number, y: number) => {
			const { left, top } = placeTooltip({
				x,
				y,
				width: element.offsetWidth,
				height: element.offsetHeight,
				viewportWidth: window.innerWidth,
				viewportHeight: window.innerHeight,
				offset,
				margin,
			});
			element.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
		};
		// first where the map last saw the pointer (a plane can fly under a still one), then with every move
		const rect = map.canvas.getBoundingClientRect();
		place(rect.left + map.pointer.x, rect.top + map.pointer.y);
		const move = (e: PointerEvent) => place(e.clientX, e.clientY);
		window.addEventListener("pointermove", move, { passive: true });
		return () => window.removeEventListener("pointermove", move);
	}, [map, visible, shownKey, offset, margin]);

	return { ref, visible, hit: shown?.hit ?? null, at: shown?.at ?? null };
};

export type TooltipProps = UseTooltipOptions & {
	/** what to show for a hit; `null` shows nothing for it */
	children: (hit: Hit, at: LonLat | null) => ReactNode;
	className?: string;
	/** on top of the default look (or instead of it, with `unstyled`) */
	style?: CSSProperties;
	/** drop the default box, for a `className` to style it */
	unstyled?: boolean;
	/** the box's color (default near-black) */
	background?: string;
	/** the text's color (default near-white) */
	color?: string;
	/** milliseconds to fade in or out (default 120) */
	fade?: number;
};

/**
 * A box by the pointer showing what it's over, as `children` renders it. Hidden off the map, over nothing and while
 * dragging; it shows nothing on touch, which has no hover. For another component, see `useTooltip`.
 */
export const Tooltip = ({ children, className, style, unstyled, background = "rgba(17, 17, 17, 0.92)", color = "#fafafa", fade = 120, ...opts }: TooltipProps) => {
	const { ref, visible, hit, at } = useTooltip(opts);
	// nothing is rendered until something has been hovered (so never on the server)
	const content = hit ? children(hit, at) : null;
	if (content === null || content === undefined || content === false) return null;
	const look: CSSProperties = unstyled
		? {}
		: {
				padding: "6px 8px",
				borderRadius: 6,
				fontSize: 12,
				lineHeight: 1.4,
				whiteSpace: "nowrap",
				background,
				color,
				// faint, so the box reads on a dark page as well as a light one
				border: "1px solid rgba(255, 255, 255, 0.12)",
				boxShadow: "0 4px 16px rgba(0, 0, 0, 0.2)",
			};
	return (
		<div
			ref={ref}
			role="tooltip"
			className={className}
			style={{
				position: "fixed",
				left: 0,
				top: 0,
				zIndex: 1000,
				pointerEvents: "none",
				opacity: visible ? 1 : 0,
				transition: `opacity ${fade}ms`,
				...look,
				...style,
			}}
		>
			{content}
		</div>
	);
};
