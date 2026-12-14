import { createContext, useContext, useSyncExternalStore } from "react";
import type { Hit } from "../engine";
import type { LonLat } from "../geo";

export type HoverState = {
	/** what's under the pointer, in any layer; `null` over bare map or off the map */
	hit: Hit | null;
	/** where the pointer was when this hover began, as longitude and latitude */
	at: LonLat | null;
	/** a drag is under way */
	dragging: boolean;
};

export type HoverStore = {
	get: () => HoverState;
	set: (patch: Partial<HoverState>) => void;
	subscribe: (listener: () => void) => () => void;
};

const NOTHING: HoverState = { hit: null, at: null, dragging: false };

/**
 * What `<DitherMap>` hears from the pointer, for its children. `watch` is told when the first reader arrives and the last
 * leaves (+1, -1), so a map with a tooltip listens for the pointer even without `interactive` or a handler.
 */
export const createHoverStore = (watch: (delta: number) => void): HoverStore => {
	let state = NOTHING;
	const listeners = new Set<() => void>();
	return {
		get: () => state,
		set(patch) {
			const next = { ...state, ...patch };
			if (next.hit === state.hit && next.at === state.at && next.dragging === state.dragging) return;
			state = next;
			for (const listener of listeners) listener();
		},
		subscribe(listener) {
			listeners.add(listener);
			watch(1);
			return () => {
				listeners.delete(listener);
				watch(-1);
			};
		},
	};
};

export const HoverContext = createContext<HoverStore | null>(null);

const serverSnapshot = () => NOTHING;

/**
 * What's under the pointer on the enclosing `<DitherMap>`, in any layer, and whether a drag is under way. Re-renders
 * only when those change, not as the pointer moves. For a tooltip of your own; `useTooltip` also places one.
 */
export const useHover = (): HoverState => {
	const store = useContext(HoverContext);
	if (!store) throw new Error("dither-maps: useHover must be inside <DitherMap>");
	return useSyncExternalStore(store.subscribe, store.get, serverSnapshot);
};
