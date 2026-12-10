import { useText, useDemoLog, type Text } from "../i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AutoMenu,
  type AutoMenuItem,
} from "@zeroman.yang/react-auto-components";

function deepItems(
  t: Text,
  depth: number,
  breadth: number,
  prefix = "n",
): AutoMenuItem[] {
  if (depth <= 0) {
    return Array.from({ length: breadth }, (_, i) => ({
      id: `${prefix}-${i}`,
      label: t("Leaf {0}", `${prefix}-${i}`),
      badge: i % 4 === 0 ? i + 1 : undefined,
    }));
  }
  return Array.from({ length: breadth }, (_, i) => ({
    id: `${prefix}-${i}`,
    label: t("Node {0}", `${prefix}-${i}`),
    children: deepItems(
      t,
      depth - 1,
      Math.max(2, breadth - 1),
      `${prefix}-${i}`,
    ),
  }));
}

export function MenuStress() {
  const t = useText();
  const [mode, setMode] = useState<"deep" | "tiny" | "toggle">("deep");
  const [value, setValue] = useState<string>("n-0-0-0-0");
  const [collapsed, setCollapsed] = useState(false);
  const [log, setLog] = useDemoLog();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const items = useMemo(() => deepItems(t, 4, 4), [t]);
  // Navigating away mid-toggle must not keep collapsing an unmounted menu.
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  return (
    <div>
      <header className="page-head">
        <h1>AutoMenu</h1>
        <p>
          {t(
            "Explore a nested menu at full width, collapsed and in a resizable container.",
          )}
        </p>
      </header>
      <div className="toolbar">
        {(
          [
            ["deep", t("Deep tree")],
            ["tiny", t("Narrow container")],
            ["toggle", t("Rapid collapse")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={mode === id ? "primary" : undefined}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
        {mode === "toggle" && (
          <button
            type="button"
            onClick={() => {
              if (timer.current) clearInterval(timer.current);
              let n = 0;
              const id = setInterval(() => {
                n += 1;
                setCollapsed((c) => !c);
                if (n >= 30) {
                  clearInterval(id);
                  timer.current = null;
                  setLog("Completed 30 toggles");
                }
              }, 40);
              timer.current = id;
            }}
          >
            {t("Toggle 30 times")}
          </button>
        )}
        <span className="metric">{t("Selected · {0}", value)}</span>
      </div>
      <div
        className={mode === "tiny" ? "tiny-box" : "panel"}
        style={
          mode === "tiny"
            ? { width: 120, height: 160, resize: "both" }
            : undefined
        }
      >
        <div
          className="split"
          style={
            mode === "tiny"
              ? { gridTemplateColumns: "1fr", minHeight: 0 }
              : undefined
          }
        >
          <AutoMenu
            label={t("Stress menu")}
            items={items}
            value={value}
            onChange={(id, _item, path) => {
              setValue(id);
              setLog("Selected {0} · path {1}", id, path.join("/"));
            }}
            collapsible
            collapsed={collapsed}
            onCollapsedChange={setCollapsed}
          />
          {mode !== "tiny" && (
            <div className="panel">
              <p>{t("Selected item · {0}", value)}</p>
              <p className="note" style={{ marginTop: 0 }}>
                {t(
                  "Resize the narrow container from its lower right corner to check scrolling and clipping.",
                )}
              </p>
            </div>
          )}
        </div>
      </div>
      {log && <pre className="log">{log}</pre>}
    </div>
  );
}
