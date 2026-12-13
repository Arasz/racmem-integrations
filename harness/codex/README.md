# racmem for Codex

One plugin, `racmem`: the racmem skills, and a hook that adds memory context to each substantial prompt.

## Before you install

- Install [racmem](https://github.com/Arasz/racmem) and register its MCP server in Codex with the server key `ai-raccoon`. The plugin does not ship the server.
- [bun](https://bun.sh) on `PATH`: the hook and the helper scripts need it.

## Install

```
codex plugin marketplace add Arasz/racmem-integrations
codex plugin add racmem@racmem-integrations
```

Restart Codex, then approve the hook when Codex asks (`/hooks` shows its state). An unapproved hook does not run.

If you added this marketplace before the Codex plugin existed, run `codex plugin marketplace upgrade racmem-integrations` and `codex plugin add racmem@racmem-integrations`. Run `codex plugin remove` for `racmem-rag` and `racmem-stats`: they are the Claude plugins. If `~/.codex/config.toml` has `enabled = false` under `[plugins."racmem@racmem-integrations"]`, set it to `true`.

## What is different from Claude Code

- No `find`, `retrieve` and `remember` aliases.
- No stats panel, no query planner and no count of used entries. These need Claude Code mods or Claude transcripts.
- `agent-rules` writes `AGENTS` files.

Turn the hook off with `RACMEM_RAG=0`. Its other settings are in the [racmem-rag README](../claude/rag/README.md).

## Change the plugin

`skills/`, `common/`, `lib/` and the two hook scripts are generated from the Claude plugins. Edit the source, then run `bun run sync`. Only `.codex-plugin/plugin.json`, `hooks/hooks.json` and this file are written by hand.
