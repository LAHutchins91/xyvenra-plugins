# Xyvenra plugins by Ouroboros

![Xyvenra](public/brand/xyvenra-mark.svg)

Five MCP plugins for [Xyvenra](https://xyvenra.com), for Cursor, Claude Code and any MCP client. Each plugin is a small local MCP server (stdio, optional loopback HTTP) that uses your own Xyvenra platform API key. This repository holds only the plugin client packages. No server code.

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

Export `XYVENRA_API_KEY` in the shell that starts Claude Code.

**Cursor**: add this repository as a plugin marketplace (or copy a plugin folder to `~/.cursor/plugins/local/`), then set `XYVENRA_API_KEY` under Plugins, Configure.

Create your key at https://xyvenra.com/app/keys (Node.js 20 or newer required). The key stays in your host's settings. It is never stored in a plugin.

## Pricing

The plugins are free and MIT licensed. Xyvenra products have a Free plan each; paid plans are listed in each plugin's README under "Free vs paid" and at https://xyvenra.com/#pricing. No tax is added on top of listed prices.

## License

MIT © 2026 Ouroboros Apps LLC
