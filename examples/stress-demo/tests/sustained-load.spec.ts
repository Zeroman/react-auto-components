import { writeFile } from "node:fs/promises";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

test.setTimeout(120_000);

async function startSampling(page: Page) {
  return page.evaluateHandle(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    const start = performance.now();
    const frames: number[] = [];
    const wheelDelays: number[] = [];
    const keyDelays: number[] = [];
    const keyToFrame: number[] = [];
    const longTasks: number[] = [];
    let visible = document.visibilityState === "visible";
    let last = start;
    let frame: number;
    const visibility = () => {
      visible &&= document.visibilityState === "visible";
    };
    const nextFrame = (now: number) => {
      if (now > last) frames.push(now - last);
      last = now;
      frame = requestAnimationFrame(nextFrame);
    };
    const wheel = (event: WheelEvent) => {
      wheelDelays.push(performance.now() - event.timeStamp);
    };
    const keydown = (event: KeyboardEvent) => {
      const queued = event.timeStamp;
      keyDelays.push(performance.now() - queued);
      requestAnimationFrame(() => keyToFrame.push(performance.now() - queued));
    };
    const collect = (entries: PerformanceEntry[]) => {
      for (const e of entries)
        if (e.startTime >= start) longTasks.push(e.duration);
    };
    const observer = new PerformanceObserver((list) =>
      collect(list.getEntries()),
    );
    observer.observe({ type: "longtask" });
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("keydown", keydown, true);
    document.addEventListener("wheel", wheel, { capture: true, passive: true });
    frame = requestAnimationFrame(nextFrame);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", keydown, true);
      document.removeEventListener("wheel", wheel, true);
      document.removeEventListener("visibilitychange", visibility);
      collect(observer.takeRecords());
      observer.disconnect();
      function stats(values: number[]) {
        const sorted = values.slice().sort((a, b) => a - b);
        return {
          count: values.length,
          p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null,
          maxMs: sorted.at(-1) ?? null,
        };
      }
      return {
        visible,
        elapsedMs: performance.now() - start,
        frames: stats(frames),
        wheelDispatch: stats(wheelDelays),
        keyDispatch: stats(keyDelays),
        keyToNextFrame: stats(keyToFrame),
        longTasks: stats(longTasks),
      };
    };
  });
}

async function heapReader(page: Page) {
  const session = await page.context().newCDPSession(page);
  return async () => {
    await session.send("HeapProfiler.collectGarbage");
    return (await session.send("Runtime.getHeapUsage")).usedSize;
  };
}

async function record(page: Page, info: TestInfo, result: object) {
  const bundle = await page
    .locator('script[type="module"][src]')
    .first()
    .getAttribute("src");
  const file = info.outputPath("baseline.json");
  await writeFile(
    file,
    JSON.stringify(
      {
        browser: page.context().browser()?.version(),
        viewport: page.viewportSize(),
        bundle,
        ...result,
      },
      null,
      2,
    ),
  );
  await info.attach("baseline", {
    contentType: "application/json",
    path: file,
  });
}

test("scroll 100,000 rows under sustained wheel input", async ({
  page,
}, info) => {
  await page.goto("/#/table");
  await expect(page.getByText("100,000 rows", { exact: true })).toBeVisible();
  const scroll = page.locator(".auto-table-scroll");
  await scroll.hover();
  const heap = await heapReader(page);
  const before = await heap();
  const sample = await startSampling(page);
  const steps = 300;
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, 180);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  await expect
    .poll(() => scroll.evaluate((el) => el.scrollTop))
    .toBe(steps * 180);
  const metrics = await sample.evaluate((finish) => finish());
  const rendered = scroll.locator("tr[data-row-id]");
  const lastId = Number(await rendered.last().getAttribute("data-row-id"));
  expect(lastId).toBeGreaterThan(300);
  expect(metrics.wheelDispatch.count).toBeGreaterThan(0);
  expect(metrics.visible).toBe(true);
  await record(page, info, {
    steps,
    scrollTop: steps * 180,
    lastId,
    mountedRows: await rendered.count(),
    ...metrics,
    heapBytes: { before, after: await heap() },
  });
});

test("type a draft while appending to 50,000 messages", async ({
  page,
}, info) => {
  await page.goto("/#/chat");
  await page.getByRole("combobox").selectOption("50000");
  const rebuild = page.getByRole("button", { name: "Rebuild conversation" });
  await rebuild.click();
  const log = page.locator(".log");
  await expect(log).toHaveText("Reloaded 50000 messages");
  const draft = page.getByRole("textbox");
  await draft.focus();
  const heap = await heapReader(page);
  const before = await heap();
  const sample = await startSampling(page);
  // Programmatic button activation preserves keyboard focus while the producer runs.
  const append = page.getByRole("button", { name: "Append 500" });
  const producer = await append.evaluateHandle((button) => {
    if (
      !(button instanceof HTMLButtonElement) ||
      !(document.activeElement instanceof HTMLTextAreaElement)
    )
      throw new Error("Expected the append button and a focused draft");
    const input = document.activeElement;
    const lengths: number[] = [];
    let timer: number;
    const done = new Promise<number[]>((resolve) => {
      timer = window.setInterval(() => {
        lengths.push(input.value.length);
        button.click();
        if (lengths.length === 40) {
          clearInterval(timer);
          resolve(lengths);
        }
      }, 250);
    });
    return { done };
  });
  const text = "draft".repeat(60);
  await draft.pressSequentially(text, { delay: 40 });
  const lengths = await producer.evaluate((p) => p.done);
  expect(lengths.at(-1)!).toBeGreaterThan(lengths[0]);
  await expect(draft).toHaveValue(text);
  await expect(log).toHaveText("Appended 500 · total 70000");
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const metrics = await sample.evaluate((finish) => finish());
  expect(metrics.visible).toBe(true);
  expect(metrics.keyToNextFrame.count).toBe(text.length);
  const mountedMessages = await page.locator("[data-chat-id]").count();
  const after = await heap();
  await rebuild.click();
  await expect(log).toHaveText("Reloaded 50000 messages");
  await expect(draft).toHaveValue("");
  await record(page, info, {
    appended: 20_000,
    typed: text.length,
    mountedMessages,
    ...metrics,
    heapBytes: { before, after, rebuilt: await heap() },
  });
});
