function identify(el: Element) {
  return {
    tag: el.localName,
    testid: el.getAttribute("data-testid") ?? undefined,
    field: el.closest<HTMLElement>("[data-field]")?.dataset.field,
  };
}

// A scroll container may intentionally park controls outside its scrollport.
// Sample only the part reachable at the current scroll position.
function sampleBox(el: HTMLElement, width: number, height: number) {
  const box = el.getBoundingClientRect();
  let left = Math.max(0, box.left);
  let right = Math.min(width, box.right);
  let top = Math.max(0, box.top);
  let bottom = Math.min(height, box.bottom);
  for (
    let p = el.parentElement;
    p && p !== document.body;
    p = p.parentElement
  ) {
    if (right <= left || bottom <= top) return;
    const style = getComputedStyle(p);
    if (style.opacity === "0") return;
    if (style.overflowX === "visible" && style.overflowY === "visible")
      continue;
    const bounds = p.getBoundingClientRect();
    if (style.overflowX !== "visible") {
      left = Math.max(left, bounds.left + p.clientLeft);
      right = Math.min(right, bounds.left + p.clientLeft + p.clientWidth);
    }
    if (style.overflowY !== "visible") {
      top = Math.max(top, bounds.top + p.clientTop);
      bottom = Math.min(bottom, bounds.top + p.clientTop + p.clientHeight);
    }
  }
  if (right - left >= 2 && bottom - top >= 2)
    return { left, top, width: right - left, height: bottom - top };
}

export function inspectLayout(
  controls: Iterable<HTMLElement>,
  register?: (el: HTMLElement) => string,
) {
  const root = document.documentElement;
  const width = root.clientWidth;
  const height = root.clientHeight;
  const overflowX = Math.max(0, root.scrollWidth - width);
  const blocked = [];
  let checked = 0;
  for (const el of controls) {
    if (el.matches("form,:disabled") || el.closest('[aria-disabled="true"]'))
      continue;
    const style = getComputedStyle(el);
    if (style.opacity === "0" || style.pointerEvents === "none") continue;
    const box = sampleBox(el, width, height);
    if (!box) continue;
    checked++;
    const hit = (x: number, y: number) =>
      document.elementFromPoint(
        box.left + box.width * x,
        box.top + box.height * y,
      );
    const reachable = (node: Element | null) =>
      el.contains(node) || node?.closest("label")?.control === el;
    const center = hit(0.5, 0.5);
    if (!center || reachable(center)) continue;
    if ([0.2, 0.8].some((x) => [0.2, 0.8].some((y) => reachable(hit(x, y)))))
      continue;
    blocked.push({
      ...identify(el),
      ref: register?.(el),
      box,
      centerHit: identify(center),
    });
  }
  return { viewport: { width, height }, overflowX, checked, blocked };
}
