/**
 * Takes screenshots of a running site, for checking work by eye.
 *   npx tsx scripts/shot.mts <outDir> <baseUrl> <path>[@phone][+play] ...
 */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [out, base, ...targets] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal"] });
await Promise.all(
  targets.map(async (t) => {
    const [, path, phone, play] = t.match(/^([^@+]*)(@phone)?(\+play)?$/)!;
    const page = await browser.newPage(
      phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 860 } },
    );
    page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && console.log(t, m.type(), m.text().slice(0, 400)));
    page.on("pageerror", (e) => console.log(t, "PAGE ERROR", e.message));
    await page.goto(base + path);
    await page.waitForTimeout(1200);
    if (play) {
      await page.getByRole("button", { name: "Play", exact: true }).click();
      await page.waitForTimeout(2500);
    }
    await page.screenshot({ path: `${out}/${path.replace(/[^a-z0-9]+/gi, "_") || "home"}${phone ? "_phone" : ""}${play ? "_play" : ""}.png` });
    await page.close();
  }),
);
await browser.close();
