// End-to-end: run the committed bundle over stdio against a local stand-in for the
// Xyvenra platform API. No network, no live API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startFakeXyvenra } from './fake-xyvenra.js';
import { FAKE_KEY } from './helpers.js';

const server = resolve(import.meta.dirname, '..', 'dist', 'server.mjs');
const parse = (r: any) => JSON.parse(r.content[0].text);

test('bundled Data server: project, table, batch insert, filtered query, env delete', async () => {
  const fake = await startFakeXyvenra();
  const client = new Client({ name: 'e2e', version: '0.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env: { PATH: process.env.PATH || '', XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: fake.url }, stderr: 'pipe' }));
  try {
    const projectId = parse(await client.callTool({ name: 'data_create_project', arguments: { name: 'Inventory' } })).project.id;
    assert.equal(client.getServerVersion()?.version, '0.1.1');
    const plan = parse(await client.callTool({ name: 'data_plan', arguments: {} }));
    assert.equal(plan.product, 'data');
    assert.equal(plan.usage.projects[0].projectId, projectId);
    assert.equal(plan.usage.projects[0].databaseBytes.used, null);
    assert.equal(plan.usage.projects[0].databaseBytes.display, 'not available');

    await client.callTool({ name: 'data_create_table', arguments: { projectId, name: 'items', columns: [{ name: 'title', type: 'text', required: true }, { name: 'qty', type: 'number' }] } });
    const tables = parse(await client.callTool({ name: 'data_list_tables', arguments: { projectId } }));
    assert.equal(tables.tables[0].name, 'items');
    await client.callTool({ name: 'data_create_records', arguments: { projectId, tableName: 'items', records: [{ title: 'a', qty: 1 }, { title: 'b', qty: 5 }, { title: 'c', qty: 9 }] } });
    const q = parse(await client.callTool({ name: 'data_query_records', arguments: { projectId, tableName: 'items', filter: 'qty', op: 'greater-than', value: '3' } }));
    assert.deepEqual(q.records.map((r: any) => r.data.title).sort(), ['b', 'c']);
    const refused = await client.callTool({ name: 'data_delete_table', arguments: { projectId, tableName: 'items', confirm: 'nope' } });
    assert.equal(refused.isError, true);
    assert.equal(fake.state.tables.length, 1);
    await client.callTool({ name: 'data_env_set', arguments: { projectId, name: 'DB_URL', value: 'x' } });
    await client.callTool({ name: 'data_env_delete', arguments: { projectId, name: 'DB_URL' } });
    assert.equal(fake.state.env.length, 0);
    assert.ok(fake.state.requests.every(r => r.auth));
    assert.ok(fake.state.requests.every(r => r.path === '/api/mcp' || r.path.startsWith('/api/platform/v1/')));
  } finally {
    await client.close();
    await fake.close();
  }
});
