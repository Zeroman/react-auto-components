import { useAutoText } from "../../core/i18n";
import { useEffect, useRef, useState, type AriaAttributes } from "react";
import type { Option } from "../../core/types";
export function Cascader({
  id,
  value,
  options,
  onChange,
  disabled,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  id: string;
  value: unknown;
  options: readonly Option[];
  onChange: (value: unknown) => void;
  disabled: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
}) {
  const tr = useAutoText();
  const path = Array.isArray(value) ? value : [];
  const levels: (readonly Option[])[] = [];
  const visited = new Set<readonly Option[]>();
  let current = options;
  for (let i = 0; current.length && i < 32; i++) {
    if (visited.has(current)) break;
    visited.add(current);
    levels.push(current);
    const next = current.find((o) => Object.is(o.value, path[i]));
    if (!next?.children) break;
    current = next.children;
  }
  return (
    <div className="auto-actions">
      {levels.map((level, i) => (
        <select
          key={i}
          id={i === 0 ? id : undefined}
          aria-label={tr("Cascader level {0}", [i + 1])}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          disabled={disabled}
          value={level.findIndex((o) => Object.is(o.value, path[i]))}
          onChange={(e) =>
            onChange([...path.slice(0, i), level[Number(e.target.value)].value])
          }
        >
          <option value={-1} disabled>
            {tr("Select")}
          </option>
          {level.map((o, j) => (
            <option key={j} value={j} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}
