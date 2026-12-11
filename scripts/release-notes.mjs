import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// GitHub release notes are the CHANGELOG section of the tagged version, so the
// release page and the repository changelog can never disagree.
const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(`${root}package.json`, "utf8"));
const version = process.env.GITHUB_REF_NAME?.replace(/^v/, "") ?? manifest.version;
if (version !== manifest.version)
  throw new Error(
    `Release tag v${version} must match package.json ${manifest.version}.`,
  );

const lines = readFileSync(`${root}docs/CHANGELOG.md`, "utf8").split(/\r?\n/);
const start = lines.findIndex((line) => line.startsWith(`## ${version} `));
if (start === -1)
  throw new Error(
    `docs/CHANGELOG.md has no "## ${version}" section; write the release notes before tagging.`,
  );
const next = lines.findIndex((line, index) => index > start && /^## /.test(line));
const heading = lines[start];
const body = lines.slice(start + 1, next === -1 ? undefined : next).join("\n").trim();
if (!body) throw new Error(`docs/CHANGELOG.md section "${heading}" is empty.`);

const notes = `${heading}\n\n${body}\n`;
const out = process.argv.indexOf("--out");
if (out === -1) process.stdout.write(notes);
else writeFileSync(process.argv[out + 1], notes);
