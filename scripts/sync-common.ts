// Copies common/src into each plugin, and generates the Codex plugin from the Claude ones:
// a plugin cache holds only the plugin directory.
// Usage: bun scripts/sync-common.ts [--check] [--root <repository>]
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const SOURCE = "common/src";
const COPIES = [
  "harness/claude/skills/common",
  "harness/claude/stats/common",
  "harness/claude/rag/common",
  "harness/codex/common",
];
const CLAUDE_SKILLS = "harness/claude/skills/skills";
const CODEX_SKILLS = "harness/codex/skills";
const CLAUDE_HOOKS = "harness/claude/rag/hooks";
const CODEX_HOOKS = "harness/codex/hooks";
const HOOK_SCRIPTS = ["prompt-context.ts", "store.ts"];
/** Aliases that only the user types; Codex would also pick them on its own. */
const TYPED_ONLY = ["find", "remember", "retrieve"];
const HOOK_NOT_RUNNING = [
  "## Hook not running",
  "",
  "Codex runs a plugin hook only after the user approves it; `/hooks` shows its state. `RACMEM_RAG=0`",
  "turns the memory hook off, and the hook needs `bun` on `PATH`. Skills and the MCP server work without it.",
  "To tell: the `racmem` tools answer, but no memory context is added to prompts.",
  "",
].join("\n");
const SKILL_DIR_NOTE = "`<SKILL_DIR>` is the folder that holds this file.";

/** The Codex text of a Claude SKILL.md; throws when a Claude-only construct has no rewrite. */
function codexSkill(name: string, text: string): string {
  let out = text
    .replace(/^([A-Za-z ]+): \$ARGUMENTS$/gm, "$1: take it from the user's request.")
    .replaceAll("${CLAUDE_SKILL_DIR}", "<SKILL_DIR>")
    .replaceAll("`${CLAUDE_SESSION_ID}`", "the value of `$CODEX_THREAD_ID`")
    .replaceAll("run `claude mcp get racmem` (or with the older server key `ai-raccoon`)", "run `codex mcp get racmem` (or with the older server key `ai-raccoon`)")
    .replaceAll('agent-rules.ts"', 'agent-rules.ts" --harness codex')
    .replace(/^## Mods blocked\n[\s\S]*?(?=^## |(?![\s\S]))/m, HOOK_NOT_RUNNING);
  if (name === "agent-rules") {
    out = out.replaceAll("make Claude search", "make Codex search").replaceAll("`~/.claude/CLAUDE.md`", "`~/.codex/AGENTS.md`").replaceAll("CLAUDE.md", "AGENTS.md")
      .replace("is a generated copy. Do not edit it.", "is a generated copy. Do not edit it.\nWhen `.ai-badger/AGENTS.override.md` exists, it is the file: Codex reads it instead.")
      .replaceAll("Without `.ai-badger/AGENTS.md`, leave out", "Without `.ai-badger/AGENTS.md` or `.ai-badger/AGENTS.override.md`, leave out")
      .replaceAll("| Repository has `.ai-badger/AGENTS.md` |", "| Repository has `.ai-badger/AGENTS.md` or `AGENTS.override.md` |");
  }
  if (out.includes("<SKILL_DIR>")) out = out.replace(/^(---\n[\s\S]*?\n---\n)/, `$1\n${SKILL_DIR_NOTE}\n`);
  const left = out.match(/\$ARGUMENTS|CLAUDE_|disable-model-invocation|claude mcp|Claude Code|disableAllHooks/)?.[0];
  if (left) throw new Error(`${name}: no Codex rewrite for ${left}`);
  return out;
}

/** Every non-directory entry below `dir`, as sorted relative paths. */
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => !lstatSync(join(dir, path)).isDirectory())
    .sort();
}

/** Expected files of one generated folder, by path inside it. */
type Folder = { from: string; target: string; wanted: Map<string, Buffer> };

function folder(root: string, from: string, target: string, keep: (path: string) => boolean = () => true): Folder {
  const source = join(root, from);
  return { from, target, wanted: new Map(files(source).filter(keep).map((path) => [path, readFileSync(join(source, path))])) };
}

function plan(root: string): Folder[] {
  if (files(join(root, SOURCE)).length === 0) throw new Error(`nothing to copy: ${SOURCE} is empty or missing`);
  const folders = COPIES.map((target) => folder(root, SOURCE, target));
  if (!existsSync(join(root, CLAUDE_SKILLS))) return folders;
  const skills = folder(root, CLAUDE_SKILLS, CODEX_SKILLS, (path) => !TYPED_ONLY.includes(path.split("/")[0]!));
  for (const [path, content] of skills.wanted) {
    if (path.endsWith("/SKILL.md")) skills.wanted.set(path, Buffer.from(codexSkill(path.split("/")[0]!, content.toString())));
  }
  folders.push(skills, folder(root, "harness/claude/skills/lib", "harness/codex/lib"));
  if (existsSync(join(root, CLAUDE_HOOKS))) {
    // hooks.json beside the scripts is written by hand, so only the scripts are generated
    for (const name of HOOK_SCRIPTS) {
      folders.push({ from: CLAUDE_HOOKS, target: CODEX_HOOKS, wanted: new Map([[name, readFileSync(join(root, CLAUDE_HOOKS, name))]]) });
    }
  }
  return folders;
}

const isHooks = (entry: Folder) => entry.target === CODEX_HOOKS;

function drift(entry: Folder, copy: string): string[] {
  const present = new Set(files(copy));
  const lines: string[] = [];
  for (const [path, content] of entry.wanted) {
    if (!present.delete(path)) lines.push(`missing: ${path}`);
    else if (!lstatSync(join(copy, path)).isFile() || !content.equals(readFileSync(join(copy, path)))) lines.push(`changed: ${path}`);
  }
  if (!isHooks(entry)) for (const path of present) lines.push(`extra: ${path}`);
  return lines;
}

function write(entry: Folder, copy: string): void {
  if (!isHooks(entry)) rmSync(copy, { recursive: true, force: true });
  for (const [path, content] of entry.wanted) {
    const file = join(copy, path);
    rmSync(file, { force: true });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
}

function main(argv: string[]): number {
  const { values } = parseArgs({
    args: argv,
    options: { check: { type: "boolean" }, root: { type: "string" } },
  });
  const root = resolve(values.root ?? join(import.meta.dir, ".."));
  // planned in full before the first write, so an unknown construct changes nothing
  const folders = plan(root);

  if (values.check) {
    let drifted = 0;
    for (const entry of folders) {
      const lines = drift(entry, join(root, entry.target));
      for (const line of lines) console.log(`${entry.target}: ${line}`);
      if (lines.length > 0) {
        console.log(`${entry.target} differs from ${entry.from}; run: bun run sync`);
        drifted = 1;
      }
    }
    return drifted;
  }

  for (const entry of folders) write(entry, join(root, entry.target));
  return 0;
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (error) {
  console.error(`sync-common: ${(error as Error).message}`);
  process.exit(2);
}
