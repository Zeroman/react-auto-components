import {
  tableFeatures,
  rowSortingFeature,
  constructSortFn,
  rowPaginationFeature,
  rowSelectionFeature,
  rowExpandingFeature,
  createSortedRowModel,
  createPaginatedRowModel,
  createExpandedRowModel,
} from "@tanstack/react-table";
export const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowExpandingFeature,
  sortedRowModel: createSortedRowModel(),
  expandedRowModel: createExpandedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
});

// One comparator for the whole column. Sampling the first ten rows can change
// the order of the remaining rows after an unrelated filter change.
const natural = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "accent",
});

export function sortValue(value: unknown): string | number | null {
  if (value == null) return null;
  if (value instanceof Date || typeof value === "boolean")
    value = Number(value);
  if (typeof value === "number") return Number.isNaN(value) ? null : value;
  return String(value);
}

export function compareValues(
  a: ReturnType<typeof sortValue>,
  b: ReturnType<typeof sortValue>,
) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : 1;
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return natural.compare(a, b);
}
export const defaultSort = constructSortFn({
  resolveDataValue: sortValue,
  sort: compareValues,
});
