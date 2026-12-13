# 0005: Codex plugin for racmem

Status: accepted, 2026-12-13.

## Context

`harness/codex` was a stub. Codex found no Codex marketplace in this repository, so it fell back to `.claude-plugin/` and loaded the Claude plugins. Two of their hook files failed to parse there (`unknown field "modules"`), and their skills use variables that Codex does not replace (`$ARGUMENTS`, `${CLAUDE_SKILL_DIR}`, `${CLAUDE_SESSION_ID}`).

## Decision

1. `.agents/plugins/marketplace.json` lists one plugin, `racmem`, at `harness/codex`. Codex reads this file before `.claude-plugin/marketplace.json`.
2. The plugin holds the skills and the prompt-time memory retrieval hook (`UserPromptSubmit`).
3. Its skills, hook scripts and shared code are generated from the Claude plugins by `bun run sync`; `bun run sync:check` fails on drift. Only the manifest, `hooks/hooks.json` and the README are written by hand.
4. The generator rewrites the Claude-only variables. It stops when a Claude-only construct is left in a generated skill.
5. The typed-only aliases (`find`, `retrieve`, `remember`) are left out.
6. `agent-rules.ts` takes `--harness codex` and then writes `AGENTS` files, not `CLAUDE` files.

## Not ported

- The stats panel: it needs Claude Code mods.
- The Haiku query planner: it is a mod too. The command hook searches without it, as it does when mods are blocked.
- The `Stop` hook that counts used entries: only the stats panel reads the count, and it parses Claude transcripts.

## Rejected

- A second hand-written copy of the skills: two texts drift.
- Claude skills loaded unchanged: Codex leaves the variables unreplaced.
