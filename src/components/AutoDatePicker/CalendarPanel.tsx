import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  shift,
  useFloating,
} from "@floating-ui/react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useAutoText } from "../../core/i18n";
import { useEscapeLayer } from "../../internal/escapeLayer";
import { copyPortalTheme } from "../../internal/portalTheme";
import type { ComponentDensity, ComponentSize } from "../../core/types";
import {
  buildCalendarGrid,
  parseDateValue,
  serializeParts,
  todayParts,
  toDayKey,
  type AutoDateValue,
  type DateParts,
} from "./dateUtils";

export interface AutoDateShortcut {
  label: string;
  value: () => unknown;
}

interface CalendarPanelProps {
  anchorRef: RefObject<HTMLElement | null>;
  /** Where to mount. Read on first render: a portal cannot move afterwards. */
  portalRoot: HTMLElement | undefined;
  range: boolean;
  showTime: boolean;
  dateValue: "string" | "timestamp";
  selectedStart: DateParts | null;
  selectedEnd: DateParts | null;
  min?: AutoDateValue;
  max?: AutoDateValue;
  disabledDate?: (date: Date) => boolean;
  shortcuts?: readonly AutoDateShortcut[];
  size: ComponentSize;
  density: ComponentDensity;
  onSelectSingle: (next: AutoDateValue) => void;
  onSelectRange: (next: [AutoDateValue | null, AutoDateValue | null]) => void;
  onApplyShortcut: (val: unknown) => void;
  onClose: () => void;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

export function CalendarPanel({
  anchorRef,
  portalRoot,
  range,
  showTime,
  dateValue,
  selectedStart,
  selectedEnd,
  min,
  max,
  disabledDate,
  shortcuts,
  size,
  density,
  onSelectSingle,
  onSelectRange,
  onApplyShortcut,
  onClose,
}: CalendarPanelProps) {
  const tr = useAutoText();
  const today = useMemo(() => todayParts(), []);
  const initialFocus = selectedStart ?? today;

  const [viewYear, setViewYear] = useState(initialFocus.year);
  const [viewMonth, setViewMonth] = useState(initialFocus.month);
  const [viewMode, setViewMode] = useState<"day" | "month" | "year">("day");
  const [hoverKey, setHoverKey] = useState<number | null>(null);
  const [draftStart, setDraftStart] = useState<DateParts | null>(selectedStart);
  const [draftEnd, setDraftEnd] = useState<DateParts | null>(selectedEnd);
  const [timeHour, setTimeHour] = useState(initialFocus.hour);
  const [timeMinute, setTimeMinute] = useState(initialFocus.minute);
  const [pickingEnd, setPickingEnd] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);

  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: "bottom-start",
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  useEffect(() => {
    refs.setReference(anchorRef.current);
  }, [anchorRef, refs]);

  useEscapeLayer(true, () => anchorRef.current, onClose);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        anchorRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [anchorRef, onClose]);

  const minParts = useMemo(
    () => (min !== undefined ? parseDateValue(min, dateValue) : null),
    [min, dateValue],
  );
  const maxParts = useMemo(
    () => (max !== undefined ? parseDateValue(max, dateValue) : null),
    [max, dateValue],
  );
  const minKey = minParts
    ? toDayKey(minParts.year, minParts.month, minParts.day)
    : null;
  const maxKey = maxParts
    ? toDayKey(maxParts.year, maxParts.month, maxParts.day)
    : null;
  const todayKey = toDayKey(today.year, today.month, today.day);

  const cells = useMemo(
    () => (viewMode === "day" ? buildCalendarGrid(viewYear, viewMonth) : []),
    [viewMode, viewYear, viewMonth],
  );

  const isCellDisabled = (year: number, month: number, day: number) => {
    const key = toDayKey(year, month, day);
    if (minKey !== null && key < minKey) return true;
    if (maxKey !== null && key > maxKey) return true;
    if (disabledDate) {
      return disabledDate(new Date(year, month - 1, day));
    }
    return false;
  };

  const startKey = draftStart
    ? toDayKey(draftStart.year, draftStart.month, draftStart.day)
    : null;
  const endKey = draftEnd
    ? toDayKey(draftEnd.year, draftEnd.month, draftEnd.day)
    : null;

  const previewEndKey =
    range && pickingEnd && startKey !== null && hoverKey !== null
      ? hoverKey
      : endKey;
  const rangeMinKey =
    startKey !== null && previewEndKey !== null
      ? Math.min(startKey, previewEndKey)
      : startKey;
  const rangeMaxKey =
    startKey !== null && previewEndKey !== null
      ? Math.max(startKey, previewEndKey)
      : endKey;

  const stepMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  const handleDayClick = (year: number, month: number, day: number) => {
    if (isCellDisabled(year, month, day)) return;
    const picked: DateParts = {
      year,
      month,
      day,
      hour: timeHour,
      minute: timeMinute,
    };
    if (!range) {
      setDraftStart(picked);
      const serialized = serializeParts(picked, dateValue, showTime);
      onSelectSingle(serialized);
      if (!showTime) onClose();
      return;
    }
    if (!pickingEnd || !draftStart) {
      setDraftStart(picked);
      setDraftEnd(null);
      setPickingEnd(true);
      return;
    }
    const aKey = toDayKey(draftStart.year, draftStart.month, draftStart.day);
    const bKey = toDayKey(picked.year, picked.month, picked.day);
    const [first, second] =
      aKey <= bKey ? [draftStart, picked] : [picked, draftStart];
    setDraftStart(first);
    setDraftEnd(second);
    setPickingEnd(false);
    onSelectRange([
      serializeParts(first, dateValue, showTime),
      serializeParts(second, dateValue, showTime),
    ]);
    if (!showTime) onClose();
  };

  const handleTimeChange = (nextHour: number, nextMinute: number) => {
    setTimeHour(nextHour);
    setTimeMinute(nextMinute);
    if (!range && draftStart) {
      const updated = { ...draftStart, hour: nextHour, minute: nextMinute };
      setDraftStart(updated);
      onSelectSingle(serializeParts(updated, dateValue, true));
    } else if (range && draftStart && draftEnd) {
      const updatedEnd = { ...draftEnd, hour: nextHour, minute: nextMinute };
      setDraftEnd(updatedEnd);
      onSelectRange([
        serializeParts(draftStart, dateValue, true),
        serializeParts(updatedEnd, dateValue, true),
      ]);
    }
  };

  const decadeStart = Math.floor(viewYear / 10) * 10;

  return (
    <FloatingPortal root={portalRoot}>
      <div
        ref={(node) => {
          panelRef.current = node;
          refs.setFloating(node);
          copyPortalTheme(node, anchorRef.current);
        }}
        role="dialog"
        aria-label={tr("Choose date")}
        className="auto-popover auto-date-popover"
        data-size={size}
        data-density={density}
        style={floatingStyles}
      >
        <div className="auto-date-panel-body">
          {shortcuts && shortcuts.length > 0 && (
            <div className="auto-date-shortcuts">
              {shortcuts.map((s) => (
                <button
                  data-rac-button=""
                  key={s.label}
                  type="button"
                  className="auto-date-shortcut-btn"
                  onClick={() => {
                    onApplyShortcut(s.value());
                    onClose();
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          <div className="auto-date-calendar">
            <div className="auto-date-header">
              <button
                data-rac-button=""
                type="button"
                aria-label={tr("Previous year")}
                className="auto-date-nav"
                onClick={() =>
                  setViewYear((y) => y - (viewMode === "year" ? 10 : 1))
                }
              >
                «
              </button>
              {viewMode === "day" && (
                <button
                  data-rac-button=""
                  type="button"
                  aria-label={tr("Previous month")}
                  className="auto-date-nav"
                  onClick={() => stepMonth(-1)}
                >
                  ‹
                </button>
              )}
              <div className="auto-date-title">
                <button
                  data-rac-button=""
                  type="button"
                  className="auto-date-title-btn"
                  onClick={() =>
                    setViewMode((m) => (m === "year" ? "day" : "year"))
                  }
                >
                  {viewMode === "year"
                    ? `${decadeStart}–${decadeStart + 9}`
                    : `${viewYear}`}
                </button>
                {viewMode === "day" && (
                  <button
                    data-rac-button=""
                    type="button"
                    className="auto-date-title-btn"
                    onClick={() => setViewMode("month")}
                  >
                    {pad2(viewMonth)}
                  </button>
                )}
              </div>
              {viewMode === "day" && (
                <button
                  data-rac-button=""
                  type="button"
                  aria-label={tr("Next month")}
                  className="auto-date-nav"
                  onClick={() => stepMonth(1)}
                >
                  ›
                </button>
              )}
              <button
                data-rac-button=""
                type="button"
                aria-label={tr("Next year")}
                className="auto-date-nav"
                onClick={() =>
                  setViewYear((y) => y + (viewMode === "year" ? 10 : 1))
                }
              >
                »
              </button>
            </div>

            {viewMode === "day" && (
              <div role="grid" className="auto-date-grid">
                <div role="row" className="auto-date-weekdays">
                  {WEEKDAYS.map((wd) => (
                    <span key={wd} role="columnheader" className="auto-date-wd">
                      {tr(wd)}
                    </span>
                  ))}
                </div>
                <div className="auto-date-days">
                  {cells.map((cell) => {
                    const disabled = isCellDisabled(
                      cell.year,
                      cell.month,
                      cell.day,
                    );
                    const isToday = cell.key === todayKey;
                    const isStart = startKey === cell.key;
                    const isEnd =
                      range &&
                      (endKey === cell.key || previewEndKey === cell.key);
                    const isSelected = isStart || isEnd;
                    const inRange =
                      range &&
                      rangeMinKey !== null &&
                      rangeMaxKey !== null &&
                      cell.key > rangeMinKey &&
                      cell.key < rangeMaxKey;
                    return (
                      <button
                        data-rac-button=""
                        key={cell.key}
                        type="button"
                        role="gridcell"
                        disabled={disabled}
                        aria-selected={isSelected}
                        data-outside={cell.outside || undefined}
                        className={[
                          "auto-date-cell",
                          cell.outside && "is-outside",
                          isToday && "is-today",
                          isSelected && "is-selected",
                          inRange && "is-in-range",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onMouseEnter={() => {
                          if (range && pickingEnd) setHoverKey(cell.key);
                        }}
                        onClick={() =>
                          handleDayClick(cell.year, cell.month, cell.day)
                        }
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {viewMode === "month" && (
              <div className="auto-date-subgrid">
                {Array.from({ length: 12 }, (_, idx) => {
                  const m = idx + 1;
                  return (
                    <button
                      data-rac-button=""
                      key={m}
                      type="button"
                      className={[
                        "auto-date-subcell",
                        m === viewMonth && "is-selected",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => {
                        setViewMonth(m);
                        setViewMode("day");
                      }}
                    >
                      {pad2(m)}
                    </button>
                  );
                })}
              </div>
            )}

            {viewMode === "year" && (
              <div className="auto-date-subgrid">
                {Array.from({ length: 12 }, (_, idx) => {
                  const y = decadeStart - 1 + idx;
                  return (
                    <button
                      data-rac-button=""
                      key={y}
                      type="button"
                      className={[
                        "auto-date-subcell",
                        y === viewYear && "is-selected",
                        (idx === 0 || idx === 11) && "is-outside",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => {
                        setViewYear(y);
                        setViewMode("month");
                      }}
                    >
                      {y}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="auto-date-footer">
              {showTime ? (
                <div className="auto-date-time">
                  <select
                    aria-label={tr("Hour")}
                    value={timeHour}
                    onChange={(e) =>
                      handleTimeChange(Number(e.target.value), timeMinute)
                    }
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {pad2(h)}
                      </option>
                    ))}
                  </select>
                  <span>:</span>
                  <select
                    aria-label={tr("Minute")}
                    value={timeMinute}
                    onChange={(e) =>
                      handleTimeChange(timeHour, Number(e.target.value))
                    }
                  >
                    {Array.from({ length: 60 }, (_, m) => (
                      <option key={m} value={m}>
                        {pad2(m)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <button
                  data-rac-button=""
                  type="button"
                  className="auto-date-today-btn"
                  disabled={isCellDisabled(today.year, today.month, today.day)}
                  onClick={() =>
                    handleDayClick(today.year, today.month, today.day)
                  }
                >
                  {tr("Today")}
                </button>
              )}
              {showTime && (
                <button
                  data-rac-button=""
                  type="button"
                  className="auto-primary auto-date-ok-btn"
                  onClick={onClose}
                >
                  {tr("OK")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </FloatingPortal>
  );
}
