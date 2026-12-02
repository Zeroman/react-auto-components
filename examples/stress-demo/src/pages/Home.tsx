import { useText } from "../i18n";
import type { HomeRoute, RouteId } from "../App";

export function Home({
  routes,
  onOpen,
}: {
  routes: HomeRoute[];
  onOpen: (id: RouteId) => void;
}) {
  const t = useText();
  return (
    <div>
      <header className="page-head">
        <h1>{t("Component scenarios")}</h1>
        <p>{t("Choose a component to test its behavior under load.")}</p>
      </header>
      <div className="scenario-grid">
        {routes.map((route) => (
          <a
            key={route.id}
            className="scenario-card"
            href={`#/${route.id}`}
            onClick={(e) => {
              e.preventDefault();
              onOpen(route.id);
            }}
          >
            <strong>{route.label}</strong>
            <span>{t(route.verify)}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
