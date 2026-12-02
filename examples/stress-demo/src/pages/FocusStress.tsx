import { useText } from "../i18n";
import { useEffect, useState } from "react";
import { AutoFocus } from "@zeroman.yang/react-auto-components";
import { useStressRun } from "../useStressRun";

export function FocusStress() {
  const t = useText();
  const [showA, setShowA] = useState(true);
  const [showB, setShowB] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [tiny, setTiny] = useState(false);
  const run = useStressRun();
  const [focus, setFocus] = useState("");
  useEffect(() => {
    const readFocus = () => {
      const active = document.activeElement;
      setFocus(
        active?.getAttribute("aria-label") ||
          active?.tagName.toLowerCase() ||
          "—",
      );
    };
    readFocus();
    document.addEventListener("focusin", readFocus);
    document.addEventListener("focusout", readFocus);
    return () => {
      document.removeEventListener("focusin", readFocus);
      document.removeEventListener("focusout", readFocus);
    };
  }, [showA, showB]);

  return (
    <div>
      <header className="page-head">
        <h1>AutoFocus</h1>
        <p>
          {t(
            "Inspect focus as inputs appear, disappear or move into a clipped container.",
          )}
        </p>
      </header>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />{" "}
          {t("Enable AutoFocus")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={showA}
            onChange={(e) => setShowA(e.target.checked)}
          />{" "}
          {t("Show A")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={showB}
            onChange={(e) => setShowB(e.target.checked)}
          />{" "}
          {t("Show B")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={tiny}
            onChange={(e) => setTiny(e.target.checked)}
          />{" "}
          {t("Clipped containers")}
        </label>
        <button
          type="button"
          onClick={() => {
            if (run.running) run.stop();
            else
              run.start(20, 60, (step) => {
                setShowA((v) => step === 20 || !v);
                setShowB((v) => step === 20 || !v);
              });
          }}
        >
          {run.running ? t("Stop") : t("Toggle visibility")}
        </button>
      </div>
      <div className="panel" style={{ display: "grid", gap: 12 }}>
        {showA && (
          <AutoFocus disabled={!enabled}>
            <label>
              {t("Focus A")} <input aria-label="focus-a" />
            </label>
          </AutoFocus>
        )}
        {showB && (
          <AutoFocus disabled={!enabled} target='[data-focus="b"]'>
            <button type="button">{t("Skip me")}</button>
            <label>
              {t("Focus B")} <input data-focus="b" aria-label="focus-b" />
            </label>
          </AutoFocus>
        )}
        <div className={tiny ? "tiny-box" : undefined}>
          <AutoFocus disabled={!enabled || !tiny} target="textarea">
            <button type="button">{t("Toolbar")}</button>
            <textarea
              aria-label="focus-tiny"
              rows={3}
              defaultValue={t("Text inside the narrow container")}
            />
          </AutoFocus>
        </div>
        <div className="zero-box" inert={!tiny}>
          <AutoFocus disabled={!enabled || !tiny}>
            <input aria-label="focus-zero" />
          </AutoFocus>
        </div>
      </div>
      <p className="note">
        {t("Current focus")} · {focus}
      </p>
      {run.summary && <pre className="log">{run.summary}</pre>}
      <p className="note">
        {t(
          "B receives focus first. Hide B to move focus to A. Clipped inputs can still receive focus.",
        )}
      </p>
    </div>
  );
}
