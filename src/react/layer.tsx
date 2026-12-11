import { useContext, useRef } from "react";
import type { MapLayer } from "../engine";
import type { LonLat } from "../geo";
import { RegistryContext } from "./context";
import { useIsomorphicLayoutEffect, useLatest } from "./use-latest";

export type LayerProps = {
	/** any `MapLayer`. Keep the same object across renders (`useState(() => new MyLayer())`): a new one replaces it. */
	layer: MapLayer;
	/** what's hovered in this layer changed: an item's id, or `null` */
	onHover?: (id: string | null) => void;
	/** an item in this layer was clicked */
	onClick?: (id: string, at: LonLat | null) => void;
};

/**
 * Puts a layer on the enclosing `<DitherMap>`. Layers draw in the order they appear in the tree, later on top, however
 * they're nested or wrapped. Every built-in layer component renders one of these; so can yours.
 */
export const Layer = ({ layer, onHover, onClick }: LayerProps) => {
	const registry = useContext(RegistryContext);
	const marker = useRef<HTMLSpanElement>(null);
	const handlers = useLatest({ onHover, onClick });
	const listens = Boolean(onHover || onClick);

	useIsomorphicLayoutEffect(() => {
		if (!registry) throw new Error("dither-maps: a layer must be inside <DitherMap>");
		return registry.register({ layer, marker: marker.current, handlers, listens });
	}, [registry, layer, handlers, listens]);

	// siblings can move without remounting (keys, wrappers): check the order after every commit
	useIsomorphicLayoutEffect(() => {
		registry?.requestSort();
	});

	return <span ref={marker} hidden data-dither-layer={layer.id} />;
};
