import test from "node:test";
import assert from "node:assert/strict";
import { auditRepo, countTodos, isSourceFile, countBySeverity, scoreOf, formatReport } from "../src/index.js";

const files = (list) => list;
const sizeMap = (entries) => new Map(Object.entries(entries));

test("a healthy repository passes with score 100", () => {
  const report = auditRepo({
    files: files(["README.md", "LICENSE", ".gitignore", "src/index.js", "test/a.js"]),
    sizes: sizeMap({ "src/index.js": 1000 }),
    todos: 2,
  });
  assert.equal(report.findings.length, 0);
  assert.equal(report.score, 100);
  assert.equal(report.pass, true);
});

test("R001 flags a missing README and accepts variants", () => {
  const missing = auditRepo({ files: ["LICENSE", ".gitignore"] });
  assert.ok(missing.findings.some((f) => f.rule === "R001"));
  assert.equal(missing.pass, false);

  for (const name of ["README.md", "readme.txt", "README.rst"]) {
    const report = auditRepo({ files: [name, "LICENSE", ".gitignore"] });
    assert.equal(report.findings.filter((f) => f.rule === "R001").length, 0, name);
  }
});

test("R002 accepts LICENSE and LICENCE spellings", () => {
  assert.equal(auditRepo({ files: ["README.md", "LICENSE", ".gitignore"] }).findings.filter((f) => f.rule === "R002").length, 0);
  assert.equal(auditRepo({ files: ["README.md", "LICENCE.txt", ".gitignore"] }).findings.filter((f) => f.rule === "R002").length, 0);
  assert.equal(auditRepo({ files: ["README.md", ".gitignore"] }).findings.filter((f) => f.rule === "R002").length, 1);
});

test("R003 flags a missing .gitignore", () => {
  const report = auditRepo({ files: ["README.md", "LICENSE"] });
  assert.equal(report.findings.filter((f) => f.rule === "R003").length, 1);
});

test("R004 flags credential-shaped filenames", () => {
  const report = auditRepo({
    files: ["README.md", "LICENSE", ".gitignore", ".env", "deploy/id_rsa", "certs/server.pem"],
  });
  const hit = report.findings.find((f) => f.rule === "R004");
  assert.ok(hit);
  assert.equal(hit.severity, "high");
  assert.match(hit.message, /\.env/);
});

test("R004 allows .env.example and ordinary config", () => {
  const report = auditRepo({ files: ["README.md", "LICENSE", ".gitignore", ".env.example", "config.json"] });
  assert.equal(report.findings.filter((f) => f.rule === "R004").length, 0);
});

test("R005 flags files over the configured size", () => {
  const big = auditRepo({
    files: ["README.md", "LICENSE", ".gitignore", "video.mp4"],
    sizes: sizeMap({ "video.mp4": 10 * 1024 * 1024 }),
  });
  assert.equal(big.findings.filter((f) => f.rule === "R005").length, 1);

  const under = auditRepo({
    files: ["README.md", "LICENSE", ".gitignore", "video.mp4"],
    sizes: sizeMap({ "video.mp4": 1024 }),
  });
  assert.equal(under.findings.filter((f) => f.rule === "R005").length, 0);
});

test("R006 flags committed node_modules and dist", () => {
  const report = auditRepo({
    files: ["README.md", "LICENSE", ".gitignore", "node_modules/left-pad/index.js", "pkg/dist/bundle.js"],
  });
  const hit = report.findings.find((f) => f.rule === "R006");
  assert.ok(hit);
  assert.match(hit.message, /2 committed file/);
});

test("R007 flags TODO counts above the limit and respects a custom limit", () => {
  const base = { files: ["README.md", "LICENSE", ".gitignore"] };
  assert.equal(auditRepo({ ...base, todos: 5 }).findings.filter((f) => f.rule === "R007").length, 0);
  assert.equal(auditRepo({ ...base, todos: 30 }).findings.filter((f) => f.rule === "R007").length, 1);
  assert.equal(
    auditRepo({ ...base, todos: 3 }, { todoLimit: 2 }).findings.filter((f) => f.rule === "R007").length,
    1,
  );
});

test("countTodos counts TODO and FIXME across files", () => {
  assert.equal(countTodos(["// TODO: a\n// FIXME: b", "x TODO y", ""]), 3);
});

test("isSourceFile recognises common languages", () => {
  assert.equal(isSourceFile("src/a.ts"), true);
  assert.equal(isSourceFile("main.rs"), true);
  assert.equal(isSourceFile("README.md"), false);
  assert.equal(isSourceFile("noext"), false);
});

test("scoring, counts and formatting", () => {
  assert.equal(scoreOf([]), 100);
  assert.equal(scoreOf([{ severity: "high" }]), 90);
  assert.deepEqual(countBySeverity([{ severity: "low" }]), { high: 0, medium: 0, low: 1 });
  const text = formatReport(auditRepo({ files: ["README.md"] }));
  assert.match(text, /R00/);
  assert.match(text, /fix:/);
});

test("non-array files throw", () => {
  assert.throws(() => auditRepo({ files: null }), TypeError);
});
