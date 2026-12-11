import { useMemo, useState } from "react";
import {
  AutoDatePicker,
  type AutoDateRangeValue,
  type AutoDateValue,
} from "@zeroman.yang/react-auto-components";
import { useDemoLog, useText } from "../i18n";

export function DateStress() {
  const t = useText();
  const [count, setCount] = useState(500);
  const [mode, setMode] = useState<"single" | "range" | "datetime">("single");
  const [mountMs, setMountMs] = useState<number | null>(null);
  const [log, setLog] = useDemoLog();

  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const m = String((i % 12) + 1).padStart(2, "0");
        const d = String((i % 28) + 1).padStart(2, "0");
        return {
          id: i,
          single: `2026-${m}-${d}`,
          datetime: `2026-${m}-${d}T10:30`,
          range: [`2026-${m}-01`, `2026-${m}-${d}`] as AutoDateRangeValue,
        };
      }),
    [count],
  );

  const remount = (nextCount: number) => {
    const t0 = performance.now();
    setCount(0);
    requestAnimationFrame(() => {
      setCount(nextCount);
      requestAnimationFrame(() => {
        const elapsed = Math.round((performance.now() - t0) * 10) / 10;
        setMountMs(elapsed);
        setLog("Mounted {0} date pickers in {1} ms", nextCount, elapsed);
      });
    });
  };

  return (
    <div>
      <header className="page-head">
        <h1>AutoDatePicker</h1>
        <p>
          {t(
            "Hundreds or thousands of closed date pickers keep zero calendar popovers mounted in the DOM.",
          )}
        </p>
      </header>
      <div className="toolbar">
        <label>
          {t("Pickers")}{" "}
          <select
            aria-label={t("Pickers")}
            value={count}
            onChange={(e) => remount(Number(e.target.value))}
          >
            <option value={500}>500</option>
            <option value={1000}>1000</option>
            <option value={2000}>2000</option>
          </select>
        </label>
        <label>
          {t("Mode")}{" "}
          <select
            aria-label={t("Mode")}
            value={mode}
            onChange={(e) =>
              setMode(e.target.value as "single" | "range" | "datetime")
            }
          >
            <option value="single">{t("Single")}</option>
            <option value="datetime">{t("DateTime")}</option>
            <option value="range">{t("Range")}</option>
          </select>
        </label>
        <button type="button" onClick={() => remount(count)}>
          {t("Remount")}
        </button>
        {mountMs !== null && (
          <span className="muted" data-testid="date-stress-ms">
            {mountMs} ms
          </span>
        )}
      </div>

      <div
        data-testid="date-stress-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
          gap: 8,
          maxHeight: 520,
          overflow: "auto",
        }}
      >
        {items.map((item) => (
          <AutoDatePicker
            key={`${mode}-${item.id}`}
            size="small"
            range={mode === "range"}
            showTime={mode === "datetime"}
            aria-label={t("Date {0}", item.id)}
            defaultValue={
              mode === "range"
                ? item.range
                : mode === "datetime"
                  ? item.datetime
                  : (item.single as AutoDateValue)
            }
            onChange={(val) =>
              setLog("Date {0} -> {1}", item.id, JSON.stringify(val ?? null))
            }
          />
        ))}
      </div>

      <pre className="log" aria-live="polite">
        {log}
      </pre>
    </div>
  );
}
