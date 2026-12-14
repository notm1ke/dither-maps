/**
 * Puts options into a layer's own: an option given as `undefined` goes back to its default (or is dropped, without one),
 * so a prop that's taken away stops counting. Used by layers' constructors and `setOptions`.
 */
export const applyOptions = <T extends object>(target: T, patch: object, defaults: object = {}): T => {
	const into = target as Record<string, unknown>;
	const base = defaults as Record<string, unknown>;
	for (const [name, value] of Object.entries(patch)) {
		if (value !== undefined) into[name] = value;
		else if (name in base) into[name] = base[name];
		else delete into[name];
	}
	return target;
};
