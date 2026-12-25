# Xyvenra Studio

Create, list, read, save and export saved Studio projects; manage their stored environment variables.

Version 0.1.2 · Ouroboros Apps LLC · https://xyvenra.com

## Marketplace and npm installation

The source marketplace is [LAHutchins91/xyvenra-plugins](https://github.com/LAHutchins91/xyvenra-plugins). In Claude Code, add it with:

```text
/plugin marketplace add LAHutchins91/xyvenra-plugins
```

Then select **Xyvenra Studio** from that marketplace. Cursor uses the same source repository through its supported plugin installation flow. The source plugin includes the host manifests; the npm package is the standalone MCP server.

Once the npm package is published (not yet; use the GitHub Release install below meanwhile), an MCP host can launch it with this command, with `XYVENRA_API_KEY` supplied through the host's protected environment settings:

```sh
npx -y @xyvenra/studio-mcp
```

The command starts a stdio server and waits for the MCP host. No key should be placed in the command or chat.

## Install and connect

The committed `dist/server.mjs` includes its dependencies. Node.js 20 or newer is required; npm installation is needed only to develop or rebuild it. No install hook executes and no paid account upgrade is started by this package.

Install this folder as a local plugin in Cursor or Claude Code. Cursor reads `.cursor-plugin/plugin.json` and its explicit `mcpServers` path `mcp.json`; Claude reads `.claude-plugin/plugin.json` and `.mcp.json`. Both launch the same bundle with stdio. Host-specific UI installation has not been exercised by the local automated tests.

Create your own platform API key at https://xyvenra.com/app/keys, then set `XYVENRA_API_KEY` in the host's protected environment/settings. Do not paste it into the conversation or commit it. `XYVENRA_API_URL` defaults to `https://xyvenra.com`; change it only to a server you control and trust with that key. HTTPS is required except for loopback development. The host may store the setting; this plugin does not persist credentials.

For direct use:

```sh
node dist/server.mjs
```

## Tools

Version 0.1.2 exposes **11 tools**.

- `studio_list_projects`
- `studio_plan` — read the actual account plan and measured usage; unknown counters remain null, and real zeroes stay zero.
- `studio_create_project`
- `studio_get_project`
- `studio_save_project`
- `studio_export_project`
- `studio_env_list`
- `studio_env_set`
- `studio_env_update`
- `studio_env_delete`
- `studio_guidance_read`

A files save replaces the entire source map. Preserve untouched files and keep the complete HTML preview consistent with source. Studio has no version-conflict check: avoid concurrent edits and read back. This plugin does not run AI generation, use generation credits, deploy a Cloud site, or publish.

The platform enforces ownership. Tools fix the product and reject unexpected arguments. Authenticated list calls use `GET /api/platform/v1/projects?product=studio`. Other actions use `POST /api/mcp` with fixed `tools/call` names. Cookie-only product endpoints are not used; no backend sign-in permissions are widened. Contracts were inspected at release `27d8c292906b2cac06c1e0a682423d2c9b67641e`.

Environment `set` creates or replaces a stored value; `update` requires it to exist, and `delete` removes the exact named value. Secret values are never returned by these tools. No reveal option is exposed; use the signed-in env editor to view ordinary stored secrets. Token-shaped values remain scrubbed. Public values may be returned. Stored settings do not create a server runtime. Guidance only reads state; it never accepts a path or starts work in another product.

The service applies account and rate limits. Free-plan refusals are returned as errors with no-retry guidance. A network failure is not proof a write failed: read back before retrying. No automatic write retries occur. Product creation is subject to the platform’s Free-plan controls. The plugin does not bypass those limits; do not retry a refusal.

`studio_plan` calls `GET /api/platform/v1/plan?product=studio` with no caller overrides. It requires the matching Xyvenra platform release to be deployed. If the endpoint is unavailable, report the exact error; never infer an entitlement from status or pricing. Unknown usage remains null; paid null Free limits do not promise unlimited service. A plan read never upgrades an account or consumes product quota.

## Optional local Streamable HTTP

```sh
node dist/server.mjs --http --host 127.0.0.1 --port 8931
```

The shared runner also accepts `XYVENRA_MCP_TRANSPORT=http`, `XYVENRA_MCP_HOST` and `XYVENRA_MCP_PORT`. Its default is `127.0.0.1:8931`. It serves `POST /mcp` and read-only `GET /healthz`. This is a local single-user adapter, not a hosted or multi-user service; keep the loopback binding. A caller may supply its own platform Bearer key, otherwise the configured environment key is used. Loopback Host headers and matching local Origins are checked. `--host` accepts loopback only by default. Non-loopback binding requires the explicit shared-runner `--allow-remote` override; this package does not enable it and it is not suitable for public exposure. Responses are read in bounded chunks, capped at 8 MiB, and fail closed when oversized. Do not expose this port publicly. Prefer stdio when no HTTP client is needed.

## Develop and verify

```sh
npm ci --ignore-scripts
npm run build
npm test
```

Tests use synthetic keys and disposable local HTTP fixtures on operating-system-assigned loopback ports, rejecting shared-service ports before use and running sequentially. They cover product scoping, auth forwarding, secret masking, replacement validation, conflicts, Free-plan errors, the actual stdio bundle, Streamable HTTP and bundle freshness. They do not prove live ownership/database behavior, paid flows, a valid production ZIP's contents, or marketplace acceptance. The optional public discovery test is skipped unless `XYVENRA_LIVE_DISCOVERY=1`; it sends no key and must not be enabled for offline-only verification.

The shared client and runtime are common across the five product packages and are rebuilt into this version’s bundle.

## References

- https://xyvenra.com/docs/mcp
- https://code.claude.com/docs/en/plugins/manifest-reference
- https://github.com/cursor/plugins
- https://ts.sdk.modelcontextprotocol.io/server

## Install without npm (GitHub Release)

Each release carries an npm-style tarball and an MCPB bundle. Check the SHA-256 values in the release notes.

```
npx -y https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-studio-mcp-0.1.2.tgz
```

Set `XYVENRA_API_KEY` in your host's MCP env. Claude Desktop: open the `.mcpb` file from the release and enter your key when asked. See the root README for Cursor and Claude Desktop JSON snippets.

## Install from the marketplace

```
/plugin marketplace add LAHutchins91/xyvenra-plugins
/plugin install xyvenra-studio --marketplace LAHutchins91/xyvenra-plugins
```

## Hosted remote connection

The hosted Streamable HTTP endpoint is live at `https://xyvenra.com/mcp/studio`. Add this URL to a compatible MCP client and follow its Xyvenra sign-in flow. The local HTTP settings above configure only the local package. The existing MCPB/stdio installation remains available.

## Free vs paid

Checkout is open on https://xyvenra.com/#pricing. The price you see is the total you pay; no tax is added on top. Connecting this plugin never starts a purchase. The plugin itself is free and MIT licensed. Prices below were checked on the live Xyvenra pricing pages on December 25, 2026.

| Plan | Monthly | Yearly | What you get |
| --- | ---: | ---: | --- |
| Free | $0 | $0 | 20 generations a month with your own provider key; 10 saved projects; free source ZIP export; publish to a Cloud site; accessibility and SEO checks. |
| Standard | $9 | $90 | 100 generations a month, 50 saved projects. One credit is one generation made with your own provider key; your provider bills you directly, at $0 model cost to Xyvenra. |
| Pro | $49 | $490 | 750 generations a month, 250 saved projects, same editing and publishing features as Standard. |

This plugin manages saved Studio projects (create, read, save, export). It does not run AI generation or publish. Your provider supplies the model and bills you directly.

Studio Standard is $9 a month. Every price: https://xyvenra.com/compare/prices. Emergent Standard is $20 a month on its pricing page (read December 11, 2026); Emergent's Free plan cannot publish to production, Xyvenra Free can publish to a Cloud site. Details: https://xyvenra.com/compare.

**All-in:** $29/month or $290/year for the starter plan of all five products (Code Plus, Cloud Pro, Data Pro, Mobile Starter, Studio Standard), about 39% less than the $47.50/month they cost bought one by one. Top plans (Code Premium, Data Team, Mobile Production, Studio Pro) are not included. Every product keeps its Free plan. Details: https://xyvenra.com/all-in. Every price side by side: https://xyvenra.com/compare/prices.

The plan tool reads your actual account plan and usage. It does not claim a workspace, reserve quota, upgrade a plan or start a purchase. A null Free limit on a paid account does not mean unlimited service.
