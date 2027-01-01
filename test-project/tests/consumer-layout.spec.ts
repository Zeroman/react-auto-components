import { test, expect } from "@playwright/test";
import { bridgePageId, command, type Json } from "./helpers/rac-bridge";
test.beforeEach(async ({ page }) => {
  await page.goto("/tests/fixtures/consumer.html");
  await expect(page.locator(".consumer-cell").first()).toBeVisible();
});
test("cell content aligns across resize, host buttons keep utilities and do not activate rows", async ({
  page,
}) => {
  const table = page.getByTestId("rac-table-alignment");
  await expect(table.getByRole("button", { name: "Sort ID" })).toHaveCount(0);
  await expect(table.getByText("407 total")).toBeVisible();
  await expect(table.locator(".auto-toolbar")).toHaveCSS("padding-top", "13px");
  const check = async () => {
    for (const key of ["id", "count", "amount"]) {
      const delta = await table.evaluate((el, k) => {
        const head = el
          .querySelector(
            'th[data-column-key="' +
              k +
              '"] .auto-column-heading > :is(button,.auto-static-heading)',
          )!
          .getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(
          el.querySelector('td[data-column-key="' + k + '"] .consumer-cell')!,
        );
        const body = range.getBoundingClientRect();
        return Math.abs(
          k === "amount"
            ? head.right - body.right
            : head.left + head.width / 2 - body.left - body.width / 2,
        );
      }, key);
      expect(delta, key).toBeLessThanOrEqual(1);
    }
  };
  await check();
  const resize = table.getByRole("separator", { name: /样本/ });
  const box = (await resize.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 5);
  await page.mouse.up();
  await expect
    .poll(() =>
      table
        .locator('th[data-column-key="count"]')
        .evaluate((el) => parseFloat((el as HTMLElement).style.width)),
    )
    .toBeGreaterThan(200);
  await check();
  await table.getByText("407", { exact: true }).click();
  await expect(page.locator("output")).toHaveText("1");
  const open = table.getByText("Open", { exact: true });
  await expect(open).toHaveCSS("padding", "2px");
  await expect(open).toHaveCSS("border-top-left-radius", "17px");
  await open.click();
  await expect(page.locator("output")).toHaveText("1");
  await expect(page.getByText("720p")).toHaveCSS(
    "background-color",
    "rgb(20, 70, 190)",
  );
});
test("content sizing fits, protects numeric content, respects pinned offsets and scrolls inside narrow hosts", async ({
  page,
}) => {
  const root = page.locator("#sizing");
  const widths = () =>
    root
      .locator("thead th")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  await expect
    .poll(async () => Math.round((await widths()).reduce((a, b) => a + b, 0)))
    .toBe(
      await root.locator(".auto-table-scroll").evaluate((el) => el.clientWidth),
    );
  expect((await widths())[0]).toBe(64);
  await root.evaluate((el) => (el.style.width = "230px"));
  await expect.poll(async () => (await widths())[2]).toBeLessThan(200);
  const scroller = root.locator(".auto-table-scroll");
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );
  const amount = root.locator('td[data-column-key="amount"]');
  await expect(amount).toHaveCSS("left", "64px");
  expect(
    await amount
      .locator(".auto-cell")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await expect(root.getByText(/records/)).toHaveCount(0);
});
test("agent describes standalone selects and measures rendered column geometry", async ({
  page,
  request,
}) => {
  const id = await bridgePageId(page);
  const listing = await command(request, id, "components");
  expect(listing.status, JSON.stringify(listing.json)).toBe(200);
  const components = (listing.json.data as Json).components as Json[];
  expect(components.find((c) => c.type === "AutoSelect")).toMatchObject({
    name: "Algorithm",
    multiple: true,
    selectedCount: 1,
    selectedLabels: ["First"],
  });
  const ref = components.find((c) => c.id === "rac-table-alignment")!.ref;
  const result = await command(request, id, "table", { ref, action: "layout" });
  expect(result.status).toBe(200);
  expect((result.json.data as Json).columns).toContainEqual(
    expect.objectContaining({
      key: "count",
      overflow: false,
      content: expect.objectContaining({ width: expect.any(Number) }),
    }),
  );
});
