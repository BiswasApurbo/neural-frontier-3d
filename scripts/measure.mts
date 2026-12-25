/**
 * Measures the production build, one route at a time so runs do not disturb each other.
 *
 *   npm run build && npx next start -p 4330
 *   npx tsx scripts/measure.mts http://localhost:4330 docs/measurements/after.json
 *
 * For each route: compressed JavaScript downloaded, frame rate and CPU time per
 * frame while the module runs, frames drawn while nothing moves, and scene size.
 * The phone profile slows the processor down four times.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium } from "@playwright/test";
import { modules } from "../src/content/modules";

const [base, out] = process.argv.slice(2);
const routes = ["/", ...modules.map((m) => `/learn/${m.slug}`)];
const profiles = {
  desktop: { page: { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 }, slow: 1 },
  phone: { page: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, slow: 4 },
};
const RUN_MS = 2600;
const IDLE_MS = 1000;

const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal"] });
const rows: Record<string, unknown>[] = [];
let gpu = "";
for (const [profile, p] of Object.entries(profiles))
  for (const route of routes) {
    const page = await browser.newPage(p.page);
    await page.goto(base + route, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__nf3d);
    const js = await page.evaluate(() =>
      (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter((r) => new URL(r.name).pathname.endsWith(".js"))
        .reduce((n, r) => n + r.encodedBodySize, 0),
    );
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.slow });
    await page.waitForTimeout(900);

    /** Counts drawn frames, and samples the engine's own CPU timing once a second. */
    const sample = (ms: number) =>
      page.evaluate(async (ms) => {
        const { stats } = window.__nf3d!;
        const [f0, t0] = [stats.frames, performance.now()];
        const cpu: number[] = [];
        let screen = 0;
        let alive = true;
        const tick = () => {
          screen++;
          if (alive) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        while (performance.now() - t0 < ms) {
          await new Promise((r) => setTimeout(r, 250));
          if (stats.cpuMs > 0) cpu.push(stats.cpuMs);
        }
        alive = false;
        const s = (performance.now() - t0) / 1000;
        return {
          drawn: (stats.frames - f0) / s,
          page: screen / s,
          cpuMs: cpu.reduce((a, b) => a + b, 0) / (cpu.length || 1),
          draws: stats.drawCalls,
          triangles: stats.triangles,
        };
      }, ms);

    const idle = await sample(IDLE_MS);
    const play = page.getByRole("button", { name: "Play", exact: true });
    if (await play.count()) await play.click();
    // Turning the camera keeps the scene drawing even where the algorithm pauses between steps.
    const box = (await page.getByTestId("viewport").boundingBox())!;
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height * 0.6];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    const turning = (async () => {
      for (let t = 0; t < RUN_MS - 100; t += 50) {
        await page.mouse.move(cx + Math.sin(t / 400) * 90, cy);
        await page.waitForTimeout(40);
      }
    })();
    const busy = await sample(RUN_MS);
    await turning;
    await page.mouse.up();
    gpu ||= await page.evaluate(() => {
      const gl = window.__nf3d!.engine.renderer.getContext();
      return String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")!.UNMASKED_RENDERER_WEBGL));
    });
    const row = {
      profile, route,
      jsKB: Number((js / 1024).toFixed(1)),
      fps: Number(busy.page.toFixed(1)),
      cpuMs: Number(busy.cpuMs.toFixed(2)),
      idleFramesPerSecond: Number(idle.drawn.toFixed(1)),
      drawCalls: busy.draws,
      triangles: busy.triangles,
    };
    rows.push(row);
    console.log(Object.values(row).join("\t"));
    await page.close();
  }
await browser.close();
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ gpu, runMs: RUN_MS, rows }, null, 2) + "\n");
}
