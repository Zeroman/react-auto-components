import { useLayoutEffect, useRef } from "react";

/**
 * A ref that always holds the latest committed value, without writing
 * `ref.current` during render. It is updated in a layout effect, so it is
 * fresh before any passive effect, event handler or async callback of the
 * same commit runs. Read it only from effects and handlers, never in render.
 */
export function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
