/** `#rrggbb` (or `#rrggbbaa`, alpha ignored) to 0–255 channels. */
export const hexToRgb = (hex: string): [number, number, number] => {
	let h = hex.replace("#", "");
	if (h.length === 3) h = h.replace(/./g, (c) => c + c);
	const value = parseInt(h.slice(0, 6), 16);
	return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
