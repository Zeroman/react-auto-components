import { useMemo, useState } from "react";
import {
  AutoDatePicker,
  AutoForm,
  type AutoDateRangeValue,
  type AutoDateValue,
} from "@zeroman.yang/react-auto-components";
import { useDemoText } from "../i18n";
import "./mock/mock.css";

const PERF_COUNT = 500;

export function DateDemo({ example }: { example?: string }) {
  const tr = useDemoText();
  const [singleDate, setSingleDate] = useState<AutoDateValue | null>(
    "2026-12-11",
  );
  const [dateTime, setDateTime] = useState<AutoDateValue | null>(
    "2026-12-11T14:30",
  );
  const [dateRange, setDateRange] = useState<AutoDateRangeValue>([
    "2026-12-01",
    "2026-12-15",
  ]);
  const [formResult, setFormResult] = useState("");
  const [perfMounted, setPerfMounted] = useState(true);
  const [perfTimeMs, setPerfTimeMs] = useState<number | null>(null);

  const perfItems = useMemo(
    () =>
      Array.from({ length: PERF_COUNT }, (_, i) => ({
        id: i,
        defaultValue: `2026-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
      })),
    [],
  );

  if (example === "performance") {
    return (
      <section className="card auto-root mock-demo">
        <h2>{tr("AutoDatePicker — 500 Instances Performance")}</h2>
        <p className="muted">
          {tr(
            "Closed date pickers mount only lightweight inputs without calendar grids or floating listeners, keeping 500 instances instant.",
          )}
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 12,
            marginBottom: 12,
          }}
        >
          <button
            type="button"
            className="auto-primary"
            onClick={() => {
              const t0 = performance.now();
              setPerfMounted(false);
              requestAnimationFrame(() => {
                setPerfMounted(true);
                requestAnimationFrame(() => {
                  setPerfTimeMs(Math.round((performance.now() - t0) * 10) / 10);
                });
              });
            }}
          >
            {tr("Remount 500 Pickers")}
          </button>
          <span className="muted" data-testid="date-perf-stats">
            {tr("Mounted: {0} pickers", [perfMounted ? PERF_COUNT : 0])}
            {perfTimeMs !== null ? ` · ${perfTimeMs} ms` : ""}
          </span>
        </div>
        {perfMounted && (
          <div
            data-testid="date-perf-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
              gap: 8,
              maxHeight: 420,
              overflow: "auto",
              padding: 4,
            }}
          >
            {perfItems.map((item) => (
              <AutoDatePicker
                key={item.id}
                size="small"
                aria-label={`Perf date ${item.id + 1}`}
                defaultValue={item.defaultValue}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="card auto-root mock-demo">
      <h2>{tr("AutoDatePicker — Date, Time & Range")}</h2>
      <p className="muted">
        {tr(
          "Lazy calendar popover with month/year switching, range selection, time picker, shortcuts, and AutoForm integration.",
        )}
      </p>
      <div style={{ display: "grid", gap: 20, maxWidth: 540 }}>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            {tr("Single Date")}
          </label>
          <AutoDatePicker
            aria-label={tr("Single Date")}
            value={singleDate}
            onChange={(v) => setSingleDate((v as AutoDateValue | null) ?? null)}
          />
        </div>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            {tr("Date & Time")}
          </label>
          <AutoDatePicker
            showTime
            aria-label={tr("Date & Time")}
            value={dateTime}
            onChange={(v) => setDateTime((v as AutoDateValue | null) ?? null)}
          />
        </div>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            {tr("Date Range with Shortcuts")}
          </label>
          <AutoDatePicker
            range
            aria-label={tr("Date Range with Shortcuts")}
            value={dateRange}
            shortcuts={[
              {
                label: tr("This Week"),
                value: () => ["2026-12-07", "2026-12-13"],
              },
              {
                label: tr("This Month"),
                value: () => ["2026-12-01", "2026-12-31"],
              },
            ]}
            onChange={(v) =>
              setDateRange((v as AutoDateRangeValue | null) ?? [null, null])
            }
          />
        </div>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            {tr("Inside AutoForm")}
          </label>
          <AutoForm<{
            releaseDate: string;
            scheduleAt: string;
            sprintWindow: [string, string];
          }>
            columns={1}
            defaultValue={{
              releaseDate: "2026-12-11",
              scheduleAt: "2026-12-11T09:00",
              sprintWindow: ["2026-12-01", "2026-12-14"],
            }}
            fields={[
              {
                name: "releaseDate",
                type: "date",
                label: tr("Release Date"),
              },
              {
                name: "scheduleAt",
                type: "datetime",
                label: tr("Schedule Time"),
              },
              {
                name: "sprintWindow",
                type: "daterange",
                label: tr("Sprint Window"),
                shortcuts: [
                  {
                    label: tr("Q4"),
                    value: () => ["2026-10-01", "2026-12-31"],
                  },
                ],
              },
            ]}
            onSubmit={(vals) => setFormResult(JSON.stringify(vals))}
          />
          {formResult && (
            <div
              className="mock-result"
              aria-live="polite"
              style={{ marginTop: 8 }}
            >
              {formResult}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
