# Xyvenra Mobile

Create, list, read, replace and export saved Mobile Expo starter drafts; manage their stored environment variables.

Version 0.1.1 · Ouroboros Apps LLC · https://xyvenra.com

## Install and connect

The committed `dist/server.mjs` includes its dependencies. Node.js 20 or newer is required; npm installation is needed only to develop or rebuild it. No install hook executes and no paid account upgrade is started by this package.

Install this folder as a local plugin in Cursor or Claude Code. Cursor reads `.cursor-plugin/plugin.json` and its explicit `mcpServers` path `mcp.json`; Claude reads `.claude-plugin/plugin.json` and `.mcp.json`. Both launch the same bundle with stdio. Host-specific UI installation has not been exercised by the local automated tests.

Create your own platform API key at https://xyvenra.com/app/keys, then set `XYVENRA_API_KEY` in the host's protected environment/settings. Do not paste it into the conversation or commit it. `XYVENRA_API_URL` defaults to `https://xyvenra.com`; change it only to a server you control and trust with that key. HTTPS is required except for loopback development. The host may store the setting; this plugin does not persist credentials.

For direct use:

```sh
node dist/server.mjs
```

## Tools

- `mobile_plan` (read-only account entitlement and measured usage)

- `mobile_list_projects`
- `mobile_create_project`
- `mobile_get_project`
- `mobile_save_project`
- `mobile_export_project`
- `mobile_env_list`
- `mobile_env_set`
- `mobile_env_update`
- `mobile_env_delete`
- `mobile_guidance_read`

Always get the draft first. Save the complete version-1 draft with the exact expectedUpdatedAt from get/save; a conflict requires rereading and reconciling. Export returns source ZIP bytes and does not run Expo, start a build, or publish to an app store.

The platform enforces ownership. Tools fix the product and reject unexpected arguments. Authenticated list calls use `GET /api/platform/v1/projects?product=mobile`. Other actions use `POST /api/mcp` with fixed `tools/call` names. Cookie-only product endpoints are not used; no backend sign-in permissions are widened. Contracts were inspected at release `27d8c292906b2cac06c1e0a682423d2c9b67641e`.

Environment `set` creates or replaces a stored value; `update` requires it to exist, and `delete` removes the exact named value. Secret values are never returned by these tools. No reveal option is exposed; use the signed-in env editor to view ordinary stored secrets. Token-shaped values remain scrubbed. Public values may be returned. Stored settings do not create a server runtime. Guidance only reads state; it never accepts a path or starts work in another product.

The service applies account and rate limits. Free-plan refusals are returned as errors with no-retry guidance. A network failure is not proof a write failed: read back before retrying. No automatic write retries occur. The existing platform create route's Free-plan enforcement is under separate backend review; the plugin does not claim to add that enforcement itself.

`mobile_plan` calls `GET /api/platform/v1/plan?product=mobile` with no caller overrides. It requires the reviewed account-plan endpoint to be installed. Unknown usage remains null; paid null Free limits do not promise unlimited service. A plan read never upgrades an account or consumes product quota. If the endpoint is not installed, report that failure rather than inferring an entitlement from status or pricing.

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

Tests use synthetic keys and OS-assigned free loopback ports, skipping the shared-service reserved-port list used by Cloud/Data tests, and run sequentially. They cover product scoping, auth forwarding, secret masking, replacement validation, conflicts, Free-plan errors, the actual stdio bundle, Streamable HTTP and bundle freshness. They do not prove live ownership/database behavior, paid flows, a valid production ZIP's contents, or marketplace acceptance. The optional public discovery test is skipped unless `XYVENRA_LIVE_DISCOVERY=1`; it sends no key and must not be enabled for offline-only verification.

Shared `src/client.ts` and `src/runtime.ts` are byte-identical to the other Xyvenra plugins. The bundle is rebuilt from these sources.

## References

- https://xyvenra.com/docs/mcp
- https://code.claude.com/docs/en/plugins/manifest-reference
- https://github.com/cursor/plugins
- https://ts.sdk.modelcontextprotocol.io/server

## Install without npm (GitHub Release)

Each release carries an npm-style tarball and an MCPB bundle. Check the SHA-256 values in the release notes.

```
npx -y https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-mobile-mcp-0.1.1.tgz
```

Set `XYVENRA_API_KEY` in your host's MCP env. Claude Desktop: open the `.mcpb` file from the release and enter your key when asked. See the root README for Cursor and Claude Desktop JSON snippets.

## Install from the marketplace

```
/plugin marketplace add LAHutchins91/xyvenra-plugins
/plugin install xyvenra-mobile --marketplace LAHutchins91/xyvenra-plugins
```


## Hosted remote connection

The hosted Streamable HTTP endpoint is live at `https://xyvenra.com/mcp/mobile`. Add this URL to a compatible MCP client and follow its Xyvenra sign-in flow. The local HTTP settings above configure only the local package. The existing MCPB/stdio installation remains available.

## Free vs paid

Prices come from the Xyvenra billing catalog. Your own model or Expo provider bills you directly. Installing this plugin never starts a purchase, and the plugin itself is free (MIT).

| Plan | Price | What you get |
|---|---|---|
| **Free** | $0, no card | 10 saved app projects; 100 starter ZIP exports a month; 0 bundled build credits (builds run on your own Expo account) |
| **Starter** | $5/month or $50/year | catalog price; checkout opens separately; Expo bills you directly for builds |
| **Production** | $19/month or $190/year | catalog price; checkout opens separately; Expo bills you directly for builds |

Xyvenra All-in (all five products, starter plan of each): $29/month or $290/year, catalog price. Details: https://xyvenra.com/#pricing
