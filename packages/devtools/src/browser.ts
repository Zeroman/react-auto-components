import type { Browser, Page } from "playwright";
import { RacError } from "./errors.js";

export class BrowserController {
  private owned?: Browser;
  private external?: Browser;
  private ownedHeadless?: boolean;
  private operations: Promise<unknown> = Promise.resolve();
  private closed = false;
  private blockedErrors = new WeakSet<Error>();
  private run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.operations.then(() => {
      if (this.closed)
        throw new RacError(
          "RAC-DEVTOOLS-BROWSER",
          "The browser controller is shutting down.",
          "Restart the development server before opening another managed page.",
        );
      return operation();
    });
    this.operations = result.catch(() => {});
    return result;
  }
  constructor(private endpoint?: string) {}
  private async chromium() {
    try {
      return (await import("playwright")).chromium;
    } catch {
      throw new RacError(
        "RAC-DEVTOOLS-BROWSER",
        "Playwright is not installed.",
        "Install playwright as a dev dependency and run pnpm exec playwright install chromium.",
      );
    }
  }
  open(url: string, headless: boolean) {
    return this.run(() => this.openPage(url, headless));
  }
  private async openPage(url: string, headless: boolean) {
    const chromium = await this.chromium();
    if (this.owned?.isConnected() && this.ownedHeadless !== headless)
      throw new RacError(
        "RAC-DEVTOOLS-BROWSER",
        "The managed browser already uses a different headless setting.",
        "Reuse the current mode or restart the development server; existing pages will not be closed implicitly.",
      );
    if (!this.owned?.isConnected()) {
      try {
        this.owned = await chromium.launch({ headless });
        this.ownedHeadless = headless;
      } catch (error) {
        throw new RacError(
          "RAC-DEVTOOLS-BROWSER",
          String(error instanceof Error ? error.message : error),
          "Install Chromium with pnpm exec playwright install chromium. Use rac open --headless when no display is available.",
        );
      }
    }
    const page = await this.owned.newPage();
    try {
      await page.goto(url);
      await page.waitForFunction(
        () => Boolean((globalThis as { __racPageId?: string }).__racPageId),
        {},
        { timeout: 15000 },
      );
      return await page.evaluate(
        () => (globalThis as { __racPageId?: string }).__racPageId!,
      );
    } catch (error) {
      await page.close().catch(() => {});
      throw new RacError(
        "RAC-PAGE-DISCONNECTED",
        `The managed page did not connect: ${String(error instanceof Error ? error.message : error)}`,
        `Check that the app loads at ${url} and permits the DevTools page client, then run rac open again.`,
      );
    }
  }
  canFallback(error: unknown) {
    return !(error instanceof Error && this.blockedErrors.has(error));
  }
  private async find(
    pageId: string,
    managedOnly = false,
  ): Promise<{ page?: Page; blocked: boolean }> {
    // A missing Playwright install or unavailable CDP endpoint must not prevent
    // the selected page from offering its own screen-capture fallback.
    if (!managedOnly && this.endpoint && !this.external?.isConnected()) {
      try {
        this.external = await (
          await this.chromium()
        ).connectOverCDP(this.endpoint, { timeout: 3000 });
      } catch {
        this.external = undefined;
      }
    }
    let totalPages = 0;
    let readablePages = 0;
    let failedPages = 0;
    for (const browser of managedOnly
      ? [this.owned]
      : [this.owned, this.external]) {
      if (!browser?.isConnected()) continue;
      for (const context of browser.contexts())
        for (const page of context.pages()) {
          totalPages++;
          const readId = () =>
            page.evaluate(
              () => (globalThis as { __racPageId?: string }).__racPageId,
            );
          let id: string | undefined;
          try {
            id = await readId();
            if (typeof id === "string") readablePages++;
          } catch {
            // A page mid-navigation can destroy its execution context briefly.
            await new Promise((resolve) => setTimeout(resolve, 50));
            try {
              id = await readId();
              if (typeof id === "string") readablePages++;
            } catch {
              failedPages++;
            }
          }
          if (id === pageId) return { page, blocked: false };
        }
    }
    return {
      blocked: totalPages > 0 && failedPages > 0 && readablePages === 0,
    };
  }
  responsive(
    pageId: string,
    assertConnection: () => void,
    measure: () => Promise<{ overflowX: number }>,
  ) {
    return this.run(async () => {
      const { page } = await this.find(pageId, true);
      const original = page?.viewportSize();
      if (!page || !original)
        throw new RacError(
          "RAC-DEVTOOLS-BROWSER",
          "Responsive checks require a managed page with a known viewport.",
          "Select a page created by rac open or use rac layout on the current page.",
        );
      const widths = [320, 375, 414, 768, 1024, 1280, 1440];
      const sample = async (width: number) => {
        assertConnection();
        await page.setViewportSize({ width, height: original.height });
        assertConnection();
        const result = await measure();
        assertConnection();
        return { ...result, width };
      };
      try {
        const samples = [];
        for (const width of widths) samples.push(await sample(width));
        const boundaries = [];
        for (let i = 1; i < samples.length; i++) {
          let left = samples[i - 1];
          let right = samples[i];
          if (left.overflowX > 0 === right.overflowX > 0) continue;
          while (right.width - left.width > 1) {
            const mid = await sample(
              Math.floor((left.width + right.width) / 2),
            );
            if (mid.overflowX > 0 === left.overflowX > 0) left = mid;
            else right = mid;
          }
          boundaries.push({
            left: { width: left.width, overflowX: left.overflowX },
            right: { width: right.width, overflowX: right.overflowX },
          });
        }
        return { original, samples, boundaries };
      } finally {
        await page.setViewportSize(original);
      }
    });
  }
  shot(pageId: string, fullPage = false) {
    return this.run(() => this.capture(pageId, fullPage));
  }
  private async capture(pageId: string, fullPage: boolean) {
    const { page, blocked } = await this.find(pageId);
    if (!page) {
      const error = new RacError(
        "RAC-DEVTOOLS-SCREENSHOT",
        "The selected page has no screenshot connection.",
        "Use a page created by rac open, or configure browserEndpoint for this page's Chromium browser. No substitute page will be created.",
      );
      if (blocked) this.blockedErrors.add(error);
      throw error;
    }
    return page.screenshot({ fullPage, type: "png", timeout: 10000 });
  }
  async dispose() {
    this.closed = true;
    await this.operations;
    await this.owned?.close().catch(() => {});
    // Closing a CDP connection disconnects Playwright without closing the external browser.
    await this.external?.close().catch(() => {});
  }
}
