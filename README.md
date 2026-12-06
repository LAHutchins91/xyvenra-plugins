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

### Without npm: GitHub Releases (v0.1.1)

Every plugin is attached to the [v0.1.1 release](https://github.com/LAHutchins91/xyvenra-plugins/releases/tag/v0.1.1) as an npm-style tarball and as an MCPB bundle. Full SHA-256 values are in `SHA256SUMS.txt` on the release. Node.js 20 or newer is required.

| Plugin | Tarball | MCPB bundle | SHA-256 (tgz / mcpb) |
|---|---|---|---|
| Xyvenra Cloud | [`xyvenra-cloud-mcp-0.1.1.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-cloud-mcp-0.1.1.tgz) | [`xyvenra-cloud-0.1.1.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-cloud-0.1.1.mcpb) | `93b4930c5253ba0f…` / `5b4025ef8f19054c…` |
| Xyvenra Data | [`xyvenra-data-mcp-0.1.1.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-data-mcp-0.1.1.tgz) | [`xyvenra-data-0.1.1.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-data-0.1.1.mcpb) | `5f60a83ce1e21b4d…` / `54579e9bf157c25a…` |
| Xyvenra Code | [`xyvenra-code-mcp-0.1.1.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-code-mcp-0.1.1.tgz) | [`xyvenra-code-0.1.1.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-code-0.1.1.mcpb) | `b697ed6e6d4b04e9…` / `941ba8e07411330f…` |
| Xyvenra Mobile | [`xyvenra-mobile-mcp-0.1.1.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-mobile-mcp-0.1.1.tgz) | [`xyvenra-mobile-0.1.1.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-mobile-0.1.1.mcpb) | `6df0d0848e90c64d…` / `9defd24d3bddde7f…` |
| Xyvenra Studio | [`xyvenra-studio-mcp-0.1.1.tgz`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-studio-mcp-0.1.1.tgz) | [`xyvenra-studio-0.1.1.mcpb`](https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-studio-0.1.1.mcpb) | `7b0a9075df754a76…` / `7163e9ab491e7f60…` |

**Claude Desktop**: open the `.mcpb` file and enter your Xyvenra key when asked, or add it by hand to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "xyvenra-cloud": {
      "command": "npx",
      "args": ["-y", "https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-cloud-mcp-0.1.1.tgz"],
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
      "args": ["-y", "https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-cloud-mcp-0.1.1.tgz"],
      "env": { "XYVENRA_API_KEY": "${env:XYVENRA_API_KEY}" }
    }
  }
}
```

**Any MCP client**: `XYVENRA_API_KEY=xyv_plat_... npx -y https://github.com/LAHutchins91/xyvenra-plugins/releases/download/v0.1.1/xyvenra-<cloud|data|code|mobile|studio>-mcp-0.1.1.tgz`

The five servers are also listed in the official MCP Registry as `io.github.LAHutchins91/xyvenra-<name>`.

Create your key at https://xyvenra.com/app/keys (Node.js 20 or newer required). The key stays in your host's settings. It is never stored in a plugin.

## Pricing

The plugins are free and MIT licensed. Xyvenra products have a Free plan each; paid plans are listed in each plugin's README under "Free vs paid" and at https://xyvenra.com/#pricing. No tax is added on top of listed prices.

## License

MIT © 2026 Ouroboros Apps LLC
