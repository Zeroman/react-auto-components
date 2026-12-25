import { AutoTip } from "../../internal/AutoTip";
import { useAutoText } from "../../core/i18n";
import { useForm, useStore } from "@tanstack/react-form";
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { defaults, equal, resolve, errorMessage } from "../../core/config";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { racTestId } from "../../core/testid";
import { devWarn } from "../../core/errors";
import { useFieldWarnings, useLibraryStyles } from "../../core/dev";
import {
  isDisplayItem,
  type Values,
  type StorageAdapter,
} from "../../core/types";
import { validateFields } from "../../core/validation";
import type { AutoFormProps } from "./types";
import { FormField } from "./FormField";

function draftStore(kind: "session" | "local"): StorageAdapter {
  const storage = kind === "session" ? "sessionStorage" : "localStorage";
  return {
    get(key) {
      try {
        const raw = globalThis[storage]?.getItem(key);
        return raw ? JSON.parse(raw) : undefined;
      } catch {
        return undefined;
      }
    },
    set(key, value) {
      try {
        globalThis[storage]?.setItem(key, JSON.stringify(value));
      } catch {}
    },
    remove(key) {
      try {
        globalThis[storage]?.removeItem(key);
      } catch {}
    },
  };
}

const sessionDrafts = draftStore("session");
const localDrafts = draftStore("local");
const draftStorageKey = (namespace: string, key: string) =>
  `${namespace}:form-draft:${key}`;
/** A saved draft is usable only when its version matches and its values are a plain object. */
function readDraft<T extends object>(
  raw: unknown,
  version: string | number,
): Partial<T> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const saved = raw as { version?: unknown; values?: unknown };
  if (saved.version !== version) return undefined;
  const { values } = saved;
  if (!values || typeof values !== "object" || Array.isArray(values))
    return undefined;
  return values as Partial<T>;
}
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
export function AutoForm<T extends object>({
  fields,
  tipComponent: ownTipComponent,
  value,
  defaultValue,
  draftKey,
  draftVersion = 1,
  draftStorage = "session",
  onChange,
  onSubmit,
  disabled = false,
  readOnly = false,
  columns = 2,
  labelPosition: ownLabelPosition,
  labelAlign: ownLabelAlign,
  labelWidth: ownLabelWidth,
  density: ownDensity,
  size: ownSize,
  actions = true,
  submitLabel,
  resetLabel,
  extraActions,
  onReset,
  children,
  className = "",
  style,
  classNames: propsClassNames,
  styles: propsStyles,
  ref,
}: AutoFormProps<T>) {
  const tr = useAutoText();
  const services = useAutoConfig();
  useLibraryStyles();
  const labelPosition =
    ownLabelPosition ?? services.form.labelPosition ?? "top";
  const labelAlign =
    ownLabelAlign ??
    services.form.labelAlign ??
    (labelPosition === "left" ? "right" : "left");
  const labelWidth = ownLabelWidth ?? services.form.labelWidth ?? "auto";
  const isAutoWidth = labelWidth === "auto";
  const [autoLabelWidth, setAutoLabelWidth] = useState<number | null>(null);
  const density =
    ownDensity ?? services.form.density ?? services.density ?? "comfortable";
  const size = ownSize ?? services.form.size ?? services.size ?? "medium";
  const tipComponent = ownTipComponent ?? services.form.tipComponent;
  const id = useId();
  // The draft key is fixed for the instance: the draft is read once on mount,
  // so a changed key could only file this record's edits under another record.
  const [savedDraftKey] = useState(() =>
    draftKey ? draftStorageKey(services.namespace, draftKey) : undefined,
  );
  const savedDraftStore =
    draftStorage === "local" ? localDrafts : sessionDrafts;
  const [boot] = useState(() => {
    const base = defaults<T>(fields, value ?? defaultValue);
    const saved = savedDraftKey
      ? readDraft<T>(savedDraftStore.get(savedDraftKey), draftVersion)
      : undefined;
    return { base, restored: saved ? defaults<T>(fields, saved) : null };
  });
  // Values that are not a draft: the opening value, the last reset or submit
  // target, or the last value a controlled owner pushed. Edits are saved only
  // while they differ from it, so a form that was never edited writes nothing
  // and cannot shadow a later `value` / `defaultValue` with stale values.
  const clean = useRef(boot.base);
  // A restored draft outranks the opening controlled `value` until the owner
  // re-renders with a new one; it is told once through `onChange` below.
  const pendingDraft = useRef(boot.restored);
  const openingValue = useRef(value);
  const draftNotified = useRef(false);
  const form = useForm({
    defaultValues: (boot.restored ?? boot.base) as Values,
  });
  const values = useStore(form.store, (s) => s.values) as T;
  // Uncontrolled forms keep their values inside TanStack; pass them so the
  // range/between checks see live data instead of only `defaultValue`.
  useFieldWarnings("AutoForm", fields, value ?? values);
  const [resetEpoch, setResetEpoch] = useState(0);
  const [pendingUploads, setPendingUploads] = useState<Set<string>>(
    () => new Set(),
  );
  const trackUpload = useCallback((id: string, pending: boolean) => {
    setPendingUploads((current) => {
      if (current.has(id) === pending) return current;
      const next = new Set(current);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const [errors, setErrors] = useState<Record<string, string>>({}),
    [submitting, setSubmitting] = useState(false),
    [submitError, setSubmitError] = useState("");
  const revision = useRef(0),
    validation = useRef(0),
    busy = useRef(false);
  const node = useRef<HTMLFormElement>(null);
  const mounted = useRef(true);
  useIsomorphicLayoutEffect(() => {
    if (!isAutoWidth || labelPosition !== "left" || !node.current) {
      return;
    }
    const formEl = node.current;
    // Search fields size their own labels with CSS rather than sharing a width.
    if (formEl.parentElement?.matches('.auto-search[data-label-width="auto"]'))
      return;
    const measure = () => {
      const labels = formEl.querySelectorAll<HTMLLabelElement>(
        ":scope > .auto-form-grid > .auto-field[data-field] > label",
      );
      if (!labels.length) return;
      let max = 0;
      let available = Infinity;
      labels.forEach((label) => {
        if (!label.getClientRects().length) return;
        const range = formEl.ownerDocument.createRange();
        if (typeof range.getBoundingClientRect !== "function") return;
        // Measure natural width even when the displayed label wraps.
        const previousWhiteSpace = label.style.whiteSpace;
        try {
          label.style.whiteSpace = "nowrap";
          range.selectNodeContents(label);
          max = Math.max(max, Math.ceil(range.getBoundingClientRect().width));
        } finally {
          label.style.whiteSpace = previousWhiteSpace;
        }
        available = Math.min(
          available,
          label.parentElement!.getBoundingClientRect().width * 0.45,
        );
      });
      if (max > 0 && available > 0) {
        const width = Math.min(max, Math.floor(available));
        setAutoLabelWidth((prev) => (prev === width ? prev : width));
      }
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => measure());
      observer.observe(formEl);
      return () => observer.disconnect();
    }
  }, [
    isAutoWidth,
    labelPosition,
    fields,
    values,
    size,
    density,
    columns,
    services.t,
    services.canAccess,
  ]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      validation.current++;
    };
  }, []);
  useEffect(() => {
    const next = draftKey
      ? draftStorageKey(services.namespace, draftKey)
      : undefined;
    if (next !== savedDraftKey)
      devWarn(
        "AutoForm",
        "RAC-FORM-DRAFT-KEY",
        "draftKey changed while the form stayed mounted.",
        "Key the form per record (key={recordId}) so each draftKey mounts its own form and restores its own draft.",
      );
  }, [draftKey, services.namespace, savedDraftKey]);
  // Runs before the sync effect: hands a restored draft to a controlled owner
  // once so its `value` catches up instead of snapping the form back.
  useEffect(() => {
    if (!pendingDraft.current || draftNotified.current) return;
    draftNotified.current = true;
    if (value !== undefined) onChange?.({ ...pendingDraft.current });
  }, []);
  useEffect(() => {
    if (pendingDraft.current && value === openingValue.current) return;
    pendingDraft.current = null;
    if (value !== undefined && !equal(value, form.state.values)) {
      revision.current++;
      // No resetEpoch bump: syncing an unrelated controlled field must not
      // abort a running upload. FormField reacts to its own value directly.
      form.reset(value as Values, {
        keepDefaultValues: true,
      });
      setErrors({});
      // The owner replaced the values; earlier edits are no longer a draft.
      clean.current = value;
    }
  }, [value, values, form]);
  useEffect(() => {
    if (!savedDraftKey) return;
    if (equal(values, clean.current)) savedDraftStore.remove(savedDraftKey);
    else savedDraftStore.set(savedDraftKey, { version: draftVersion, values });
  }, [savedDraftKey, savedDraftStore, draftVersion, values]);
  function update(name: string, next: unknown) {
    if (disabled || readOnly) return;
    revision.current++;
    pendingDraft.current = null;
    const field = fields.find((f) => f.name === name);
    let result = {
      ...form.state.values,
      [name]: next,
    } as T;
    const patch =
      field && "onChange" in field ? field.onChange?.(next, result) : undefined;
    if (patch)
      result = {
        ...result,
        ...patch,
      };
    for (const [key, v] of Object.entries(result)) form.setFieldValue(key, v);
    setErrors((e) => {
      const copy = {
        ...e,
      };
      delete copy[name];
      return copy;
    });
    onChange?.(result);
  }
  async function validate() {
    if (pendingUploads.size) {
      setSubmitError(tr("Wait for the upload to finish"));
      return false;
    }
    const ticket = ++validation.current;
    const rev = revision.current;
    const snapshot = {
      ...form.state.values,
    } as T;
    const next = await validateFields(fields, snapshot, {
      tr,
      canAccess: (f) => services.canAccess(f as never),
    });
    if (
      !mounted.current ||
      ticket !== validation.current ||
      rev !== revision.current
    )
      return false;
    setErrors(next);
    return Object.keys(next).length === 0;
  }
  function reset(next?: T) {
    revision.current++;
    const target = next ?? defaults<T>(fields, defaultValue);
    clean.current = target;
    pendingDraft.current = null;
    if (savedDraftKey) savedDraftStore.remove(savedDraftKey);
    setResetEpoch((epoch) => epoch + 1);
    validation.current++;
    form.reset(target as Values, {
      keepDefaultValues: true,
    });
    setErrors({});
    setSubmitError("");
    onChange?.(target);
    onReset?.();
  }
  useImperativeHandle(ref, () => ({
    validate,
    reset,
    hasPendingUploads: () => pendingUploads.size > 0,
    setValidationErrors: (next: Record<string, string>) => {
      validation.current++;
      setErrors(next);
      setSubmitError("");
    },
    getValues: () =>
      ({
        ...form.state.values,
      }) as T,
    setValue: update,
    focus(name) {
      const scope = `[data-field="${CSS.escape(name)}"]`;
      node.current
        ?.querySelector<HTMLElement>(
          `${scope} input, ${scope} select, ${scope} textarea, ${scope} button`,
        )
        ?.focus();
    },
  }));
  async function submit() {
    if (busy.current || disabled || readOnly) return;
    busy.current = true;
    setSubmitting(true);
    setSubmitError("");
    try {
      if (await validate()) {
        const submitted = { ...form.state.values } as T;
        await onSubmit?.(submitted);
        clean.current = submitted;
        if (savedDraftKey) savedDraftStore.remove(savedDraftKey);
      }
    } catch (e) {
      if (mounted.current) setSubmitError(errorMessage(e));
    } finally {
      busy.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }
  const effectiveClassNames = {
    ...services.form.classNames,
    ...propsClassNames,
  };
  const effectiveStyles = {
    ...services.form.styles,
    ...propsStyles,
  };

  return (
    <form
      ref={node}
      className={["auto-root auto-form", className, effectiveClassNames.form]
        .filter(Boolean)
        .join(" ")}
      data-label-position={labelPosition}
      data-label-align={labelAlign}
      data-label-width={
        isAutoWidth
          ? "auto"
          : typeof labelWidth === "number"
            ? `${labelWidth}px`
            : labelWidth
      }
      data-density={density}
      data-size={size}
      style={
        {
          "--auto-label-width": isAutoWidth
            ? autoLabelWidth
              ? `${autoLabelWidth}px`
              : "96px"
            : typeof labelWidth === "number"
              ? `${labelWidth}px`
              : labelWidth,
          ...effectiveStyles.form,
          ...style,
        } as React.CSSProperties
      }
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div
        className={["auto-form-grid", effectiveClassNames.grid]
          .filter(Boolean)
          .join(" ")}
        style={
          {
            "--auto-columns": columns,
            ...effectiveStyles.grid,
          } as React.CSSProperties
        }
      >
        {fields.map((f, i) => {
          if (resolve(f.hidden, values, false) || !services.canAccess(f))
            return null;
          const name = f.name;
          const fieldId = `${id}-${name ?? i}`;
          const structural = isDisplayItem(f);
          const hasHelp =
            !structural && f.tip != null && f.tip !== false && f.tip !== "";
          const helpId = hasHelp ? `${fieldId}-help` : undefined;
          const fLabel = "label" in f ? f.label : undefined;
          const label =
            !structural && "lang" in f && f.lang
              ? services.t(f.lang, fLabel)
              : (fLabel ?? name);
          const fieldClassNames = f.classNames;
          const fieldStyles = f.styles;

          const rootClass = [
            "auto-field",
            f.className,
            effectiveClassNames.root,
            fieldClassNames?.root,
          ]
            .filter(Boolean)
            .join(" ");

          const rootStyle = {
            gridColumn: f.lineBreak
              ? "1 / -1"
              : `span ${Math.min(f.span ?? 1, columns)}`,
            ...effectiveStyles.root,
            ...fieldStyles?.root,
            ...f.style,
          };

          const labelClass =
            [effectiveClassNames.label, fieldClassNames?.label]
              .filter(Boolean)
              .join(" ") || undefined;

          const labelStyle = {
            ...effectiveStyles.label,
            ...fieldStyles?.label,
          };

          const controlClass = [
            "auto-field-control",
            effectiveClassNames.control,
            fieldClassNames?.control,
          ]
            .filter(Boolean)
            .join(" ");

          const controlStyle = {
            ...effectiveStyles.control,
            ...fieldStyles?.control,
          };

          const errorClass = [
            "auto-error",
            effectiveClassNames.error,
            fieldClassNames?.error,
          ]
            .filter(Boolean)
            .join(" ");

          const errorStyle = {
            ...effectiveStyles.error,
            ...fieldStyles?.error,
          };

          const tipClass = [
            "auto-tip-marker",
            effectiveClassNames.tip,
            fieldClassNames?.tip,
          ]
            .filter(Boolean)
            .join(" ");
          const tipMarkerStyle = {
            ...effectiveStyles.tip,
            ...fieldStyles?.tip,
          };

          return (
            <AutoTip
              key={name ?? i}
              content={hasHelp ? f.tip : undefined}
              tipComponent={f.tipComponent ?? tipComponent}
            >
              <div
                data-field={name}
                data-field-type={
                  structural ? undefined : ("type" in f && f.type) || "input"
                }
                data-field-required={structural ? undefined : !!f.required}
                data-testid={name ? racTestId("field", name) : undefined}
                className={rootClass}
                style={rootStyle}
              >
                {!structural && (
                  <label
                    htmlFor={fieldId}
                    className={labelClass}
                    style={labelStyle}
                  >
                    {label}
                    {f.required && <span aria-hidden="true"> *</span>}
                    {hasHelp && (
                      <span
                        className={tipClass}
                        style={tipMarkerStyle}
                        aria-hidden="true"
                      >
                        {" "}
                        ⓘ
                      </span>
                    )}
                  </label>
                )}
                <div className={controlClass} style={controlStyle}>
                  <FormField
                    resetEpoch={resetEpoch}
                    onUploadPending={trackUpload}
                    field={f}
                    size={size}
                    density={density}
                    classNames={effectiveClassNames}
                    styles={effectiveStyles}
                    context={{
                      id: fieldId,
                      value: name ? values[name] : undefined,
                      values,
                      onChange: (v) => name && update(name, v),
                      disabled:
                        disabled ||
                        submitting ||
                        resolve(f.disabled, values, false),
                      error: name ? errors[name] : undefined,
                      describedBy: helpId,
                    }}
                    readOnly={readOnly}
                  />
                  {hasHelp && (
                    <span id={helpId} hidden>
                      {f.tip}
                    </span>
                  )}
                  {name && errors[name] && (
                    <span
                      className={errorClass}
                      style={errorStyle}
                      id={`${fieldId}-error`}
                      role="alert"
                    >
                      {errors[name]}
                    </span>
                  )}
                </div>
              </div>
            </AutoTip>
          );
        })}
      </div>
      {children}
      {submitError && (
        <p role="alert" className="auto-error">
          {submitError}
        </p>
      )}
      {actions && !readOnly && (
        <div
          className={[
            "auto-actions auto-form-actions",
            effectiveClassNames.actions,
          ]
            .filter(Boolean)
            .join(" ")}
          style={effectiveStyles.actions}
        >
          <button
            className={["auto-primary", effectiveClassNames.submit]
              .filter(Boolean)
              .join(" ")}
            type="submit"
            data-testid="rac-submit"
            disabled={disabled || submitting || pendingUploads.size > 0}
            style={effectiveStyles.submit}
          >
            {submitting ? tr("Submitting…") : (submitLabel ?? tr("Submit"))}
          </button>
          <button
            type="button"
            className={effectiveClassNames.reset}
            data-testid="rac-reset"
            disabled={disabled || submitting}
            style={effectiveStyles.reset}
            onClick={() => reset()}
          >
            {resetLabel ?? tr("Reset")}
          </button>
          {extraActions}
        </div>
      )}
    </form>
  );
}
