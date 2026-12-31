import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AutoSelect } from "../dist/index.js";

export async function measure(size) {
  const frame = () => new Promise(requestAnimationFrame);
  const root = createRoot(document.getElementById("root"));
  const options = Array.from({ length: size }, (_, i) => ({
    label: (i % 10 === 0 ? "北京" : "上海") + " Item " + i,
    value: i,
    group: "部门" + (i % 100),
  }));
  function time(fn) {
    const start = performance.now();
    flushSync(fn);
    document.body.getBoundingClientRect();
    return performance.now() - start;
  }
  const mount = time(() =>
    root.render(<AutoSelect options={options} virtual />),
  );
  await frame();
  const open = time(() => document.querySelector("[role=combobox]").click());
  await frame();
  await frame();
  const input = document.querySelector(".auto-select-search");
  const set = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  ).set;
  function search(text, first) {
    const elapsed = time(() => {
      set.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const result = document.querySelector("[role=option]");
    if (result?.title !== first)
      throw Error(text + " got " + result?.title + " expected " + first);
    return elapsed;
  }
  window.runSearch = search;
  const initial = search("北", "北京 Item 0");
  const samples = {};
  for (let i = 0; i < 5; i++) {
    for (const [text, first] of [
      ["北京", "北京 Item 0"],
      ["北京 iTeM 99", "北京 Item 990"],
      ["北京 item 999", "北京 Item 9990"],
      ["不存在", undefined],
      ["部门23", "上海 Item 23"],
      ["", "北京 Item 0"],
      ["北", "北京 Item 0"],
    ]) {
      await frame();
      (samples[text || "clear"] ??= []).push(search(text, first));
    }
  }
  return {
    size,
    mount: Math.round(mount),
    open: Math.round(open),
    initial: Math.round(initial),
    ...Object.fromEntries(
      Object.entries(samples).map(([k, v]) => [
        k,
        +v.sort((a, b) => a - b)[2].toFixed(1),
      ]),
    ),
  };
}
