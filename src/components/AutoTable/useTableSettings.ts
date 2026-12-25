import { useEffect, useRef, useState } from "react";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { errorMessage } from "../../core/config";
import { reconcileSettings, type Layout, type TableSettings } from "./settings";
export function useTableSettings(
  id: string,
  keys: string[],
  versions: Partial<Record<keyof TableSettings, string | number>> = {},
  base: Partial<Layout> = {},
  persistence = true,
  filterKeys: readonly string[] = keys,
) {
  const services = useAutoConfig();
  const key = `${services.namespace}:table:${id}`;
  const filterKeyList = Array.from(filterKeys);
  const signature = JSON.stringify([
    key,
    keys,
    versions,
    persistence,
    filterKeyList,
  ]);
  const [settings, set] = useState(() =>
    reconcileSettings(
      persistence ? services.storage.get(key) : null,
      keys,
      versions,
      base,
      filterKeyList,
    ),
  );
  const [error, setError] = useState("");
  const revision = useRef(0);
  const queue = useRef(Promise.resolve());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const rev = ++revision.current;
    set(
      reconcileSettings(
        persistence ? services.storage.get(key) : null,
        keys,
        versions,
        base,
        filterKeyList,
      ),
    );
    let alive = true;
    if (persistence && services.settings)
      services.settings
        .load(key)
        .then((saved) => {
          if (alive && revision.current === rev && saved) {
            set(reconcileSettings(saved, keys, versions, base, filterKeyList));
          }
        })
        .catch((e) => {
          if (alive) setError(errorMessage(e));
        });
    return () => {
      alive = false;
    };
  }, [signature, services.storage, services.settings]);
  function update(next: TableSettings) {
    revision.current++;
    set(next);
    setError("");
    if (!persistence) return;
    services.storage.set(key, next);
    if (services.settings) {
      const adapter = services.settings;
      queue.current = queue.current
        .catch(() => {})
        .then(() => adapter.save(key, next))
        .catch((e) => {
          if (mounted.current) setError(errorMessage(e));
        });
    }
  }
  return { settings, update, error, retry: () => update(settings) };
}
