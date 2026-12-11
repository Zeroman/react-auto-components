import { expect, test } from "@playwright/test";

test("AutoDatePicker stress mounts 2,000 pickers with zero closed popovers and stays interactive", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/#/date");
  await expect(page.locator("h1")).toHaveText("AutoDatePicker");
  await expect(page.locator(".auto-date")).toHaveCount(500);
  await expect(page.locator(".auto-date-popover")).toHaveCount(0);

  // Scale up to 2,000 closed date pickers
  await page.getByLabel("Pickers").selectOption("2000");
  await expect(page.locator(".auto-date")).toHaveCount(2000);
  await expect(page.locator(".auto-date-popover")).toHaveCount(0);
  await expect(page.getByTestId("date-stress-ms")).toContainText("ms");

  // Open one picker and pick a date
  const firstInput = page.getByLabel("Date 0", { exact: true });
  await firstInput.click();
  await expect(page.locator(".auto-date-popover")).toHaveCount(1);
  await page
    .locator(".auto-date-cell:not([data-outside])", { hasText: /^18$/ })
    .click();
  await expect(firstInput).toHaveValue("2026-01-18");
  await expect(page.locator(".auto-date-popover")).toHaveCount(0);

  // Switch to range mode with 500 pickers
  await page.getByLabel("Pickers").selectOption("500");
  await page.getByLabel("Mode").selectOption("range");
  await expect(page.locator(".auto-date.is-range")).toHaveCount(500);
  await expect(page.locator(".auto-date-popover")).toHaveCount(0);

  expect(errors).toEqual([]);
});
