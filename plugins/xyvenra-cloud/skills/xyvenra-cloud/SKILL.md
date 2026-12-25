---
name: xyvenra-cloud
description: Create, deploy and manage Xyvenra Cloud static sites (https://xyvenra.com/sites/<slug>) and their env vars with the xyvenra-cloud MCP tools. Use when the user wants to publish a page or site on Xyvenra Cloud, check whether a deploy landed, or set site env vars.
---

# Xyvenra Cloud

Xyvenra Cloud hosts **static, self-contained HTML pages**. Each site is served at `https://xyvenra.com/sites/<slug>`. There is no Node or server runtime, so don't promise API routes, SSR, or background jobs.

## Setup check

If any tool says `XYVENRA_API_KEY` is missing or invalid, ask the user to create a platform API key at https://xyvenra.com/app/keys and set it in the plugin settings (Cursor: Plugins → Configure; Claude Code: the `XYVENRA_API_KEY` environment variable). Never ask them to paste the key into chat, and never print it.

## Workflow

1. **Find or create the site.** Call `cloud_list_sites`. Reuse an existing site when the name fits. Otherwise call `cloud_create_site` with a `name` and a `slug` (1–48 characters: lowercase letters, numbers, and inner hyphens; reserved words like `www`, `app`, `api`, `docs` and `mcp` are refused).
2. **Build one HTML file.** Inline all CSS and JS and embed small images as data URIs. Keep the page **at or under 500 KB per request**, within your Cloud plan site limit (50 pages and 10 MB on Free, 500 pages and 100 MB on Cloud Pro or All-in). External `https://` assets (fonts, CDNs) are fine.
3. **Deploy.** Call `cloud_deploy` with `siteId` plus exactly one of:
   - `htmlPath` for a local file (preferred for larger pages),
   - `html` for an inline document,
   - `studioProjectId` to publish a saved Xyvenra Studio page.
4. **Confirm.** The deploy returns `deploymentId`, `url` and `standaloneUrl`. Call `cloud_status` and check that the site shows `published: true` with a fresh `updated_at`. Give the user the live URL.

## Env vars

- Use `cloud_env_list`, `cloud_env_set` (new names only), `cloud_env_update` and `cloud_env_delete`.
- `exposure: "secret"` is the default and is **never** written into the page. `exposure: "public"` values are injected into the page on the **next deploy**, both as a JSON bootstrap and through `{{XYVENRA_PUBLIC:NAME}}` placeholders. Redeploy after you change them.
- Env values are never returned. The list, create and update tools only show names, exposure, and a byte count. There is no way to reveal a value through this plugin.
- Never put API keys or passwords in public vars or in the HTML.

## Free plan and errors

- Free accounts have a small site cap. If `cloud_create_site` fails with a Free limit code or "may already have 3 sites", **stop**. Tell the user and suggest reusing a site or upgrading at https://xyvenra.com/pricing. Don't loop through new slugs.
- `429` means 60 requests per minute per key, so wait `retryAfterSeconds`.
- `503` on deploy means the result is unknown. Check `cloud_status` before you retry.
- Ask the user before `cloud_env_delete` or before you overwrite a live page they didn't ask to replace.

## Not available through this plugin (yet)

Custom domains, deployment history and runtime logs, previews and branch previews, revisions and rollback, ZIP uploads, password protection, forms, analytics, cron jobs, and site rename or delete are only available in the Xyvenra dashboard (they use browser sign-in, not a platform key). If the user asks for one, point them to https://xyvenra.com/app/cloud.
