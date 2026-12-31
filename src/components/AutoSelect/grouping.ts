import type {
  AutoSelectOption,
  AutoSelectValue,
  FlatSelectItem,
} from "./types";

function valueKey(value: AutoSelectValue): string {
  return `${typeof value}:${String(value)}`;
}

export function filterSelectOptions<V extends AutoSelectValue>(
  options: readonly AutoSelectOption<V>[],
  search: string,
  filterOption?: (option: AutoSelectOption<V>, search: string) => boolean,
): readonly AutoSelectOption<V>[] {
  const trimmed = search.trim();
  if (!trimmed) return options;
  const normalizedSearch = trimmed.toLocaleLowerCase();

  return options.filter((option) => {
    if (filterOption) return filterOption(option, search);
    if (option.label.toLocaleLowerCase().includes(normalizedSearch))
      return true;
    if (
      option.group &&
      option.group.toLocaleLowerCase().includes(normalizedSearch)
    ) {
      return true;
    }
    return false;
  });
}

/** Cache only the normalized text for a single immutable options array.
 * Empty queries and custom predicates never pay the initial indexing cost. */
export function createOptionFilter<V extends AutoSelectValue>(
  options: readonly AutoSelectOption<V>[],
) {
  let labels: string[] | undefined;
  let groups: string[] | undefined;
  return (
    search: string,
    filterOption?: (option: AutoSelectOption<V>, search: string) => boolean,
  ) => {
    if (filterOption || options.length < 1024)
      return filterSelectOptions(options, search, filterOption);
    const needle = search.trim().toLocaleLowerCase();
    if (!needle) return options;
    if (!labels) {
      const names = new Map<string, string>();
      labels = new Array(options.length);

      for (let i = 0; i < options.length; i++) {
        const { label, group } = options[i];
        labels[i] = label.toLocaleLowerCase();
        if (group) {
          let text = names.get(group);
          if (text === undefined) {
            text = group.toLocaleLowerCase();
            names.set(group, text);
          }
          groups ??= new Array(options.length);
          groups[i] = text;
        }
      }
    }
    const matches: AutoSelectOption<V>[] = [];
    for (let i = 0; i < options.length; i++) {
      if (labels[i].includes(needle) || groups?.[i]?.includes(needle))
        matches.push(options[i]);
    }
    return matches;
  };
}

/**
 * Filters and groups options by `option.group`, preserving first-seen group order.
 * Ungrouped options appear first without a group header.
 * Returns a flat array of group headers + option items suitable for virtualization.
 */
export function buildFlatSelectItems<V extends AutoSelectValue>(
  options: readonly AutoSelectOption<V>[],
  search = "",
  filterOption?: (option: AutoSelectOption<V>, search: string) => boolean,
): FlatSelectItem<V>[] {
  const filteredOptions = filterSelectOptions(options, search, filterOption);

  const ungrouped: AutoSelectOption<V>[] = [];
  const groups = new Map<string, AutoSelectOption<V>[]>();

  for (let i = 0; i < filteredOptions.length; i++) {
    const option = filteredOptions[i];
    const groupName = option.group?.trim();
    if (!groupName) {
      ungrouped.push(option);
    } else {
      let bucket = groups.get(groupName);
      if (!bucket) {
        bucket = [];
        groups.set(groupName, bucket);
      }
      bucket.push(option);
    }
  }

  const flat: FlatSelectItem<V>[] = [];
  let optionIndex = 0;

  for (let i = 0; i < ungrouped.length; i++) {
    const option = ungrouped[i];
    flat.push({
      kind: "option",
      key: `opt:${valueKey(option.value)}:${optionIndex}`,
      option,
      optionIndex: optionIndex++,
    });
  }

  for (const [group, items] of groups) {
    flat.push({
      kind: "group",
      key: `grp:${group}`,
      group,
      count: items.length,
    });
    for (let i = 0; i < items.length; i++) {
      const option = items[i];
      flat.push({
        kind: "option",
        key: `opt:${group}:${valueKey(option.value)}:${optionIndex}`,
        option,
        optionIndex: optionIndex++,
      });
    }
  }

  return flat;
}

/**
 * Merges incoming options into an existing list, deduplicating by `value`
 * while preserving order.
 */
export function mergeUniqueOptions<V extends AutoSelectValue>(
  existing: readonly AutoSelectOption<V>[],
  incoming: readonly AutoSelectOption<V>[],
): AutoSelectOption<V>[] {
  if (existing.length === 0) return [...incoming];
  const seen = new Set<AutoSelectValue>();
  const merged: AutoSelectOption<V>[] = [];
  for (let i = 0; i < existing.length; i++) {
    const item = existing[i];
    if (!seen.has(item.value)) {
      seen.add(item.value);
      merged.push(item);
    }
  }
  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i];
    if (!seen.has(item.value)) {
      seen.add(item.value);
      merged.push(item);
    }
  }
  return merged;
}
