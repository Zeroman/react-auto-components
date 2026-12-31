// Compare ordering strategies independently of React and the table row model.
import { createServer } from "node:http";
import { once } from "node:events";
import { chromium } from "@playwright/test";

// Shared verbatim by Node, the page and the dedicated worker.
function fixture(n) {
  const names = Array.from({ length: n }, (_, i) => "Item " + ((i * 7919) % n));
  const compare = new Intl.Collator("en", {
    numeric: true,
    sensitivity: "accent",
  }).compare;
  function order(values, cmp) {
    return Uint32Array.from({ length: values.length }, (_, i) => i).sort(
      (a, b) => cmp(values[a], values[b]),
    );
  }
  return { names, compare, order };
}

async function run(n) {
  const { names, compare, order } = window.fixture(n);
  const results = [];
  let reference;
  async function measure(strategy, task) {
    // Sample timer delay through the last turn, including message serialization.
    const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
    let gap = 0,
      done = false;
    const start = performance.now();
    const monitor = (async () => {
      let last = start;
      do {
        await tick();
        const now = performance.now();
        gap = Math.max(gap, now - last);
        last = now;
      } while (!done);
    })();
    let ids, elapsed;
    try {
      ids = await task();
      elapsed = performance.now() - start;
    } finally {
      done = true;
      await monitor;
    }
    reference ??= ids;
    const count = strategy.startsWith("server") ? 50 : n;
    if (
      ids.length !== count ||
      ids.some((id, i) => id !== reference[i] || names[id] !== "Item " + i)
    )
      throw Error("Incorrect order: " + strategy);
    results.push({
      n,
      strategy,
      ms: Math.round(elapsed),
      maxTickGapMs: Math.round(gap),
    });
  }
  await measure("collator", () => order(names, compare));
  let keys;
  function numeric() {
    return order(keys, (a, b) => a - b);
  }
  await measure("extract + sort", () => {
    keys = Uint32Array.from(names, (name) => Number(name.slice(5)));
    return numeric();
  });
  await measure("reuse keys", numeric);
  async function offload(values, transfer = []) {
    const worker = new Worker("/worker.js");
    try {
      return await new Promise((resolve, reject) => {
        worker.onerror = (e) => reject(Error(e.message));
        worker.onmessage = (e) => resolve(e.data);
        worker.postMessage(values, transfer);
      });
    } finally {
      worker.terminate();
    }
  }
  await measure("worker", () => offload(names));
  await measure("chunked keys + worker", async () => {
    const packed = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      if (i && i % 16384 === 0) await scheduler.yield();
      packed[i] = Number(names[i].slice(5));
    }
    return offload(packed, [packed.buffer]);
  });
  const page = async () => (await fetch("/page", { cache: "no-store" })).json();
  await measure("server cold", page);
  await measure("server cached", page);
  return results;
}

const browser = await chromium.launch();
try {
  console.log("Chromium", browser.version(), "Node", process.version);
  for (const n of [10000, 100000, 1000000]) {
    const { names, compare, order } = fixture(n);
    let sorted;
    const server = createServer((req, res) => {
      if (req.url === "/page") {
        sorted ??= order(names, compare);
        res.end(JSON.stringify(Array.from(sorted.subarray(0, 50))));
      } else if (req.url === "/worker.js") {
        res.setHeader("Content-Type", "text/javascript");
        res.end(`${fixture}
          onmessage = ({data}) => {
            const {order,compare}=fixture(0);
            const ids=order(data,data instanceof Uint32Array ? (a,b)=>a-b : compare);
            postMessage(ids,[ids.buffer]);
          };`);
      } else {
        res.setHeader("Content-Type", "text/html");
        res.end(`<script>${fixture}</script>`);
      }
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const page = await browser.newPage();
      await page.goto("http://127.0.0.1:" + server.address().port);
      console.table(await page.evaluate(run, n));
      await page.close();
    } finally {
      server.close();
    }
  }
} finally {
  await browser.close();
}
