import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, test } from "vitest";
import { AutoDatePicker, AutoSelect, AutoTable } from "../src";

// jsdom runs the real cascade (specificity, order, custom property
// inheritance) but has no pointer state and leaves var()/calc() unresolved.
// Hover is modelled as an attribute, which weighs the same as the pseudo-class.
const css = readFileSync(resolve("src/styles/base.css"), "utf8").replaceAll(
  ":hover",
  "[data-hover]",
);
// jsdom has a light OS; this stands in for a dark one.
const osDarkCss = css.replaceAll(
  "@media (prefers-color-scheme: dark)",
  "@media all",
);
const style = document.createElement("style");

beforeAll(() => {
  // setup.ts pins --auto-text inline, which would mask the dark token.
  document.documentElement.removeAttribute("style");
  style.textContent = css;
  document.head.append(style);
});

afterEach(() => {
  style.textContent = css;
  document.documentElement.removeAttribute("data-auto-theme");
  document.documentElement.removeAttribute("data-preset");
  document.documentElement.removeAttribute("style");
});

function mount(html: string) {
  document.body.innerHTML = html;
  return document.querySelector<HTMLElement>("[data-target]")!;
}

function substitute(value: string, element: Element): string {
  // Innermost var() first, so nested fallbacks resolve from the inside out.
  const next = value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/,
    (_, name: string, fallback = "") =>
      getComputedStyle(element).getPropertyValue(name).trim() || fallback,
  );
  return next === value ? value : substitute(next, element);
}

function computed(element: Element, property: string) {
  return substitute(
    getComputedStyle(element).getPropertyValue(property),
    element,
  );
}

function length(element: Element, property: string) {
  const value = computed(element, property);
  const difference = /^calc\(([\d.]+)px - ([\d.]+)px\)$/.exec(value);
  // CSS clamps an out-of-range calc() result, so a negative radius becomes 0.
  return difference
    ? `${Math.max(0, Number(difference[1]) - Number(difference[2]))}px`
    : value;
}

const themes = [
  { theme: "light", accent: "#176b54", onAccent: "#fff", text: "#202e29" },
  { theme: "dark", accent: "#3cbf8f", onAccent: "#0c1512", text: "#e3ebe6" },
];

describe.each(themes)("$theme theme", ({ theme, accent, onAccent, text }) => {
  test.each(["auto-root", "auto-root auto-overlay", "auto-popover"])(
    "primary buttons on .%s keep a readable accent fill, also when hovered",
    (surface) => {
      document.documentElement.dataset.autoTheme = theme;
      const button = mount(
        `<div class="${surface}"><button class="auto-primary" data-target>Save</button></div>`,
      );

      expect(computed(button, "color")).toBe(onAccent);
      expect(computed(button, "background")).toBe(accent);

      button.setAttribute("data-hover", "");
      expect(computed(button, "color")).toBe(onAccent);
      expect(computed(button, "background")).toBe(
        `color-mix(in srgb, ${accent} 90%, ${text})`,
      );

      button.setAttribute("disabled", "");
      expect(computed(button, "background")).toBe(accent);
    },
  );

  test.each([
    ["auto-search-more-popover-btn", "auto-more-count"],
    ["auto-search-popover-title-row", "auto-more-count"],
    ["auto-select-inline-list", "auto-select-option-checkbox is-checked"],
  ])("the accent mark in .%s uses the on-accent color", (parent, mark) => {
    document.documentElement.dataset.autoTheme = theme;
    const element = mount(
      `<div class="auto-root"><div class="${parent}"><span class="${mark}" data-target>2</span></div></div>`,
    );

    expect(computed(element, "color")).toBe(onAccent);
  });

  test("the table loading bar follows the accent", () => {
    document.documentElement.dataset.autoTheme = theme;
    const bar = mount(
      `<div class="auto-root auto-table"><div class="auto-table-progress" data-loading="true" data-target></div></div>`,
    );
    // jsdom cannot compute pseudo-elements, so read the rule itself.
    const rule = [...style.sheet!.cssRules].find(
      (candidate): candidate is CSSStyleRule =>
        "selectorText" in candidate &&
        candidate.selectorText ===
          '.auto-table-progress[data-loading="true"]::after',
    )!;
    const background = () =>
      substitute(rule.style.getPropertyValue("background"), bar);

    expect(background()).toBe(accent);
    document.documentElement.style.setProperty("--auto-primary", "#123456");
    expect(background()).toBe("#123456");
  });

  test("the date panel OK button is styled as a primary button", async () => {
    document.documentElement.dataset.autoTheme = theme;
    const user = userEvent.setup();
    render(
      <AutoDatePicker
        showTime
        aria-label="Meeting"
        defaultValue="2026-09-10 09:30"
      />,
    );
    await user.click(screen.getByLabelText("Meeting"));
    const ok = screen.getByRole("button", { name: "OK" });

    expect(computed(ok, "color")).toBe(onAccent);
    expect(computed(ok, "background")).toBe(accent);
  });

  test.each([
    "auto-root",
    "auto-root auto-overlay",
    "auto-root auto-select-menu",
    "auto-popover",
  ])("checkboxes and radios on .%s take the accent", (surface) => {
    document.documentElement.dataset.autoTheme = theme;
    for (const type of ["checkbox", "radio"]) {
      const input = mount(
        `<div class="${surface}"><input type="${type}" data-target></div>`,
      );
      expect(computed(input, "accent-color")).toBe(accent);
    }
  });
});

test("--auto-primary-text still overrides the primary label color", () => {
  document.documentElement.style.setProperty("--auto-primary-text", "#123456");
  const button = mount(
    `<div class="auto-root"><button class="auto-primary" data-target>Save</button></div>`,
  );

  expect(computed(button, "color")).toBe("#123456");
});

test("host rules on checkboxes win, and controls outside the library are left alone", () => {
  const host = document.createElement("style");
  host.textContent = ".host-choice { accent-color: #ff0000 }";
  document.head.prepend(host);
  try {
    const styled = mount(
      `<div class="auto-root"><input type="checkbox" class="host-choice" data-target></div>`,
    );
    // jsdom serializes literal colors as rgb().
    expect(computed(styled, "accent-color")).toBe("rgb(255, 0, 0)");

    const outside = mount(`<div><input type="checkbox" data-target></div>`);
    expect(computed(outside, "accent-color")).not.toContain("#176b54");
  } finally {
    host.remove();
  }
});

const root = (size?: string) =>
  `<div class="auto-root"${size ? ` data-size="${size}"` : ""}>`;
const settings = `<div class="auto-root auto-overlay" data-size="medium"><div class="auto-settings">`;
const controls = [
  "<button data-target>Go</button>",
  '<input type="text" data-target>',
  "<select data-target></select>",
  "<textarea data-target></textarea>",
];

// Radii in px for: the default token, --auto-radius: 12px, --auto-radius: 0px.
test.each([
  ["unsized", root(), [6, 10, 0]],
  ["small", root("small"), [4, 8, 0]],
  ["medium", root("medium"), [6, 10, 0]],
  ["large", root("large"), [8, 12, 0]],
  ["settings panel", settings, [5, 9, 0]],
] as const)(
  "--auto-radius reaches %s buttons and fields",
  (_, wrapper, [initial, rounded, square]) => {
    for (const control of controls) {
      const element = mount(`${wrapper}${control}`);
      const radius = () => length(element, "border-radius");
      document.documentElement.removeAttribute("style");

      expect(radius(), control).toBe(`${initial}px`);
      document.documentElement.style.setProperty("--auto-radius", "12px");
      expect(radius(), control).toBe(`${rounded}px`);
      document.documentElement.style.setProperty("--auto-radius", "0px");
      expect(radius(), control).toBe(`${square}px`);
    }
  },
);

const paletteTokens = [
  "--auto-accent",
  "--auto-accent-soft",
  "--auto-bg",
  "--auto-muted",
  "--auto-text",
  "--auto-secondary",
  "--auto-border",
  "--auto-danger",
  "--auto-on-accent",
  "--auto-scrim",
  "--auto-shadow-overlay",
  "--auto-shadow-soft",
];
const palette = (element: Element) =>
  paletteTokens.map((token) => computed(element, token).trim());

// Unforced light declares no color-scheme ("") so the host's value is inherited.
test.each([
  // OS, <html>, subtree, expected palette, expected color-scheme
  ["dark", null, "light", "light", "light"],
  ["dark", "dark", "light", "light", "light"],
  ["light", "dark", "light", "light", "light"],
  ["dark", null, null, "dark", "dark"],
  ["dark", "light", null, "light", "light"],
  ["dark", "light", "dark", "dark", "dark"],
  ["light", null, "dark", "dark", "dark"],
  ["light", "dark", null, "dark", "dark"],
  ["light", null, null, "light", ""],
] as const)(
  "%s OS, <html> theme %s, subtree %s renders %s",
  (os, rootTheme, subtree, expected, colorScheme) => {
    const root = document.documentElement;
    root.dataset.autoTheme = expected;
    const reference = palette(root);
    root.removeAttribute("data-auto-theme");
    expect(reference).not.toContain("");

    style.textContent = os === "dark" ? osDarkCss : css;
    if (rootTheme) root.dataset.autoTheme = rootTheme;
    for (const surface of [
      "auto-root",
      "auto-root auto-overlay",
      "auto-popover",
    ]) {
      const element = mount(
        `<div${subtree ? ` data-auto-theme="${subtree}"` : ""}><div class="${surface}" data-target></div></div>`,
      );
      expect(palette(element), surface).toEqual(reference);
      expect(computed(element, "color-scheme"), surface).toBe(colorScheme);
    }
  },
);

test("forced light keeps host overrides on popups and on the subtree itself", () => {
  style.textContent = osDarkCss;
  const host = document.createElement("style");
  host.textContent =
    "[data-preset] { --auto-accent: #123456 } .brand { --auto-accent: #654321; color-scheme: normal }";
  document.head.append(host);
  try {
    // A portal copies data-auto-theme but not the host's own preset attribute.
    document.documentElement.dataset.autoTheme = "light";
    document.documentElement.dataset.preset = "brand";
    const popup = mount(
      `<div class="auto-popover" data-auto-theme="light" data-target></div>`,
    );
    expect(computed(popup, "--auto-accent").trim()).toBe("#123456");

    document.documentElement.removeAttribute("data-auto-theme");
    document.documentElement.removeAttribute("data-preset");
    const branded = mount(
      `<div class="auto-root brand" data-auto-theme="light" data-target></div>`,
    );
    expect(computed(branded, "--auto-accent").trim()).toBe("#654321");
    expect(computed(branded, "color-scheme")).toBe("normal");
  } finally {
    host.remove();
  }
});

test("date picker and select popups from a light subtree stay light on a dark OS", async () => {
  style.textContent = osDarkCss;
  const user = userEvent.setup();
  render(
    <div data-auto-theme="light">
      <AutoDatePicker
        showTime
        aria-label="Meeting"
        defaultValue="2026-09-10 09:30"
      />
      <AutoSelect
        aria-label="Fruit"
        virtual={false}
        options={[{ label: "Apple", value: "apple" }]}
      />
    </div>,
  );
  const isLightPortal = (popup: Element) => {
    expect(popup.parentElement!.closest("[data-auto-theme]")).toBeNull();
    expect(computed(popup, "--auto-accent").trim()).toBe("#176b54");
    expect(computed(popup, "color-scheme")).toBe("light");
  };

  await user.click(screen.getByLabelText("Meeting"));
  const ok = screen.getByRole("button", { name: "OK" });
  isLightPortal(ok.closest(".auto-date-popover")!);
  expect(computed(ok, "background")).toBe("#176b54");
  await user.keyboard("{Escape}");

  await user.click(screen.getByRole("combobox", { name: "Fruit" }));
  isLightPortal(screen.getByRole("listbox").closest(".auto-select-menu")!);
});

test("a dark table gets dark native checkboxes and a themed drag grip", () => {
  document.documentElement.dataset.autoTheme = "dark";
  const { container } = render(
    <AutoTable
      id="style-tokens"
      rowKey="id"
      data={[{ id: "1", name: "Alice" }]}
      virtual={false}
      columns={[{ key: "name", label: "Name" }]}
    />,
  );
  const checkbox = container.querySelector('thead input[type="checkbox"]')!;

  expect(computed(checkbox, "accent-color")).toBe("#3cbf8f");
  expect(computed(checkbox.closest(".auto-root")!, "color-scheme")).toBe(
    "dark",
  );
  expect(computed(container.querySelector(".auto-drag-grip")!, "color")).toBe(
    "#9aaba1",
  );
});

// These two rules are outranked in the rendered cascade today, so read them.
test.each([
  [".auto-search-popover-close[data-hover]", "#202a25"],
  ["th.auto-th-dragging", "#202a25"],
])("the fallback in %s follows the dark theme", (selector, expected) => {
  document.documentElement.dataset.autoTheme = "dark";
  const rule = [...style.sheet!.cssRules].find(
    (candidate): candidate is CSSStyleRule =>
      "selectorText" in candidate && candidate.selectorText === selector,
  )!;

  expect(
    substitute(
      rule.style.getPropertyValue("background"),
      document.documentElement,
    ),
  ).toBe(expected);
});
