import { memo } from "react";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { racTestId } from "../../core/testid";
import { AutoTip } from "../../internal/AutoTip";
import {
  isDisplayItem,
  type AnyField,
  type Field,
  type AutoFormClassNames,
  type AutoFormStyles,
  type ComponentSize,
  type ComponentDensity,
} from "../../core/types";
import type { TipComponent } from "../../core/tip";
import { FormField } from "./FormField";

interface GridFieldProps<T extends object> {
  field: Field<T>;
  fieldId: string;
  disabled: boolean;
  values: T;
  error?: string;
  layout: {
    columns: number;
    tipComponent?: TipComponent;
    size: ComponentSize;
    density: ComponentDensity;
    readOnly: boolean;
    resetEpoch: number;
    trackUpload: (id: string, pending: boolean) => void;
    effectiveClassNames: AutoFormClassNames;
    effectiveStyles: AutoFormStyles;
    update: (name: string, value: unknown) => void;
  };
}

function GridFieldView<T extends object>({
  field: f,
  fieldId,
  values,
  disabled,
  error,
  layout,
}: GridFieldProps<T>) {
  const services = useAutoConfig();
  const name = f.name;
  const {
    columns,
    tipComponent,
    size,
    density,
    readOnly,
    resetEpoch,
    trackUpload,
    effectiveClassNames,
    effectiveStyles,
    update,
  } = layout;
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
          <label htmlFor={fieldId} className={labelClass} style={labelStyle}>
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
              disabled,
              error,
              describedBy: helpId,
            }}
            readOnly={readOnly}
          />
          {hasHelp && (
            <span id={helpId} hidden>
              {f.tip}
            </span>
          )}
          {name && error && (
            <span
              className={errorClass}
              style={errorStyle}
              id={`${fieldId}-error`}
              role="alert"
            >
              {error}
            </span>
          )}
        </div>
      </div>
    </AutoTip>
  );
}

// Visibility and disabled state are resolved by the parent. Renderers,
// actions and dynamic choices can read arbitrary fields, so never skip them
// when the form snapshot changes.
function unchanged<T extends object>(
  a: GridFieldProps<T>,
  b: GridFieldProps<T>,
) {
  if (
    a.field !== b.field ||
    a.fieldId !== b.fieldId ||
    a.disabled !== b.disabled ||
    a.error !== b.error ||
    a.layout !== b.layout
  )
    return false;
  if (a.values === b.values) return true;
  const f: AnyField<T> = b.field;
  if (
    f.render ||
    f.component ||
    f.onAction ||
    typeof f.options === "function" ||
    typeof f.selectedOptions === "function"
  )
    return false;
  return !f.name || Object.is(a.values[f.name], b.values[f.name]);
}
export const GridField = memo(GridFieldView, unchanged) as typeof GridFieldView;
