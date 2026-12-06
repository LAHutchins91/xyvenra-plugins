import { formatPlan } from './plan.js';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { textResult, toToolResult, type XyvenraClient } from './client.js';

// Every tool maps to a route that accepts a xyv_plat_ platform API key:
//   GET  /api/platform/v1/projects?product=data -> data_list_projects
//   POST /api/platform/v1/projects              -> data_create_project
//   POST /api/platform/v1/database              -> tables, records, queries, change polling
//   GET/POST /api/platform/v1/files             -> data_files_*
//   POST /api/platform/v1/export                -> data_export
//   GET/POST/PATCH /api/platform/v1/env         -> data_env_list / data_env_set / data_env_update
//   POST /api/mcp tools/call env_vars(delete)   -> data_env_delete (DELETE /api/platform/v1/env drops its arguments)

export const MAX_FILE_BYTES = 1_000_000;
const projectId = z.string().uuid().describe('UUID of a Data project this account owns. Find it with data_list_projects.');
const tableName = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/).describe('Table name: a lowercase letter, then up to 47 lowercase letters, numbers, or underscores.');
const recordId = z.string().uuid().describe('Record UUID.');
const fileId = z.string().uuid().describe('File UUID from data_files_list.');
const envName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/).describe('Variable name: 1 to 64 letters, numbers, and underscores, starting with a letter or underscore.');
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

type Variable = { value?: unknown; exposure?: string; [k: string]: unknown };
/** Env values are never returned to the model. Only name, exposure, and a byte-count placeholder are kept. */
export function maskSecrets(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const mask = (v: Variable) => (v && typeof v.value === 'string' ? { ...v, value: `[hidden, ${Buffer.byteLength(v.value, 'utf8')} bytes]` } : v);
  const body = { ...(data as Record<string, unknown>) };
  if (Array.isArray(body.variables)) body.variables = (body.variables as Variable[]).map(mask);
  if (body.variable && typeof body.variable === 'object') body.variable = mask(body.variable as Variable);
  return body;
}

export function registerDataTools(server: McpServer, client: XyvenraClient): void {
  const planInput = z.object({}).strict();
  server.registerTool('data_plan', {
    title: 'Read the Xyvenra Data account plan',
    description: 'Read the authenticated account plan, measured usage and available Free quota. Unreadable meters remain null and display as not available, never zero. Project meters stay under usage.projects[]. Paid null Free limits do not mean unlimited service. No claim, reservation, upgrade or purchase.',
    inputSchema: planInput,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async input => {
    if (!planInput.safeParse(input).success) return textResult({ error: 'Invalid tool arguments.' }, true);
    return toToolResult(await client.platform('GET', 'plan', { query: { product: 'data' } }), formatPlan);
  });

  const db = (body: Record<string, unknown>) => client.platform('POST', 'database', { body });

  server.registerTool('data_list_projects', {
    title: 'List Data projects',
    description: 'Lists the Xyvenra Data projects this account owns (id, name, created_at).',
    inputSchema: {}, annotations: read
  }, async () => toToolResult(await client.platform('GET', 'projects', { query: { product: 'data' } })));

  server.registerTool('data_create_project', {
    title: 'Create a Data project',
    description: 'Creates one Data project. Nothing is charged. If Xyvenra refuses with a Free plan limit, stop and tell the user instead of retrying.',
    inputSchema: { name: z.string().min(1).max(64).describe('Project name, 1 to 64 characters.') },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async ({ name }) => toToolResult(await client.platform('POST', 'projects', { body: { product: 'data', name } })));

  server.registerTool('data_list_tables', {
    title: 'List tables',
    description: 'Lists the tables in one Data project with their column specs and schema version.',
    inputSchema: { projectId }, annotations: read
  }, async args => toToolResult(await db({ action: 'list_tables', ...args })));

  server.registerTool('data_create_table', {
    title: 'Create a table',
    description: 'Creates a table with 1 to 24 typed columns (text, number, boolean, json). Every record also gets id, created_at and updated_at automatically.',
    inputSchema: {
      projectId,
      name: tableName,
      columns: z.array(z.object({
        name: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/).describe('Column name: a lowercase letter, then up to 31 lowercase letters, numbers, or underscores.'),
        type: z.enum(['text', 'number', 'boolean', 'json']),
        required: z.boolean().optional().describe('Records must include this field. Default false.')
      })).min(1).max(24)
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async args => toToolResult(await db({ action: 'create_table', ...args })));

  server.registerTool('data_delete_table', {
    title: 'Delete a table',
    description: 'Deletes a table AND all of its records. Irreversible. Only call after the user explicitly confirms; set confirm to the exact table name.',
    inputSchema: { projectId, tableName, confirm: z.string().describe('Must equal tableName. Guards against accidental deletes.') },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }, async ({ projectId: p, tableName: t, confirm }) => {
    if (confirm !== t) return textResult({ error: 'Nothing was deleted. Set confirm to the exact table name after the user agrees.' }, true);
    return toToolResult(await db({ action: 'delete_table', projectId: p, tableName: t }));
  });

  server.registerTool('data_query_records', {
    title: 'Query records',
    description: 'Safe structured query over one table through the Xyvenra Data API (no raw SQL). Filters, search and sorting apply to the latest 250 records; pages are 1 to 100 rows. Use cursor (from next_cursor) or offset, not both. greater-than/less-than need a number column; boolean columns allow equals, not-equals, is-empty, is-not-empty.',
    inputSchema: {
      projectId, tableName,
      filter: z.string().optional().describe('Column to filter on. Send op (and value, except for empty checks) with it.'),
      op: z.enum(['contains', 'equals', 'not-equals', 'greater-than', 'less-than', 'is-empty', 'is-not-empty']).optional(),
      value: z.string().optional().describe('Filter value as text. Omit for is-empty / is-not-empty.'),
      q: z.string().optional().describe('Case-insensitive text search across record ids and JSON values.'),
      order: z.string().optional().describe('id, created_at (default), updated_at, or field:<column>.'),
      direction: z.enum(['asc', 'desc']).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).max(249).optional(),
      cursor: z.string().optional()
    },
    annotations: read
  }, async args => {
    if (args.offset !== undefined && args.cursor !== undefined) return textResult({ error: 'Use offset or cursor, not both.' }, true);
    if ((args.filter === undefined) !== (args.op === undefined)) return textResult({ error: 'filter and op must be sent together.' }, true);
    return toToolResult(await db({ action: 'list_records', ...args }));
  });

  server.registerTool('data_list_changes', {
    title: 'Poll changed records',
    description: 'Returns records in a table whose updated_at is later than since. This is a poll, not a realtime subscription.',
    inputSchema: { projectId, tableName, since: z.string().datetime({ offset: true }).describe('ISO-8601 timestamp.') },
    annotations: read
  }, async args => toToolResult(await db({ action: 'list_changes', ...args })));

  server.registerTool('data_get_record', {
    title: 'Get a record',
    description: 'Reads one record by id.',
    inputSchema: { projectId, tableName, recordId }, annotations: read
  }, async args => toToolResult(await db({ action: 'get_record', ...args })));

  server.registerTool('data_create_records', {
    title: 'Create records',
    description: 'Inserts one record (data) or a batch of 1 to 250 records (records). Fields must match the table columns; records are at most 16,000 bytes each.',
    inputSchema: {
      projectId, tableName,
      data: z.record(z.string(), z.unknown()).optional().describe('One record object.'),
      records: z.array(z.record(z.string(), z.unknown())).min(1).max(250).optional().describe('Batch of records. Do not also send data.')
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async args => {
    if ((args.data === undefined) === (args.records === undefined)) return textResult({ error: 'Send exactly one of data or records.' }, true);
    return toToolResult(await db({ action: 'create_record', ...args }));
  });

  server.registerTool('data_update_record', {
    title: 'Update a record',
    description: 'Patches fields on one record. Pass expectedUpdatedAt (the updated_at you read) to avoid overwriting someone else\'s change; a mismatch returns 409 and writes nothing.',
    inputSchema: { projectId, tableName, recordId, data: z.record(z.string(), z.unknown()).describe('Field patch.'), expectedUpdatedAt: z.string().optional() },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  }, async args => toToolResult(await db({ action: 'update_record', ...args })));

  server.registerTool('data_delete_record', {
    title: 'Delete a record',
    description: 'Deletes one record. Irreversible; confirm with the user first.',
    inputSchema: { projectId, tableName, recordId },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }, async args => toToolResult(await db({ action: 'delete_record', ...args })));

  server.registerTool('data_files_list', {
    title: 'List private files',
    description: 'Lists private files stored on one Data project.',
    inputSchema: { projectId }, annotations: read
  }, async ({ projectId: p }) => toToolResult(await client.platform('GET', 'files', { query: { projectId: p } })));

  server.registerTool('data_files_upload', {
    title: 'Upload a private file',
    description: 'Uploads one private file (1 MB max; 100 files and 50 MB per account). Provide filePath (read locally by the plugin) or contentBase64.',
    inputSchema: {
      projectId,
      filePath: z.string().optional(),
      contentBase64: z.string().optional(),
      name: z.string().max(180).optional().describe('Display name. Defaults to the file name.'),
      mimeType: z.string().optional().describe('e.g. text/csv, application/json, image/png. Unknown types are stored as application/octet-stream.')
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async ({ projectId: p, filePath, contentBase64, name, mimeType }) => {
    if ((filePath === undefined) === (contentBase64 === undefined)) return textResult({ error: 'Send exactly one of filePath or contentBase64.' }, true);
    let content = contentBase64;
    let displayName = name;
    if (filePath !== undefined) {
      try {
        const info = await stat(filePath);
        if (!info.isFile()) return textResult({ error: 'filePath must point to a file.' }, true);
        if (info.size < 1 || info.size > MAX_FILE_BYTES) return textResult({ error: 'Files must be 1 byte to 1,000,000 bytes.' }, true);
        content = (await readFile(filePath)).toString('base64');
        displayName ||= filePath.split(/[\\/]/).pop();
      } catch { return textResult({ error: 'filePath could not be read.' }, true); }
    }
    return toToolResult(await client.platform('POST', 'files', { body: { action: 'upload', projectId: p, contentBase64: content, ...(displayName ? { name: displayName } : {}), ...(mimeType ? { mimeType } : {}) } }));
  });

  server.registerTool('data_files_download', {
    title: 'Download a private file',
    description: 'Downloads one private file. With savePath the bytes are written to that local path and only metadata is returned; otherwise the base64 content is returned.',
    inputSchema: { projectId, fileId, savePath: z.string().optional() },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async ({ projectId: p, fileId: f, savePath }) => {
    const result = await client.platform('POST', 'files', { body: { action: 'download', projectId: p, fileId: f } });
    if (!result.ok || savePath === undefined) return toToolResult(result);
    const body = result.data as Record<string, any>;
    const b64 = body?.contentBase64 ?? body?.file?.contentBase64;
    if (typeof b64 !== 'string') return textResult({ error: 'Xyvenra did not return file content.' }, true);
    try { await writeFile(savePath, Buffer.from(b64, 'base64'), { flag: 'wx' }); }
    catch { return textResult({ error: 'savePath could not be written (it may already exist).' }, true); }
    const meta = JSON.parse(JSON.stringify(body));
    delete meta.contentBase64; if (meta.file) delete meta.file.contentBase64;
    return textResult({ ...meta, savedTo: savePath });
  });

  server.registerTool('data_files_delete', {
    title: 'Delete a private file',
    description: 'Deletes one private file. Irreversible; confirm with the user first.',
    inputSchema: { projectId, fileId },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }, async ({ projectId: p, fileId: f }) => toToolResult(await client.platform('POST', 'files', { body: { action: 'delete', projectId: p, fileId: f } })));

  server.registerTool('data_export', {
    title: 'Export a Data project',
    description: 'Returns a JSON snapshot of one Data project (tables and records). Read-only.',
    inputSchema: { projectId }, annotations: read
  }, async ({ projectId: p }) => toToolResult(await client.platform('POST', 'export', { body: { product: 'data', projectId: p } })));

  server.registerTool('data_env_list', {
    title: 'List Data env vars',
    description: 'Lists env vars stored for a Data project. Values are never returned; only names, exposure, and a byte count are shown.',
    inputSchema: { projectId }, annotations: read
  }, async ({ projectId: p }) => toToolResult(await client.platform('GET', 'env', { query: { product: 'data', projectId: p } }), d => maskSecrets(d)));

  const value = z.string().max(4096).describe('Text value, at most 4,096 bytes.');
  const exposure = z.enum(['secret', 'public']).optional().describe('secret (default) or public.');
  server.registerTool('data_env_set', {
    title: 'Create a Data env var',
    description: 'Creates one env var on a Data project. Fails if it already exists (use data_env_update).',
    inputSchema: { projectId, name: envName, value, exposure },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async ({ projectId: p, name, value: v, exposure: e }) => toToolResult(await client.platform('POST', 'env', { body: { product: 'data', projectId: p, name, value: v, ...(e ? { exposure: e } : {}) } }), d => maskSecrets(d)));

  server.registerTool('data_env_update', {
    title: 'Update a Data env var',
    description: 'Replaces the value of an existing env var on a Data project.',
    inputSchema: { projectId, name: envName, value, exposure },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }, async ({ projectId: p, name, value: v, exposure: e }) => toToolResult(await client.platform('PATCH', 'env', { body: { product: 'data', projectId: p, name, value: v, ...(e ? { exposure: e } : {}) } }), d => maskSecrets(d)));

  server.registerTool('data_env_delete', {
    title: 'Delete a Data env var',
    description: 'Deletes one env var from a Data project. Irreversible; confirm first.',
    inputSchema: { projectId, name: envName },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  }, async ({ projectId: p, name }) => toToolResult(await client.hostedTool('env_vars', { action: 'delete', product: 'data', projectId: p, name })));
}
