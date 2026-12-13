import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(import.meta.dir, "..", "scripts", "sync-common.ts");
const vendored = "harness/claude/skills/common";
let root: string;

function put(path: string, text: string) {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
}

function run(...args: string[]) {
  const done = Bun.spawnSync(["bun", script, "--root", root, ...args]);
  return { code: done.exitCode, out: done.stdout.toString() + done.stderr.toString() };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "sync-"));
  put("common/src/a.ts", "export const a = 1;\n");
  put("common/src/nested/b.ts", "export const b = 2;\n");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("sync-common", () => {
  test("copies common/src, nested files included, and then checks clean", () => {
    expect(run().code).toBe(0);
    expect(readFileSync(join(root, vendored, "nested/b.ts"), "utf8")).toBe("export const b = 2;\n");
    expect(run("--check").code).toBe(0);
  });

  test("--check reports a missing copy and writes nothing", () => {
    const result = run("--check");
    expect(result.code).toBe(1);
    expect(result.out).toContain("missing: a.ts");
    expect(existsSync(join(root, vendored))).toBe(false);
  });

  test("--check fails on a changed file", () => {
    run();
    put(`${vendored}/a.ts`, "export const a = 99;\n");
    const result = run("--check");
    expect(result.code).toBe(1);
    expect(result.out).toContain("changed: a.ts");
  });

  test("--check fails on an extra file, and sync removes it", () => {
    run();
    put(`${vendored}/stale.ts`, "x\n");
    const result = run("--check");
    expect(result.code).toBe(1);
    expect(result.out).toContain("extra: stale.ts");
    run();
    expect(existsSync(join(root, vendored, "stale.ts"))).toBe(false);
  });

  test("a symlink in the copy is drift, because the plugin cache does not follow it", () => {
    run();
    rmSync(join(root, vendored, "a.ts"));
    symlinkSync(join(root, "common/src/a.ts"), join(root, vendored, "a.ts"));
    expect(run("--check").code).toBe(1);
    run();
    expect(run("--check").code).toBe(0);
  });

  test("an empty source is an error, never a reason to delete the copy", () => {
    run();
    rmSync(join(root, "common"), { recursive: true });
    expect(run().code).toBe(2);
    expect(existsSync(join(root, vendored, "a.ts"))).toBe(true);
  });

  test("an unknown argument is refused", () => {
    expect(run("--chek").code).toBe(2);
    expect(existsSync(join(root, vendored))).toBe(false);
  });
});

describe("sync-common generates the Codex plugin", () => {
  const source = "harness/claude/skills/skills/demo/SKILL.md";
  const made = "harness/codex/skills/demo/SKILL.md";
  const skill = (body: string) => `---\nname: demo\ndescription: d\n---\n\n${body}\n`;

  test("rewrites the Claude variables and leaves out the typed-only aliases", () => {
    put(source, skill('Fact: $ARGUMENTS\n\nbun "${CLAUDE_SKILL_DIR}/scripts/a.ts"\nsessionId `${CLAUDE_SESSION_ID}`'));
    put("harness/claude/skills/skills/find/SKILL.md", skill("alias"));
    expect(run().code).toBe(0);
    const text = readFileSync(join(root, made), "utf8");
    expect(text).toContain("Fact: take it from the user's request.");
    expect(text).toContain('bun "<SKILL_DIR>/scripts/a.ts"');
    expect(text).toContain("sessionId the value of `$CODEX_THREAD_ID`");
    expect(existsSync(join(root, "harness/codex/skills/find"))).toBe(false);
  });

  test("--check fails when a Claude skill changed after the last sync", () => {
    put(source, skill("one"));
    run();
    put(source, skill("two"));
    const result = run("--check");
    expect(result.code).toBe(1);
    expect(result.out).toContain("changed: demo/SKILL.md");
  });

  test("a Claude construct with no rewrite stops the sync", () => {
    put(source, skill("see ${CLAUDE_PLUGIN_ROOT}/x"));
    const result = run();
    expect(result.code).toBe(2);
    expect(result.out).toContain("CLAUDE_");
    expect(existsSync(join(root, made))).toBe(false);
    expect(existsSync(join(root, vendored))).toBe(false);
  });

  test("replaces the section about blocked Claude mods", () => {
    put(source, skill("## Mods blocked\n\nClaude Code mods can be disabled.\n\n## Next\n\nkept"));
    expect(run().code).toBe(0);
    const text = readFileSync(join(root, made), "utf8");
    expect(text).toContain("## Hook not running");
    expect(text).toContain("## Next\n\nkept");
  });
});
