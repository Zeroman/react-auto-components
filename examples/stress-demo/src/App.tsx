import { useText } from "./i18n";
import type { MessageKey } from "./messages";
import { useEffect, useMemo, useState } from "react";
import { FormStress } from "./pages/FormStress";
import { TableStress } from "./pages/TableStress";
import { ChatStress } from "./pages/ChatStress";
import { DialogStress } from "./pages/DialogStress";
import { MenuStress } from "./pages/MenuStress";
import { TabsStress } from "./pages/TabsStress";
import { FocusStress } from "./pages/FocusStress";
import { SearchStress } from "./pages/SearchStress";
import { DateStress } from "./pages/DateStress";
import { Home } from "./pages/Home";

export type RouteId =
  | "home"
  | "form"
  | "table"
  | "chat"
  | "dialog"
  | "menu"
  | "tabs"
  | "focus"
  | "search"
  | "date";

const ROUTES: { id: RouteId; label: string; verify: MessageKey }[] = [
  {
    id: "home",
    label: "Overview",
    verify: "Component scenarios",
  },
  {
    id: "form",
    label: "AutoForm",
    verify: "Large schemas, cross-field rules and rapid updates",
  },
  {
    id: "table",
    label: "AutoTable",
    verify: "Virtual scrolling, dynamic columns and large datasets",
  },
  {
    id: "chat",
    label: "AutoChat",
    verify: "Long conversations, streaming and overlapping sends",
  },
  {
    id: "dialog",
    label: "AutoDialog",
    verify: "Nested dialogs, rapid toggles and dismissal rules",
  },
  {
    id: "menu",
    label: "AutoMenu",
    verify: "Deep trees, rapid collapse and narrow containers",
  },
  {
    id: "tabs",
    label: "AutoTabs",
    verify: "Nested panels, rapid switching and draft retention",
  },
  {
    id: "focus",
    label: "AutoFocus",
    verify: "Focus priority, visibility changes and clipped inputs",
  },
  {
    id: "search",
    label: "AutoSearch",
    verify: "Instant queries, rapid input and narrow layouts",
  },
  {
    id: "date",
    label: "AutoDatePicker",
    verify: "Hundreds of closed date pickers with zero calendar popovers",
  },
];

function parseHash(): RouteId {
  const raw = location.hash.replace(/^#\/?/, "") || "home";
  return (ROUTES.some((r) => r.id === raw) ? raw : "home") as RouteId;
}

export function App() {
  const t = useText();
  const [route, setRoute] = useState<RouteId>(parseHash);
  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const go = (id: RouteId) => {
    location.hash = id === "home" ? "" : `#/${id}`;
  };
  const page = useMemo(() => {
    switch (route) {
      case "form":
        return <FormStress />;
      case "table":
        return <TableStress />;
      case "chat":
        return <ChatStress />;
      case "dialog":
        return <DialogStress />;
      case "menu":
        return <MenuStress />;
      case "tabs":
        return <TabsStress />;
      case "focus":
        return <FocusStress />;
      case "search":
        return <SearchStress />;
      case "date":
        return <DateStress />;
      default:
        return (
          <Home routes={ROUTES.filter((r) => r.id !== "home")} onOpen={go} />
        );
    }
  }, [route]);

  return (
    <div className="app-shell">
      <nav className="app-nav" aria-label={t("Scenarios")}>
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          RAC<span className="brand-divider">/</span>
          {t("Stress lab")}
        </div>
        <ul className="nav-list">
          {ROUTES.map((item) => (
            <li key={item.id}>
              <a
                href={item.id === "home" ? "#/" : `#/${item.id}`}
                aria-current={route === item.id ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.id);
                }}
              >
                {item.id === "home" ? t("Overview") : item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="app-main">{page}</main>
    </div>
  );
}

export type HomeRoute = (typeof ROUTES)[number];
