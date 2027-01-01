import { createRequire } from "node:module";
import { test, expect } from "@playwright/test";

const css = createRequire(import.meta.url).resolve(
  "@zeroman.yang/react-auto-components/style.css",
);

test.beforeEach(async ({ page }) => {
  await page.setContent("<style>.host { accent-color: red }</style>");
  await page.addStyleTag({ path: css });
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} surfaces use the accent for actions, choices and loading`, async ({
    page,
  }) => {
    const dark = theme === "dark";
    const accent = dark ? "rgb(60, 191, 143)" : "rgb(23, 107, 84)";
    const label = dark ? "rgb(12, 21, 18)" : "rgb(255, 255, 255)";
    await page.emulateMedia({ colorScheme: dark ? "light" : "dark" });
    await page.evaluate((theme) => {
      document.documentElement.dataset.autoTheme = theme;
      document.body.innerHTML =
        ["auto-root", "auto-overlay auto-root", "auto-popover"]
          .map(
            (surface) => `
        <div class="${surface}" style="position:static;display:block">
          <button class="auto-primary">OK</button><input type="checkbox"><input type="radio">
        </div>`,
          )
          .join("") +
        `
        <div class="auto-root">
          <div class="auto-table-progress" data-loading="true"></div>
          <div class="auto-search-more-popover-btn"><span class="auto-more-count">2</span></div>
          <div class="auto-select-inline-list"><span class="auto-select-option-checkbox is-checked"></span></div>
          <input type="checkbox" class="host"><span class="auto-drag-grip"></span>
        </div>
        <input type="checkbox" id="outside">
        <span id="hover" style="background:color-mix(in srgb,var(--auto-accent) 90%,var(--auto-text))"></span>`;
    }, theme);
    const hover = await page
      .locator("#hover")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    for (const button of await page.locator("button").all()) {
      await expect(button).toHaveCSS("background-color", accent);
      await button.hover();
      await expect(button).toHaveCSS("background-color", hover);
      await expect(button).toHaveCSS("color", label);
      await button.evaluate((el) => el.setAttribute("disabled", ""));
      await expect(button).toHaveCSS("background-color", accent);
    }
    for (const choice of await page.locator("div input:not(.host)").all())
      await expect(choice).toHaveCSS("accent-color", accent);
    for (const mark of await page.locator(".auto-more-count,.is-checked").all())
      await expect(mark).toHaveCSS("color", label);
    await expect(page.locator(".host")).toHaveCSS(
      "accent-color",
      "rgb(255, 0, 0)",
    );
    await expect(page.locator("#outside")).not.toHaveCSS(
      "accent-color",
      accent,
    );
    if (dark)
      await expect(page.locator(".auto-drag-grip")).toHaveCSS(
        "color",
        "rgb(154, 171, 161)",
      );
    const progress = () =>
      page
        .locator(".auto-table-progress")
        .evaluate((el) => getComputedStyle(el, "::after").backgroundColor);
    expect(await progress()).toBe(accent);
    await page.evaluate(() =>
      document.documentElement.style.setProperty("--auto-primary", "#123456"),
    );
    expect(await progress()).toBe("rgb(18, 52, 86)");
  });
}

test("radius overrides propagate and clamp at zero", async ({ page }) => {
  const radii = await page.evaluate(() => {
    return ["", "small", "medium", "large", "settings"].map((size) => {
      document.body.innerHTML = `<div class="auto-root ${size === "settings" ? "auto-overlay" : ""}" data-size="${size === "settings" ? "medium" : size}"><div class="${size === "settings" ? "auto-settings" : ""}"><button data-rac-button>Go</button><input type="text"><select></select><textarea></textarea></div></div>`;
      return ["", "12px", "0px"].map((value) => {
        document.documentElement.style.setProperty("--auto-radius", value);
        return Array.from(
          document.querySelectorAll("button,input,select,textarea"),
          (el) => getComputedStyle(el).borderTopLeftRadius,
        );
      });
    });
  });
  expect(radii).toEqual(
    [
      [6, 10, 0],
      [4, 8, 0],
      [6, 10, 0],
      [8, 12, 0],
      [5, 9, 0],
    ].map((row) => row.map((px) => Array(4).fill(px + "px"))),
  );
});

test("forced light subtrees and host accents survive dark OS preferences", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => {
    document.body.innerHTML =
      '<div class="auto-root" data-auto-theme="dark"><div class="auto-root" data-auto-theme="light"><button class="auto-primary">Go</button></div></div><div class="auto-popover" data-auto-theme="light"></div>';
  });
  await expect(page.locator("button")).toHaveCSS(
    "background-color",
    "rgb(23, 107, 84)",
  );
  await expect(page.locator('[data-auto-theme="light"]').first()).toHaveCSS(
    "color-scheme",
    "light",
  );
  await page.evaluate(() => {
    document.documentElement.dataset.autoTheme = "light";
    document.documentElement.style.setProperty("--auto-accent", "#123456");
  });
  await expect(page.locator(".auto-popover")).toHaveCSS(
    "--auto-accent",
    "#123456",
  );
});
