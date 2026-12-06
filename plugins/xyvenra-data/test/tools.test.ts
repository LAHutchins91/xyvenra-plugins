import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dataPlugin } from '../src/plugin.js';
import { BASE, FAKE_KEY, connect, hostedEnvelope } from './helpers.js';

const P = '11111111-2222-4333-8444-555555555555';
const R = '22222222-2222-4333-8444-555555555555';
const F = '33333333-2222-4333-8444-555555555555';

test('exposes exactly the Data tools with annotations', async () => {
  const t = await connect(dataPlugin, () => ({ body: {} }));
  const { tools } = await t.mcp.listTools();
  assert.deepEqual(tools.map(x => x.name).sort(), [
    'data_create_project', 'data_create_records', 'data_create_table', 'data_delete_record', 'data_delete_table',
    'data_env_delete', 'data_env_list', 'data_env_set', 'data_env_update', 'data_export',
    'data_files_delete', 'data_files_download', 'data_files_list', 'data_files_upload',
    'data_get_record', 'data_list_changes', 'data_list_projects', 'data_list_tables', 'data_plan', 'data_query_records', 'data_update_record'
  ]);
  for (const tool of tools) assert.equal(typeof tool.annotations?.destructiveHint, 'boolean', tool.name);
  for (const name of ['data_delete_table', 'data_delete_record', 'data_files_delete', 'data_env_delete']) assert.equal(tools.find(x => x.name === name)!.annotations!.destructiveHint, true);
  const download = tools.find(x => x.name === 'data_files_download')!;
  assert.equal(download.annotations!.readOnlyHint, false);
  assert.equal(download.annotations!.idempotentHint, false);
  await t.close();
});

test('projects list and create', async () => {
  const t = await connect(dataPlugin, req => ({ status: req.method === 'POST' ? 201 : 200, body: { product: 'data', projects: [] } }));
  await t.call('data_list_projects');
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/projects?product=data`);
  assert.equal(t.calls[0].headers.authorization, `Bearer ${FAKE_KEY}`);
  await t.call('data_create_project', { name: 'Inventory' });
  assert.deepEqual(t.calls[1].body, { product: 'data', name: 'Inventory' });
  await t.close();
});

test('table tools map to database actions', async () => {
  const t = await connect(dataPlugin, () => ({ body: { tables: [] } }));
  await t.call('data_list_tables', { projectId: P });
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/database`);
  assert.deepEqual(t.calls[0].body, { action: 'list_tables', projectId: P });
  await t.call('data_create_table', { projectId: P, name: 'items', columns: [{ name: 'title', type: 'text', required: true }] });
  assert.equal(t.calls[1].body.action, 'create_table');
  assert.equal(t.calls[1].body.columns[0].type, 'text');
  const badType = await t.call('data_create_table', { projectId: P, name: 'items', columns: [{ name: 'x', type: 'date' }] });
  assert.equal(badType.isError, true);
  assert.equal(t.calls.length, 2);
  await t.close();
});

test('delete table requires an exact confirm', async () => {
  const t = await connect(dataPlugin, () => ({ body: { deleted: true } }));
  const refused = await t.call('data_delete_table', { projectId: P, tableName: 'items', confirm: 'yes' });
  assert.equal(refused.isError, true);
  assert.equal(t.calls.length, 0);
  await t.call('data_delete_table', { projectId: P, tableName: 'items', confirm: 'items' });
  assert.deepEqual(t.calls[0].body, { action: 'delete_table', projectId: P, tableName: 'items' });
  await t.close();
});

test('query records forwards filters and enforces pairing rules locally', async () => {
  const t = await connect(dataPlugin, () => ({ body: { records: [], next_cursor: null } }));
  await t.call('data_query_records', { projectId: P, tableName: 'items', filter: 'qty', op: 'greater-than', value: '3', order: 'field:qty', direction: 'desc', limit: 10 });
  assert.deepEqual(t.calls[0].body, { action: 'list_records', projectId: P, tableName: 'items', filter: 'qty', op: 'greater-than', value: '3', order: 'field:qty', direction: 'desc', limit: 10 });
  const both = await t.call('data_query_records', { projectId: P, tableName: 'items', offset: 0, cursor: 'c'.repeat(40) });
  const half = await t.call('data_query_records', { projectId: P, tableName: 'items', filter: 'qty' });
  const tooBig = await t.call('data_query_records', { projectId: P, tableName: 'items', limit: 500 });
  assert.ok(both.isError && half.isError && tooBig.isError);
  assert.equal(t.calls.length, 1);
  await t.close();
});

test('record CRUD and change polling', async () => {
  const t = await connect(dataPlugin, () => ({ body: { record: { id: R } } }));
  await t.call('data_get_record', { projectId: P, tableName: 'items', recordId: R });
  await t.call('data_create_records', { projectId: P, tableName: 'items', records: [{ title: 'a' }, { title: 'b' }] });
  await t.call('data_update_record', { projectId: P, tableName: 'items', recordId: R, data: { title: 'c' }, expectedUpdatedAt: '2026-12-05T00:00:00Z' });
  await t.call('data_delete_record', { projectId: P, tableName: 'items', recordId: R });
  await t.call('data_list_changes', { projectId: P, tableName: 'items', since: '2026-12-05T00:00:00Z' });
  assert.deepEqual(t.calls.map(c => c.body.action), ['get_record', 'create_record', 'update_record', 'delete_record', 'list_changes']);
  assert.equal(t.calls[1].body.records.length, 2);
  assert.equal(t.calls[2].body.expectedUpdatedAt, '2026-12-05T00:00:00Z');
  const neither = await t.call('data_create_records', { projectId: P, tableName: 'items' });
  assert.equal(neither.isError, true);
  await t.close();
});

test('409 conflict is reported with a re-read hint', async () => {
  const t = await connect(dataPlugin, () => ({ status: 409, body: { error: 'This record changed.' } }));
  const r = await t.call('data_update_record', { projectId: P, tableName: 'items', recordId: R, data: { a: 1 }, expectedUpdatedAt: 'x' });
  assert.equal(r.isError, true);
  assert.match(r.data.hint, /Re-read/);
  await t.close();
});

test('files: list, upload from path, download to path, delete', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'xyv-data-'));
  const src = join(dir, 'notes.csv');
  await writeFile(src, 'a,b\n1,2\n');
  const t = await connect(dataPlugin, req => {
    if (req.method === 'GET') return { body: { files: [] } };
    if (req.body.action === 'download') return { body: { file: { id: F, name: 'notes.csv' }, contentBase64: Buffer.from('a,b\n1,2\n').toString('base64') } };
    return { status: 201, body: { file: { id: F } } };
  });
  await t.call('data_files_list', { projectId: P });
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/files?projectId=${P}`);
  await t.call('data_files_upload', { projectId: P, filePath: src, mimeType: 'text/csv' });
  assert.deepEqual(t.calls[1].body, { action: 'upload', projectId: P, contentBase64: Buffer.from('a,b\n1,2\n').toString('base64'), name: 'notes.csv', mimeType: 'text/csv' });
  const out = join(dir, 'copy.csv');
  const dl = await t.call('data_files_download', { projectId: P, fileId: F, savePath: out });
  assert.equal(await readFile(out, 'utf8'), 'a,b\n1,2\n');
  assert.ok(!('contentBase64' in dl.data));
  const again = await t.call('data_files_download', { projectId: P, fileId: F, savePath: out });
  assert.equal(again.isError, true, 'never overwrites an existing local file');
  await t.call('data_files_delete', { projectId: P, fileId: F });
  assert.deepEqual(t.calls.at(-1)!.body, { action: 'delete', projectId: P, fileId: F });
  await t.close();
});

test('export and env tools', async () => {
  const t = await connect(dataPlugin, req => req.url.endsWith('/api/mcp')
    ? { body: hostedEnvelope(req.body.id, { deleted: 'DB_URL', status: 200 }) }
    : { body: { variables: [{ name: 'DB_URL', value: 'postgres://secret', exposure: 'secret' }] } });
  await t.call('data_export', { projectId: P });
  assert.deepEqual(t.calls[0].body, { product: 'data', projectId: P });
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/export`);
  const { tools } = await t.mcp.listTools();
  const schema = tools.find(x => x.name === 'data_env_list')!.inputSchema as { properties?: Record<string, unknown> };
  assert.ok(!('revealSecrets' in (schema.properties || {})));
  const list = await t.call('data_env_list', { projectId: P });
  assert.ok(!list.raw.includes('postgres://secret'));
  assert.match(String(list.data.variables[0].value), /hidden/);
  let shown: { isError: boolean; raw: string; data: any };
  try { shown = await t.call('data_env_list', { projectId: P, revealSecrets: true }); }
  catch (error) { shown = { isError: true, raw: String(error), data: {} }; }
  assert.ok(!JSON.stringify(shown).includes('postgres://secret'));
  await t.call('data_env_set', { projectId: P, name: 'DB_URL', value: 'x' });
  await t.call('data_env_update', { projectId: P, name: 'DB_URL', value: 'y' });
  await t.call('data_env_delete', { projectId: P, name: 'DB_URL' });
  assert.deepEqual(t.calls.slice(-3).map(c => c.method), ['POST', 'PATCH', 'POST']);
  assert.equal(t.calls.at(-1)!.body.params.arguments.action, 'delete');
  await t.close();
});

test('Free plan refusal is flagged so agents stop', async () => {
  const t = await connect(dataPlugin, () => ({ status: 402, body: { error: 'Free plan limit reached.', code: 'FREE_LIMIT_REACHED' } }));
  const r = await t.call('data_create_project', { name: 'x' });
  assert.equal(r.isError, true);
  assert.match(r.data.freePlan, /Do not retry/);
  await t.close();
});
