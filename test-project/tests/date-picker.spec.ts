import { expect, test } from "@playwright/test";
import { openComponent } from "./helpers/navigation";

test("AutoDatePicker menu entry works for single, range, AutoForm, and 500-instance performance", async ({
  page,
}) => {
  await page.goto("/");
  await openComponent(page, "AutoDatePicker", "Date, Time & Range");

  // Single Date calendar pick
  const singleInput = page.getByLabel("Single Date");
  await expect(singleInput).toHaveValue("2026-12-11");
  await singleInput.click();
  await page.getByRole("gridcell", { name: "20" }).click();
  await expect(singleInput).toHaveValue("2026-12-20");

  // AutoForm integration with shortcuts
  await page.getByLabel("Sprint Window start").click();
  await page.getByRole("button", { name: "Q4" }).click();
  await expect(page.getByLabel("Sprint Window start")).toHaveValue("2026-10-01");
  await expect(page.getByLabel("Sprint Window end")).toHaveValue("2026-12-31");

  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator(".mock-result")).toContainText(
    '"sprintWindow":["2026-10-01","2026-12-31"]',
  );

  // 500 Instances performance tab
  await openComponent(page, "AutoDatePicker", "500 Instances");
  await expect(page.getByTestId("date-perf-stats")).toContainText(
    "Mounted: 500 pickers",
  );
  await expect(page.locator(".auto-date")).toHaveCount(500);
  // Zero calendar popovers mounted while closed
  await expect(page.locator(".auto-date-popover")).toHaveCount(0);

  // Remount benchmark
  await page.getByRole("button", { name: "Remount 500 Pickers" }).click();
  await expect(page.getByTestId("date-perf-stats")).toContainText("ms");
  await expect(page.locator(".auto-date")).toHaveCount(500);

  // Opening one of the 500 pickers still works immediately
  await page.getByLabel("Perf date 1", { exact: true }).click();
  await expect(page.getByRole("grid")).toBeVisible();
});
