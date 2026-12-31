import { runBrowserBench } from "./bench-browser.mjs";
await runBrowserBench(
  "scripts/bench-select.jsx",
  [10000, 100000],
  async (page, size) => {
    console.log(await page.evaluate((options) => bench.measure(options), size));
    const session = await page.context().newCDPSession(page);
    async function retained() {
      await session.send("HeapProfiler.collectGarbage");
      return +(
        (await session.send("Runtime.getHeapUsage")).usedSize /
        2 ** 20
      ).toFixed(1);
    }
    await page.evaluate(() => window.runSearch("不存在"));
    await page.evaluate(() => window.runSearch("依然不存在"));
    console.log("filtered MiB", await retained());
  },
);
