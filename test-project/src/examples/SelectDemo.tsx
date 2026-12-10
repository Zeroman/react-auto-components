import { useMemo, useState } from "react";
import {
  AutoSelect,
  type AutoSelectLoadParams,
  type AutoSelectOption,
  type AutoSelectValue,
} from "@zeroman.yang/react-auto-components";
import "./mock/mock.css";

const GROUPED_OPTIONS: AutoSelectOption[] = [
  { label: "Apple", value: "apple", group: "Fruits" },
  { label: "Banana", value: "banana", group: "Fruits" },
  { label: "Mango", value: "mango", group: "Fruits" },
  { label: "Carrot", value: "carrot", group: "Vegetables" },
  { label: "Spinach", value: "spinach", group: "Vegetables" },
  { label: "Broccoli (out of stock)", value: "broccoli", group: "Vegetables", disabled: true },
  { label: "Sparkling Water", value: "water" },
];

const REMOTE_TOTAL = 10000;
const REMOTE_GROUPS = ["Engineering", "Design", "Product", "Operations", "Support"];

async function mockLoadUsers(params: AutoSelectLoadParams) {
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

  for (let i = 0; i < REMOTE_TOTAL; i++) {
    const group = REMOTE_GROUPS[i % REMOTE_GROUPS.length];
    const label = `User #${i + 1} (${group})`;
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
  const [singleValue, setSingleValue] = useState<AutoSelectValue | undefined>("apple");
  const [multiValues, setMultiValues] = useState<AutoSelectValue[]>(["apple", "carrot"]);
  const [massiveValue, setMassiveValue] = useState<AutoSelectValue | undefined>(undefined);
  const [remoteValues, setRemoteValues] = useState<AutoSelectValue[]>(["user-1"]);

  const massiveOptions = useMemo<AutoSelectOption<number>[]>(
    () =>
      Array.from({ length: 50000 }, (_, i) => ({
        label: `SKU-${String(i + 1).padStart(5, "0")} · Item ${i + 1}`,
        value: i + 1,
        group: `Warehouse ${Math.floor(i / 500) + 1}`,
      })),
    [],
  );

  if (example === "massive") {
    return (
      <section className="card auto-root mock-demo">
        <h2>AutoSelect — 50,000 Grouped Items (Virtualized)</h2>
        <p className="muted">
          50,000 items across 100 groups are flattened and virtualized so only visible rows mount in the DOM.
        </p>
        <div className="mock-split">
          <AutoSelect
            options={massiveOptions}
            value={massiveValue}
            onChange={(val) => setMassiveValue(val)}
            placeholder="Search 50,000 SKUs..."
          />
          <div className="mock-result" aria-live="polite">
            Selected: {massiveValue === undefined ? "None" : String(massiveValue)}
          </div>
        </div>
      </section>
    );
  }

  if (example === "remote") {
    return (
      <section className="card auto-root mock-demo">
        <h2>AutoSelect — Massive Paginated Remote Loading</h2>
        <p className="muted">
          Simulates 10,000 server-side grouped records loaded 50 per page on open, debounced search, and infinite scroll.
        </p>
        <div className="mock-split">
          <AutoSelect
            multiple
            loadOptions={mockLoadUsers}
            pageSize={50}
            maxTagCount={3}
            selectedOptions={[{ label: "User #1 (Engineering)", value: "user-1", group: "Engineering" }]}
            value={remoteValues}
            onChange={(vals) => setRemoteValues(vals)}
            placeholder="Search 10,000 remote users..."
          />
          <div className="mock-result" aria-live="polite">
            Selected ({remoteValues.length}): {remoteValues.join(", ") || "None"}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="card auto-root mock-demo">
      <h2>AutoSelect — Grouped Single &amp; Multiple</h2>
      <p className="muted">
        Supports <code>{"[{ label, value, group }]"}</code> data with automatic group headers, search, and tag collapsing.
      </p>
      <div style={{ display: "grid", gap: 16, maxWidth: 420 }}>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            Single Select (Grouped)
          </label>
          <AutoSelect
            options={GROUPED_OPTIONS}
            value={singleValue}
            onChange={(val) => setSingleValue(val)}
            placeholder="Choose food..."
          />
        </div>
        <div>
          <label style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
            Multiple Select (maxTagCount=2)
          </label>
          <AutoSelect
            multiple
            options={GROUPED_OPTIONS}
            value={multiValues}
            maxTagCount={2}
            onChange={(vals) => setMultiValues(vals)}
            placeholder="Choose multiple..."
          />
        </div>
      </div>
    </section>
  );
}
