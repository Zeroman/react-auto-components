import { useText, useDemoLog, type Text } from "../i18n";
import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AutoForm,
  type AutoFormHandle,
  type Field,
  unsafeField,
} from "@zeroman.yang/react-auto-components";

type Draft = Record<string, unknown>;

class Boundary extends Component<
  { children: ReactNode; t: Text },
  { error: string }
> {
  state = { error: "" };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="panel danger" role="alert">
          <strong>{this.props.t("AutoForm could not render")}</strong>
          <pre className="log">{this.state.error}</pre>
          <button type="button" onClick={() => this.setState({ error: "" })}>
            {this.props.t("Retry")}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function manyFields(count: number, t: Text): Field<Draft>[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `f${i}`,
    label: t("Field {0}", i),
    required: i % 37 === 0,
    span: i % 11 === 0 ? 2 : 1,
    defaultValue: i % 5 === 0 ? `seed-${i}` : "",
  }));
}

export function FormStress() {
  const t = useText();
  const [mode, setMode] = useState<"many" | "cross" | "burst" | "bad">("many");
  const [fieldCount, setFieldCount] = useState(500);
  const [log, setLog] = useDemoLog();
  const [bursting, setBursting] = useState(false);
  const formRef = useRef<AutoFormHandle<Draft>>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const fields = useMemo(() => {
    if (mode === "cross") {
      return [
        {
          name: "a",
          label: t("A (requires B)"),
          rules: [
            (_v, values) => (values.b ? undefined : t("Enter a value for B.")),
          ],
        },
        {
          name: "b",
          label: t("B (requires A)"),
          rules: [
            (_v, values) => (values.a ? undefined : t("Enter a value for A.")),
          ],
        },
        {
          name: "c",
          label: "C",
          rules: [
            (value) =>
              String(value ?? "").length > 2000
                ? t("C exceeds 2,000 characters.")
                : undefined,
          ],
        },
      ] satisfies Field<Draft>[];
    }
    if (mode === "bad") {
      // Duplicate names intentionally — should throw RAC-FIELD-DUPLICATE.
      return [
        { name: "dup", label: t("First") },
        unsafeField({ name: "dup", label: t("Duplicate field") }),
      ] as Field<Draft>[];
    }
    return manyFields(fieldCount, t);
  }, [mode, fieldCount, t]);

  const clearBurst = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  // Leaving the route mid-burst must not keep writing into an unmounted form.
  useEffect(() => clearBurst, []);

  const stopBurst = () => {
    clearBurst();
    setBursting(false);
  };

  const startBurst = () => {
    if (bursting) {
      stopBurst();
      return;
    }
    setMode("burst");
    setBursting(true);
    let n = 0;
    timer.current = setInterval(() => {
      n += 1;
      formRef.current?.setValue("f0", `burst-${n}-${Date.now()}`);
      if (n % 20 === 0) formRef.current?.setValue("f1", `tick-${n}`);
      if (n >= 200) stopBurst();
    }, 16);
  };

  return (
    <div>
      <header className="page-head">
        <h1>AutoForm</h1>
        <p>
          {t(
            "Test large forms, cross-field validation and rapid value updates.",
          )}
        </p>
      </header>
      <div className="toolbar form-toolbar">
        <div
          className="scenario-switch"
          role="group"
          aria-label={t("Form scenario")}
        >
          <button
            type="button"
            aria-pressed={mode === "many"}
            onClick={() => {
              stopBurst();
              setMode("many");
            }}
          >
            {t("Large form")}
          </button>
          <button
            type="button"
            aria-pressed={mode === "cross"}
            onClick={() => {
              stopBurst();
              setMode("cross");
            }}
          >
            {t("Cross-field rules")}
          </button>
          <button
            type="button"
            aria-pressed={mode === "burst"}
            onClick={startBurst}
          >
            {bursting ? t("Stop updates") : t("Rapid updates")}
          </button>
          <button
            type="button"
            aria-pressed={mode === "bad"}
            onClick={() => {
              stopBurst();
              setMode("bad");
            }}
          >
            {t("Duplicate names")}
          </button>
        </div>
        {mode === "many" && (
          <label>
            {t("Field count")}{" "}
            <select
              value={fieldCount}
              onChange={(e) => setFieldCount(Number(e.target.value))}
            >
              {[200, 500, 1000, 2000].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Boundary key={`${mode}-${fieldCount}`} t={t}>
        <section className="panel form-panel">
          <header className="panel-head">
            <h2>{t("Form preview")}</h2>
            <span className="metric">{t("{0} fields", fields.length)}</span>
          </header>
          <div className="form-scroll">
            <AutoForm<Draft>
              ref={formRef}
              key={`${mode}-${fieldCount}`}
              fields={fields}
              columns={mode === "many" || mode === "burst" ? 4 : 2}
              onChange={(value) => {
                if (mode === "burst") {
                  setLog(
                    "{0} keys · f0={1}",
                    Object.keys(value).length,
                    String(value.f0 ?? ""),
                  );
                }
              }}
              onSubmit={async (value) => {
                setLog("Submitted · {0} keys", Object.keys(value).length);
              }}
            />
          </div>
        </section>
      </Boundary>
      {log && <pre className="log">{log}</pre>}
      <p className="note">
        {t(
          "Cross-field validation requires both A and B. Duplicate names trigger {0}.",
          "RAC-FIELD-DUPLICATE",
        )}
      </p>
    </div>
  );
}
