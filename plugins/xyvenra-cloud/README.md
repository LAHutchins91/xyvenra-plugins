# Xyvenra Cloud

![Xyvenra Cloud](assets/logo.png)

Deploy and manage **Xyvenra Cloud** static sites from Cursor, Claude Code or any MCP client. It works like the Vercel and Netlify plugins, built for Xyvenra. By **Ouroboros Apps LLC** · https://xyvenra.com · version 0.1.2.

The package contains:

- A bundled TypeScript MCP server (stdio, plus an optional streamable HTTP mode).
- Cursor plugin packaging: `.cursor-plugin/plugin.json`, `mcp.json` and `skills/`.
- Claude Code plugin packaging: `.claude-plugin/plugin.json` and `.mcp.json`.

## Marketplace and npm installation

The source marketplace is [LAHutchins91/xyvenra-plugins](https://github.com/LAHutchins91/xyvenra-plugins). In Claude Code, add it with:

```text
/plugin marketplace add LAHutchins91/xyvenra-plugins
```

Then select **Xyvenra Cloud** from that marketplace. Cursor uses the same source repository through its supported plugin installation flow. The source plugin includes the host manifests; the npm package is the standalone MCP server.

Once the npm package is published (not yet; use the GitHub Release install below meanwhile), an MCP host can launch it with this command, with `XYVENRA_API_KEY` supplied through the host's protected environment settings:

```sh
npx -y @xyvenra/cloud-mcp
```

The command starts a stdio server and waits for the MCP host. No key should be placed in the command or chat.

## Tools

Version 0.1.2 exposes **10 tools**.

| Tool | Kind | What it does | Xyvenra route |
|---|---|---|---|
| `cloud_plan` | read | Read the account plan and measured quota; unknown meters remain null and display "not available", while real zeroes stay zero. | `GET /api/platform/v1/plan?product=cloud` |
| `cloud_status` | read | Cloud snapshot: every site with `published` and `updated_at` (use it to confirm a deploy), the capability summary, and Free tier info. | `GET /api/platform/v1/status` |
| `cloud_list_sites` | read | Lists your sites with ids, slugs and public URLs. | `GET /api/platform/v1/projects?product=cloud` |
| `cloud_get_site` | read | Reads one site, including its published HTML (`includeHtml: false` to skip it). | `POST /api/mcp` → `project` (`get`) |
| `cloud_create_site` | write | Creates a site (`name`, `slug`). Free plan caps are reported and never retried. | `POST /api/platform/v1/projects` |
| `cloud_deploy` | write, replaces live page | Publishes one self-contained HTML page (up to 500 KB per request; your Cloud plan site limit (50 pages and 10 MB on Free, 500 pages and 100 MB on Cloud Pro or All-in)) from `html`, a local `htmlPath`, or a saved Studio project. Returns `deploymentId` and URLs. | `POST /api/platform/v1/deploy` |
| `cloud_env_list` | read | Lists site env vars as metadata only. Values are never returned. | `GET /api/platform/v1/env` |
| `cloud_env_set` | write | Creates an env var (`secret` by default, or `public`). | `POST /api/platform/v1/env` |
| `cloud_env_update` | write | Replaces an env var value or exposure. | `PATCH /api/platform/v1/env` |
| `cloud_env_delete` | destructive | Deletes an env var. | `POST /api/mcp` → `env_vars` (`delete`) |

Every tool has MCP annotations (`readOnlyHint`, `destructiveHint`, …), so clients can ask for approval before destructive calls.

## Install

You need Node.js 20 or newer and your own Xyvenra **platform API key** (`xyv_plat_…`). Create one at https://xyvenra.com/app/keys. The key stays in your plugin host's settings or your environment. It is never stored in this plugin, and the server never prints it.

| Setting | Required | Default |
|---|---|---|
| `XYVENRA_API_KEY` | yes | — |
| `XYVENRA_API_URL` | no | `https://xyvenra.com` (must be https; http is allowed only for localhost) |

The MCP server ships prebuilt as `dist/server.mjs`, a single file with no runtime dependencies, so you don't need to run `npm install` to use it.

### Cursor

1. Add this repository as a plugin marketplace (see the root README), or copy this folder to `~/.cursor/plugins/local/xyvenra-cloud/`.
2. Open **Plugins → Xyvenra Cloud → Configure** and set `XYVENRA_API_KEY`.
3. `mcp.json` starts `node ${CURSOR_PLUGIN_ROOT}/dist/server.mjs`. Skills in `skills/` load automatically.

### Claude Code

1. Claude Code asks for your Xyvenra platform API key when you enable the plugin and keeps it in its own settings (nothing to export).
2. Add the plugin, with `/plugin marketplace add LAHutchins91/xyvenra-plugins` then `/plugin install xyvenra-cloud@xyvenra-plugins`, or with `claude --plugin-dir ./plugins/xyvenra-cloud` for local testing.
3. `.mcp.json` starts `node ${CLAUDE_PLUGIN_ROOT}/dist/server.mjs`.

### Any MCP client (stdio)

```json
{ "mcpServers": { "xyvenra-cloud": { "command": "node", "args": ["/path/to/xyvenra-cloud/dist/server.mjs"], "env": { "XYVENRA_API_KEY": "<your key>" } } } }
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

- Custom domains: `/api/cloud/sites/{id}/domains` and `static-domains` need browser sign-in. Free domain limits are enforced there, so this plugin doesn't touch domains.
- Deployment history and runtime logs: `/api/cloud/sites/{id}/deployments` and `/logs` need browser sign-in. Deploy status comes from the deploy response plus `cloud_status`.
- ZIP uploads and CI preview links: `/api/cloud/v1/{siteId}` needs a site-scoped `xyv_cloud_` deploy key, not a platform key.
- Previews, branch previews, revisions and rollback, protection, forms, analytics, cron jobs, runtime, GitHub import, and site rename or delete: browser sign-in only.
- Server code and scheduled jobs (Cloud Pro): managed from the Server code panel in the Xyvenra app. This plugin deploys static HTML only.

## Skills

`skills/xyvenra-cloud/SKILL.md` teaches the agent the workflow, limits, Free plan behavior, and safety rules for Xyvenra Cloud.

## License

MIT © 2026 Ouroboros Apps LLC

## Install without npm (GitHub Release)

Each release carries an npm-style tarball and an MCPB bundle. Check the SHA-256 values in the release notes.

```
npx -y https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.6/xyvenra-cloud-mcp-0.1.6.tgz
```

Set `XYVENRA_API_KEY` in your host's MCP env. Claude Desktop: open the `.mcpb` file from the release and enter your key when asked. See the root README for Cursor and Claude Desktop JSON snippets.

## Hosted remote connection

The hosted Streamable HTTP endpoint is live at `https://xyvenra.com/mcp/cloud`. Add this URL to a compatible MCP client and follow its Xyvenra sign-in flow. The local HTTP settings above configure only the local package. The existing MCPB/stdio installation remains available.

## Free vs paid

Checkout is open on https://xyvenra.com/#pricing. The price you see is the total you pay; no tax is added on top. Connecting this plugin never starts a purchase. The plugin itself is free and MIT licensed. Prices and limits below were checked on the live Xyvenra pricing pages on December 25, 2026.

| Plan | Monthly | Yearly | What you get |
| --- | ---: | ---: | --- |
| Free | $0 | $0 | 3 static sites with free HTTPS; 100 deploys a day; 4 MB ZIP; 5 saved versions per site; 1 custom domain per site; forms and sitemaps built in; commercial use allowed. Each site holds up to 50 pages and 10 MB. Going over a limit stops the save; there is no overage billing. |
| Pro | $12 | $120 | Up to 100 static sites, each up to 500 pages and 100 MB, plus server code (Node.js), scheduled jobs and site logs. Custom domains need verified ownership and working DNS. Going over a limit stops the save; there is no overage billing. |

The MCP plugin publishes one self-contained HTML page up to 500 KB per request, within your Cloud plan site limit (50 pages and 10 MB on Free, 500 pages and 100 MB on Cloud Pro or All-in). ZIP upload, custom domains, server code, scheduled jobs, logs, history and rollback live in the Xyvenra app; the plan allowances do not add those tools to this plugin.

Cloud Pro is $12 a month. See https://xyvenra.com/compare/prices for every Xyvenra price and https://xyvenra.com/compare for how Xyvenra lines up against other hosts.

**All-in:** $29/month or $290/year for the starter plan of all five products (Code Plus, Cloud Pro, Data Pro, Mobile Starter, Studio Standard), about 39% less than the $47.50/month they cost bought one by one. Top plans (Code Premium, Data Team, Mobile Production, Studio Pro) are not included. Every product keeps its Free plan. Details: https://xyvenra.com/all-in. Every price side by side: https://xyvenra.com/compare/prices.

The plan tool reads your actual account plan and usage. It does not claim a workspace, reserve quota, upgrade a plan or start a purchase. A null Free limit on a paid account does not mean unlimited service.
