import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloudPlugin } from '../src/plugin.js';
import { BASE, FAKE_KEY, connect, hostedEnvelope } from './helpers.js';

const SITE = '11111111-2222-4333-8444-555555555555';

test('exposes exactly the Cloud tools with annotations', async () => {
  const t = await connect(cloudPlugin, () => ({ body: {} }));
  const { tools } = await t.mcp.listTools();
  assert.deepEqual(tools.map(x => x.name).sort(), ['cloud_create_site', 'cloud_deploy', 'cloud_env_delete', 'cloud_env_list', 'cloud_env_set', 'cloud_env_update', 'cloud_get_site', 'cloud_list_sites', 'cloud_plan', 'cloud_status']);
  for (const tool of tools) assert.equal(typeof tool.annotations?.readOnlyHint, 'boolean', tool.name);
  assert.equal(tools.find(x => x.name === 'cloud_deploy')!.annotations!.destructiveHint, true);
  await t.close();
});

test('cloud_list_sites -> GET /api/platform/v1/projects?product=cloud', async () => {
  const t = await connect(cloudPlugin, () => ({ body: { product: 'cloud', projects: [{ id: SITE, slug: 'demo' }] } }));
  const r = await t.call('cloud_list_sites');
  assert.equal(t.calls[0].method, 'GET');
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/projects?product=cloud`);
  assert.equal(t.calls[0].headers.authorization, `Bearer ${FAKE_KEY}`);
  assert.equal(r.data.projects[0].slug, 'demo');
  await t.close();
});

test('cloud_status keeps only the Cloud slice', async () => {
  const t = await connect(cloudPlugin, () => ({ body: { ownerId: 'x', products: { cloud: { available: 'static' }, data: {} }, sites: [{ id: SITE }], projects: [{ id: 'p' }], freeTier: { a: 1 } } }));
  const r = await t.call('cloud_status');
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/status`);
  assert.deepEqual(Object.keys(r.data).sort(), ['cloud', 'freeTier', 'sites']);
  assert.ok(!('ownerId' in r.data));
  await t.close();
});

test('cloud_create_site posts product cloud and validates the slug locally', async () => {
  const t = await connect(cloudPlugin, () => ({ status: 201, body: { product: 'cloud', site: { id: SITE } } }));
  const ok = await t.call('cloud_create_site', { name: 'Demo', slug: 'demo-site' });
  assert.equal(ok.isError, false);
  assert.deepEqual(t.calls[0].body, { product: 'cloud', name: 'Demo', slug: 'demo-site' });
  const bad = await t.call('cloud_create_site', { name: 'Demo', slug: 'Bad Slug' });
  assert.equal(bad.isError, true);
  assert.equal(t.calls.length, 1);
  await t.close();
});

test('cloud_create_site surfaces Free limits without retrying', async () => {
  const t = await connect(cloudPlugin, () => ({ status: 503, body: { error: 'The site could not be created. You may already have 3 sites or that address may be taken.' } }));
  const r = await t.call('cloud_create_site', { name: 'Demo', slug: 'demo' });
  assert.equal(r.isError, true);
  assert.match(r.data.error, /3 sites/);
  assert.equal(t.calls.length, 1);
  await t.close();
});

test('cloud_get_site uses hosted project get and can omit HTML', async () => {
  const t = await connect(cloudPlugin, req => ({ body: hostedEnvelope(req.body.id, { product: 'cloud', site: { id: SITE, html: '<html>x</html>' }, status: 200 }) }));
  const r = await t.call('cloud_get_site', { siteId: SITE, includeHtml: false });
  assert.equal(t.calls[0].url, `${BASE}/api/mcp`);
  assert.deepEqual(t.calls[0].body.params, { name: 'project', arguments: { action: 'get', product: 'cloud', projectId: SITE } });
  assert.match(r.data.site.html, /omitted/);
  await t.close();
});

test('cloud_deploy sends html, a local file, or a Studio project, exactly one', async () => {
  const t = await connect(cloudPlugin, () => ({ body: { deployed: true, deploymentId: 'd1' } }));
  await t.call('cloud_deploy', { siteId: SITE, html: '<!doctype html><p>hi</p>' });
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/deploy`);
  assert.deepEqual(t.calls[0].body, { siteId: SITE, html: '<!doctype html><p>hi</p>' });
  const dir = await mkdtemp(join(tmpdir(), 'xyv-cloud-'));
  const file = join(dir, 'index.html');
  await writeFile(file, '<!doctype html><p>file</p>');
  await t.call('cloud_deploy', { siteId: SITE, htmlPath: file });
  assert.equal(t.calls[1].body.html, '<!doctype html><p>file</p>');
  const studio = '99999999-2222-4333-8444-555555555555';
  await t.call('cloud_deploy', { siteId: SITE, studioProjectId: studio });
  assert.deepEqual(t.calls[2].body, { siteId: SITE, projectId: studio });
  const none = await t.call('cloud_deploy', { siteId: SITE });
  const both = await t.call('cloud_deploy', { siteId: SITE, html: 'a', studioProjectId: studio });
  const big = await t.call('cloud_deploy', { siteId: SITE, html: 'x'.repeat(180 * 1024 + 1) });
  assert.ok(none.isError && both.isError && big.isError);
  assert.equal(t.calls.length, 3);
  await t.close();
});

test('env list never returns values, and revealSecrets is not a tool argument', async () => {
  const payload = { variables: [{ name: 'API_TOKEN', value: 'hunter2', exposure: 'secret' }, { name: 'PUBLIC_URL', value: 'https://a', exposure: 'public' }] };
  const t = await connect(cloudPlugin, () => ({ body: payload }));
  const { tools } = await t.mcp.listTools();
  const schema = tools.find(x => x.name === 'cloud_env_list')!.inputSchema as { properties?: Record<string, unknown> };
  assert.ok(!('revealSecrets' in (schema.properties || {})));
  const masked = await t.call('cloud_env_list', { siteId: SITE });
  assert.equal(t.calls[0].url, `${BASE}/api/platform/v1/env?product=cloud&projectId=${SITE}`);
  assert.ok(!masked.isError);
  assert.ok(!masked.raw.includes('hunter2'));
  assert.ok(!masked.raw.includes('https://a'));
  assert.match(String(masked.data.variables[0].value), /hidden/);
  assert.match(String(masked.data.variables[1].value), /hidden/);
  let shown: { isError: boolean; raw: string; data: any };
  try { shown = await t.call('cloud_env_list', { siteId: SITE, revealSecrets: true }); }
  catch (error) { shown = { isError: true, raw: String(error), data: {} }; }
  assert.ok(!JSON.stringify(shown).includes('hunter2'));
  assert.ok(!JSON.stringify(shown).includes('https://a'));
  await t.close();
});

test('env set/update use POST/PATCH and delete uses the hosted env_vars tool', async () => {
  const t = await connect(cloudPlugin, req => req.url.endsWith('/api/mcp')
    ? { body: hostedEnvelope(req.body.id, { deleted: 'A', status: 200 }) }
    : { status: req.method === 'POST' ? 201 : 200, body: { variable: { name: 'A', value: 'secretvalue', exposure: 'secret' } } });
  const set = await t.call('cloud_env_set', { siteId: SITE, name: 'A', value: 'secretvalue' });
  assert.equal(t.calls[0].method, 'POST');
  assert.deepEqual(t.calls[0].body, { product: 'cloud', projectId: SITE, name: 'A', value: 'secretvalue' });
  assert.ok(!set.raw.includes('secretvalue'));
  await t.call('cloud_env_update', { siteId: SITE, name: 'A', value: 'v2', exposure: 'public' });
  assert.equal(t.calls[1].method, 'PATCH');
  assert.equal(t.calls[1].body.exposure, 'public');
  const del = await t.call('cloud_env_delete', { siteId: SITE, name: 'A' });
  assert.deepEqual(t.calls[2].body.params, { name: 'env_vars', arguments: { action: 'delete', product: 'cloud', projectId: SITE, name: 'A' } });
  assert.equal(del.data.deleted, 'A');
  await t.close();
});

test('401 from Xyvenra becomes a clear key hint', async () => {
  const t = await connect(cloudPlugin, () => ({ status: 401, body: { error: 'This API key is invalid or has been revoked.' } }));
  const r = await t.call('cloud_list_sites');
  assert.equal(r.isError, true);
  assert.match(r.data.hint, /app\/keys/);
  await t.close();
});
