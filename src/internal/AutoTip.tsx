import {
  autoUpdate,
  flip,
  shift,
  offset,
  useFloating,
  useHover,
  useFocus,
  useDismiss,
  useRole,
  useInteractions,
  useMergeRefs,
  FloatingPortal,
  safePolygon,
} from "@floating-ui/react";
import { cloneElement, useCallback, useState } from "react";
import { useAutoConfig } from "../core/AutoConfigProvider";
import { useLibraryStyles } from "../core/dev";
import type { AutoTipProps, TipConfig } from "../core/tip";
import { useEscapeLayer } from "./escapeLayer";
import { copyPortalTheme } from "./portalTheme";
export type { AutoTipProps, TipComponent, TipConfig } from "../core/tip";

/** A floating, accessible default; reuse it inside a custom tip if desired. */
export function DefaultTip({
  content,
  children,
  placement = "top",
}: AutoTipProps) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const interactions = useInteractions([
    useHover(context, { move: false, handleClose: safePolygon() }),
    useFocus(context, { visibleOnly: false }),
    useDismiss(context, { escapeKey: false }),
    useRole(context, { role: "tooltip" }),
  ]);
  // Same as Popover: keep floating-ui's ref setters out of the render read set.
  const setReference = useCallback(
    (node: HTMLElement | null) => refs.setReference(node),
    [refs],
  );
  const setFloating = useCallback(
    (node: HTMLElement | null) => {
      refs.setFloating(node);
      copyPortalTheme(node, refs.domReference.current as Element | null);
    },
    [refs],
  );
  const ref = useMergeRefs([setReference, children.props.ref]);
  useEscapeLayer(
    open,
    () => context.elements.domReference as Element | null,
    () => setOpen(false),
  );
  const triggerProps = interactions.getReferenceProps(children.props);
  const describedBy =
    [
      ...new Set(
        [
          children.props["aria-describedby"],
          interactions.getReferenceProps()["aria-describedby"],
        ]
          .filter(Boolean)
          .flatMap((value) => String(value).split(/\s+/)),
      ),
    ].join(" ") || undefined;
  return (
    <>
      {cloneElement(children, {
        ...triggerProps,
        "aria-describedby": describedBy,
        ref,
      })}
      {open && (
        <FloatingPortal
          root={
            context.elements.domReference?.closest<HTMLElement>(
              '[role="dialog"]',
            ) ?? undefined
          }
        >
          <div
            ref={setFloating}
            className="auto-root auto-tip"
            style={{ ...floatingStyles, pointerEvents: "auto" }}
            {...interactions.getFloatingProps()}
          >
            {content}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}

/** Internal tip dispatcher. Priority: explicit component, global component, built-in default. Empty content renders only the trigger. */
export function AutoTip({
  content,
  children,
  tipComponent,
  placement,
}: Omit<AutoTipProps, "content"> &
  TipConfig & { content?: AutoTipProps["content"] }) {
  const services = useAutoConfig();
  useLibraryStyles();
  if (content == null || content === false || content === "") return children;
  const Tip = tipComponent ?? services.tipComponent ?? DefaultTip;
  return (
    <Tip content={content} placement={placement}>
      {children}
    </Tip>
  );
}
