import { formatPlan } from './plan.js';
import { readFile, stat } from 'node:fs/promises';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { textResult, toToolResult, type XyvenraClient } from './client.js';

// Every tool maps to a route that accepts a xyv_plat_ platform API key:
//   GET  /api/platform/v1/status                 -> cloud_status
//   GET  /api/platform/v1/projects?product=cloud -> cloud_list_sites
//   POST /api/platform/v1/projects               -> cloud_create_site
//   POST /api/mcp tools/call project(get)        -> cloud_get_site
//   POST /api/platform/v1/deploy                 -> cloud_deploy
//   GET/POST/PATCH /api/platform/v1/env          -> cloud_env_list / cloud_env_set / cloud_env_update
//   POST /api/mcp tools/call env_vars(delete)    -> cloud_env_delete (DELETE /api/platform/v1/env drops its arguments)

// Per-request input bound. It stays under the 1.1 MB server request body limit;
// the account's Cloud plan site cap is enforced by the server.
export const MAX_HTML_BYTES = 500_000;
const uuid = z.string().uuid();
const siteId = uuid.describe('UUID of a Cloud site this account owns. Find it with cloud_list_sites.');
const envName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/).describe('Variable name: 1 to 64 letters, numbers, and underscores, starting with a letter or underscore.');

type Variable = { name?: string; value?: unknown; exposure?: string; [k: string]: unknown };

/** Env values are never returned to the model. Only name, exposure, and a byte-count placeholder are kept. */
export function maskSecrets(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const mask = (v: Variable) => (v && typeof v.value === 'string' ? { ...v, value: `[hidden, ${Buffer.byteLength(v.value, 'utf8')} bytes]` } : v);
  const body = { ...(data as Record<string, unknown>) };
  if (Array.isArray(body.variables)) body.variables = (body.variables as Variable[]).map(mask);
  if (body.variable && typeof body.variable === 'object') body.variable = mask(body.variable as Variable);
  return body;
}

/** cloud_status: keep the Cloud part of the cross-product status. */
export function cloudOnly(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const d = data as Record<string, unknown>;
  const products = (d.products && typeof d.products === 'object') ? (d.products as Record<string, unknown>).cloud : undefined;
  const pick: Record<string, unknown> = { sites: d.sites ?? [] };
  if (products !== undefined) pick.cloud = products;
  for (const k of ['envVars', 'freeTier', 'paidAvailability']) if (k in d) pick[k] = d[k];
  return pick;
}

async function loadHtml(html: string | undefined, htmlPath: string | undefined): Promise<{ html?: string; error?: string }> {
  if (html !== undefined && htmlPath !== undefined) return { error: 'Send html or htmlPath, not both.' };
  if (htmlPath === undefined) return { html };
  try {
    const info = await stat(htmlPath);
    if (!info.isFile()) return { error: 'htmlPath must point to a file.' };
    if (info.size > MAX_HTML_BYTES) return { error: `The file is ${info.size} bytes. Cloud pages must be 500 KB or smaller per request and self-contained (inline CSS and JS).` };
    return { html: await readFile(htmlPath, 'utf8') };
  } catch {
    return { error: 'htmlPath could not be read.' };
  }
}

export function registerCloudTools(server: McpServer, client: XyvenraClient): void {
  const planInput = z.object({}).strict();
  server.registerTool('cloud_plan', {
    title: 'Read the Xyvenra Cloud account plan',
    description: 'Read the authenticated account plan, measured usage and available Free quota. Unreadable meters remain null and display as not available, never zero. Paid null Free limits do not mean unlimited service. No claim, reservation, upgrade or purchase.',
    inputSchema: planInput,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async input => {
    if (!planInput.safeParse(input).success) return textResult({ error: 'Invalid tool arguments.' }, true);
    return toToolResult(await client.platform('GET', 'plan', { query: { product: 'cloud' } }), formatPlan);
  });

  server.registerTool('cloud_status', {
    title: 'Cloud account status',
    description: 'Read-only snapshot of Xyvenra Cloud for this account: every site with published state and updated_at (use it to confirm a deploy landed), the Cloud capability summary, env var notes, and Free tier info.',
    inputSchema: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async () => toToolResult(await client.platform('GET', 'status'), cloudOnly));

  server.registerTool('cloud_list_sites', {
    title: 'List Cloud sites',
    description: 'Lists the Cloud sites this account owns (id, name, slug, published, created_at, updated_at, public URLs). Use it to find a siteId.',
    inputSchema: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async () => toToolResult(await client.platform('GET', 'projects', { query: { product: 'cloud' } })));

  server.registerTool('cloud_get_site', {
    title: 'Read one Cloud site',
    description: 'Reads one Cloud site this account owns, including its currently published HTML and URLs. Set includeHtml false to skip the page body.',
    inputSchema: { siteId, includeHtml: z.boolean().optional().describe('Include the published HTML. Default true.') },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async ({ siteId: id, includeHtml }) => toToolResult(await client.hostedTool('project', { action: 'get', product: 'cloud', projectId: id }), data => {
    if (includeHtml !== false || !data || typeof data !== 'object') return data;
    const copy = JSON.parse(JSON.stringify(data)) as Record<string, any>;
    for (const holder of [copy, copy.site, copy.project]) if (holder && typeof holder === 'object' && typeof holder.html === 'string') holder.html = `[omitted, ${holder.html.length} characters]`;
    return copy;
  }));

  server.registerTool('cloud_create_site', {
    title: 'Create a Cloud site',
    description: 'Creates one Cloud site. Nothing is deployed or charged. Free accounts have a small site cap; if Xyvenra refuses with a Free limit or "may already have 3 sites", stop and tell the user instead of retrying with new slugs. Reserved slugs (www, app, api, docs, mcp, ...) and taken slugs are errors, never overwrites.',
    inputSchema: {
      name: z.string().min(1).max(64).describe('Display name, 1 to 64 characters.'),
      slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/).describe('Public address, 1 to 48 lowercase letters, numbers, and internal hyphens. The site is served at https://xyvenra.com/sites/<slug>.')
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async ({ name, slug }) => toToolResult(await client.platform('POST', 'projects', { body: { product: 'cloud', name, slug } })));

  server.registerTool('cloud_deploy', {
    title: 'Deploy a Cloud site',
    description: 'Publishes one self-contained HTML page (500 KB max per request, inline CSS/JS; Cloud plan site caps still apply) to a Cloud site and replaces the live page. Provide exactly one of html, htmlPath (a local file read by this plugin), or studioProjectId (send a saved Studio page). Public env vars are written into the page; secret values are not. Returns deploymentId and the live URLs. Cloud is static: there is no Node/server runtime.',
    inputSchema: {
      siteId,
      html: z.string().optional().describe('Complete HTML document.'),
      htmlPath: z.string().optional().describe('Path to a local .html file to publish. Read by the plugin, never uploaded anywhere else.'),
      studioProjectId: uuid.optional().describe('Studio project UUID whose saved page should be published instead of html.')
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  }, async ({ siteId: id, html, htmlPath, studioProjectId }) => {
    const loaded = await loadHtml(html, htmlPath);
    if (loaded.error) return textResult({ error: loaded.error }, true);
    const sources = [loaded.html !== undefined, studioProjectId !== undefined].filter(Boolean).length;
    if (sources !== 1) return textResult({ error: 'Provide exactly one of html, htmlPath, or studioProjectId.' }, true);
    if (loaded.html !== undefined && Buffer.byteLength(loaded.html, 'utf8') > MAX_HTML_BYTES) return textResult({ error: 'Cloud pages must be 500 KB or smaller per request. Inline only what the page needs.' }, true);
    const body: Record<string, unknown> = { siteId: id };
    if (loaded.html !== undefined) body.html = loaded.html; else body.projectId = studioProjectId;
    return toToolResult(await client.platform('POST', 'deploy', { body }));
  });

  server.registerTool('cloud_env_list', {
    title: 'List Cloud env vars',
    description: 'Lists env vars stored for one Cloud site. Values are never returned; only names, exposure, and a byte count are shown.',
    inputSchema: { siteId },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async ({ siteId: id }) => toToolResult(await client.platform('GET', 'env', { query: { product: 'cloud', projectId: id } }), d => maskSecrets(d)));

  const valueSchema = z.string().max(4096).describe('Text value, at most 4,096 bytes.');
  const exposure = z.enum(['secret', 'public']).optional().describe('secret (default) stays out of the page. public is written into the published page as a JSON bootstrap and {{XYVENRA_PUBLIC:NAME}} placeholders on the next deploy.');

  server.registerTool('cloud_env_set', {
    title: 'Create a Cloud env var',
    description: 'Creates one env var for a Cloud site. Fails if the name already exists (use cloud_env_update). Changes reach the live page on the next cloud_deploy.',
    inputSchema: { siteId, name: envName, value: valueSchema, exposure },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async ({ siteId: id, name, value, exposure: ex }) => toToolResult(await client.platform('POST', 'env', { body: { product: 'cloud', projectId: id, name, value, ...(ex ? { exposure: ex } : {}) } }), d => maskSecrets(d)));

  server.registerTool('cloud_env_update', {
    title: 'Update a Cloud env var',
    description: 'Replaces the value (and optionally the exposure) of an existing env var on a Cloud site. Redeploy to apply it to the live page.',
    inputSchema: { siteId, name: envName, value: valueSchema, exposure },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }, async ({ siteId: id, name, value, exposure: ex }) => toToolResult(await client.platform('PATCH', 'env', { body: { product: 'cloud', projectId: id, name, value, ...(ex ? { exposure: ex } : {}) } }), d => maskSecrets(d)));

  server.registerTool('cloud_env_delete', {
    title: 'Delete a Cloud env var',
    description: 'Deletes one stored env var from a Cloud site. This cannot be undone. Confirm with the user first.',
    inputSchema: { siteId, name: envName },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }, async ({ siteId: id, name }) => toToolResult(await client.hostedTool('env_vars', { action: 'delete', product: 'cloud', projectId: id, name })));
}
