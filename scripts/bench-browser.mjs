import { chromium } from "@playwright/test";
import { build } from "vite";

export async function runBrowserBench(entry, scenarios, run) {
  const [bundle] = await build({
    configFile: false,
    logLevel: "error",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      lib: {
        entry,
        formats: ["iife"],
        name: "bench",
      },
    },
  });
  const browser = await chromium.launch();
  try {
    console.log("Chromium", browser.version());
    for (const scenario of scenarios) {
      const page = await browser.newPage();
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
      await run(page, scenario);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
