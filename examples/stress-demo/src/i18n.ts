import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";
import { chinese, type MessageKey } from "./messages";

export type Locale = "en" | "zh-CN";
export type Text = (key: MessageKey, ...values: (string | number)[]) => string;
export const LocaleContext = createContext<Locale>("en");

export function detectLocale(preferences: readonly string[]): Locale {
  for (const preference of preferences) {
    const [language] = preference.toLowerCase().split(/[-_]/);
    if (language === "zh") return "zh-CN";
    if (language === "en") return "en";
  }
  return "en";
}

function browserLocale() {
  return detectLocale(
    navigator.languages?.length ? navigator.languages : [navigator.language],
  );
}

function subscribe(notify: () => void) {
  window.addEventListener("languagechange", notify);
  return () => window.removeEventListener("languagechange", notify);
}

export function useBrowserLocale() {
  return useSyncExternalStore(subscribe, browserLocale);
}

function translator(locale: Locale): Text {
  return (key, ...values) =>
    (locale === "en" ? key : chinese[key]).replace(
      /\{(\d+)\}/g,
      (token, index: string) => values[Number(index)]?.toString() ?? token,
    );
}

const translators = { en: translator("en"), "zh-CN": translator("zh-CN") };
export function useText(): Text {
  return translators[useContext(LocaleContext)];
}

// Keep diagnostic values separate from their labels so a language change
// also updates the last result without restarting the scenario.
export function useDemoLog() {
  const t = useText();
  const [entry, setEntry] = useState<Parameters<Text> | null>(null);
  return [
    entry ? t(...entry) : "",
    (...args: Parameters<Text>) => setEntry(args),
  ] as const;
}
