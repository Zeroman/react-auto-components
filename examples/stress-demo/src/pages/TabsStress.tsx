import { useText, type Text } from "../i18n";
import { useMemo, useState } from "react";
import { AutoTabs, type AutoTab } from "@zeroman.yang/react-auto-components";
import { useStressRun } from "../useStressRun";

function makeTabs(count: number, t: Text): AutoTab[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `t-${i + 1}`,
    label: t(
      "Tab {0} · {1}",
      String(i + 1).padStart(2, "0"),
      Array((i % 3) + 1)
        .fill(t("Project"))
        .join(" "),
    ),
    content: (
      <div className="panel" style={{ marginTop: 8 }}>
        <h3>{t("Panel {0}", i + 1)}</h3>
        <p>{t("Switch tabs and return to check your draft.")}</p>
        <input
          aria-label={`scratch-${i + 1}`}
          defaultValue={`draft-${i + 1}`}
        />
      </div>
    ),
    children:
      i % 7 === 0
        ? [
            {
              id: `t-${i + 1}-a`,
              label: t("Nested A"),
              content: <p>{t("Nested panel A")}</p>,
            },
            {
              id: `t-${i + 1}-b`,
              label: t("Nested B"),
              content: <p>{t("Nested panel B")}</p>,
            },
          ]
        : undefined,
  }));
}

export function TabsStress() {
  const t = useText();
  const [count, setCount] = useState(40);
  const [value, setValue] = useState<readonly string[]>(["t-1"]);
  const run = useStressRun();
  const items = useMemo(() => makeTabs(count, t), [count, t]);

  return (
    <div>
      <header className="page-head">
        <h1>AutoTabs</h1>
        <p>
          {t("Test overflowing tab lists, nested panels and rapid switching.")}
        </p>
      </header>
      <div className="toolbar">
        <label>
          {t("Tab count")}{" "}
          <select
            value={count}
            onChange={(e) => {
              const n = Number(e.target.value);
              run.stop();
              setCount(n);
              setValue(["t-1"]);
            }}
          >
            {[20, 40, 80].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="primary"
          onClick={() => {
            run.start(count * 2, 40, (step) =>
              setValue([`t-${(step % count) + 1}`]),
            );
          }}
        >
          {t("Switch twice through all tabs")}
        </button>
        <span className="metric">{t("path {0}", value.join("/"))}</span>
      </div>
      <div className="panel">
        <AutoTabs
          items={items}
          value={value}
          onChange={(path) => setValue(path)}
          keepMounted
        />
      </div>
      {run.summary && <pre className="log">{run.summary}</pre>}
      <p className="note">
        {t(
          "Every seventh tab has nested panels. Check the draft after two rounds of switching.",
        )}
      </p>
    </div>
  );
}
