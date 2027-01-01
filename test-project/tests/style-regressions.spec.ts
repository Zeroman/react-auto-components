import { test, expect, type Locator, type Page } from "@playwright/test";

const viewports = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];

async function openDemo(page: Page, route: string, locale: string) {
  await page.goto(`/#/${route}`);
  await page.getByTestId("language-picker").selectOption(locale);
}

async function containedBy(child: Locator, parent: Locator) {
  await expect
    .poll(async () => {
      const inner = await child.boundingBox();
      const outer = await parent.boundingBox();
      return !!(
        inner &&
        outer &&
        inner.x >= outer.x - 1 &&
        inner.y >= outer.y - 1 &&
        inner.x + inner.width <= outer.x + outer.width + 1 &&
        inner.y + inner.height <= outer.y + outer.height + 1
      );
    })
    .toBe(true);
}

for (const locale of ["en", "zh-CN"]) {
  for (const viewport of viewports) {
    test(`${locale} ${viewport.width}: tab actions leave a usable tab strip and preserve drafts`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openDemo(page, "tabs:basic", locale);
      const tabs = page.locator(".card > .auto-tabs");
      const heading = tabs.locator(":scope > .auto-tabs-heading");
      const list = heading.getByRole("tablist");
      const scroller = heading.locator(".auto-tab-list");
      await expect
        .poll(() => list.evaluate((el) => el.clientWidth))
        .toBeGreaterThan(60);
      for (const child of await heading.locator(":scope > *").all())
        await containedBy(child, heading);
      await containedBy(heading.locator(".auto-badge"), heading);

      const input = tabs.locator(".tab-demo-content input");
      await input.fill("Retained mobile draft");
      const next = heading.locator(".auto-tabs-scroll-next");
      if (await next.isVisible()) {
        await next.click();
        await expect
          .poll(() => scroller.evaluate((el) => el.scrollLeft))
          .toBeGreaterThan(0);
      }
      await list.getByRole("tab").nth(1).click();
      await expect(list.getByRole("tab").nth(1)).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await list.getByRole("tab").first().click();
      await expect(input).toHaveValue("Retained mobile draft");
    });

    test(`${locale} ${viewport.width}: table pagination stays inside the table and responds`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openDemo(page, "table:local", locale);
      const table = page.getByTestId("rac-table-projects-local");
      const footer = table.locator(".auto-pagination");
      await containedBy(footer, table);
      for (const control of await footer.locator("select, button").all())
        await containedBy(control, footer);
      const firstRow = table.locator("tbody tr[data-row-id]").first();
      const before = await firstRow.getAttribute("data-row-id");
      const next = footer.getByRole("button").last();
      await next.scrollIntoViewIfNeeded();
      await expect(next).toBeInViewport();
      await next.click();
      await expect(firstRow).not.toHaveAttribute("data-row-id", before!);
      await expect(footer.getByRole("button").first()).toBeEnabled();
      await footer.getByRole("combobox").selectOption("20");
      await expect(firstRow).toHaveAttribute("data-row-id", before!);
      await expect(footer.getByRole("button").first()).toBeDisabled();
      await containedBy(footer, table);
    });
  }

  test(`${locale}: mobile form cards fit their grid and remain reachable`, async ({
    page,
  }) => {
    await page.setViewportSize(viewports[2]);
    await openDemo(page, "form:component", locale);
    const grid = page.locator(".demo-grid");
    await expect(grid.locator(":scope > .card")).toHaveCount(2);
    for (const card of await grid.locator(":scope > .card").all())
      await containedBy(card, grid);
    const result = page.getByTestId("form-result");
    await result.scrollIntoViewIfNeeded();
    await expect(result).toBeInViewport();
  });

  test(`${locale}: event log title and clear button fit and keep independent actions`, async ({
    page,
  }) => {
    await page.setViewportSize(viewports[2]);
    await openDemo(page, "chat:hooks", locale);
    const events = page.locator(".chat-lab-events");
    const title = events.locator("summary > span");
    const clear = events.getByRole("button");
    const titleBox = await title.boundingBox();
    const clearBox = await clear.boundingBox();
    expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(clearBox!.x);
    await clear.click();
    await expect(events).toHaveAttribute("open", "");
    await title.click();
    await expect(events).not.toHaveAttribute("open", "");
    await clear.click();
    await expect(events).not.toHaveAttribute("open", "");
    await title.click();
    await expect(events.locator("ol li")).toHaveCount(1);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`${colorScheme}: secondary text and status labels meet AA contrast`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize(viewports[0]);
    for (const route of ["table:local", "form:component", "search:instant"]) {
      await page.goto(`/#/${route}`);
      await expect(page.locator("main")).toHaveAttribute(
        "data-page",
        route.split(":")[0],
      );
      const failures = await page
        .locator(
          ".breadcrumb, .auto-menu-label, .sidebar-footer small, .muted, .hint, .hint span, .status, .code-title span, .code-note",
        )
        .evaluateAll((els) => {
          const rgb = (color: string) => color.match(/[\d.]+/g)!.map(Number);
          const luminance = (color: number[]) => {
            const [r, g, b] = color.map((v) => {
              v /= 255;
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          return els
            .filter(
              (el) => el.getClientRects().length && !el.closest("[hidden]"),
            )
            .flatMap((el) => {
              let ancestor: Element | null = el;
              let background: number[] = [];
              while (ancestor) {
                background = rgb(getComputedStyle(ancestor).backgroundColor);
                if (background.length === 3 || background[3] === 1) break;
                ancestor = ancestor.parentElement;
              }
              const foreground = luminance(rgb(getComputedStyle(el).color));
              const backdrop = luminance(background);
              const ratio =
                (Math.max(foreground, backdrop) + 0.05) /
                (Math.min(foreground, backdrop) + 0.05);
              return ratio < 4.5 ? [{ selector: el.className, ratio }] : [];
            });
        });
      expect(failures).toEqual([]);
    }
  });
}

test("data-size global rules do not hijack internal component controls or leave popovers without tokens", async ({
  page,
}) => {
  await page.setViewportSize(viewports[0]);
  await openDemo(page, "table:local", "en");

  // Explicitly select medium + normal table: tool buttons, row actions, pagination keep authored sizes.
  const table = page.getByTestId("rac-table-projects-local");
  const settings = page.getByRole("dialog", {
    name: "Global settings",
    exact: true,
  });
  await page.getByRole("button", { name: "Open Global Settings" }).click();
  await settings.getByLabel("Global Component Size").selectOption("medium");
  await settings.getByLabel("Global Table Density").selectOption("normal");
  await settings.getByRole("button", { name: "Close dialog" }).click();
  await expect(table).toHaveAttribute("data-size", "medium");
  await expect(table).toHaveAttribute("data-density", "normal");
  const refreshBtn = table.locator(".auto-tool-btn").first();
  expect((await refreshBtn.boundingBox())!.height).toBeCloseTo(32, 0);
  const rowActionBtn = table.locator(".auto-row-actions button").first();
  expect((await rowActionBtn.boundingBox())!.height).toBeCloseTo(26, 0);
  const pageBtn = table.locator(".auto-pagination button").first();
  const pageSelect = table.locator(".auto-pagination select").first();
  expect((await pageBtn.boundingBox())!.height).toBeCloseTo(28, 0);
  expect((await pageSelect.boundingBox())!.height).toBeCloseTo(28, 0);

  // small + comfortable and large + compact keep size-specific toolbar & tool heights.
  await page.getByRole("button", { name: "Open Global Settings" }).click();
  await settings.getByLabel("Global Component Size").selectOption("small");
  await settings.getByLabel("Global Table Density").selectOption("comfortable");
  await settings.getByRole("button", { name: "Close dialog" }).click();
  expect(
    (await table
      .locator(".auto-toolbar-right")
      .getByRole("button", { name: "Add", exact: true })
      .boundingBox())!.height,
  ).toBeCloseTo(26, 0);
  expect((await refreshBtn.boundingBox())!.height).toBeCloseTo(26, 0);

  await page.getByRole("button", { name: "Open Global Settings" }).click();
  await settings.getByLabel("Global Component Size").selectOption("large");
  await settings.getByLabel("Global Table Density").selectOption("compact");
  await settings.getByRole("button", { name: "Close dialog" }).click();
  expect(
    (await table
      .locator(".auto-toolbar-right")
      .getByRole("button", { name: "Add", exact: true })
      .boundingBox())!.height,
  ).toBeCloseTo(38, 0);
  expect((await refreshBtn.boundingBox())!.height).toBeCloseTo(38, 0);

  // AutoSelect menu options and search input keep their authored padding and borderless options.
  await openDemo(page, "form:component", "en");
  const selectTrigger = page
    .locator('.card form.auto-form [data-field="status"] .auto-select-trigger')
    .first();
  await selectTrigger.click();
  const option = page.locator(".auto-select-menu .auto-select-option").first();
  await expect(option).toBeVisible();
  await expect(option).toHaveCSS("border-top-width", "0px");
  await expect(option).toHaveCSS("padding", "6px 10px");
  await expect(option).toHaveCSS("font-size", "13px");
  const selectSearch = page.locator(".auto-select-menu .auto-select-search");
  if ((await selectSearch.count()) > 0) {
    await expect(selectSearch).toHaveCSS("padding", "6px 8px");
  }
  await page.keyboard.press("Escape");

  // Portaled AutoDatePicker popover defines --auto-control-height for its data-size.
  const dateTrigger = page
    .locator('.card form.auto-form [data-field="date"] .auto-date-trigger')
    .first();
  await dateTrigger.click();
  const datePopover = page.locator(".auto-popover.auto-date-popover").first();
  await expect(datePopover).toBeVisible();
  const tokenHeight = await datePopover.evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--auto-control-height").trim(),
  );
  expect(tokenHeight).toBe("42px");
  await page.keyboard.press("Escape");

  // Overflow tab scroll buttons keep padding: 0 instead of inheriting button padding.
  await page.setViewportSize(viewports[2]);
  await openDemo(page, "tabs:basic", "en");
  const scrollBtn = page
    .locator(".card > .auto-tabs .auto-tabs-scroll-next")
    .first();
  if (await scrollBtn.isVisible()) {
    await expect(scrollBtn).toHaveCSS("padding-left", "0px");
    await expect(scrollBtn).toHaveCSS("padding-right", "0px");
  }
});
