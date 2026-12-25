# Xyvenra plugins by Ouroboros

![Xyvenra](public/brand/xyvenra-mark.svg)

Five MCP plugins for [Xyvenra](https://xyvenra.com), for Cursor, Claude Code and other compatible MCP clients. Each product has a hosted Streamable HTTP endpoint and a local MCP package (stdio, optional loopback HTTP). The local package uses your own Xyvenra platform API key. This repository holds the plugin client packages and listing metadata.

| Plugin | What it does | Install name |
|---|---|---|
| [Xyvenra Cloud by Ouroboros](plugins/xyvenra-cloud) | Deploy and manage Xyvenra Cloud static sites from your agent. | `xyvenra-cloud` |
| [Xyvenra Data by Ouroboros](plugins/xyvenra-data) | Work with Xyvenra Data projects, tables, records and files from your agent. | `xyvenra-data` |
| [Xyvenra Code by Ouroboros](plugins/xyvenra-code) | Read Xyvenra Code workspace status and manage stored environment variables from your agent. | `xyvenra-code` |
| [Xyvenra Mobile by Ouroboros](plugins/xyvenra-mobile) | Create, read and export Xyvenra Mobile Expo starter drafts from your agent. | `xyvenra-mobile` |
| [Xyvenra Studio by Ouroboros](plugins/xyvenra-studio) | Create, read, save and export Xyvenra Studio projects from your agent. | `xyvenra-studio` |

## Install

**Claude Code**

```
/plugin marketplace add LAHutchins91/xyvenra-plugins
/plugin install xyvenra-cloud@xyvenra-plugins
```

Claude Code asks for your Xyvenra key when you enable the plugin and stores it for you.

**Cursor**: add this repository as a plugin marketplace (or copy a plugin folder to `~/.cursor/plugins/local/`), then set `XYVENRA_API_KEY` under Plugins, Configure.

**Cursor directory status:** submitted December 6, 2026 at 12:26 AM Eastern; still under review.

### Hosted remote MCP (live)

Add the product URL to a client that supports Streamable HTTP and follow its Xyvenra sign-in flow.

| Plugin | Remote endpoint |
|---|---|
| Xyvenra Cloud by Ouroboros | `https://xyvenra.com/mcp/cloud` |
| Xyvenra Data by Ouroboros | `https://xyvenra.com/mcp/data` |
| Xyvenra Code by Ouroboros | `https://xyvenra.com/mcp/code` |
| Xyvenra Mobile by Ouroboros | `https://xyvenra.com/mcp/mobile` |
| Xyvenra Studio by Ouroboros | `https://xyvenra.com/mcp/studio` |

The local packages and their optional loopback HTTP adapters remain available below. Each registry descriptor retains its existing MCPB/stdio package alongside the remote endpoint.

### Without npm: GitHub Releases (v0.1.2)

Every plugin is attached to the [v0.1.2 release](https://github.com/LAHutchins91/xyvenra-plugins/releases/tag/v0.1.2) as an npm-style tarball and as an MCPB bundle. Full SHA-256 values are in `SHA256SUMS.txt` on the release. Node.js 20 or newer is required.

| Plugin | Tarball | MCPB bundle | SHA-256 (tgz / mcpb) |
|---|---|---|---|
| Xyvenra Cloud | [`xyvenra-cloud-mcp-0.1.2.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-cloud-mcp-0.1.2.tgz) | [`xyvenra-cloud-0.1.2.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-cloud-0.1.2.mcpb) | `4ef45fbd5e58e7bc…` / `7573510f957fe523…` |
| Xyvenra Data | [`xyvenra-data-mcp-0.1.2.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-data-mcp-0.1.2.tgz) | [`xyvenra-data-0.1.2.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-data-0.1.2.mcpb) | `d7516fb7d18d7b50…` / `090dfa87c75ef35d…` |
| Xyvenra Code | [`xyvenra-code-mcp-0.1.2.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-code-mcp-0.1.2.tgz) | [`xyvenra-code-0.1.2.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-code-0.1.2.mcpb) | `89c14a4ac12f9fb6…` / `fe4ef4ca97d73087…` |
| Xyvenra Mobile | [`xyvenra-mobile-mcp-0.1.2.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-mobile-mcp-0.1.2.tgz) | [`xyvenra-mobile-0.1.2.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-mobile-0.1.2.mcpb) | `4b7cc23412233474…` / `b62ebaec9c0d5eff…` |
| Xyvenra Studio | [`xyvenra-studio-mcp-0.1.2.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-studio-mcp-0.1.2.tgz) | [`xyvenra-studio-0.1.2.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-studio-0.1.2.mcpb) | `77842c26daa5a7c9…` / `cb20433d1bd9f5a7…` |

**Claude Desktop**: open the `.mcpb` file and enter your Xyvenra key when asked, or add it by hand to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "xyvenra-cloud": {
      "command": "npx",
      "args": ["-y", "https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-cloud-mcp-0.1.2.tgz"],
      "env": { "XYVENRA_API_KEY": "xyv_plat_..." }
    }
  }
}
```

**Cursor** (`~/.cursor/mcp.json` or `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "xyvenra-cloud": {
      "command": "npx",
      "args": ["-y", "https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-cloud-mcp-0.1.2.tgz"],
      "env": { "XYVENRA_API_KEY": "${env:XYVENRA_API_KEY}" }
    }
  }
}
```

**Any MCP client**: `XYVENRA_API_KEY=xyv_plat_... npx -y https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.2/xyvenra-<cloud|data|code|mobile|studio>-mcp-0.1.2.tgz`

The five servers are also listed in the official MCP Registry as `io.github.LAHutchins91/xyvenra-<name>`.

Create your key at https://xyvenra.com/app/keys (Node.js 20 or newer required). The key stays in your host's settings. It is never stored in a plugin.

## Pricing

The plugins are free and MIT licensed. Every Xyvenra product has a Free plan, no card needed. Paid plans (checked on the live pricing pages on December 25, 2026):

| Plan | Price | What you get |
|---|---|---|
| Xyvenra Code Plus | $6.50/month or $65/year | 2,000 included AI requests a month |
| Xyvenra Code Premium | $18/month or $180/year | 5,000 included AI requests a month, up to 300 of them on V4 Pro |
| Xyvenra Cloud Pro | $12/month or $120/year | Up to 100 static sites; each site up to 500 pages and 100 MB |
| Xyvenra Data Pro | $15/month or $150/year | 25 projects, 250,000 records, 2 GB of files |
| Xyvenra Data Team | $149/month or $1,490/year | 100 projects, 2,000,000 records, 10 GB of files |
| Xyvenra Mobile Starter | $5/month or $50/year | 50 saved projects |
| Xyvenra Mobile Production | $19/month or $190/year | 250 saved projects |
| Xyvenra Studio Standard | $9/month or $90/year | 1,000 included DeepSeek V4 Flash AI requests a month |
| Xyvenra All-in | $29/month or $290/year | Code Plus, Cloud Pro, Data Pro, Mobile Starter and Studio Standard ($47.50/month bought one by one) |

Cloud Free sites hold up to 50 pages and 10 MB each. Limits stop the action instead of billing you: there is no overage billing. Checkout is open at https://xyvenra.com/#pricing, the price shown is the total, and no tax is added on top. Every price: https://xyvenra.com/compare/prices. All-in bundle: https://xyvenra.com/all-in. Compare against other tools at https://xyvenra.com/compare.

## Hosted remote (no install)

Each product also has a hosted MCP endpoint with OAuth sign-in: https://xyvenra.com/mcp/cloud, /mcp/data, /mcp/code, /mcp/mobile and /mcp/studio.

## Glama

These plugins are listed on Glama: [LAHutchins91/xyvenra-plugins on Glama](https://glama.ai/mcp/servers/LAHutchins91/xyvenra-plugins).

[![LAHutchins91/xyvenra-plugins MCP server](https://glama.ai/mcp/servers/LAHutchins91/xyvenra-plugins/badges/score.svg)](https://glama.ai/mcp/servers/LAHutchins91/xyvenra-plugins)

On that page you can browse the server's tools and check its quality score, and test the server online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing it.

## License

MIT © 2026 Ouroboros Apps LLC
