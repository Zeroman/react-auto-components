import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type AriaAttributes,
  type CSSProperties,
} from "react";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { useAutoText } from "../../core/i18n";
import type { ComponentDensity, ComponentSize } from "../../core/types";
import { CalendarPanel, type AutoDateShortcut } from "./CalendarPanel";
import {
  formatDisplay,
  parseDateValue,
  serializeParts,
  type AutoDateValue,
} from "./dateUtils";

export type { AutoDateValue } from "./dateUtils";
export type { AutoDateShortcut } from "./CalendarPanel";

export type AutoDateRangeValue = [
  AutoDateValue | null | undefined,
  AutoDateValue | null | undefined,
];

export interface AutoDatePickerProps {
  /** Controlled value: scalar for single mode, `[start, end]` for `range`. */
  value?: AutoDateValue | AutoDateRangeValue | null;
  /** Uncontrolled initial value. */
  defaultValue?: AutoDateValue | AutoDateRangeValue | null;
  /** Called when the date or range changes. */
  onChange?: (value: unknown) => void;
  /** Select a `[start, end]` date range. Default `false`. */
  range?: boolean;
  /** Include hour/minute selection. Default `false`. */
  showTime?: boolean;
  /** Stored value format (`"string"` ISO-like or `"timestamp"` epoch ms). Default `"string"`. */
  dateValue?: "string" | "timestamp";
  /** Minimum selectable date. */
  min?: AutoDateValue;
  /** Maximum selectable date. */
  max?: AutoDateValue;
  /** Custom predicate to disable specific dates in the calendar. */
  disabledDate?: (date: Date) => boolean;
  /** Quick preset buttons rendered inside the calendar popover. */
  shortcuts?: readonly AutoDateShortcut[];
  /** Show a clear button when a value is selected. Default `true`. */
  clearable?: boolean;
  /** Placeholder for single mode. */
  placeholder?: string;
  /** Start placeholder for range mode. */
  startPlaceholder?: string;
  /** End placeholder for range mode. */
  endPlaceholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  size?: ComponentSize;
  density?: ComponentDensity;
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
 * High-performance date & date-range picker.
 * Keeps closed instances minimal (no portal, calendar grid, or floating
 * listeners mounted until opened) so large forms with hundreds of date fields
 * render without lag.
 */
export function AutoDatePicker(props: AutoDatePickerProps) {
  const {
    value: controlledValue,
    defaultValue = null,
    onChange,
    range = false,
    showTime = false,
    dateValue = "string",
    min,
    max,
    disabledDate,
    shortcuts,
    clearable = true,
    placeholder,
    startPlaceholder,
    endPlaceholder,
    disabled = false,
    readOnly = false,
    size,
    density,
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
  const tr = useAutoText();
  const generatedId = useId();
  const controlId = id ?? `rac-date-${generatedId}`;
  const resolvedSize = size ?? services.size ?? "medium";
  const resolvedDensity = density ?? services.density ?? "comfortable";
  const isControlled = Object.hasOwn(props, "value");

  const [localValue, setLocalValue] = useState<unknown>(defaultValue);
  const currentValue = isControlled ? controlledValue : localValue;

  const [open, setOpen] = useState(false);
  const [portalRoot, setPortalRoot] = useState<HTMLElement>();
  const anchorRef = useRef<HTMLDivElement>(null);

  const rawStart = range
    ? Array.isArray(currentValue)
      ? currentValue[0]
      : null
    : currentValue;
  const rawEnd = range
    ? Array.isArray(currentValue)
      ? currentValue[1]
      : null
    : null;

  const formattedStart = formatDisplay(rawStart, dateValue, showTime);
  const formattedEnd = formatDisplay(rawEnd, dateValue, showTime);

  const [editingStart, setEditingStart] = useState<string | null>(null);
  const [editingEnd, setEditingEnd] = useState<string | null>(null);

  useEffect(() => {
    setEditingStart(null);
    setEditingEnd(null);
  }, [formattedStart, formattedEnd]);

  const commitValue = useCallback(
    (next: unknown) => {
      if (!isControlled) setLocalValue(next);
      onChange?.(next);
    },
    [isControlled, onChange],
  );

  const hasValue = range
    ? formattedStart !== "" || formattedEnd !== ""
    : formattedStart !== "";

  const handleClear = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (disabled || readOnly) return;
      setEditingStart(null);
      setEditingEnd(null);
      commitValue(range ? [null, null] : null);
    },
    [commitValue, disabled, range, readOnly],
  );

  const handleTextInput = (index: 0 | 1, text: string) => {
    if (index === 0) setEditingStart(text);
    else setEditingEnd(text);

    if (text.trim() === "") {
      if (!range) commitValue(null);
      else {
        const next: [AutoDateValue | null, AutoDateValue | null] = [
          index === 0 ? null : ((rawStart as AutoDateValue | null) ?? null),
          index === 1 ? null : ((rawEnd as AutoDateValue | null) ?? null),
        ];
        commitValue(next);
      }
      return;
    }

    const parsed = parseDateValue(
      text,
      dateValue === "timestamp" ? "string" : dateValue,
    );
    if (!parsed) return;
    const serialized = serializeParts(parsed, dateValue, showTime);
    if (!range) {
      commitValue(serialized);
    } else {
      const next: [AutoDateValue | null, AutoDateValue | null] = [
        index === 0 ? serialized : ((rawStart as AutoDateValue | null) ?? null),
        index === 1 ? serialized : ((rawEnd as AutoDateValue | null) ?? null),
      ];
      commitValue(next);
    }
  };

  const openPicker = () => {
    if (disabled || readOnly) return;
    // A modal dialog blocks pointer events and focus outside itself, so the
    // calendar has to mount inside the surrounding dialog. A library popover
    // also has the dialog role, but floating-ui already nests portals in it.
    const dialog = anchorRef.current?.closest<HTMLElement>(
      'dialog, [role="dialog"]',
    );
    setPortalRoot(
      dialog && !dialog.matches(".auto-popover") ? dialog : undefined,
    );
    setOpen(true);
  };

  const baseLabel = ariaLabel ?? tr("Date");
  const defaultPlaceholder =
    placeholder ?? (showTime ? "YYYY-MM-DD HH:mm" : "YYYY-MM-DD");

  return (
    <div
      ref={anchorRef}
      className={cx(
        "auto-root auto-date",
        range && "is-range",
        open && "is-open",
        disabled && "is-disabled",
        className,
      )}
      style={style}
      data-size={resolvedSize}
      data-density={resolvedDensity}
      data-testid={dataTestId ?? `rac-date-${controlId}`}
    >
      <div
        className="auto-date-trigger"
        aria-invalid={ariaInvalid}
        onClick={openPicker}
      >
        <input
          id={controlId}
          type="text"
          className="auto-date-input"
          disabled={disabled}
          readOnly={readOnly}
          placeholder={
            range ? (startPlaceholder ?? tr("Start date")) : defaultPlaceholder
          }
          aria-label={range ? `${baseLabel} ${tr("start")}` : ariaLabel}
          aria-labelledby={!range ? ariaLabelledBy : undefined}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          value={editingStart ?? formattedStart}
          onFocus={openPicker}
          onChange={(e) => handleTextInput(0, e.target.value)}
          onBlur={() => setEditingStart(null)}
        />
        {range && (
          <>
            <span className="auto-date-sep" aria-hidden="true">
              –
            </span>
            <input
              id={`${controlId}-end`}
              type="text"
              className="auto-date-input"
              disabled={disabled}
              readOnly={readOnly}
              placeholder={endPlaceholder ?? tr("End date")}
              aria-label={`${baseLabel} ${tr("end")}`}
              aria-describedby={ariaDescribedBy}
              aria-invalid={ariaInvalid}
              value={editingEnd ?? formattedEnd}
              onFocus={openPicker}
              onChange={(e) => handleTextInput(1, e.target.value)}
              onBlur={() => setEditingEnd(null)}
            />
          </>
        )}
        <span className="auto-date-suffix">
          {clearable && hasValue && !disabled && !readOnly && (
            <button
              data-rac-button=""
              type="button"
              className="auto-date-clear"
              aria-label={tr("Clear")}
              onClick={handleClear}
            >
              ×
            </button>
          )}
          <button
            data-rac-button=""
            type="button"
            className="auto-date-icon-btn"
            aria-label={tr("Open calendar")}
            aria-expanded={open}
            disabled={disabled || readOnly}
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              if (open) setOpen(false);
              else openPicker();
            }}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </button>
        </span>
      </div>

      {open && (
        <CalendarPanel
          anchorRef={anchorRef}
          portalRoot={portalRoot}
          range={range}
          showTime={showTime}
          dateValue={dateValue}
          selectedStart={parseDateValue(rawStart, dateValue)}
          selectedEnd={parseDateValue(rawEnd, dateValue)}
          min={min}
          max={max}
          disabledDate={disabledDate}
          shortcuts={shortcuts}
          size={resolvedSize}
          density={resolvedDensity}
          onSelectSingle={(next) => commitValue(next)}
          onSelectRange={(next) => commitValue(next)}
          onApplyShortcut={(val) => commitValue(val)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
