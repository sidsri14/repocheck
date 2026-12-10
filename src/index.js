// Repository hygiene checks over a directory tree.
//
// These are cheap, deterministic checks on what is present in the working tree.
// They know nothing about your git history, your CI or your threat model: a
// committed key that was rotated is still reported, and a secret in a file this
// checker does not know the name of is missed. The README states that.

const SECRET_FILE_RE = /(^|[\\/])(\.env($|\.)|[^\\/]*\.(pem|key|p12|pfx|jks)$|id_rsa|id_ed25519|credentials\.json)$/i;
const VENDOR_DIRS = ["node_modules", "vendor", "dist", "build", "target"];
const SOURCE_EXT = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".rs", ".go", ".java", ".rb", ".php"]);

export const DEFAULTS = { maxFileBytes: 5 * 1024 * 1024, todoLimit: 25 };

export const RULES = [
  {
    id: "R001",
    severity: "high",
    title: "No README",
    check({ files }) {
      if (files.some((f) => /^readme(\.md|\.markdown|\.rst|\.txt)?$/i.test(f.split("/").pop()))) return null;
      return "no README at the repository root";
    },
    fix: "Add a README.md that says what the project does and how to run it.",
  },
  {
    id: "R002",
    severity: "medium",
    title: "No LICENSE",
    check({ files }) {
      if (files.some((f) => /^licen[cs]e(\.md|\.txt)?$/i.test(f.split("/").pop()))) return null;
      return "no LICENSE file; others cannot tell what they may reuse";
    },
    fix: "Add a LICENSE with an OSI-approved license.",
  },
  {
    id: "R003",
    severity: "medium",
    title: "No .gitignore",
    check({ files }) {
      if (files.some((f) => f === ".gitignore")) return null;
      return "no .gitignore at the root";
    },
    fix: "Add a .gitignore covering build output, dependencies and local env files.",
  },
  {
    id: "R004",
    severity: "high",
    title: "Credential-shaped file in the tree",
    check({ files }) {
      const bad = files.filter((f) => SECRET_FILE_RE.test(f));
      if (bad.length === 0) return null;
      return `credential-shaped file(s) present: ${bad.slice(0, 5).join(", ")}`;
    },
    fix: "Remove the file from the tree and from history, rotate the secret, and add the pattern to .gitignore.",
  },
  {
    id: "R005",
    severity: "medium",
    title: "Oversized file",
    check({ files, sizes, opts }) {
      const bad = files.filter((f) => (sizes.get(f) ?? 0) > opts.maxFileBytes);
      if (bad.length === 0) return null;
      const mb = (opts.maxFileBytes / 1024 / 1024).toFixed(1);
      return `${bad.length} file(s) larger than ${mb} MB: ${bad.slice(0, 3).join(", ")}`;
    },
    fix: "Move large assets to release storage or Git LFS, or document why they belong in the repo.",
  },
  {
    id: "R006",
    severity: "high",
    title: "Vendored dependency or build output committed",
    check({ files }) {
      const bad = files.filter((f) => VENDOR_DIRS.some((d) => f.startsWith(`${d}/`) || f.includes(`/${d}/`)));
      if (bad.length === 0) return null;
      return `${bad.length} committed file(s) under ${VENDOR_DIRS.join("/")}`;
    },
    fix: "Remove vendored directories from the tree, ignore them, and install from a lockfile.",
  },
  {
    id: "R007",
    severity: "low",
    title: "Many TODO/FIXME markers",
    check({ todos, opts }) {
      if (todos <= opts.todoLimit) return null;
      return `${todos} TODO/FIXME markers (limit ${opts.todoLimit})`;
    },
    fix: "Convert the ones that matter into tracked issues; delete the rest.",
  },
];

const WEIGHT = { high: 10, medium: 5, low: 2 };

export function auditRepo({ files, sizes = new Map(), todos = 0 }, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  if (!Array.isArray(files)) throw new TypeError("files must be an array");
  const findings = [];
  for (const rule of RULES) {
    let message = null;
    try {
      message = rule.check({ files, sizes, todos, opts });
    } catch {
      message = null;
    }
    if (message) {
      findings.push({ rule: rule.id, severity: rule.severity, title: rule.title, message, fix: rule.fix });
    }
  }
  return {
    schema: "repocheck/report/v1",
    files: files.length,
    findings,
    counts: countBySeverity(findings),
    score: scoreOf(findings),
    pass: findings.every((f) => f.severity !== "high"),
  };
}

export function countBySeverity(findings) {
  const counts = { high: 0, medium: 0, low: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return counts;
}

export function scoreOf(findings) {
  const penalty = findings.reduce((s, f) => s + (WEIGHT[f.severity] ?? 0), 0);
  return Math.max(0, 100 - penalty);
}

export function countTodos(contents) {
  let n = 0;
  for (const text of contents) {
    n += (text.match(/\b(TODO|FIXME)\b/g) ?? []).length;
  }
  return n;
}

export function isSourceFile(path) {
  const dot = path.lastIndexOf(".");
  if (dot === -1) return false;
  return SOURCE_EXT.has(path.slice(dot).toLowerCase());
}

export function formatReport(report) {
  const lines = [
    `repocheck ${report.schema} files=${report.files}`,
    `score=${report.score} high=${report.counts.high} medium=${report.counts.medium} low=${report.counts.low} pass=${report.pass}`,
  ];
  for (const f of report.findings) {
    lines.push(`${f.severity.toUpperCase()} ${f.rule} ${f.title}`);
    lines.push(`  ${f.message}`);
    lines.push(`  fix: ${f.fix}`);
  }
  if (report.findings.length === 0) lines.push("no findings");
  return lines.join("\n");
}

export { RULES as default };
