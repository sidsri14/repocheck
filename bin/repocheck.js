#!/usr/bin/env node
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { auditRepo, formatReport, countTodos, isSourceFile, DEFAULTS } from "../src/index.js";

const SKIP = new Set([".git", "node_modules", "vendor", "dist", "build", "target", ".next", "coverage"]);

function walk(root, dir = root, files = [], sizes = new Map(), contents = []) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    const rel = relative(root, p).split(sep).join("/");
    if (st.isDirectory()) {
      if (entry === ".git") continue;
      if (SKIP.has(entry)) {
        // Record the directory once so R006 can report it, but never descend:
        // walking a committed node_modules is slow and tells us nothing more.
        files.push(`${rel}/`);
        continue;
      }
      walk(root, p, files, sizes, contents);
    } else {
      files.push(rel);
      sizes.set(rel, st.size);
      if (isSourceFile(rel) && st.size < 512 * 1024) {
        try {
          contents.push(readFileSync(p, "utf8"));
        } catch {
          // unreadable file: its TODO count is unknown, not zero
        }
      }
    }
  }
  return { files, sizes, contents };
}

function usage() {
  console.log(`repocheck - repository hygiene checks

usage:
  repocheck check <dir> [--json] [--fail-on-high] [--max-size <mb>] [--todo-limit <n>]
`);
}

const [, , command, ...rest] = process.argv;

if (command !== "check" || rest.length === 0) {
  usage();
  process.exit(2);
}

const flags = new Set(rest.filter((a) => a.startsWith("--")));
const args = rest.filter((a) => !a.startsWith("--"));
const target = args[0];
if (!target) {
  usage();
  process.exit(2);
}

function numFlag(flag, fallback) {
  const i = rest.indexOf(flag);
  if (i === -1) return fallback;
  const v = Number(rest[i + 1]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

let scanned;
try {
  scanned = walk(target);
} catch (err) {
  console.error(`repocheck: cannot read ${target}: ${err.message}`);
  process.exit(2);
}

const report = {
  ...auditRepo(
    { files: scanned.files, sizes: scanned.sizes, todos: countTodos(scanned.contents) },
    {
      maxFileBytes: numFlag("--max-size", DEFAULTS.maxFileBytes / 1024 / 1024) * 1024 * 1024,
      todoLimit: numFlag("--todo-limit", DEFAULTS.todoLimit),
    },
  ),
  root: target,
};

if (flags.has("--json")) console.log(JSON.stringify(report, null, 2));
else console.log(formatReport(report));

process.exit(flags.has("--fail-on-high") && !report.pass ? 1 : 0);
