import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export interface Discovery {
  protocolVersion: number;
  serverId: string;
  url: string;
  token: string;
  pid: number;
  root: string;
}
export interface PageRecord {
  pageId: string;
  connectionId: string;
  title: string;
  url: string;
  status: "ready" | "offline";
}
export type Json = Record<string, unknown>;

let cached: Discovery | undefined;

/**
 * Picks the live 4174 server. Killed dev servers leave their discovery file
 * behind (no close hook runs on SIGKILL), so candidates are health-checked
 * exactly like the CLI does. Tokens are never logged.
 */
export async function discovery(): Promise<Discovery> {
  if (cached) return cached;
  const dir = join(
    fileURLToPath(import.meta.url),
    "..",
    "..",
    "..",
    ".rac",
    "servers",
  );
  const candidates = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map(
      (name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as Discovery,
    )
    .filter((entry) => entry.url.includes(":4174"));
  expect(
    candidates.length,
    "at least one discovery file for the 4174 dev server",
  ).toBeGreaterThan(0);
  for (const entry of candidates) {
    try {
      const response = await fetch(`${entry.url}/__rac/health`, {
        headers: { Authorization: `Bearer ${entry.token}` },
        signal: AbortSignal.timeout(2000),
      });
      const health = (await response.json()) as {
        serverId?: string;
        protocolVersion?: number;
      };
      if (
        response.ok &&
        health.serverId === entry.serverId &&
        health.protocolVersion === 1
      ) {
        cached = entry;
        return entry;
      }
    } catch {
      /* stale file from a dead server */
    }
  }
  throw new Error("No live dev server behind the 4174 discovery files.");
}

export const auth = async () => ({
  Authorization: `Bearer ${(await discovery()).token}`,
});

export async function call(
  request: APIRequestContext,
  method: "GET" | "POST",
  path: string,
  body?: Json,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: Json }> {
  const response = await request.fetch(path, {
    method,
    headers: { ...(await auth()), ...headers },
    ...(body === undefined
      ? {}
      : { data: JSON.stringify(body), "content-type": "application/json" }),
  });
  let json: Json = {};
  try {
    json = (await response.json()) as Json;
  } catch {
    /* binary or empty body */
  }
  return { status: response.status(), json };
}

export async function command(
  request: APIRequestContext,
  pageId: string,
  cmd: string,
  payload: Json = {},
): Promise<{ status: number; json: Json }> {
  return call(request, "POST", "/__rac/command", { pageId, cmd, payload });
}

/** Waits for the page client to register this tab with the bridge. */
export async function bridgePageId(page: Page): Promise<string> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (globalThis as { __racPageId?: string }).__racPageId ?? "",
        ),
      { timeout: 20000 },
    )
    .toBeTruthy();
  return page.evaluate(
    () => (globalThis as { __racPageId?: string }).__racPageId as string,
  );
}

export async function newConnectedPage(contextPage: Page): Promise<Page> {
  const extra = await contextPage.context().newPage();
  await extra.goto("/");
  await bridgePageId(extra);
  return extra;
}

export async function pages(request: APIRequestContext): Promise<PageRecord[]> {
  const { json } = await call(request, "GET", "/__rac/pages");
  return json.pages as PageRecord[];
}

export async function disconnect(
  request: APIRequestContext,
  record: PageRecord,
): Promise<void> {
  await call(request, "POST", "/__rac/disconnect", {
    pageId: record.pageId,
    connectionId: record.connectionId,
  });
}

/**
 * RAC live demo (form:rac / search:rac). These tests drive the demo pages
 * through the real bridge commands (goto/inspect/fill/click) rather than
 * Playwright.fill, so they regress exactly what an agent user experiences.
 * Downstream assertions target the demo's exact testids — the visual preview
 * card AND the controlled JSON panel, the result count AND list — so a change
 * that only updates the DOM input without re-rendering React state fails.
 */
