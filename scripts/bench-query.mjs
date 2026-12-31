// Run after pnpm build. Include compilation in each timed filter pass.
import assert from "node:assert/strict";
import { compileQuery, matchesQuery } from "../dist/index.js";

const rows = Array.from({ length: 100_000 }, (_, i) => ({ id: i % 1024 }));
function median(run) {
  const times = Array.from({ length: 9 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  });
  return times.sort((a, b) => a - b)[4];
}

for (const count of [1, 8, 64, 512]) {
  const query = {
    kind: "condition",
    field: "id",
    operator: "in",
    value: Array.from({ length: count }, (_, i) => i),
  };
  const baseline = () => rows.filter((row) => matchesQuery(row, query));
  const compiled = () => rows.filter(compileQuery(query));
  assert.deepEqual(compiled(), baseline());
  const before = median(baseline);
  const after = median(compiled);
  console.log(
    `in(${count}): ${before.toFixed(2)} ms → ${after.toFixed(2)} ms (${(before / after).toFixed(1)}x)`,
  );
}
