import { afterEach, expect, test } from "vitest";
import { attachToolbar } from "../packages/devtools/src/toolbar";

const driver = { execute: async () => ({}) };
let restoreMedia: (() => void) | undefined;

afterEach(() => {
  document
    .querySelectorAll("[data-rac-devtools-toolbar]")
    .forEach((node) => node.remove());
  restoreMedia?.();
  restoreMedia = undefined;
  delete (globalThis as { CropTarget?: unknown }).CropTarget;
});

/** Minimal display-media stand-in. jsdom has no capture devices. */
function installMedia(cropTo: () => Promise<void>) {
  const previous = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  const track = {
    readyState: "live",
    cropTo,
    stop() {
      track.readyState = "ended";
    },
    addEventListener() {},
  };
  Object.defineProperty(globalThis, "CropTarget", {
    configurable: true,
    value: { fromElement: async () => ({}) },
  });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getDisplayMedia: async () => ({
        getVideoTracks: () => [track],
        getTracks: () => [track],
      }),
    },
  });
  restoreMedia = () => {
    if (previous) Object.defineProperty(navigator, "mediaDevices", previous);
    else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  };
}

function authorize() {
  const root = document.querySelector(
    "[data-rac-devtools-toolbar]",
  )?.shadowRoot;
  const button = [...(root?.querySelectorAll("button") ?? [])].find((item) =>
    /Authorize screenshot|授权截图/.test(item.textContent ?? ""),
  );
  if (!button) throw new Error("Authorize button was not mounted");
  button.click();
}

test("a capture deadline during tab verification stays a timeout", async () => {
  installMedia(() => new Promise(() => {}));
  const toolbar = attachToolbar(driver, () => []);
  const pending = toolbar.capture(400);
  authorize();
  await expect(pending).rejects.toMatchObject({
    code: "RAC-DEVTOOLS-SCREENSHOT",
    problem: "The browser did not provide a screenshot frame.",
  });
  toolbar.dispose();
});

test("a crop rejection before the deadline reports an unverified surface", async () => {
  installMedia(() => Promise.reject(new Error("wrong surface")));
  const toolbar = attachToolbar(driver, () => []);
  const pending = toolbar.capture(2000);
  authorize();
  await expect(pending).rejects.toMatchObject({
    code: "RAC-DEVTOOLS-SCREENSHOT",
    problem:
      "The selected surface is not the current tab or cannot be verified.",
  });
  toolbar.dispose();
});

test("waiting out the deadline without authorizing stays an authorization timeout", async () => {
  const toolbar = attachToolbar(driver, () => []);
  await expect(toolbar.capture(40)).rejects.toMatchObject({
    code: "RAC-DEVTOOLS-SCREENSHOT",
    problem: "Timed out waiting for screenshot authorization.",
  });
  toolbar.dispose();
});
