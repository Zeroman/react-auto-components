import { runBrowserBench } from "./bench-browser.mjs";
const scenarios = ["top", "left"].flatMap((position) =>
  [100, 500, 1000].map((size) => ({ position, size })),
);
await runBrowserBench(
  "scripts/bench-form.jsx",
  scenarios,
  async (page, scenario) => {
    console.log(
      await page.evaluate((options) => bench.measure(options), scenario),
    );
  },
);
