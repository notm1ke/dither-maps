import { wrap180, type LonLat } from "../../geo";

const RAD = Math.PI / 180;
/** 2000-01-01 12:00 UTC, the epoch the formulas count days from */
const J2000 = Date.UTC(2000, 0, 1, 12);

/**
 * Where the sun is straight overhead at a moment (ms since 1970): `[lon, lat]`. The low-precision formulas from the
 * Astronomical Almanac, good to about a hundredth of a degree this century, which is far below a dither pixel.
 */
export const subsolarPoint = (time: number): LonLat => {
	const days = (time - J2000) / 86_400_000;
	const anomaly = (357.529 + 0.98560028 * days) * RAD;
	const meanLon = 280.459 + 0.98564736 * days;
	const eclipticLon = (meanLon + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
	const tilt = (23.439 - 0.00000036 * days) * RAD;
	const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(eclipticLon), Math.cos(eclipticLon)) / RAD;
	const declination = Math.asin(Math.sin(tilt) * Math.sin(eclipticLon)) / RAD;
	// Greenwich sidereal time, in hours: how far the earth has turned under the stars
	const sidereal = 18.697374558 + 24.06570982441908 * days;
	return [wrap180(rightAscension - sidereal * 15), declination];
};

/** The sun's height above the horizon at a place, in degrees: below 0 it has set. */
export const sunAltitude = ([sunLon, sunLat]: LonLat, lon: number, lat: number) =>
	Math.asin(
		Math.sin(lat * RAD) * Math.sin(sunLat * RAD) + Math.cos(lat * RAD) * Math.cos(sunLat * RAD) * Math.cos((lon - sunLon) * RAD),
	) / RAD;
