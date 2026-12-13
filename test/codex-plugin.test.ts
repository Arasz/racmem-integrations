import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const plugin = join(root, "harness", "codex");
const read = (...path: string[]) => readFileSync(join(...path), "utf8");
const json = (...path: string[]) => JSON.parse(read(...path));
const skills = () => readdirSync(join(plugin, "skills")).sort();

const installed = mkdtempSync(join(tmpdir(), "codex-plugin-"));
afterAll(() => rmSync(installed, { recursive: true, force: true }));

describe("Codex plugin", () => {
	test("the Codex marketplace lists the plugin folder", () => {
		const market = json(root, ".agents", "plugins", "marketplace.json");
		expect(market.name).toBe("racmem-integrations");
		expect(market.plugins.map((p: { name: string }) => p.name)).toEqual(["racmem"]);
		expect(market.plugins[0].source).toEqual({ source: "local", path: "./harness/codex" });
	});

	test("the manifest points at folders that exist", () => {
		const manifest = json(plugin, ".codex-plugin", "plugin.json");
		expect(manifest.name).toBe("racmem");
		expect(existsSync(join(plugin, manifest.skills))).toBe(true);
		expect(existsSync(join(plugin, manifest.hooks))).toBe(true);
	});

	test("hooks.json holds only keys that Codex accepts", () => {
		const config = json(plugin, "hooks", "hooks.json");
		expect(Object.keys(config).sort()).toEqual(["description", "hooks"]);
		expect(Object.keys(config.hooks)).toEqual(["UserPromptSubmit"]);
		expect(config.hooks.UserPromptSubmit[0].hooks[0].command).toBe('CLAUDE_PLUGIN_DATA= bun "${PLUGIN_ROOT}/hooks/prompt-context.ts"');
	});

	test("ships every Claude skill except the typed-only aliases", () => {
		const claude = readdirSync(join(root, "harness", "claude", "skills", "skills"));
		expect(skills()).toEqual(claude.filter((name) => !["find", "remember", "retrieve"].includes(name)).sort());
	});

	test("no skill keeps a Claude-only construct", () => {
		for (const name of skills()) {
			const text = read(plugin, "skills", name, "SKILL.md");
			expect({ name, found: text.match(/\$ARGUMENTS|CLAUDE_|disable-model-invocation|claude mcp|Claude Code|disableAllHooks/)?.[0] }).toEqual({ name, found: undefined });
		}
	});

	test("skills name the Codex session id and define the skill folder they use", () => {
		expect(read(plugin, "skills", "search", "SKILL.md")).toContain("$CODEX_THREAD_ID");
		for (const name of skills()) {
			const text = read(plugin, "skills", name, "SKILL.md");
			if (text.includes("<SKILL_DIR>/")) expect(text).toContain("`<SKILL_DIR>` is the folder that holds this file.");
		}
		expect(read(plugin, "skills", "agent-rules", "SKILL.md")).toContain('agent-rules.ts" --harness codex');
	});

	test("an installed copy runs its scripts without the rest of the repository", async () => {
		cpSync(plugin, installed, { recursive: true });
		for (const script of ["skills/project-id/scripts/project-id.ts", "skills/agent-rules/scripts/agent-rules.ts", "hooks/prompt-context.ts"]) {
			const done = Bun.spawnSync(["bun", "build", join(installed, script), "--target=bun"], { stdout: "ignore", stderr: "pipe" });
			expect({ script, err: done.stderr.toString(), code: done.exitCode }).toMatchObject({ script, code: 0 });
		}
	});
});
