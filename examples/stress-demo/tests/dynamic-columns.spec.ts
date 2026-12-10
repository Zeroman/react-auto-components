import { expect, test } from "@playwright/test";

test("adding and removing columns preserves the sorted selection and scroll position", async ({
  page,
}) => {
  await page.goto("/#/table");
  await page
    .getByRole("button", { name: "Dynamic columns", exact: true })
    .click();
  await page.getByRole("button", { name: "Sort Name", exact: true }).click();
  const sortedHeader = page
    .getByRole("columnheader")
    .filter({ hasText: "Name" });
  await expect(sortedHeader).toHaveAttribute("aria-sort", "ascending");

  const row = page.getByRole("checkbox", { name: /^Select row / }).nth(12);
  const label = await row.getAttribute("aria-label");
  expect(label).toBeTruthy();
  const selected = page.getByRole("checkbox", { name: label!, exact: true });
  await selected.check();
  const scroll = page.locator(".auto-table-scroll");
  const original = await scroll.evaluateHandle((el) => {
    el.scrollTop = 500;
    return el;
  });
  const offset = await scroll.evaluate((el) => el.scrollTop);
  expect(offset).toBe(500);
  await expect(selected).toBeChecked();

  await expect(scroll.locator('tr[data-row-id][data-index="0"]')).toHaveCount(
    0,
  );
  const names = scroll.getByRole("cell", { name: /^Row-\d+$/ });
  const sortedNames = await names.allTextContents();
  expect(new Set(sortedNames).size).toBeGreaterThan(1);
  expect(sortedNames).toEqual([...sortedNames].sort());

  const added = page.getByRole("columnheader").filter({ hasText: "Dynamic 1" });
  await expect(added).toHaveCount(0);
  for (const [action, count] of [
    ["Add column", 1],
    ["Remove column", 0],
  ] as const) {
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(added).toHaveCount(count);
    await expect(sortedHeader).toHaveAttribute("aria-sort", "ascending");
    await expect(selected).toBeChecked();
    await expect(names).toHaveText(sortedNames);
    expect(
      await scroll.evaluate((el, previous) => el === previous, original),
    ).toBe(true);
    expect(await scroll.evaluate((el) => el.scrollTop)).toBe(offset);
  }
  await original.dispose();
});
