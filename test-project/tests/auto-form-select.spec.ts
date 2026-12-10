import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/fixtures/auto-form-select.html");
});

test("form selection preserves falsy and multiple values through submit and reset", async ({
  page,
}) => {
  const form = page.locator("form").first();
  const choice = form.getByRole("combobox", { name: "Choice" });
  await expect(choice).toContainText("Zero");
  await choice.click();
  await page.getByRole("option", { name: "No" }).click();
  await form.getByRole("combobox", { name: "Tags" }).click();
  await page.getByRole("option", { name: "Beta" }).click();
  await form.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByTestId("submitted")).toHaveText(
    '{"choice":false,"tags":["a","b"]}',
  );

  await form.getByRole("button", { name: "Reset" }).click();
  await expect(choice).toContainText("Zero");
  await expect(form.getByRole("combobox", { name: "Tags" })).toContainText(
    "Alpha",
  );
  await expect(form.getByRole("combobox", { name: "Tags" })).not.toContainText(
    "Beta",
  );
});

test("an AutoForm select remains interactive inside AutoDialog", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Open managed dialog" }).click();
  const dialog = page.getByRole("dialog", { name: "Managed edit" });
  await dialog.getByRole("combobox", { name: "Choice" }).click();
  await expect(dialog.getByRole("listbox")).toBeVisible();
  await dialog.getByRole("option", { name: "No" }).click();
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByTestId("dialog-submitted")).toHaveText(
    '{"choice":false,"tags":["a"]}',
  );
});

test("a legacy virtual select remains interactive inside a native modal dialog", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Open native dialog" }).click();
  const dialog = page.getByRole("dialog", { name: "Native edit" });
  await dialog.getByRole("combobox", { name: "Choice" }).click();
  await page.getByRole("option", { name: "No" }).click({ timeout: 1500 });
  await expect(dialog.getByRole("combobox", { name: "Choice" })).toContainText(
    "No",
  );
});

test("a locally themed form keeps its select menu in the same theme", async ({
  page,
}) => {
  const form = page.getByTestId("dark-form");
  const trigger = form.getByRole("combobox", { name: "Choice" });
  await trigger.click();
  const menu = page.locator(".auto-select-menu");
  await expect(menu).toBeVisible();
  const triggerBackground = await trigger.evaluate((element) =>
    getComputedStyle(element).getPropertyValue("--auto-bg").trim(),
  );
  const menuBackground = await menu.evaluate((element) =>
    getComputedStyle(element).getPropertyValue("--auto-bg").trim(),
  );
  expect(menuBackground).toBe(triggerBackground);
});

test("the clear action is reachable and operable with a keyboard", async ({
  page,
}) => {
  const form = page.locator("form").first();
  const choice = form.getByRole("combobox", { name: "Choice" });
  await choice.focus();
  await page.keyboard.press("Tab");
  const clear = form.getByRole("button", { name: "Clear" }).first();
  await expect(clear).toBeFocused({ timeout: 500 });
  await page.keyboard.press("Enter");
  await expect(choice).toContainText("Select");
});

test("an individual selected tag can be removed with a keyboard", async ({
  page,
}) => {
  const form = page.locator("form").first();
  const tags = form.getByRole("combobox", { name: "Tags" });
  await tags.focus();
  await page.keyboard.press("Tab");
  const remove = tags.getByRole("button", { name: "Remove" }).first();
  await expect(remove).toBeFocused({ timeout: 500 });
  await page.keyboard.press("Enter");
  await expect(tags).not.toContainText("Alpha");
});
