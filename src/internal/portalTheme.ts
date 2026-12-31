/**
 * Portaled surfaces leave the subtree that carries `data-auto-theme`, so they
 * copy it from the element they belong to. Call this from the surface's ref.
 *
 * A theme that also wraps the surface (usually set on <html> or <body>) is
 * inherited already. Restating it there would override the host's token
 * overrides, so nothing is copied.
 */
export function copyPortalTheme(
  surface: Element | null,
  anchor: Element | null | undefined,
): void {
  if (!surface) return;
  const themed = anchor?.closest("[data-auto-theme]");
  if (!themed || themed.contains(surface)) return;
  surface.setAttribute(
    "data-auto-theme",
    themed.getAttribute("data-auto-theme") ?? "",
  );
}
