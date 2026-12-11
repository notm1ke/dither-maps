import { useEffect, useLayoutEffect, useRef } from "react";

// a layout effect warns during server rendering in React 18; there's nothing to do there anyway
export const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * A ref that always holds the latest value, for listeners bound once (pointer handlers, the map's own callbacks).
 * It's updated after render, not during it, so a render React throws away never leaks into it. Read it in effects
 * and event handlers only.
 */
export const useLatest = <T,>(value: T) => {
	const ref = useRef(value);
	useIsomorphicLayoutEffect(() => {
		ref.current = value;
	});
	return ref;
};
