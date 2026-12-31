import { analyzeFields } from "../../core/fieldAnalysis";
import { isProductionBuild } from "../../core/env";
import { useLatestRef } from "../../internal/useLatestRef";
import { useAutoText } from "../../core/i18n";
import { useForm, useStore } from "@tanstack/react-form";
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { defaults, equal, resolve, errorMessage } from "../../core/config";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { devWarn } from "../../core/errors";
import { useFieldWarnings, useLibraryStyles } from "../../core/dev";
import { type Values } from "../../core/types";
import { validateFields } from "../../core/validation";
import type { AutoFormProps } from "./types";
import { GridField } from "./GridField";

function draftStore(kind: "session" | "local") {
  const storage = kind === "session" ? "sessionStorage" : "localStorage";
  return {
    get(key: string) {
      try {
        const raw = globalThis[storage]?.getItem(key);
        return raw ? { raw, data: JSON.parse(raw) as unknown } : undefined;
      } catch {
        return undefined;
      }
    },
    set(key: string, value: object) {
      try {
        const serialized = JSON.stringify(value);
        globalThis[storage]?.setItem(key, serialized);
        return serialized;
      } catch {}
    },
    removeIfUnchanged(key: string, expected: string | undefined) {
      if (expected === undefined) return;
      try {
        const store = globalThis[storage];
        if (store?.getItem(key) === expected) store.removeItem(key);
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
    const entry = savedDraftKey
      ? savedDraftStore.get(savedDraftKey)
      : undefined;
    const saved = readDraft<T>(entry?.data, draftVersion);
    return {
      base,
      restored: saved ? defaults<T>(fields, saved) : null,
      raw: saved ? entry?.raw : undefined,
    };
  });
  // Values that are not a draft: the opening value, the last reset or submit
  // target, or the last value a controlled owner pushed. Edits are saved only
  // while they differ from it, so a form that was never edited writes nothing
  // and cannot shadow a later `value` / `defaultValue` with stale values.
  const clean = useRef(boot.base);
  // Keep the exact serialized value written by this form, including JSON
  // conversions of dates and other non-primitive fields.
  const writtenDraft = useRef(boot.raw);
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
  const visible = fields.map(
    (f) => !resolve(f.hidden, values, false) && services.canAccess(f),
  );
  // DevTools reads only the committed schema, on demand, without serializing values.
  useIsomorphicLayoutEffect(() => {
    if (isProductionBuild || !node.current) return;
    const element = node.current;
    const key = Symbol.for("rac.form.diagnostics");
    Object.defineProperty(element, key, {
      configurable: true,
      value: () =>
        analyzeFields(fields.filter((_, index) => visible[index]), {
          components: services.fields,
          values: value ?? values,
        }),
    });
    return () => {
      Reflect.deleteProperty(element, key);
    };
  });
  const labelVisibility =
    isAutoWidth && labelPosition === "left" ? visible.join(",") : undefined;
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
      const range = formEl.ownerDocument.createRange();
      if (typeof range.getBoundingClientRect !== "function") return;
      // Batch writes before layout reads so wrapped labels require one layout
      // pass for the whole grid instead of a forced reflow per label.
      const previous = Array.from(labels, (label) => label.style.whiteSpace);
      try {
        labels.forEach((label) => {
          label.style.whiteSpace = "nowrap";
        });
        labels.forEach((label) => {
          if (!label.getClientRects().length) return;
          range.selectNodeContents(label);
          max = Math.max(max, Math.ceil(range.getBoundingClientRect().width));
          available = Math.min(
            available,
            label.parentElement!.getBoundingClientRect().width * 0.45,
          );
        });
      } finally {
        labels.forEach((label, i) => {
          label.style.whiteSpace = previous[i];
        });
      }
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
    labelVisibility,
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
    if (equal(values, clean.current)) {
      savedDraftStore.removeIfUnchanged(savedDraftKey, writtenDraft.current);
      writtenDraft.current = undefined;
    } else
      writtenDraft.current = savedDraftStore.set(savedDraftKey, {
        version: draftVersion,
        values,
      });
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
    // Each store write copies the values object. Preserve explicit undefined
    // and signed zero without rewriting the other prefilled fields.
    const current = form.state.values;
    for (const [key, v] of Object.entries(result)) {
      if (!Object.hasOwn(current, key) || !Object.is(current[key], v))
        form.setFieldValue(key, v);
    }
    setErrors((e) => {
      if (!Object.hasOwn(e, name)) return e;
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
    if (savedDraftKey)
      savedDraftStore.removeIfUnchanged(savedDraftKey, writtenDraft.current);
    writtenDraft.current = undefined;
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
        const submittedRevision = revision.current;
        const draft = writtenDraft.current;
        await onSubmit?.(submitted);
        if (
          revision.current !== submittedRevision ||
          writtenDraft.current !== draft
        )
          return;
        clean.current = submitted;
        if (savedDraftKey)
          savedDraftStore.removeIfUnchanged(savedDraftKey, draft);
        writtenDraft.current = undefined;
      }
    } catch (e) {
      if (mounted.current) setSubmitError(errorMessage(e));
    } finally {
      busy.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }
  const updateRef = useLatestRef(update);
  const effectiveClassNames = useMemo(
    () => ({ ...services.form.classNames, ...propsClassNames }),
    [services.form.classNames, propsClassNames],
  );
  const effectiveStyles = useMemo(
    () => ({ ...services.form.styles, ...propsStyles }),
    [services.form.styles, propsStyles],
  );
  const layout = useMemo(
    () => ({
      columns,
      tipComponent,
      size,
      density,
      readOnly,
      resetEpoch,
      trackUpload,
      effectiveClassNames,
      effectiveStyles,
      update: (name: string, value: unknown) => updateRef.current(name, value),
    }),
    [
      columns,
      tipComponent,
      size,
      density,
      readOnly,
      resetEpoch,
      trackUpload,
      effectiveClassNames,
      effectiveStyles,
      updateRef,
    ],
  );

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
        {fields.map(
          (f, i) =>
            visible[i] && (
              <GridField
                key={f.name ?? i}
                fieldId={`${id}-${f.name ?? i}`}
                field={f}
                layout={layout}
                values={values}
                error={f.name ? errors[f.name] : undefined}
                disabled={
                  disabled || submitting || resolve(f.disabled, values, false)
                }
              />
            ),
        )}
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
