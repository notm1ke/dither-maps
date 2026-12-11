import { createContext, useContext, type RefObject } from "react";
import type { DitherMap as Engine, MapLayer } from "../engine";
import type { LonLat } from "../geo";

export type LayerHandlers = {
	onHover?: (id: string | null) => void;
	onClick?: (id: string, at: LonLat | null) => void;
};

export type LayerEntry = {
	layer: MapLayer;
	/** a hidden element where the layer sits in the tree: its document position is the draw order */
	marker: Element | null;
	handlers: RefObject<LayerHandlers>;
	listens: boolean;
};

export type Registry = {
	register: (entry: LayerEntry) => () => void;
	/** check the draw order after a commit; batched, and a no-op when nothing moved */
	requestSort: () => void;
	/** the registered layers in draw order */
	sorted: () => MapLayer[];
};

// two contexts: the registry never changes, so layers don't re-render when the engine is created
export const RegistryContext = createContext<Registry | null>(null);
export const MapContext = createContext<{ map: Engine | null; background: string | null }>({ map: null, background: null });

/** The map's engine, for flying the camera and the like. `null` until it exists (and during server rendering). */
export const useMap = () => useContext(MapContext).map;
