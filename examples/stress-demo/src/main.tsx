import { StrictMode, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  AutoConfigProvider,
  AutoDialogProvider,
} from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";
import { App } from "./App";
import { LocaleContext, useBrowserLocale } from "./i18n";
import "./styles.css";

/** Keep settings for column reconciliation, and start fresh on page reload. */
const sessionSettings = new Map<string, unknown>();
const storage = {
  get: (key: string) => sessionSettings.get(key),
  set: (key: string, value: unknown) => sessionSettings.set(key, value),
  remove: (key: string) => sessionSettings.delete(key),
};

// Vite includes only the active Chinese catalog from the shared demo translations.
declare const __STRESS_BUILTINS_ZH_CN__: Record<string, string>;

function StressDemo() {
  const locale = useBrowserLocale();
  const config = useMemo(
    () => ({
      namespace: "stress",
      storage,
      t: (key: string, fallback = key) =>
        (locale === "zh-CN" ? __STRESS_BUILTINS_ZH_CN__[key] : undefined) ??
        fallback,
    }),
    [locale],
  );
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title =
      locale === "zh-CN" ? "RAC · 组件压力测试" : "RAC · Component stress lab";
  }, [locale]);
  return (
    <LocaleContext value={locale}>
      <AutoConfigProvider config={config}>
        <AutoDialogProvider>
          <App />
        </AutoDialogProvider>
      </AutoConfigProvider>
    </LocaleContext>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StressDemo />
  </StrictMode>,
);
