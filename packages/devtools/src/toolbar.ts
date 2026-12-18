import { RacError } from "./errors.js";

type Driver = {
  execute(cmd: string, payload?: Record<string, unknown>): Promise<unknown>;
};
type CropTrack = MediaStreamTrack & {
  cropTo?: (target: unknown | null) => Promise<void>;
};
type CropFactory = { fromElement(element: Element): Promise<unknown> };
type FrameCaptureFactory = new (track: MediaStreamTrack) => {
  grabFrame(): Promise<ImageBitmap>;
};

const screenshotError = (problem: string, fix: string) =>
  new RacError("RAC-DEVTOOLS-SCREENSHOT", problem, fix);

/** Local, opt-in controls for the same page that registered with the bridge. */
export function attachToolbar(driver: Driver, logs: () => unknown[]) {
  const zh = navigator.language.toLowerCase().startsWith("zh");
  const t = zh
    ? {
        authorize: "授权截图",
        open: "打开 RAC DevTools",
        minimize: "收起",
        hide: "隐藏",
        hideHint: "隐藏工具栏；按 Alt+Shift+D 恢复",
        stop: "停止共享",
        test: "测试截图",
        inspect: "检查页面",
        console: "日志",
        close: "关闭面板",
        preview: "截图预览",
        ready: "就绪",
        waiting: "请点击授权截图并选择当前标签页",
        choosing: "请在浏览器中选择当前标签页",
        preparing: "正在等待截图首帧",
        active: "截图共享中",
        capturing: "正在截图",
        failed: "截图授权或采集失败，请重试",
        inspectTitle: "页面检查",
        consoleTitle: "日志",
        previewTitle: "截图预览",
      }
    : {
        authorize: "Authorize screenshot",
        open: "Open RAC DevTools",
        minimize: "Minimize",
        hide: "Hide",
        hideHint: "Hide toolbar; press Alt+Shift+D to restore",
        stop: "Stop sharing",
        test: "Test screenshot",
        inspect: "Inspect page",
        console: "Console",
        close: "Close panel",
        preview: "Screenshot preview",
        ready: "Ready",
        waiting: "Authorize screenshots and select this tab",
        choosing: "Choose this tab in the browser",
        preparing: "Waiting for first frame",
        active: "Screenshot sharing active",
        capturing: "Capturing screenshot",
        failed: "Screenshot authorization or capture failed",
        inspectTitle: "Page inspection",
        consoleTitle: "Console",
        previewTitle: "Screenshot preview",
      };
  const host = document.createElement("div");
  host.setAttribute("data-rac-devtools-toolbar", "");
  if (typeof host.showPopover === "function")
    host.setAttribute("popover", "manual");
  host.style.cssText =
    "all:initial;position:fixed;inset:auto;top:0;left:50%;margin:0;transform:translateX(-50%);width:max-content;max-width:100vw;z-index:2147483647;pointer-events:none";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    :host { color-scheme: light; font: 12px/1.35 system-ui, sans-serif; }
    :host::backdrop { background: transparent !important; backdrop-filter:none !important;
      -webkit-backdrop-filter:none !important; pointer-events:none !important; }
    * { box-sizing: border-box; }
    .bar { display:flex; flex-wrap:wrap; align-items:center; gap:4px; max-width:100vw; pointer-events:auto;
      padding:5px 7px; color:#f8fafc; background:#172033; border-radius:0 0 0 8px;
      box-shadow:0 2px 10px #0004; }
    strong { padding:0 3px; white-space:nowrap; }
    button { font:inherit; cursor:pointer; pointer-events:auto; padding:4px 7px; border:1px solid #71809a;
      border-radius:4px; color:#fff; background:#293852; }
    button:hover { background:#405575; } button:focus-visible { outline:2px solid #7dd3fc; }
    button:disabled { opacity:.55; cursor:default; }
    .status { max-width:240px; color:#bcd3ec; }
    .panel { position:absolute; top:100%; right:0; width:min(600px, 100vw); max-height:70vh; pointer-events:auto;
      overflow:auto; padding:12px; color:#172033; background:#fff; border:1px solid #9aa8bb;
      box-shadow:0 4px 16px #0004; }
    .capture-indicator { position:absolute; top:3px; right:3px; width:10px; height:10px;
      border-radius:50%; pointer-events:none; z-index:1; background:rgb(0,160,0); }
    .bar[hidden], .panel[hidden], button[hidden] { display:none; }
    .capture-indicator[hidden] { display:none; }
    @keyframes rac-warmup { from { background-color:#b88628 } to { background-color:#ffe19c } }
    .capture-indicator[data-starting] { animation:rac-warmup 1s linear infinite alternate; }
    .panel-header { display:flex; justify-content:space-between; align-items:center; }
    pre { white-space:pre-wrap; overflow-wrap:anywhere; } img { display:block; max-width:100%; height:auto; }
  `;
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "RAC DevTools");
  const title = document.createElement("strong");
  title.textContent = "RAC";
  const button = (label: string) => {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    return el;
  };
  const launcher = button("RAC");
  launcher.setAttribute("aria-label", t.open);
  const minimize = button(t.minimize);
  const hide = button(t.hide);
  hide.title = t.hideHint;
  const authorize = button(t.authorize);
  const test = button(t.test);
  const inspect = button(t.inspect);
  const consoleButton = button(t.console);
  const status = document.createElement("span");
  status.className = "status";
  status.setAttribute("aria-live", "polite");
  status.textContent = t.ready;
  bar.append(
    title,
    authorize,
    test,
    inspect,
    consoleButton,
    status,
    minimize,
    hide,
  );
  bar.hidden = true;
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.hidden = true;
  const indicator = document.createElement("span");
  indicator.className = "capture-indicator";
  indicator.setAttribute("aria-hidden", "true");
  indicator.hidden = true;
  shadow.append(style, launcher, bar, panel, indicator);
  document.documentElement.append(host);
  // A native modal makes everything outside it inert and renders above normal
  // stacking contexts. Keep the same toolbar inside the active modal while it
  // is open, then return it to the document when the modal closes.
  let lastModal: HTMLDialogElement | undefined;
  const observedModalRoots = new WeakSet<ShadowRoot>();
  const observerOptions: MutationObserverInit = {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["open"],
  };
  function focusedModal(): HTMLDialogElement | undefined {
    let active: Element | null = document.activeElement;
    while (active?.shadowRoot?.activeElement)
      active = active.shadowRoot.activeElement;
    while (active) {
      const dialog = active.closest<HTMLDialogElement>("dialog:modal");
      if (dialog) return dialog;
      const root = active.getRootNode();
      active = root instanceof ShadowRoot ? root.host : null;
    }
  }
  function promoteToolbar(force = false) {
    try {
      if (!host.hasAttribute("popover")) return;
      if (force && host.matches(":popover-open")) host.hidePopover();
      if (!host.matches(":popover-open")) host.showPopover();
    } catch {
      // The document may be closing while its modal is removed.
    }
  }
  function placeToolbar() {
    let dialogs: HTMLDialogElement[];
    let focused: HTMLDialogElement | null | undefined;
    try {
      dialogs = Array.from(
        document.querySelectorAll<HTMLDialogElement>("dialog:modal"),
      );
      focused = focusedModal();
      if (lastModal && (!lastModal.isConnected || !lastModal.matches(":modal")))
        lastModal = undefined;
    } catch {
      dialogs = [];
      lastModal = undefined;
    }
    const parent =
      focused ?? lastModal ?? dialogs.at(-1) ?? document.documentElement;
    const root = parent.getRootNode();
    if (root instanceof ShadowRoot && !observedModalRoots.has(root)) {
      observedModalRoots.add(root);
      modalObserver.observe(root, observerOptions);
    }
    if (host.parentElement !== parent) parent.append(host);
    promoteToolbar();
  }
  const modalObserver = new MutationObserver((records) => {
    const relevant =
      !host.isConnected ||
      records.some((record) => {
        if (record.type === "attributes")
          return record.target instanceof HTMLDialogElement;
        return [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            node === host ||
            (node instanceof Element &&
              (node.matches("dialog") ||
                node.querySelector("dialog") ||
                node.contains(host))),
        );
      });
    if (relevant) placeToolbar();
  });
  modalObserver.observe(document.documentElement, observerOptions);
  const onFocusIn = (event: FocusEvent) => {
    try {
      const modal = event
        .composedPath()
        .find(
          (node): node is HTMLDialogElement =>
            node instanceof HTMLDialogElement && node.matches(":modal"),
        );
      if (modal) {
        lastModal = modal;
        placeToolbar();
      } else if (lastModal && !lastModal.matches(":modal")) {
        lastModal = undefined;
        placeToolbar();
      }
    } catch {
      // Modal selectors are optional in browsers without native dialogs.
    }
  };
  document.addEventListener("focusin", onFocusIn, true);
  const onPopoverToggle = (event: Event) => {
    if (event.target === host || !(event.target instanceof HTMLElement)) return;
    try {
      if (
        event.target.matches(":popover-open") &&
        host.matches(":popover-open")
      ) {
        host.hidePopover();
        host.showPopover();
      }
    } catch {
      // Popover support is optional for non-Chromium inspection pages.
    }
  };
  document.addEventListener("toggle", onPopoverToggle, true);
  placeToolbar();

  let stream: MediaStream | undefined;
  let streamVideo: HTMLVideoElement | undefined;
  let starting = false;
  // True only after the user has completed the browser picker and the track
  // is being checked. The capture deadline must not be reported as if the
  // user never authorized.
  let verifying = false;
  let disposed = false;
  let generation = 0;
  let brightFrame = false;
  let previewUrl: string | undefined;
  let sequence: Promise<unknown> = Promise.resolve();
  const waiters = new Set<{
    resolve: (value: MediaStream) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
    deadline: number;
  }>();
  function sharingDeadline() {
    if (!waiters.size) return undefined;
    let latest = 0;
    for (const waiter of waiters)
      if (waiter.deadline > latest) latest = waiter.deadline;
    return latest;
  }
  function settleWaiters(value: MediaStream | Error) {
    for (const waiter of waiters) {
      clearTimeout(waiter.timer);
      if (value instanceof Error) waiter.reject(value);
      else waiter.resolve(value);
    }
    waiters.clear();
  }
  function resetSharing() {
    const old = stream;
    stream = undefined;
    streamVideo?.pause();
    if (streamVideo) {
      streamVideo.srcObject = null;
      streamVideo.remove();
    }
    streamVideo = undefined;
    indicator.hidden = true;
    old?.getTracks().forEach((track) => track.stop());
    authorize.textContent = t.authorize;
    authorize.disabled = false;
    if (!disposed) status.textContent = t.ready;
  }
  const frameTimeout = () =>
    screenshotError(
      "The browser did not provide a screenshot frame.",
      "Keep the selected tab visible and authorize screenshot sharing again.",
    );
  const authorizationTimeout = () =>
    screenshotError(
      "Timed out waiting for screenshot authorization.",
      "Click Authorize screenshot in the selected page and choose this tab.",
    );
  const isFrameTimeout = (error: unknown): error is RacError =>
    error instanceof RacError &&
    error.code === "RAC-DEVTOOLS-SCREENSHOT" &&
    error.problem === "The browser did not provide a screenshot frame.";
  async function bounded<T>(
    operation: Promise<T>,
    deadline?: number,
  ): Promise<T> {
    const remaining =
      deadline === undefined ? 10000 : Math.min(10000, deadline - Date.now());
    if (remaining <= 0) throw frameTimeout();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(frameTimeout()), remaining);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  async function verifyCurrentTab(track: CropTrack, deadline?: number) {
    const factory = (
      globalThis as typeof globalThis & { CropTarget?: CropFactory }
    ).CropTarget;
    if (!track.cropTo || !factory?.fromElement)
      throw screenshotError(
        "The selected surface cannot be verified as the current tab.",
        "Select this tab in a Chromium browser, or use a Playwright-managed page.",
      );
    try {
      // cropTo accepts a target from this document only for self-capture.
      // Undo the crop so the entire viewport is captured.
      const target = await bounded(
        factory.fromElement(document.documentElement),
        deadline,
      );
      await bounded(track.cropTo(target), deadline);
      await bounded(track.cropTo(null), deadline);
    } catch (error) {
      // A deadline expiry is a timeout, including when it wins the race
      // against cropTo. Only a real rejection of this surface is unverified.
      if (isFrameTimeout(error)) throw error;
      if (deadline !== undefined && Date.now() >= deadline) throw frameTimeout();
      throw screenshotError(
        "The selected surface is not the current tab or cannot be verified.",
        "Authorize screenshot sharing again and select this tab.",
      );
    }
  }
  function beginSharing() {
    if (disposed || starting || stream) return;
    const current = ++generation;
    const devices = navigator.mediaDevices;
    const factory = (
      globalThis as typeof globalThis & { CropTarget?: CropFactory }
    ).CropTarget;
    if (!devices?.getDisplayMedia || !factory?.fromElement) {
      const error = screenshotError(
        "This browser cannot verify a current-tab screenshot capture.",
        "Use a Chromium browser with screen sharing and Region Capture, or use a Playwright-managed page.",
      );
      status.textContent = t.failed;
      settleWaiters(error);
      return;
    }
    starting = true;
    authorize.disabled = true;
    status.textContent = t.choosing;
    // This call must stay directly in the real button event's activation.
    let request: Promise<MediaStream>;
    try {
      request = devices.getDisplayMedia({
        video: true,
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        surfaceSwitching: "exclude",
      } as DisplayMediaStreamOptions);
    } catch {
      starting = false;
      authorize.disabled = false;
      status.textContent = t.failed;
      settleWaiters(
        screenshotError(
          "Screen sharing was denied or could not start.",
          "Click Authorize screenshot and choose this tab in the browser.",
        ),
      );
      return;
    }
    void (async () => {
      let candidate: MediaStream | undefined;
      let candidateVideo: HTMLVideoElement | undefined;
      try {
        candidate = await request;
        if (disposed || current !== generation) return;
        const track = candidate.getVideoTracks()[0] as CropTrack | undefined;
        if (!track)
          throw screenshotError(
            "The selected surface cannot be verified as the current tab.",
            "Select this tab in a Chromium browser, or use a Playwright-managed page.",
          );
        verifying = true;
        await verifyCurrentTab(track, sharingDeadline());
        if (disposed || current !== generation) return;
        if (track.readyState !== "live")
          throw screenshotError(
            "Screenshot sharing has stopped.",
            "Authorize screenshot sharing again.",
          );
        // Keep a consumer subscribed while sharing is active. Creating one
        // only after a static tab has painted can miss its last video frame.
        candidateVideo = document.createElement("video");
        candidateVideo.muted = true;
        candidateVideo.playsInline = true;
        candidateVideo.style.cssText =
          "position:absolute;width:2px;height:2px;pointer-events:none";
        shadow.append(candidateVideo);
        candidateVideo.srcObject = candidate;
        // Static tabs may stop producing frames while play() is pending.
        // Repaint the indicator until the verified track starts playing.
        status.textContent = t.preparing;
        indicator.hidden = false;
        indicator.dataset.starting = "";
        try {
          await bounded(candidateVideo.play(), sharingDeadline());
        } finally {
          delete indicator.dataset.starting;
          indicator.hidden = true;
        }
        if (disposed || current !== generation || track.readyState !== "live")
          throw screenshotError(
            "Screenshot sharing has stopped.",
            "Authorize screenshot sharing again.",
          );
        stream = candidate;
        streamVideo = candidateVideo;
        indicator.hidden = false;
        candidate = undefined;
        candidateVideo = undefined;
        track.addEventListener(
          "ended",
          () => {
            if (stream?.getVideoTracks().includes(track)) resetSharing();
          },
          { once: true },
        );
        authorize.textContent = t.stop;
        status.textContent = t.active;
        settleWaiters(stream);
      } catch (error) {
        if (!disposed && current === generation) {
          status.textContent = t.failed;
          settleWaiters(
            error instanceof RacError
              ? error
              : screenshotError(
                  "Screen sharing was denied or could not start.",
                  "Click Authorize screenshot and choose this tab in the browser.",
                ),
          );
        }
      } finally {
        verifying = false;
        candidateVideo?.pause();
        if (candidateVideo) {
          candidateVideo.srcObject = null;
          candidateVideo.remove();
        }
        candidate?.getTracks().forEach((track) => track.stop());
        if (current === generation) {
          starting = false;
          authorize.disabled = false;
        }
      }
    })();
  }
  function waitForStream(deadline: number): Promise<MediaStream> {
    if (stream?.getVideoTracks()[0]?.readyState === "live")
      return Promise.resolve(stream);
    if (disposed)
      return Promise.reject(
        screenshotError(
          "The selected page disconnected.",
          "Run rac inspect and choose a connected page.",
        ),
      );
    const remaining = deadline - Date.now();
    if (remaining <= 0) return Promise.reject(authorizationTimeout());
    openToolbar();
    status.textContent = t.waiting;
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        deadline,
        timer: setTimeout(() => {
          waiters.delete(waiter);
          status.textContent = t.ready;
          // The picker is still open when verifying is false. Once the track
          // is being checked, this same deadline is a frame timeout.
          reject(verifying ? frameTimeout() : authorizationTimeout());
        }, remaining),
      };
      waiters.add(waiter);
    });
  }
  function maskIndicator(
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
    bounds: DOMRect,
  ) {
    const scaleX = width / window.innerWidth;
    const scaleY = height / window.innerHeight;
    const left = Math.max(0, Math.floor(bounds.left * scaleX) - 2);
    const top = Math.max(0, Math.floor(bounds.top * scaleY) - 2);
    const right = Math.min(width, Math.ceil(bounds.right * scaleX) + 2);
    const bottom = Math.min(height, Math.ceil(bounds.bottom * scaleY) + 2);
    const w = right - left;
    const h = bottom - top;
    if (w <= 0 || h <= 0) return;
    if (left >= 1)
      context.drawImage(context.canvas, left - 1, top, 1, h, left, top, w, h);
    else if (right < width)
      context.drawImage(context.canvas, right, top, 1, h, left, top, w, h);
    else if (top >= 1)
      context.drawImage(context.canvas, left, top - 1, w, 1, left, top, w, h);
    else if (bottom < height)
      context.drawImage(context.canvas, left, bottom, w, 1, left, top, w, h);
  }
  async function frame(source: MediaStream, deadline: number): Promise<Blob> {
    const video = streamVideo;
    if (
      !video ||
      source !== stream ||
      source.getVideoTracks()[0]?.readyState !== "live"
    )
      throw screenshotError(
        "Screenshot sharing has stopped.",
        "Authorize screenshot sharing again.",
      );
    const track = source.getVideoTracks()[0] as CropTrack;
    status.textContent = t.capturing;
    try {
      await verifyCurrentTab(track, deadline);
    } catch (error) {
      if (stream === source) resetSharing();
      throw error;
    }
    try {
      const Capture = (
        globalThis as typeof globalThis & { ImageCapture?: FrameCaptureFactory }
      ).ImageCapture;
      if (!Capture)
        throw screenshotError(
          "This browser cannot capture a frame from the shared tab.",
          "Use a Chromium browser with ImageCapture support, or use a Playwright-managed page.",
        );
      // The indicator is part of the shared toolbar. Waiting until its new
      // color appears in the stream proves the frame is newer than this
      // request, including when a static tab produces frames irregularly.
      brightFrame = !brightFrame;
      indicator.style.backgroundColor = brightFrame
        ? "rgb(0,240,0)"
        : "rgb(0,80,0)";
      const capture = new Capture(track);
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      const sample = document.createElement("canvas");
      sample.width = sample.height = 1;
      const sampleContext = sample.getContext("2d", {
        willReadFrequently: true,
      });
      if (!context || !sampleContext)
        throw screenshotError(
          "The screenshot frame is unavailable.",
          "Try again or use a Playwright-managed page.",
        );
      const frameDeadline = Math.min(Date.now() + 5000, deadline);
      let fresh = false;
      while (Date.now() < frameDeadline) {
        if (source !== stream || track.readyState !== "live")
          throw screenshotError(
            "Screenshot sharing has stopped.",
            "Authorize screenshot sharing again.",
          );
        let bitmap: ImageBitmap | undefined;
        let finished = false;
        try {
          const captured = await bounded<ImageBitmap>(
            capture.grabFrame().then((result) => {
              if (finished) result.close();
              return result;
            }),
            frameDeadline,
          );
          bitmap = captured;
          const bounds = indicator.getBoundingClientRect();
          const x = Math.floor(
            ((bounds.left + bounds.width / 2) * captured.width) /
              window.innerWidth,
          );
          const y = Math.floor(
            ((bounds.top + bounds.height / 2) * captured.height) /
              window.innerHeight,
          );
          if (
            bounds.width &&
            bounds.height &&
            x >= 0 &&
            y >= 0 &&
            x < captured.width &&
            y < captured.height
          ) {
            sampleContext.drawImage(captured, x, y, 1, 1, 0, 0, 1, 1);
            const pixel = sampleContext.getImageData(0, 0, 1, 1).data;
            fresh =
              pixel[0] < 60 &&
              pixel[2] < 60 &&
              (brightFrame ? pixel[1] > 170 : pixel[1] > 40 && pixel[1] < 140);
            if (fresh) {
              canvas.width = captured.width;
              canvas.height = captured.height;
              context.drawImage(captured, 0, 0);
              maskIndicator(context, captured.width, captured.height, bounds);
            }
          }
        } catch {
          // A frame request can fail briefly while Chromium reconfigures the track.
        } finally {
          finished = true;
          bitmap?.close();
        }
        if (fresh) break;
        await new Promise<void>((resolve) => setTimeout(resolve, 100));
      }
      if (!fresh)
        throw screenshotError(
          "The browser did not provide an updated screenshot frame.",
          "Keep the selected tab visible and try again, or use a Playwright-managed page.",
        );
      const image = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (blob) =>
            blob
              ? resolve(blob)
              : reject(
                  screenshotError(
                    "The screenshot could not be encoded.",
                    "Try again or use a Playwright-managed page.",
                  ),
                ),
          "image/png",
        ),
      );
      try {
        await verifyCurrentTab(track, deadline);
      } catch (error) {
        if (stream === source) resetSharing();
        throw error;
      }
      if (source !== stream || track.readyState !== "live")
        throw screenshotError(
          "Screenshot sharing has stopped.",
          "Authorize screenshot sharing again.",
        );
      return image;
    } finally {
      if (stream === source) status.textContent = t.active;
    }
  }
  function capture(timeoutMs = 30000): Promise<Blob> {
    const deadline = Date.now() + timeoutMs;
    placeToolbar();
    promoteToolbar(true);
    const available = waitForStream(deadline);
    // A previous capture may still be in the queue when authorization fails.
    // Mark this rejection handled until the queued operation observes it.
    void available.catch(() => {});
    const result = sequence.then(async () =>
      frame(await available, deadline),
    );
    sequence = result.catch(() => {});
    return result;
  }
  function closePanel() {
    panel.hidden = true;
    panel.replaceChildren();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  }
  function openToolbar() {
    placeToolbar();
    promoteToolbar(true);
    launcher.hidden = true;
    bar.hidden = false;
  }
  launcher.addEventListener("click", openToolbar);
  minimize.addEventListener("click", () => {
    closePanel();
    bar.hidden = true;
    launcher.hidden = false;
  });
  hide.addEventListener("click", () => {
    closePanel();
    bar.hidden = true;
    launcher.hidden = true;
  });
  const restoreShortcut = (event: KeyboardEvent) => {
    if (
      event.altKey &&
      event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      event.code === "KeyD" &&
      !event.repeat
    ) {
      event.preventDefault();
      openToolbar();
    }
  };
  document.addEventListener("keydown", restoreShortcut, true);
  function showPanel(heading: string, content: HTMLElement) {
    closePanel();
    const header = document.createElement("div");
    header.className = "panel-header";
    const label = document.createElement("strong");
    label.textContent = heading;
    const close = button(t.close);
    close.addEventListener("click", closePanel);
    header.append(label, close);
    panel.append(header, content);
    panel.hidden = false;
  }
  authorize.addEventListener("click", () => {
    if (stream) resetSharing();
    else beginSharing();
  });
  test.addEventListener("click", () => {
    const pending = capture();
    if (!stream && !starting) beginSharing();
    void pending
      .then((blob) => {
        const img = document.createElement("img");
        img.alt = t.preview;
        // showPanel disposes the previous preview before retaining the new URL.
        showPanel(t.previewTitle, img);
        previewUrl = URL.createObjectURL(blob);
        img.src = previewUrl;
      })
      .catch(() => {
        status.textContent = t.failed;
      });
  });
  inspect.addEventListener("click", () => {
    void driver
      .execute("inspect")
      .then((value) => {
        const pre = document.createElement("pre");
        pre.textContent = JSON.stringify(value, null, 2);
        showPanel(t.inspectTitle, pre);
      })
      .catch(() => {
        status.textContent = t.failed;
      });
  });
  consoleButton.addEventListener("click", () => {
    const pre = document.createElement("pre");
    pre.textContent = JSON.stringify(logs(), null, 2);
    showPanel(t.consoleTitle, pre);
  });
  return {
    capture,
    dispose() {
      if (disposed) return;
      disposed = true;
      generation++;
      modalObserver.disconnect();
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("toggle", onPopoverToggle, true);
      document.removeEventListener("keydown", restoreShortcut, true);
      resetSharing();
      settleWaiters(
        screenshotError(
          "The selected page disconnected.",
          "Run rac inspect and choose a connected page.",
        ),
      );
      closePanel();
      host.remove();
    },
  };
}
