import { openComponent } from "./helpers/navigation";
import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("equal layout splits the row evenly, truncates and keeps switching", async ({
  page,
}) => {
  await openComponent(page, "AutoTabs", "Equal width");
  const demo = page.locator(".equal-tabs-demo");
  const tabsRoot = demo.locator(".auto-tabs");
  await expect(tabsRoot).toHaveAttribute("data-tab-layout", "equal");

  // No scroll affordances even though the labels cannot fit 360px.
  await expect(demo.locator(".auto-tabs-scroll-btn")).toHaveCount(0);

  // Every trigger takes an equal share of the row.
  const widths = await demo.locator("[role='tab']").evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().width),
  );
  expect(widths).toHaveLength(4);
  const spread = Math.max(...widths) - Math.min(...widths);
  expect(spread).toBeLessThanOrEqual(1);
  expect(Math.min(...widths)).toBeGreaterThan(40);

  // The long label truncates with an ellipsis and keeps its full title.
  const longTab = page.getByRole("tab", {
    name: "Performance reports and insights",
  });
  await expect(longTab).toHaveAttribute(
    "title",
    "Performance reports and insights",
  );
  expect(await longTab.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );

  // Selection keeps working and the layout can be switched back.
  await page.getByRole("tab", { name: "Profile" }).click();
  await expect(page.getByRole("tab", { name: "Profile" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // headerExtra sits left of the tab row, actions right of it.
  const back = demo.getByRole("button", { name: "Back" });
  const more = demo.getByRole("button", { name: "More" });
  const firstTab = demo.locator("[role='tab']").first();
  const lastTab = demo.locator("[role='tab']").nth(3);
  expect(
    (await back.boundingBox())!.x +
      (await back.boundingBox())!.width,
  ).toBeLessThanOrEqual((await firstTab.boundingBox())!.x);
  expect((await more.boundingBox())!.x).toBeGreaterThanOrEqual(
    (await lastTab.boundingBox())!.x + (await lastTab.boundingBox())!.width,
  );

  await demo.getByLabel("Equal width").click();
  await expect(tabsRoot).toHaveAttribute("data-tab-layout", "scroll");
});

test("fixed tabs remain directly reachable while ordinary tasks scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openComponent(page, "AutoTabs", "Fixed tabs");
  const demo = page.locator(".fixed-tabs-demo");
  const fixed = demo.locator(".auto-tabs-fixed");
  const list = demo.locator(".auto-tab-list");
  const home = fixed.getByRole("tab", { name: "Home", exact: true });
  const inbox = fixed.getByRole("tab", { name: "Inbox 3", exact: true });

  await expect(home).toBeVisible();
  await expect(inbox).toBeVisible();
  await expect(fixed.locator("[role='tab']")).toHaveCount(2);
  await expect(list.locator("[role='tab']")).toHaveCount(18);
  expect(
    await list.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);

  const homeBefore = await home.boundingBox();
  const inboxBefore = await inbox.boundingBox();
  await list.getByRole("tab", { name: "Task 18", exact: true }).click();
  await expect
    .poll(() => list.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);
  expect((await home.boundingBox())!.x).toBe(homeBefore!.x);
  expect((await inbox.boundingBox())!.x).toBe(inboxBefore!.x);

  await home.click();
  await expect(home).toHaveAttribute("aria-selected", "true");
  await expect(demo.getByText("Home stays directly reachable.")).toBeVisible();
});

test("overflowing tabs scroll the initial active tab completely into view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openComponent(page, "AutoTabs", "Overflow scrolling");
  const tabsRoot = page.locator(".card .auto-tabs").first();
  const list = tabsRoot.locator(".auto-tab-list");
  const activeTab = list.getByRole("tab", { name: "Project 11", exact: true });
  await expect(activeTab).toHaveAttribute("aria-selected", "true");
  await expect
    .poll(async () => {
      const listBox = await list.boundingBox();
      const activeBox = await activeTab.boundingBox();
      if (!listBox || !activeBox) return false;
      return (
        activeBox.x >= listBox.x - 1 &&
        activeBox.x + activeBox.width <= listBox.x + listBox.width + 1
      );
    })
    .toBe(true);
});
