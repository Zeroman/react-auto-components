import { useText, useDemoLog } from "../i18n";
import { useState } from "react";
import {
  AutoDialog,
  useAutoDialog,
  type Field,
} from "@zeroman.yang/react-auto-components";
import { useStressRun } from "../useStressRun";

type Draft = { name: string; note: string };

export function DialogStress() {
  const t = useText();
  const fields: Field<Draft>[] = [
    { name: "name", label: t("Name"), required: true },
    { name: "note", label: t("Note"), span: 2 },
  ];
  const dialog = useAutoDialog();
  const [log, setLog] = useDemoLog();
  const [open, setOpen] = useState(false);
  const run = useStressRun();

  function stopRapid() {
    run.stop();
    setOpen(false);
  }

  const openNested = (depth: number) => {
    dialog.open({
      title: t("Layer {0}", depth),
      width: Math.max(320, 560 - depth * 24),
      content: (
        <div>
          <p>{t("Layer {0}. Open another dialog to add a layer.", depth)}</p>
          <div className="toolbar">
            <button type="button" onClick={() => openNested(depth + 1)}>
              {t("Open another layer")}
            </button>
            <button
              type="button"
              onClick={() =>
                dialog.open({
                  title: t("Nested form"),
                  fields,
                  defaultValue: { name: "", note: `d${depth}` },
                  onSubmit: async (v) => setLog("Form submitted · {0}", v.name),
                })
              }
            >
              {t("Open form dialog")}
            </button>
          </div>
        </div>
      ),
    });
  };

  return (
    <div>
      <header className="page-head">
        <h1>AutoDialog</h1>
        <p>
          {t(
            "Test stacked dialogs, rapid toggles, dismissal rules and failed submissions.",
          )}
        </p>
      </header>
      <div className="toolbar">
        <button type="button" className="primary" onClick={() => openNested(1)}>
          {t("Stack dialogs")}
        </button>
        <button
          type="button"
          onClick={() => {
            if (run.running) stopRapid();
            else run.start(40, 50, (step) => setOpen(step % 2 === 1));
          }}
        >
          {run.running ? t("Stop toggling") : t("Run 40 toggles")}
        </button>
        <button
          type="button"
          onClick={() =>
            dialog.open({
              title: t("Guard dismissal"),
              content: (
                <p>
                  {t(
                    "Choose OK to close. The dismissal guard blocks Cancel and Close.",
                  )}
                </p>
              ),
              beforeClose: (reason) => reason === "submit",
              onClose: (reason) => setLog("Closed · {0}", reason),
            })
          }
        >
          {t("Guard dismissal")}
        </button>
        <button
          type="button"
          onClick={() =>
            dialog.open({
              title: t("Failed submission"),
              fields,
              defaultValue: { name: "keep-me", note: "" },
              onSubmit: async () => {
                throw new Error(
                  t("Simulated save failure. The dialog stays open."),
                );
              },
            })
          }
        >
          {t("Fail submission")}
        </button>
      </div>
      <div className="panel">
        <p className="note" style={{ marginTop: 0 }}>
          {open ? t("Dialog open") : t("Dialog closed")}
          {run.summary && ` · ${run.summary}`}
        </p>
        <AutoDialog
          open={open}
          onOpenChange={(next) => {
            if (!next) stopRapid();
          }}
          title={t("Controlled dialog")}
          content={
            <div>
              <p>
                {t(
                  "After toggling, focus should return and the overlay should close.",
                )}
              </p>
              {run.running && (
                <>
                  <p>{run.summary}</p>
                  <button type="button" onClick={stopRapid}>
                    {t("Stop toggling")}
                  </button>
                </>
              )}
            </div>
          }
        />
      </div>
      {log && <pre className="log">{log}</pre>}
    </div>
  );
}
