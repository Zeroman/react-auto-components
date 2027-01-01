import {
  useCallback,
  useId,
  useState,
  type AriaAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import type { ComponentSize } from "../../core/types";

export interface AutoSwitchProps {
  /** Controlled checked state. */
  checked?: boolean;
  /** Initial checked state for uncontrolled usage. Default `false`. */
  defaultChecked?: boolean;
  /** Called when the user toggles the switch. */
  onChange?: (checked: boolean) => void;
  /** Disable user interaction. */
  disabled?: boolean;
  /** Show loading state and block toggling. */
  loading?: boolean;
  /** Control size. Inherits from `AutoConfigProvider` when omitted. */
  size?: ComponentSize;
  /** Optional short label rendered inside the track when checked. */
  checkedLabel?: ReactNode;
  /** Optional short label rendered inside the track when unchecked. */
  uncheckedLabel?: ReactNode;
  /** Optional label rendered beside the switch. */
  children?: ReactNode;
  id?: string;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
  "data-testid"?: string;
}

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/**
 * Accessible binary toggle switch (`role="switch"`).
 * Supports both controlled (`checked`) and uncontrolled (`defaultChecked`) modes.
 */
export function AutoSwitch(props: AutoSwitchProps) {
  const {
    checked: controlledChecked,
    defaultChecked = false,
    onChange,
    disabled = false,
    loading = false,
    size,
    checkedLabel,
    uncheckedLabel,
    children,
    id,
    className,
    style,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    "data-testid": dataTestId,
  } = props;

  const services = useAutoConfig();
  const generatedId = useId();
  const controlId = id ?? `rac-switch-${generatedId}`;
  const isControlled = Object.hasOwn(props, "checked");
  const [localChecked, setLocalChecked] = useState(defaultChecked);
  const isChecked = isControlled ? Boolean(controlledChecked) : localChecked;
  const isDisabled = disabled || loading;
  const resolvedSize = size ?? services.size ?? "medium";
  const hasLabels = checkedLabel !== undefined || uncheckedLabel !== undefined;

  const toggle = useCallback(() => {
    if (isDisabled) return;
    const next = !isChecked;
    if (!isControlled) {
      setLocalChecked(next);
    }
    onChange?.(next);
  }, [isDisabled, isChecked, isControlled, onChange]);

  const button = (
    <button
      data-rac-button=""
      id={controlId}
      type="button"
      role="switch"
      aria-checked={isChecked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      aria-busy={loading || undefined}
      disabled={isDisabled}
      data-size={resolvedSize}
      data-state={isChecked ? "checked" : "unchecked"}
      data-loading={loading || undefined}
      data-testid={dataTestId ?? `rac-switch-${controlId}`}
      className={cx(
        "auto-root auto-switch",
        isChecked && "is-checked",
        loading && "is-loading",
        hasLabels && "has-labels",
        !children && className,
      )}
      style={!children ? style : undefined}
      onClick={toggle}
    >
      {hasLabels && isChecked && (
        <span className="auto-switch-inner">{checkedLabel}</span>
      )}
      <span className="auto-switch-thumb" aria-hidden="true" />
      {hasLabels && !isChecked && (
        <span className="auto-switch-inner">{uncheckedLabel}</span>
      )}
    </button>
  );

  if (children === undefined || children === null) {
    return button;
  }

  return (
    <span
      className={cx("auto-root auto-switch-field", className)}
      style={style}
      data-size={resolvedSize}
    >
      {button}
      <label className="auto-switch-label" htmlFor={controlId}>
        {children}
      </label>
    </span>
  );
}
