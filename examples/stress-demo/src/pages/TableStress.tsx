import { useText, type Text } from "../i18n";
import { useMemo, useState } from "react";
import {
  AutoTable,
  type AutoColumn,
  type Field,
} from "@zeroman.yang/react-auto-components";

type Row = {
  id: string;
  name: string;
  owner: string;
  status: string;
  note: string;
  wide: string;
} & Record<`w${number}`, string>;

const statuses = ["open", "busy", "done"] as const;
const owners = ["Ada", "Lin", "Kai", "Nori", "Sam"];

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => {
    const wideFields = Object.fromEntries(
      Array.from({ length: 40 }, (__, w) => [`w${w}`, `c${w}-${i % 17}`]),
    ) as Record<`w${number}`, string>;
    return {
      id: String(i + 1),
      name: `Row-${(i * 7) % 997}`,
      owner: owners[i % owners.length],
      status: statuses[i % statuses.length],
      note:
        i % 41 === 0
          ? `${"漢".repeat(120)} / ${"x".repeat(240)} #${i}`
          : `note-${i % 50}`,
      wide: `col-extra-${i % 17}`,
      ...wideFields,
    };
  });
}

function baseColumns(t: Text): AutoColumn<Row>[] {
  return [
    { key: "id", label: t("Id"), width: 80, sortable: true },
    { key: "name", label: t("Name"), width: 140, sortable: true },
    { key: "owner", label: t("Owner"), width: 100, sortable: true },
    {
      key: "status",
      label: t("Status"),
      width: 100,
      sortable: true,
      format: (value) => {
        const status = statuses.find((item) => item === value);
        return status ? t(status) : String(value ?? "");
      },
    },
    { key: "note", label: t("Note"), width: 280 },
  ];
}

const modeLabels = {
  large: "Large dataset",
  empty: "Empty table",
  wide: "Wide columns",
  dynamic: "Dynamic columns",
  long: "Long cells",
} as const;

export function TableStress() {
  const t = useText();
  const [mode, setMode] = useState<
    "large" | "empty" | "wide" | "dynamic" | "long"
  >("large");
  const [rowCount, setRowCount] = useState(100_000);
  const [extraCols, setExtraCols] = useState(0);
  const rows = useMemo(() => {
    if (mode === "empty") return [] as Row[];
    if (mode === "long") return makeRows(200);
    if (mode === "wide" || mode === "dynamic") return makeRows(5_000);
    return makeRows(rowCount);
  }, [mode, rowCount]);

  const columns = useMemo(() => {
    const base = baseColumns(t);
    if (mode === "wide") {
      return [
        ...base,
        ...Array.from({ length: 40 }, (_, i) => ({
          key: `w${i}`,
          label: t("Wide column {0}", i + 1),
          width: 120,
        })),
      ] as AutoColumn<Row>[];
    }
    if (mode === "dynamic") {
      return [
        ...base,
        ...Array.from({ length: extraCols }, (_, i) => ({
          key: `w${i}`,
          label: t("Dynamic {0}", i + 1),
          width: 110,
        })),
      ] as AutoColumn<Row>[];
    }
    if (mode === "long") {
      return base.map((c) => (c.key === "note" ? { ...c, width: 480 } : c));
    }
    return base;
  }, [mode, extraCols, t]);

  const formFields: Field<Row>[] = [
    { name: "name", label: t("Name"), required: true },
    { name: "owner", label: t("Owner") },
    {
      name: "status",
      label: t("Status"),
      type: "select",
      options: statuses.map((value) => ({ value, label: t(value) })),
    },
    { name: "note", label: t("Note"), span: 2 },
  ];

  return (
    <div>
      <header className="page-head">
        <h1>AutoTable</h1>
        <p>
          {t(
            "Test virtual scrolling, column changes and long cells with up to 100,000 rows.",
          )}
        </p>
      </header>
      <div className="toolbar">
        {(Object.keys(modeLabels) as (keyof typeof modeLabels)[]).map((id) => (
          <button
            key={id}
            type="button"
            className={mode === id ? "primary" : undefined}
            onClick={() => setMode(id)}
          >
            {t(modeLabels[id])}
          </button>
        ))}
        {mode === "large" && (
          <label>
            {t("Row count")}{" "}
            <select
              value={rowCount}
              onChange={(e) => setRowCount(Number(e.target.value))}
            >
              {[10_000, 50_000, 100_000].map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString("en-US")}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === "dynamic" && (
          <>
            <button type="button" onClick={() => setExtraCols((n) => n + 1)}>
              {t("Add column")}
            </button>
            <button
              type="button"
              onClick={() => setExtraCols((n) => Math.max(0, n - 1))}
            >
              {t("Remove column")}
            </button>
            <span className="metric">{t("{0} extra columns", extraCols)}</span>
          </>
        )}
        <span className="metric">
          {t("{0} rows", rows.length.toLocaleString())}
        </span>
      </div>
      <div className="panel table-frame">
        <AutoTable<Row>
          key={mode}
          id={`stress-table-${mode}`}
          title={t(modeLabels[mode])}
          rowKey="id"
          data={rows}
          columns={columns}
          formFields={formFields}
          pagination={mode === "empty" || mode === "long"}
          pageSize={20}
          height="auto"
          virtual
        />
      </div>
      <p className="note">
        {t(
          "Large, wide and dynamic tables use virtual scrolling. The toolbar remains available with zero rows.",
        )}
      </p>
    </div>
  );
}
