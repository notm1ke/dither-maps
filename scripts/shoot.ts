// Screenshots pages of the docs site in headless Chromium and checks every map on them drew something.
// Usage: bun scripts/shoot.ts [url] [outdir] [paths…]   (with `bun run docs` running; default: every docs page in the sidebar)
import { chromium } from "playwright-core";

const url = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const out = process.argv[3] ?? ".";
const executablePath = process.env.CHROMIUM ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1134/chrome-mac/Chromium.app/Contents/MacOS/Chromium`;

// on macOS the default GPU path gives WebGL 2; elsewhere SwiftShader does
const browser = await chromium.launch({ executablePath, args: process.platform === "darwin" ? ["--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));

let paths = process.argv.slice(4);
if (!paths.length) {
	await page.goto(`${url}/docs`);
	paths = ["/", ...new Set(await page.$$eval("aside a[href^='/docs']", (links) => links.map((a) => a.getAttribute("href")!)))];
}

let failed = false;
for (const path of paths) {
	await page.goto(`${url}${path}`, { waitUntil: "networkidle" });
	// maps only draw while on screen: scroll through the page so each one gets a frame
	const height = await page.evaluate(() => document.body.scrollHeight);
	for (let y = 0; y < height; y += 600) {
		await page.evaluate((y) => window.scrollTo(0, y), y);
		await page.waitForTimeout(250);
	}
	await page.waitForTimeout(1500);
	const maps = await page.$$eval("canvas", (canvases) =>
		canvases
			.filter((canvas) => canvas.width > 0 && canvas.getContext("2d"))
			.map((canvas) => {
				const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
				let lit = 0;
				for (let i = 3; i < data.length; i += 4) if (data[i] > 0) lit++;
				return +(lit / (data.length / 4)).toFixed(3);
			}),
	);
	const blank = maps.filter((share) => share === 0).length;
	if (blank) failed = true;
	console.log(`${path}: ${maps.length} map(s), lit ${maps.join(", ") || "-"}${blank ? `  ← ${blank} blank` : ""}`);
	const name = path === "/" ? "home" : path.replace(/^\/docs\/?/, "docs-").replace(/\//g, "-").replace(/-$/, "") || "docs";
	await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
}

console.log("errors:", errors);
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
