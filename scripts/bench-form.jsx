import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AutoForm } from "../dist/index.js";

export async function measure({ size, position }) {
  const frame = () => new Promise(requestAnimationFrame);
  const root = createRoot(document.getElementById("root"));
  let renders = 0,
    notified,
    snapshot;
  function Probe({ children }) {
    renders++;
    return children;
  }
  const fields = Array.from({ length: size }, (_, i) => ({
    name: "f" + i,
    label: "Field " + i,
    defaultValue: "seed",
    tip: "Help",
    ...(i === 0 ? { onChange: (value) => ({ f1: value + "!" }) } : {}),
    ...(i === 2 ? { disabled: (values) => values.f0.endsWith("1") } : {}),
  }));
  flushSync(() =>
    root.render(
      <AutoForm
        fields={fields}
        labelPosition={position}
        tipComponent={Probe}
        onChange={(values) => {
          notified = performance.now();
          snapshot = values;
        }}
      />,
    ),
  );
  await frame();
  await frame();
  const inputs = document.querySelectorAll("input");
  if (inputs.length !== size) throw Error("field count");
  const set = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  ).set;
  const samples = [];
  for (let i = 0; i < 7; i++) {
    await frame();
    renders = 0;
    const value = "edit" + i;
    const start = performance.now();
    set.call(inputs[0], value);
    flushSync(() =>
      inputs[0].dispatchEvent(new Event("input", { bubbles: true })),
    );
    document.body.getBoundingClientRect();
    const sync = performance.now() - start;
    if (
      snapshot.f0 !== value ||
      inputs[1].value !== value + "!" ||
      inputs[2].disabled !== (i === 1) ||
      snapshot["f" + (size - 1)] !== "seed"
    )
      throw Error("stale field");
    if (i >= 2)
      samples.push({
        notifyMs: notified - start,
        syncMs: sync,
        tipRenders: renders,
      });
  }
  const median = (key) =>
    +samples
      .map((s) => s[key])
      .sort((a, b) => a - b)[2]
      .toFixed(2);
  return {
    size,
    position,
    notifyMs: median("notifyMs"),
    syncMs: median("syncMs"),
    tipRenders: median("tipRenders"),
  };
}
