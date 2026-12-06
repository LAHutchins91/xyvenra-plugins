// Opt-in, read-only contract check against the live hosted MCP. Run with
// XYVENRA_LIVE_DISCOVERY=1. It sends no key and calls only public tools/list
// discovery, so it cannot read or write account data.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('live /api/mcp still exposes the hosted tools this plugin relies on', { skip: process.env.XYVENRA_LIVE_DISCOVERY !== '1' }, async () => {
  const res = await fetch('https://xyvenra.com/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  assert.equal(res.status, 200);
  const tools = Object.fromEntries(((await res.json()) as any).result.tools.map((t: any) => [t.name, t]));
  for (const name of ['list_projects', 'create_project', 'project', 'deploy', 'env_vars', 'database', 'files', 'export', 'status']) assert.ok(tools[name], name);
  assert.ok(tools.env_vars.inputSchema.properties.action.enum.includes('delete'));
  assert.ok(tools.project.inputSchema.properties.action.enum.includes('get'));
});
