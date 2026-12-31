import { chromium } from "@playwright/test";
import { build } from "vite";

const [bundle] = await build({
  configFile: false,
  logLevel: "error",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    write: false,
    lib: { entry: "scripts/bench-table.jsx", formats: ["iife"], name: "bench" },
  },
});
const browser = await chromium.launch();
try {
  console.log("Chromium", browser.version());
  for (const size of [10000, 100000, 1000000]) {
    const page = await browser.newPage();
    const session = await page.context().newCDPSession(page);
    async function heap() {
      await session.send("HeapProfiler.collectGarbage");
      return (await session.send("Runtime.getHeapUsage")).usedSize / 2 ** 20;
    }
    await page.route("http://bench.local/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<div id='root'></div>",
      }),
    );
    await page.goto("http://bench.local/");
    await page.addStyleTag({ path: "dist/style.css" });
    await page.addScriptTag({
      content:
        "globalThis.process={env:{NODE_ENV:'production'}};" +
        bundle.output.find((file) => file.isEntry).code,
    });
    const base = await heap();
    const timings = await page.evaluate((n) => bench.prepare(n), size);
    const data = await heap();
    const render = await page.evaluate(() => bench.render());
    const table = await heap();
    const asyncPage = await page.evaluate(() => bench.asyncPage());
    const cached = await heap();
    const before = await session.send("Runtime.getHeapUsage");
    const deepPageMs = await page.evaluate(() => bench.deepPage());
    const sequence = await page.evaluate(() => bench.scrollPages());
    const expanded = await heap();
    const after = await session.send("Runtime.getHeapUsage");
    console.log({
      size,
      ...timings,
      ...render,
      ...asyncPage,
      deepPageMs,
      ...sequence,
      expandedMiB: +(expanded - table).toFixed(2),
      expansionStorageMiB: +(
        (after.backingStorageSize - before.backingStorageSize) /
        2 ** 20
      ).toFixed(2),
      dataMiB: Math.round(data - base),
      tableMiB: Math.round(table - data),
      queryHeapMiB: +(cached - table).toFixed(2),
    });
    await page.close();
  }
} finally {
  await browser.close();
}
