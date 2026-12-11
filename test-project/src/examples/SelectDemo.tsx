import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AutoForm,
  AutoSelect,
  AutoSwitch,
  type AutoSelectLoadParams,
  type AutoSelectOption,
  type AutoSelectValue,
} from "@zeroman.yang/react-auto-components";
import { useDemoLanguage, useDemoText } from "../i18n";
import "./mock/mock.css";

const MASSIVE_TOTAL = 50_000;
const MASSIVE_CHUNK = 2_500;

const GROUPED_OPTIONS: AutoSelectOption[] = [
  { label: "Apple", value: "apple", group: "Fruits" },
  { label: "Banana", value: "banana", group: "Fruits" },
  { label: "Mango", value: "mango", group: "Fruits" },
  { label: "Carrot", value: "carrot", group: "Vegetables" },
  { label: "Spinach", value: "spinach", group: "Vegetables" },
  {
    label: "Broccoli (out of stock)",
    value: "broccoli",
    group: "Vegetables",
    disabled: true,
  },
  { label: "Sparkling Water", value: "water", group: "Drinks" },
];

const REMOTE_TOTAL = 10000;
const REMOTE_GROUPS = [
  "Engineering",
  "Design",
  "Product",
  "Operations",
  "Support",
];

async function mockLoadUsers(
  params: AutoSelectLoadParams,
  tr: ReturnType<typeof useDemoText>,
) {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, 180);
    params.signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });

  const q = params.search.trim().toLowerCase();
  const matched: AutoSelectOption<string>[] = [];
  const groups = REMOTE_GROUPS.map((group) => tr(group));
  const userLabel = tr("User #{0} ({1})");

  for (let i = 0; i < REMOTE_TOTAL; i++) {
    const group = groups[i % groups.length];
    const label = userLabel.replace("{0}", String(i + 1)).replace("{1}", group);
    if (q && !label.toLowerCase().includes(q)) continue;
    matched.push({
      label,
      value: `user-${i + 1}`,
      group,
    });
  }

  const slice = matched.slice(params.offset, params.offset + params.pageSize);
  return {
    options: slice,
    total: matched.length,
    hasMore: params.offset + slice.length < matched.length,
  };
}

export function SelectDemo({ example }: { example?: string }) {
  const tr = useDemoText();
  const { locale } = useDemoLanguage();
  const [singleValue, setSingleValue] = useState<AutoSelectValue | undefined>(
    "apple",
  );
  const [multiValues, setMultiValues] = useState<AutoSelectValue[]>([
    "apple",
    "carrot",
  ]);
  const [massiveValue, setMassiveValue] = useState<AutoSelectValue | undefined>(
    undefined,
  );
  const [remoteValues, setRemoteValues] = useState<AutoSelectValue[]>([
    "user-1",
  ]);
  const [radioValue, setRadioValue] = useState<AutoSelectValue | undefined>(
    "apple",
  );
  const [segmentValue, setSegmentValue] = useState<AutoSelectValue | undefined>(
    "apple",
  );
  const [segmentMultiValues, setSegmentMultiValues] = useState<
    AutoSelectValue[]
  >(["apple", "mango"]);
  const [checkboxValues, setCheckboxValues] = useState<AutoSelectValue[]>([
    "apple",
    "carrot",
  ]);
  const [switchValue, setSwitchValue] = useState(true);
  const [formResult, setFormResult] = useState<string>("");
  const [massiveOptions, setMassiveOptions] = useState<
    AutoSelectOption<number>[]
  >([]);
  const [massiveReady, setMassiveReady] = useState(false);
  const [massiveProgress, setMassiveProgress] = useState(0);

  const groupedOptions = useMemo(
    () =>
      GROUPED_OPTIONS.map((option) => ({
        ...option,
        label: tr(option.label),
        group: option.group ? tr(option.group) : undefined,
      })),
    [tr],
  );

  useEffect(() => {
    if (example !== "massive") {
      setMassiveOptions([]);
      setMassiveReady(false);
      setMassiveProgress(0);
      return;
    }

    let cancelled = false;
    let idleId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const itemLabel = tr("SKU-{0} · Item {1}");
    const warehouseLabel = tr("Warehouse {0}");
    const warehouses = Array.from({ length: 100 }, (_, i) =>
      warehouseLabel.replace("{0}", String(i + 1)),
    );
    const built: AutoSelectOption<number>[] = [];
    setMassiveOptions([]);
    setMassiveReady(false);
    setMassiveProgress(0);

    const schedule = (fn: () => void) => {
      if (typeof requestIdleCallback === "function") {
        idleId = requestIdleCallback(fn, { timeout: 80 });
      } else {
        timeoutId = setTimeout(fn, 0);
      }
    };

    const pump = () => {
      if (cancelled) return;
      const start = built.length;
      const end = Math.min(start + MASSIVE_CHUNK, MASSIVE_TOTAL);
      for (let i = start; i < end; i++) {
        built.push({
          label: itemLabel
            .replace("{0}", String(i + 1).padStart(5, "0"))
            .replace("{1}", String(i + 1)),
          value: i + 1,
          group: warehouses[Math.floor(i / 500)],
        });
      }
      setMassiveProgress(end);
      if (end >= MASSIVE_TOTAL) {
        setMassiveOptions(built);
        setMassiveReady(true);
        return;
      }
      schedule(pump);
    };

    schedule(pump);

    return () => {
      cancelled = true;
      if (idleId !== undefined && typeof cancelIdleCallback === "function") {
        cancelIdleCallback(idleId);
      }
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, [example, tr]);

  const loadUsers = useCallback(
    (params: AutoSelectLoadParams) => mockLoadUsers(params, tr),
    [tr],
  );
  const remoteSelectedOptions = useMemo(
    () =>
      remoteValues.flatMap((value) => {
        if (typeof value !== "string") return [];
        const match = /^user-(\d+)$/.exec(value);
        const number = Number(match?.[1]);
        if (!Number.isInteger(number) || number < 1 || number > REMOTE_TOTAL)
          return [];
        const group = tr(REMOTE_GROUPS[(number - 1) % REMOTE_GROUPS.length]);
        return [
          { label: tr("User #{0} ({1})", [number, group]), value, group },
        ];
      }),
    [remoteValues, tr],
  );

  if (example === "massive") {
    return (
      <section className="card auto-root mock-demo">
        <h2>{tr("AutoSelect — 50,000 Grouped Items (Virtualized)")}</h2>
        <p className="muted">
          {tr(
            "50,000 items across 100 groups are flattened and virtualized so only visible rows mount in the DOM.",
          )}
        </p>
        <div className="mock-split">
          {massiveReady ? (
            <AutoSelect
              options={massiveOptions}
              value={massiveValue}
              onChange={(val) => setMassiveValue(val)}
              placeholder={tr("Search 50,000 SKUs...")}
            />
          ) : (
            <div className="mock-result" role="status" aria-live="polite">
              {tr("Building options… {0}/{1}", [
                String(massiveProgress),
                String(MASSIVE_TOTAL),
              ])}
            </div>
          )}
          <div className="mock-result" aria-live="polite">
            {tr("Selected: {0}", [
              massiveValue === undefined ? tr("None") : String(massiveValue),
            ])}
          </div>
        </div>
      </section>
    );
  }

  if (example === "remote") {
    return (
      <section className="card auto-root mock-demo">
        <h2>{tr("AutoSelect — Massive Paginated Remote Loading")}</h2>
        <p className="muted">
          {tr(
            "Simulates 10,000 server-side grouped records loaded 50 per page on open, debounced search, and infinite scroll.",
          )}
        </p>
        <div className="mock-split">
          <AutoSelect
            key={locale}
            multiple
            loadOptions={loadUsers}
            pageSize={50}
            maxTagCount={3}
            selectedOptions={remoteSelectedOptions}
            value={remoteValues}
            onChange={(vals) => setRemoteValues(vals)}
            placeholder={tr("Search 10,000 remote users...")}
          />
          <div className="mock-result" aria-live="polite">
            {tr("Selected ({0}): {1}", [
              remoteValues.length,
              remoteValues.join(", ") || tr("None"),
            ])}
          </div>
        </div>
      </section>
    );
  }

  if (example === "inline") {
    return (
      <section className="card auto-root mock-demo">
        <h2>{tr("AutoSelect — Checkbox, Radio & AutoForm")}</h2>
        <p className="muted">
          {tr(
            "Same options, grouping, and search logic rendered as inline checkbox/radio controls or inside AutoForm.",
          )}
        </p>
        <div style={{ display: "grid", gap: 20, maxWidth: 520 }}>
          <div>
            <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
              {tr('Segmented (type="segment")')}
            </label>
            <AutoSelect
              type="segment"
              options={groupedOptions.slice(0, 3)}
              value={segmentValue}
              onChange={(val) => setSegmentValue(val)}
            />
          </div>
          <div>
            <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
              {tr('Segmented Multiple (type="segment", multiple)')}
            </label>
            <AutoSelect
              type="segment"
              multiple
              options={groupedOptions.slice(0, 3)}
              value={segmentMultiValues}
              onChange={(vals) => setSegmentMultiValues(vals)}
            />
          </div>
          <div>
            <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
              {tr("Inline Radio (type=\"radio\")")}
            </label>
            <AutoSelect
              type="radio"
              options={groupedOptions}
              value={radioValue}
              onChange={(val) => setRadioValue(val)}
            />
          </div>
          <div>
            <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
              {tr("Inline Checkbox (type=\"checkbox\", searchable)")}
            </label>
            <AutoSelect
              type="checkbox"
              searchable
              options={groupedOptions}
              value={checkboxValues}
              onChange={(vals) => setCheckboxValues(vals)}
            />
          </div>
          <div>
            <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
              {tr("AutoSwitch (Binary Toggle)")}
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
              <AutoSwitch
                checked={switchValue}
                onChange={setSwitchValue}
                checkedLabel={tr("On")}
                uncheckedLabel={tr("Off")}
              >
                {tr("Realtime sync")}
              </AutoSwitch>
              <AutoSwitch defaultChecked size="small">
                {tr("Small")}
              </AutoSwitch>
              <AutoSwitch defaultChecked size="large">
                {tr("Large")}
              </AutoSwitch>
              <AutoSwitch checked loading aria-label={tr("Loading switch")} />
            </div>
          </div>
          <div>
            <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
              {tr("Inside AutoForm (type=\"auto-select\")")}
            </label>
            <AutoForm<{
              food: AutoSelectValue;
              multiFood: AutoSelectValue[];
              tags: AutoSelectValue[];
              mode: AutoSelectValue;
              view: AutoSelectValue;
              segmentTags: AutoSelectValue[];
              notify: boolean;
            }>
              defaultValue={{
                food: "apple",
                multiFood: ["apple", "banana"],
                tags: ["apple", "carrot"],
                mode: "banana",
                view: "apple",
                segmentTags: ["apple", "banana"],
                notify: true,
              }}
              columns={1}
              fields={[
                {
                  name: "food",
                  type: "auto-select",
                  label: tr("Dropdown Select"),
                  options: groupedOptions,
                },
                {
                  name: "multiFood",
                  type: "select",
                  multiple: true,
                  label: tr("Dropdown Multiple"),
                  options: groupedOptions,
                },
                {
                  name: "view",
                  type: "auto-select",
                  selectType: "segment",
                  label: tr("Segmented Control"),
                  options: groupedOptions.slice(0, 3),
                },
                {
                  name: "segmentTags",
                  type: "auto-select",
                  selectType: "segment",
                  multiple: true,
                  label: tr("Segmented Multiple"),
                  options: groupedOptions.slice(0, 3),
                },
                {
                  name: "tags",
                  type: "auto-select",
                  selectType: "checkbox",
                  label: tr("Checkbox Group"),
                  options: groupedOptions,
                },
                {
                  name: "mode",
                  type: "auto-select",
                  selectType: "radio",
                  label: tr("Radio Group"),
                  options: groupedOptions,
                },
                {
                  name: "notify",
                  type: "switch",
                  label: tr("Notifications"),
                  checkedLabel: tr("On"),
                  uncheckedLabel: tr("Off"),
                },
              ]}
              onSubmit={(vals) => setFormResult(JSON.stringify(vals))}
            />
            {formResult && (
              <div className="mock-result" aria-live="polite" style={{ marginTop: 8 }}>
                {formResult}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="card auto-root mock-demo">
      <h2>{tr("AutoSelect — Grouped Single & Multiple")}</h2>
      <p className="muted">
        {tr(
          "Supports grouped option data with automatic group headers, search, and tag collapsing.",
        )}{" "}
        (<code>{"[{ label, value, group }]"}</code>)
      </p>
      <div style={{ display: "grid", gap: 16, maxWidth: 420 }}>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            {tr("Single Select (Grouped)")}
          </label>
          <AutoSelect
            options={groupedOptions}
            value={singleValue}
            onChange={(val) => setSingleValue(val)}
            placeholder={tr("Choose food...")}
          />
        </div>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            {tr("Multiple Select (maxTagCount=2)")}
          </label>
          <AutoSelect
            multiple
            options={groupedOptions}
            value={multiValues}
            maxTagCount={2}
            onChange={(vals) => setMultiValues(vals)}
            placeholder={tr("Choose multiple...")}
          />
        </div>
      </div>
    </section>
  );
}
