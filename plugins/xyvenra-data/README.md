# Xyvenra Data

![Xyvenra Data](assets/logo.png)

Work with **Xyvenra Data** projects, tables, records and files from Cursor, Claude Code or any MCP client. It works like the Supabase plugin, built for Xyvenra. By **Ouroboros Apps LLC** · https://xyvenra.com · version 0.1.2.

The package contains:

- A bundled TypeScript MCP server (stdio, plus an optional streamable HTTP mode).
- Cursor plugin packaging: `.cursor-plugin/plugin.json`, `mcp.json` and `skills/`.
- Claude Code plugin packaging: `.claude-plugin/plugin.json` and `.mcp.json`.

## Marketplace and npm installation

The source marketplace is [LAHutchins91/xyvenra-plugins](https://github.com/LAHutchins91/xyvenra-plugins). In Claude Code, add it with:

```text
/plugin marketplace add LAHutchins91/xyvenra-plugins
```

Then select **Xyvenra Data** from that marketplace. Cursor uses the same source repository through its supported plugin installation flow. The source plugin includes the host manifests; the npm package is the standalone MCP server.

Once the npm package is published (not yet; use the GitHub Release install below meanwhile), an MCP host can launch it with this command, with `XYVENRA_API_KEY` supplied through the host's protected environment settings:

```sh
npx -y @xyvenra/data-mcp
```

The command starts a stdio server and waits for the MCP host. No key should be placed in the command or chat.

## Tools

Version 0.1.2 exposes **21 tools**.

| Tool | Kind | What it does | Xyvenra route |
|---|---|---|---|
| `data_plan` | read | Read the account plan and measured quota; unknown meters remain null and display "not available", while real zeroes stay zero. Per-project meters remain under usage.projects[]. | `GET /api/platform/v1/plan?product=data` |
| `data_list_projects` | read | Lists your Data projects. | `GET /api/platform/v1/projects?product=data` |
| `data_create_project` | write | Creates a project. Free plan refusals are flagged and never retried. | `POST /api/platform/v1/projects` |
| `data_list_tables` | read | Lists tables with their column specs. | `POST /api/platform/v1/database` (`list_tables`) |
| `data_create_table` | write | Creates a table with 1–24 typed columns (`text`, `number`, `boolean`, `json`). | `database` (`create_table`) |
| `data_delete_table` | destructive | Deletes a table and its records. Requires `confirm` set to the exact table name. | `database` (`delete_table`) |
| `data_query_records` | read | Safe structured query: filter, op, value, text search, order, limit and cursor or offset. No raw SQL. | `database` (`list_records`) |
| `data_list_changes` | read | Polls records updated after `since`. | `database` (`list_changes`) |
| `data_get_record` | read | Reads one record. | `database` (`get_record`) |
| `data_create_records` | write | Inserts one record or a batch of up to 250. | `database` (`create_record`) |
| `data_update_record` | write | Patches a record, with an optional `expectedUpdatedAt` conflict check. | `database` (`update_record`) |
| `data_delete_record` | destructive | Deletes a record. | `database` (`delete_record`) |
| `data_files_list` | read | Lists private files. | `GET /api/platform/v1/files` |
| `data_files_upload` | write | Uploads a file from `filePath` or base64 (≤1 MB). | `POST /api/platform/v1/files` (`upload`) |
| `data_files_download` | write | Downloads a file, optionally saving it to `savePath` (never overwrites). Not read-only, because `savePath` writes a local file. | `POST /api/platform/v1/files` (`download`) |
| `data_files_delete` | destructive | Deletes a private file. | `POST /api/platform/v1/files` (`delete`) |
| `data_export` | read | JSON snapshot of a project. | `POST /api/platform/v1/export` |
| `data_env_list` | read | Lists project env vars as metadata only. Values are never returned. | `GET /api/platform/v1/env` |
| `data_env_set` | write | Creates an env var. | `POST /api/platform/v1/env` |
| `data_env_update` | write | Replaces an env var. | `PATCH /api/platform/v1/env` |
| `data_env_delete` | destructive | Deletes an env var. | `POST /api/mcp` → `env_vars` (`delete`) |

Every tool has MCP annotations (`readOnlyHint`, `destructiveHint`, …), so clients can ask for approval before destructive calls.

## Install

You need Node.js 20 or newer and your own Xyvenra **platform API key** (`xyv_plat_…`). Create one at https://xyvenra.com/app/keys. The key stays in your plugin host's settings or your environment. It is never stored in this plugin, and the server never prints it.

| Setting | Required | Default |
|---|---|---|
| `XYVENRA_API_KEY` | yes | — |
| `XYVENRA_API_URL` | no | `https://xyvenra.com` (must be https; http is allowed only for localhost) |

The MCP server ships prebuilt as `dist/server.mjs`, a single file with no runtime dependencies, so you don't need to run `npm install` to use it.

### Cursor

1. Add this repository as a plugin marketplace (see the root README), or copy this folder to `~/.cursor/plugins/local/xyvenra-data/`.
2. Open **Plugins → Xyvenra Data → Configure** and set `XYVENRA_API_KEY`.
3. `mcp.json` starts `node ${CURSOR_PLUGIN_ROOT}/dist/server.mjs`. Skills in `skills/` load automatically.

### Claude Code

1. Claude Code asks for your Xyvenra platform API key when you enable the plugin and keeps it in its own settings (nothing to export).
2. Add the plugin, with `/plugin marketplace add LAHutchins91/xyvenra-plugins` then `/plugin install xyvenra-data@xyvenra-plugins`, or with `claude --plugin-dir ./plugins/xyvenra-data` for local testing.
3. `.mcp.json` starts `node ${CLAUDE_PLUGIN_ROOT}/dist/server.mjs`.

### Any MCP client (stdio)

```json
{ "mcpServers": { "xyvenra-data": { "command": "node", "args": ["/path/to/xyvenra-data/dist/server.mjs"], "env": { "XYVENRA_API_KEY": "<your key>" } } } }
```

### Streamable HTTP

```bash
XYVENRA_API_KEY=… node dist/server.mjs --http --port 8931   # serves POST http://127.0.0.1:8931/mcp
```

- The HTTP mode is stateless and binds to `127.0.0.1` by default (`--host` or `XYVENRA_MCP_HOST` to change it).
- Requests from a non-localhost `Origin` are refused.
- A client may send its own `Authorization: Bearer xyv_plat_…`. That key is used for that request instead of `XYVENRA_API_KEY`.
- `GET /healthz` is a liveness check.

## How it talks to Xyvenra

The plugin uses only the routes that accept a platform API key:

- `/api/platform/v1/*` (REST)
- the hosted Xyvenra MCP `POST /api/mcp`, with JSON-RPC `tools/call`. This is used only where REST can't express the action: env var delete, because `DELETE /api/platform/v1/env` ignores its arguments, and reading one Cloud site.

Every request sends `Authorization: Bearer <XYVENRA_API_KEY>`. Responses are scrubbed of anything shaped like a Xyvenra token before they reach the model, and env values are never returned (metadata only). Platform keys allow 60 requests per minute.

## Development

```bash
npm install
npm run build     # tsc --noEmit + bundle to dist/server.mjs
npm test          # unit tests (mocked HTTP), HTTP transport test, bundle freshness, end-to-end stdio test
```

- The end-to-end test runs the committed bundle over stdio against a local in-memory stand-in for the platform API (`test/fake-xyvenra.ts`). It never touches the live API.
- `src/client.ts` and `src/runtime.ts` are shared with the other Xyvenra plugins and must stay identical across them.

## Not available with a platform key

These Xyvenra features exist, but their routes don't accept a platform API key. This plugin leaves them out rather than widening backend auth:

- Auth settings and app users: `/api/data/v1/{project}/auth/settings` and `/auth/users` need a project-scoped `xyv_data_` key, not a platform key.
- Project API keys (list, create, rotate, revoke): `/api/data/keys` and `/api/data/v1/{project}/keys/*` need browser sign-in.
- Project-key usage snapshot and capabilities (the account-scoped plan is available through `data_plan`): `/api/data/v1/{project}/usage` and `/capabilities` need a project key or browser sign-in.
- Storage buckets, signed URLs, grants, functions, cron, realtime, vector search, import, restore, and project or table rename: project key or browser sign-in only.
- Raw SQL: the SQL editor (Data Pro and Team) lives in the Xyvenra app. This plugin queries through the structured `database` API only.

## Skills

`skills/xyvenra-data/SKILL.md` teaches the agent the workflow, limits, Free plan behavior, and safety rules for Xyvenra Data.

## License

MIT © 2026 Ouroboros Apps LLC

## Install without npm (GitHub Release)

Each release carries an npm-style tarball and an MCPB bundle. Check the SHA-256 values in the release notes.

```
npx -y https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.6/xyvenra-data-mcp-0.1.6.tgz
```

Set `XYVENRA_API_KEY` in your host's MCP env. Claude Desktop: open the `.mcpb` file from the release and enter your key when asked. See the root README for Cursor and Claude Desktop JSON snippets.

## Hosted remote connection

The hosted Streamable HTTP endpoint is live at `https://xyvenra.com/mcp/data`. Add this URL to a compatible MCP client and follow its Xyvenra sign-in flow. The local HTTP settings above configure only the local package. The existing MCPB/stdio installation remains available.

## Free vs paid

Checkout is open on https://xyvenra.com/#pricing. The price you see is the total you pay; no tax is added on top. Connecting this plugin never starts a purchase. The plugin itself is free and MIT licensed. Prices and limits below were checked on the live Xyvenra pricing pages on December 25, 2026.

| Plan | Monthly | Yearly | What you get |
| --- | ---: | ---: | --- |
| Free | $0 | $0 | 3 projects; 10 tables per project; 1,000 records across your account (16 KB each); 100 private files, 1 MB each, 50 MB total; projects never pause; nightly encrypted off-site backup and restore of your own backups on every plan. |
| Pro | $15 | $150 | 25 projects, 100 tables each; 250,000 records; 2 GB of files; SQL editor (private Postgres per project). |
| Team | $149 | $1,490 | 100 projects, 250 tables each; 2,000,000 records; 10 GB of files; SQL editor; invite members with viewer and editor roles; audit log. |

This plugin's platform-key file route is capped at 1 MB per file, 100 files and 50 MB per account, and it offers structured queries only. The SQL editor, project API keys, realtime, functions, backups and restore live in the Xyvenra app.

Data Pro is $15 a month and Data Team is $149 a month. Limits stop the write instead of billing you: there is no overage billing. Every price: https://xyvenra.com/compare/prices. Supabase Pro is $25 a month on its pricing page (read December 11, 2026); Supabase Free pauses projects after a week of inactivity, Xyvenra projects never pause. Details: https://xyvenra.com/compare.

**All-in:** $29/month or $290/year for the starter plan of all five products (Code Plus, Cloud Pro, Data Pro, Mobile Starter, Studio Standard), about 39% less than the $47.50/month they cost bought one by one. Top plans (Code Premium, Data Team, Mobile Production, Studio Pro) are not included. Every product keeps its Free plan. Details: https://xyvenra.com/all-in. Every price side by side: https://xyvenra.com/compare/prices.

The plan tool reads your actual account plan and usage. It does not claim a workspace, reserve quota, upgrade a plan or start a purchase. A null Free limit on a paid account does not mean unlimited service.
