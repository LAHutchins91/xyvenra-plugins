// End-to-end: run the committed bundle (what Cursor / Claude Code launch) over stdio
// against a local stand-in for the Xyvenra platform API. No network, no live API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startFakeXyvenra } from './fake-xyvenra.js';
import { FAKE_KEY } from './helpers.js';

const server = resolve(import.meta.dirname, '..', 'dist', 'server.mjs');
const parse = (r: any) => JSON.parse(r.content[0].text);

test('bundled Cloud server: create site, deploy, status, env lifecycle, Free cap', async () => {
  const fake = await startFakeXyvenra(1);
  const client = new Client({ name: 'e2e', version: '0.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env: { PATH: process.env.PATH || '', XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: fake.url }, stderr: 'pipe' }));
  try {
    const created = parse(await client.callTool({ name: 'cloud_create_site', arguments: { name: 'Demo', slug: 'demo' } }));
    const siteId = created.site.id;
    assert.equal(client.getServerVersion()?.version, '0.1.1');
    const plan = parse(await client.callTool({ name: 'cloud_plan', arguments: {} }));
    assert.equal(plan.product, 'cloud');
    assert.equal(plan.usage.deploys_daily.used, null);
    assert.equal(plan.usage.deploys_daily.display, 'not available');

    const capped = await client.callTool({ name: 'cloud_create_site', arguments: { name: 'Two', slug: 'two' } });
    assert.equal(capped.isError, true);
    const deployed = parse(await client.callTool({ name: 'cloud_deploy', arguments: { siteId, html: '<!doctype html><title>x</title><p>hello</p>' } }));
    assert.equal(deployed.deployed, true);
    const status = parse(await client.callTool({ name: 'cloud_status', arguments: {} }));
    assert.equal(status.sites[0].published, true);
    await client.callTool({ name: 'cloud_env_set', arguments: { siteId, name: 'API_TOKEN', value: 'shh-secret' } });
    const listed = await client.callTool({ name: 'cloud_env_list', arguments: { siteId } }) as any;
    assert.ok(!listed.content[0].text.includes('shh-secret'));
    const deleted = parse(await client.callTool({ name: 'cloud_env_delete', arguments: { siteId, name: 'API_TOKEN' } }));
    assert.equal(deleted.deleted, 'API_TOKEN');
    assert.equal(fake.state.env.length, 0);
    const site = parse(await client.callTool({ name: 'cloud_get_site', arguments: { siteId } }));
    assert.match(site.site.html, /hello/);
    assert.ok(fake.state.requests.every(r => r.auth), 'every request carried the platform key');
    assert.ok(fake.state.requests.every(r => r.path === '/api/mcp' || r.path.startsWith('/api/platform/v1/')), 'only platform-key routes were called');
  } finally {
    await client.close();
    await fake.close();
  }
});
