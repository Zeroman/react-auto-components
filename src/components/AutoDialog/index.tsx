import { part } from "../../internal/parts";
import type { PartStyles } from "../../internal/parts";
import type { TipConfig } from "../../core/tip";
import { useLatestRef } from "../../internal/useLatestRef";
import { isComposingKey } from "../../internal/escapeLayer";
import { useAutoText } from "../../core/i18n";
import * as Dialog from "@radix-ui/react-dialog";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AutoForm, type AutoFormHandle } from "../AutoForm";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { cloneValue, defaults, equal, errorMessage } from "../../core/config";
import { RacError } from "../../core/errors";
import { useLibraryStyles } from "../../core/dev";
import { copyPortalTheme } from "../../internal/portalTheme";
import type { ComponentSize, Field } from "../../core/types";
/** Why a dialog closed. `"submit"` only happens after `onSubmit` resolves and `beforeClose` allows it. */
export type CloseReason = "cancel" | "close" | "submit";
export type CloseCause =
  "cancel" | "close-button" | "escape" | "backdrop" | "programmatic" | "submit";
export interface CloseContext {
  cause: CloseCause;
  /** Whether schema-form values differ from those captured when the dialog opened. */
  dirty: boolean;
}
/**
 * Dialog content. Provide `fields` for a schema form, or `content` for custom nodes.
 * `onSubmit` rejection keeps the dialog open and shows `error.message`. Values stay.
 * `beforeClose` returning `false` cancels the close. Throwing also cancels it and shows the message.
 * `draftKey` persists the draft at `${namespace}:draft:${draftKey}` until a successful submit clears it.
 */
export interface DialogOptions<T extends object>
  extends TipConfig, PartStyles<"root" | "header" | "body" | "footer"> {
  title: string;
  description?: string;
  content?: ReactNode;
  fields?: readonly Field<T>[];
  defaultValue?: Partial<T>;
  draftKey?: string;
  /** Allow backdrop dismissal. Default `true`. */
  closeOnBackdrop?: boolean;
  /** Allow Escape dismissal. Default `true`. */
  closeOnEscape?: boolean;
  /** Prevent backdrop dismissal and allow Escape only while the internal form is untouched. Default `false`. */
  preventDataLoss?: boolean;
  /**
   * Resolve to close (after `beforeClose`). Reject or throw to stay open and show the message.
   * A failed `validate()` does not call this.
   */
  onSubmit?: (values: T) => void | Promise<void>;
  /**
   * Return `false` to keep the dialog open. Throw to keep it open and show `error.message`.
   * Runs for submit, cancel, and dismiss.
   */
  beforeClose?: (
    reason: CloseReason,
    context: CloseContext,
  ) => boolean | Promise<boolean>;
  onClose?: (reason: CloseReason, context: CloseContext) => void;
  size?: ComponentSize;
  footer?: (actions: {
    submit: () => void;
    cancel: () => void;
    busy: boolean;
  }) => ReactNode;
  header?: ReactNode;
  /** Non-fullscreen width in pixels. Defaults to 560 and can be overridden by `styles.root.width`. */
  width?: number;
  fullscreen?: boolean;
  draggable?: boolean;
  showReset?: boolean;
  hideFooter?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  extraActions?: ReactNode;
}
export interface DialogHandle {
  id: string;
  close: () => Promise<boolean>;
}
interface Entry {
  id: string;
  render: (
    remove: (reason: CloseReason) => void,
    register: (close: () => Promise<boolean>) => void,
  ) => ReactNode;
}
interface DialogService {
  open<T extends object>(options: DialogOptions<T>): DialogHandle;
  close(id: string): Promise<boolean>;
}
const Context = createContext<DialogService | null>(null);
/** `crypto.randomUUID` is only available on secure contexts (HTTPS/localhost). */
function nextDialogId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `rac-dialog-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2)}`;
}
function createStore() {
  let entries: Entry[] = [];
  const listeners = new Set<() => void>();
  const closers = new Map<string, () => Promise<boolean>>();
  return {
    get: () => entries,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    add(entry: Entry) {
      entries = [...entries, entry];
      listeners.forEach((f) => f());
    },
    remove(id: string) {
      entries = entries.filter((e) => e.id !== id);
      closers.delete(id);
      listeners.forEach((f) => f());
    },
    closers,
  };
}
export function AutoDialogProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createStore);
  const entries = useSyncExternalStore(store.subscribe, store.get, store.get);
  const [service]: [DialogService, unknown] = useState<DialogService>(() => ({
    open<T extends object>(options: DialogOptions<T>) {
      const id = nextDialogId();
      store.add({
        id,
        render: (remove, register) => (
          <ManagedDialog
            key={id}
            options={options}
            remove={remove}
            register={register}
          />
        ),
      });
      return {
        id,
        close: async (): Promise<boolean> => {
          const fn = store.closers.get(id);
          if (fn) return fn();
          store.remove(id);
          return true;
        },
      };
    },
    async close(id) {
      const closer = store.closers.get(id);
      if (closer) return closer();
      store.remove(id);
      return true;
    },
  }));
  return (
    <Context value={service}>
      {children}
      {entries.map((e) =>
        e.render(
          () => store.remove(e.id),
          (close) => store.closers.set(e.id, close),
        ),
      )}
    </Context>
  );
}
export function useAutoDialog() {
  const ctx = useContext(Context);
  if (!ctx)
    throw new RacError(
      "AutoDialog",
      "RAC-DIALOG-PROVIDER",
      "useAutoDialog() was called outside AutoDialogProvider.",
      "Render <AutoDialogProvider> above this component. AutoConfigProvider does not provide dialogs and is optional.",
    );
  return ctx;
}
export function AutoDialog<T extends object>({
  open,
  onOpenChange,
  ...options
}: DialogOptions<T> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // Key by record identity: while the dialog stays open, switching to a
  // different `draftKey` remounts with that record's stored draft or
  // defaultValue; the same `draftKey` keeps the current edits. A stale
  // completion for the old record cannot close the new one (guarded in
  // ManagedDialog).
  return open ? (
    <ManagedDialog
      key={options.draftKey ?? ""}
      options={options}
      remove={() => onOpenChange(false)}
    />
  ) : null;
}
type FooterRenderer = (actions: {
  submit: () => void;
  cancel: () => void;
  busy: boolean;
}) => ReactNode;
/**
 * Calls the footer render prop in its own component. The handlers are plain
 * props here, so the React Compiler does not treat the call as handing
 * ref-reading closures (ManagedDialog's submit/close) to a render-time call.
 */
function DialogFooter({
  footer,
  submit,
  cancel,
  busy,
}: {
  footer: FooterRenderer;
  submit: () => void;
  cancel: () => void;
  busy: boolean;
}) {
  return <>{footer({ submit, cancel, busy })}</>;
}
function ManagedDialog<T extends object>({
  options,
  remove,
  register,
}: {
  options: DialogOptions<T>;
  remove: (reason: CloseReason) => void;
  register?: (close: () => Promise<boolean>) => void;
}) {
  const tr = useAutoText();
  const services = useAutoConfig();
  useLibraryStyles();
  const size = options.size ?? services.size ?? "medium";
  const key = options.draftKey
    ? `${services.namespace}:draft:${options.draftKey}`
    : undefined;
  // A second dialog or browser tab may replace this draft before submit
  // or beforeClose finishes. Only clear the version we opened.
  const [openingDraft] = useState(() =>
    key ? cloneValue(services.storage.get(key)) : undefined,
  );
  const [values, setValues] = useState(() =>
    defaults<T>(
      options.fields ?? [],
      (openingDraft as Partial<T> | undefined) ?? options.defaultValue,
    ),
  );
  const current = useLatestRef(values);
  const initialValues = useRef(values);
  const form = useRef<AutoFormHandle<T>>(null);
  const dialog = useRef<HTMLDivElement>(null);
  // Left where the dialog is declared, so the portaled surfaces can copy that
  // subtree's theme. The focused opener cannot tell: Safari does not focus
  // clicked buttons.
  const declaredAt = useRef<HTMLTemplateElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [full, setFull] = useState(options.fullscreen ?? false),
    [position, setPosition] = useState({
      x: 0,
      y: 0,
    });
  const lock = useRef(false);
  // Identity guard: once this record's dialog unmounts (e.g. draftKey changed
  // while open), a still-in-flight async close/submit must not act on the
  // successor dialog through the stale `remove` callback.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const opener = useRef(
    typeof document === "undefined"
      ? null
      : (document.activeElement as HTMLElement | null),
  );
  async function close(
    reason: CloseReason,
    cause: CloseCause = "programmatic",
  ) {
    // A stale completion after this record's dialog unmounted must not run
    // any user callback (beforeClose, onClose) or act through `remove`.
    if (!mounted.current || lock.current) return false;
    const context = {
      cause,
      dirty: !equal(current.current, initialValues.current),
    };
    lock.current = true;
    setBusy(true);
    try {
      if (options.beforeClose && !(await options.beforeClose(reason, context)))
        return false;
      if (!mounted.current) return false;
      if (key) {
        if (reason === "submit") {
          if (
            openingDraft !== undefined &&
            equal(services.storage.get(key), openingDraft)
          )
            services.storage.remove(key);
        } else services.storage.set(key, current.current);
      }
      remove(reason);
      options.onClose?.(reason, context);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const closeRef = useLatestRef(close);
  useEffect(() => {
    register?.(() => closeRef.current("close"));
  }, [register]);
  async function submit() {
    if (!mounted.current || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    // Retain the original portal node so an async completion cannot be
    // attributed to a successor dialog, even if this one has unmounted.
    const target =
      "__racPageId" in window &&
      dialog.current?.querySelector(":scope > footer > [data-table-action]")
        ? dialog.current
        : null;
    let outcome = "rejected";
    try {
      if (form.current && !(await form.current.validate())) {
        outcome = "invalid";
        return;
      }
      await options.onSubmit?.(form.current?.getValues() ?? current.current);
      lock.current = false;
      outcome = (await close("submit", "submit")) ? "resolved" : "unknown";
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
      target?.dispatchEvent(
        new CustomEvent("rac:table-result", { detail: outcome }),
      );
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) void close("close");
      }}
    >
      <template ref={declaredAt} />
      <Dialog.Portal>
        <Dialog.Overlay
          ref={(node) => copyPortalTheme(node, declaredAt.current)}
          className="auto-overlay-backdrop"
        />
        <Dialog.Content
          ref={(node) => {
            dialog.current = node;
            copyPortalTheme(node, declaredAt.current);
          }}
          className={`auto-root auto-overlay ${full ? "auto-dialog-full" : ""} ${options.classNames?.root ?? ""}`.trim()}
          data-testid="rac-dialog"
          data-size={size}
          style={{
            ...options.styles?.root,
            width: full
              ? undefined
              : (options.styles?.root?.width ?? options.width ?? 560),
            transform: full
              ? undefined
              : `translate(calc(-50% + ${position.x}px),calc(-50% + ${position.y}px))`,
          }}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            if (
              isComposingKey(event) ||
              options.closeOnEscape === false ||
              (options.preventDataLoss && !equal(values, initialValues.current))
            )
              return;
            void close("close", "escape");
          }}
          onPointerDownOutside={(event) => {
            event.preventDefault();
            if (options.closeOnBackdrop === false || options.preventDataLoss)
              return;
            void close("close", "backdrop");
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
        >
          <header
            {...part(options, "header", "auto-dialog-header")}
            onPointerDown={(e) => {
              if (
                !options.draggable ||
                full ||
                (e.target as HTMLElement).closest("button")
              )
                return;
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);
              const start = {
                x: e.clientX,
                y: e.clientY,
              };
              const move = (ev: PointerEvent) =>
                setPosition({
                  x: Math.max(
                    -innerWidth / 3,
                    Math.min(innerWidth / 3, position.x + ev.clientX - start.x),
                  ),
                  y: Math.max(
                    -innerHeight / 3,
                    Math.min(
                      innerHeight / 3,
                      position.y + ev.clientY - start.y,
                    ),
                  ),
                });
              const end = () => {
                el.removeEventListener("pointermove", move);
                el.removeEventListener("pointerup", end);
                el.removeEventListener("pointercancel", end);
              };
              el.addEventListener("pointermove", move);
              el.addEventListener("pointerup", end);
              el.addEventListener("pointercancel", end);
            }}
          >
            <Dialog.Title>{options.header ?? options.title}</Dialog.Title>
            <div className="auto-actions">
              <button
                data-rac-button=""
                type="button"
                aria-label={tr("Toggle fullscreen")}
                onClick={() => setFull(!full)}
              >
                ⛶
              </button>
              <button
                data-rac-button=""
                type="button"
                data-testid="rac-dialog-close"
                aria-label={tr("Close dialog")}
                disabled={busy}
                onClick={() => void close("close", "close-button")}
              >
                ×
              </button>
            </div>
          </header>
          {options.description && (
            <Dialog.Description>{options.description}</Dialog.Description>
          )}
          <div {...part(options, "body", "auto-dialog-body")}>
            {options.fields ? (
              <AutoForm
                tipComponent={options.tipComponent}
                ref={form}
                fields={options.fields}
                value={values}
                defaultValue={options.defaultValue}
                onChange={setValues}
                onSubmit={() => submit()}
                actions={false}
                disabled={busy}
                size={size}
              />
            ) : (
              options.content
            )}
            {error && (
              <p role="alert" className="auto-error">
                {error}
              </p>
            )}
          </div>
          {!options.hideFooter && (
            <footer
              {...part(options, "footer", "auto-actions auto-dialog-footer")}
            >
              {options.footer ? (
                <DialogFooter
                  footer={options.footer}
                  submit={() => void submit()}
                  cancel={() => void close("cancel", "cancel")}
                  busy={busy}
                />
              ) : (
                <>
                  {options.showReset && (
                    <button
                      data-rac-button=""
                      type="button"
                      data-testid="rac-dialog-reset"
                      disabled={busy}
                      onClick={() => form.current?.reset()}
                    >
                      {tr("Reset")}
                    </button>
                  )}
                  {options.extraActions}
                  <button
                    data-rac-button=""
                    type="button"
                    data-testid="rac-cancel"
                    disabled={busy}
                    onClick={() => void close("cancel", "cancel")}
                  >
                    {options.cancelLabel ?? tr("Cancel")}
                  </button>
                  <button
                    data-rac-button=""
                    type="button"
                    className="auto-primary"
                    data-testid="rac-ok"
                    disabled={busy}
                    onClick={() => void submit()}
                  >
                    {busy ? tr("Working…") : (options.confirmLabel ?? tr("OK"))}
                  </button>
                </>
              )}
            </footer>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
