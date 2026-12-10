import { expect, test } from "@playwright/test";
import { openComponent } from "./helpers/navigation";

test("the AutoSelect demo and its navigation support Simplified Chinese", async ({
  page,
}) => {
  await page.goto("/");
  await openComponent(page, "AutoSelect");
  await page
    .locator(".topbar")
    .getByTestId("language-picker")
    .selectOption("zh-CN");

  await expect(page.getByRole("heading", { level: 2 })).toContainText(
    "分组单选与多选",
  );
  await expect(page.getByText("单选（分组）", { exact: true })).toBeVisible();
  await expect(
    page.getByText("多选（最多显示 2 个标签）", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator("aside")
      .getByRole("button", { name: "分组选项", exact: true }),
  ).toBeVisible();

  await page.locator(".auto-select-trigger").first().click();
  await page.getByRole("textbox", { name: "搜索选项" }).fill("not found");
  await expect(page.getByText("无可用选项", { exact: true })).toBeVisible();
});

test("search remains editable and exposes its active option to assistive technology", async ({
  page,
}) => {
  await page.goto("/");
  await openComponent(page, "AutoSelect");
  const trigger = page.locator(".auto-select-trigger").first();
  await trigger.click();
  const search = page.getByRole("textbox", { name: "Search options" });

  await search.fill("not found");
  await expect(search).toBeFocused();
  await search.press("Backspace");
  await expect(search).toHaveValue("not foun");

  await search.fill("Apple");
  const listbox = page.getByRole("listbox");
  const listboxId = await listbox.getAttribute("id");
  await expect(trigger).toHaveAttribute("aria-controls", listboxId!);
  await expect(search).toHaveAttribute("aria-controls", listboxId!);
  await search.press("ArrowDown");
  const option = page.getByRole("option", { name: "Apple" });
  await expect(search).toHaveAttribute(
    "aria-activedescendant",
    (await option.getAttribute("id"))!,
  );
});

test("remote search hides results for the previous query", async ({ page }) => {
  await page.goto("/");
  await openComponent(page, "AutoSelect", "Remote & Infinite Scroll");
  await page.locator(".auto-select-trigger").click();
  const oldOption = page.getByRole("option", { name: "User #6 (Engineering)" });
  await expect(oldOption).toBeVisible();

  await page
    .getByRole("textbox", { name: "Search options" })
    .fill("User #10000");
  expect(await oldOption.count()).toBe(0);
  await expect(
    page.getByRole("option", { name: "User #10000 (Support)" }),
  ).toBeVisible();
});

test("switching language updates previously selected remote user labels", async ({
  page,
}) => {
  await page.goto("/");
  await openComponent(page, "AutoSelect", "Remote & Infinite Scroll");
  const trigger = page.locator(".auto-select-trigger");
  await trigger.click();
  await page.getByRole("textbox", { name: "Search options" }).fill("User #56");
  await page.getByRole("option", { name: "User #56 (Engineering)" }).click();
  await expect(trigger).toContainText("User #56 (Engineering)");
  await trigger.click();

  await page
    .locator(".topbar")
    .getByTestId("language-picker")
    .selectOption("zh-CN");
  await expect(trigger).toContainText("用户 #56（工程部）");
});

test("scrolling a virtual list cannot leave an invisible active option", async ({
  page,
}) => {
  await page.goto("/");
  await openComponent(page, "AutoSelect", "Massive data");
  const trigger = page.locator(".auto-select-trigger");
  await trigger.click();
  const search = page.getByRole("textbox", { name: "Search options" });
  await search.press("ArrowDown");
  const firstActiveId = await search.getAttribute("aria-activedescendant");
  expect(firstActiveId).toBeTruthy();

  const listbox = page.getByRole("listbox");
  await listbox.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    element.dispatchEvent(new Event("scroll", { bubbles: true }));
  });
  await expect
    .poll(() =>
      page.evaluate((id) => !document.getElementById(id!), firstActiveId),
    )
    .toBe(true);
  await expect(search).not.toHaveAttribute(
    "aria-activedescendant",
    firstActiveId!,
  );
  await search.press("Enter");
  await expect(trigger).toContainText("Search 50,000 SKUs...");
  await expect(listbox).toBeVisible();

  await search.press("End");
  const lastOption = page.getByRole("option", { name: "SKU-50000 · Item 50000" });
  await expect(lastOption).toBeVisible();
  await expect(search).toHaveAttribute("aria-activedescendant", (await lastOption.getAttribute("id"))!);
  await search.press("Enter");
  await expect(trigger).toContainText("SKU-50000 · Item 50000");
});
