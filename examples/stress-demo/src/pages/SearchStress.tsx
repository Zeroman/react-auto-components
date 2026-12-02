import { useText, useDemoLog } from "../i18n";
import { useMemo, useRef, useState } from "react";
import {
  AutoSearch,
  serializeRsql,
  type Field,
  type QueryNode,
} from "@zeroman.yang/react-auto-components";
import { useStressRun } from "../useStressRun";

type Filter = Record<string, unknown>;

function manySearchFields(count: number): Field<Filter>[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `q${i}`,
    label: `Q${i}`,
    search: {
      match: "contains" as const,
      more: i >= 6,
    },
  }));
}

export function SearchStress() {
  const t = useText();
  const [fieldCount, setFieldCount] = useState(24);
  const [narrow, setNarrow] = useState(false);
  const [value, setValue] = useState<Filter>({});
  const [log, setLog] = useDemoLog();
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const run = useStressRun();
  const failNext = useRef(false);
  const fields = useMemo(() => manySearchFields(fieldCount), [fieldCount]);

  return (
    <div>
      <header className="page-head">
        <h1>AutoSearch</h1>
        <p>
          {t(
            "Test instant queries with many filters, failed searches and a narrow layout.",
          )}
        </p>
      </header>
      <div className="toolbar">
        <label>
          {t("Filters")}{" "}
          <select
            value={fieldCount}
            onChange={(e) => setFieldCount(Number(e.target.value))}
          >
            {[12, 24, 48].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={narrow}
            onChange={(e) => setNarrow(e.target.checked)}
          />{" "}
          {t("Narrow layout (220 px)")}
        </label>
        <button
          type="button"
          className="primary"
          onClick={() => {
            if (run.running) run.stop();
            else
              run.start(60, 30, (step) => {
                setValue((current) => ({ ...current, q0: `burst-${step}` }));
              });
          }}
        >
          {run.running ? t("Stop updates") : t("Run updates")}
        </button>
        <button
          type="button"
          onClick={() => {
            failNext.current = true;
            setLog("The next search will fail.");
          }}
        >
          {t("Fail next search")}
        </button>
      </div>
      <div
        className="panel"
        style={narrow ? { width: 220, overflow: "auto" } : undefined}
      >
        <AutoSearch<Filter>
          key={fieldCount}
          fields={fields}
          columns={narrow ? 1 : 3}
          mode="instant"
          moreLayout="popover"
          value={value}
          onChange={setValue}
          onSearch={async (query: QueryNode, values) => {
            if (failNext.current) {
              failNext.current = false;
              throw new Error(
                t("Simulated search failure. The draft should remain."),
              );
            }
            const rsql = serializeRsql(query);
            setLastQuery(rsql);
            setLog("Search complete · {0} keys", Object.keys(values).length);
          }}
        />
      </div>
      {run.summary && <pre className="log">{run.summary}</pre>}
      {lastQuery !== null && (
        <pre className="log">{lastQuery || t("Empty query")}</pre>
      )}
      {log && <p className="note">{log}</p>}
      <p className="note">
        {t(
          "Update Q0 repeatedly, then check that a failed search preserves your filters.",
        )}
      </p>
    </div>
  );
}
