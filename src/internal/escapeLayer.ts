import { useEffect } from "react";
import { useLatestRef } from "./useLatestRef";

/** An IME uses Escape to cancel composition. Safari reports that as 229. */
export const isComposingKey = (event: KeyboardEvent) =>
  event.isComposing || event.keyCode === 229;

const stacks = new WeakMap<Window, ((event: KeyboardEvent) => void)[]>();

/**
 * While `open`, give Escape to the most recently opened popup only.
 * Radix dialogs listen on document, so this listens on window capture, which
 * runs first. `anchor` picks the window and is called from an effect.
 */
export function useEscapeLayer(
  open: boolean,
  anchor: () => Element | null | undefined,
  onEscape: () => void,
) {
  // Callers pass new functions on every render. Registering again would move
  // this popup to the top of the stack.
  const latest = useLatestRef({ anchor, onEscape });
  useEffect(() => {
    if (!open) return;
    const view = latest.current.anchor()?.ownerDocument.defaultView;
    if (!view) return;
    const stack = stacks.get(view) ?? [];
    const dismiss = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        isComposingKey(event) ||
        event.defaultPrevented ||
        stack.at(-1) !== dismiss
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      latest.current.onEscape();
    };
    stack.push(dismiss);
    stacks.set(view, stack);
    view.addEventListener("keydown", dismiss, true);
    return () => {
      view.removeEventListener("keydown", dismiss, true);
      stack.splice(stack.indexOf(dismiss), 1);
      if (!stack.length) stacks.delete(view);
    };
  }, [open, latest]);
}
