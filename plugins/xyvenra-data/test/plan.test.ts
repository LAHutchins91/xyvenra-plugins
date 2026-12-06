import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plugin } from './plugin-under-test.js';
import { BASE, FAKE_KEY, connect } from './helpers.js';

const name = plugin.product + '_plan';
const id = '11111111-2222-4333-8444-555555555555';
test('plan is fixed-product read-only and preserves project scopes, unknown counters and real zeros', async () => {
  const unknown = { used: null, limit: 500000000, remaining: null, unavailable: 'meter_not_readable' };
  const zero = { used: 0, limit: 5000000000, remaining: 5000000000, scope: 'project' };
  const usage = plugin.product === 'data'
    ? { projects: [{ projectId: id, name: 'One', databaseBytes: unknown, egress: zero }, { projectId: '22222222-2222-4333-8444-555555555555', name: 'Two', databaseBytes: { used: 15, limit: 500000000, remaining: 499999985 }, egress: unknown }] }
    : { deploys_daily: unknown, sites: { ...zero, scope: 'account' } };
  const payload = { product: plugin.product, plan: 'free', planKey: null, metered: true, usage };
  const original = JSON.stringify(payload);
  const t = await connect(plugin, () => ({ body: payload }));
  try {
    const tool = (await t.mcp.listTools()).tools.find(x => x.name === name)!;
    assert.deepEqual(tool.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    assert.equal(tool.inputSchema.additionalProperties, false);
    const r = await t.call(name);
    assert.equal(r.isError, false);
    assert.equal(t.calls[0].method, 'GET');
    assert.equal(t.calls[0].url, BASE + '/api/platform/v1/plan?product=' + plugin.product);
    assert.equal(t.calls[0].headers.authorization, 'Bearer ' + FAKE_KEY);
    assert.equal(t.calls[0].body, undefined);
    if (plugin.product === 'data') {
      assert.equal(r.data.usage.projects.length, 2);
      assert.equal(r.data.usage.projects[0].projectId, id);
      assert.deepEqual(r.data.usage.projects[0].databaseBytes, { ...unknown, display: 'not available' });
      assert.deepEqual(r.data.usage.projects[0].egress, zero);
      assert.equal(r.data.usage.projects[1].databaseBytes.used, 15);
      assert.deepEqual(r.data.usage.projects[1].egress, { ...unknown, display: 'not available' });
    } else {
      assert.deepEqual(r.data.usage.deploys_daily, { ...unknown, display: 'not available' });
      assert.equal(r.data.usage.sites.used, 0);
      assert.ok(!('display' in r.data.usage.sites));
    }
    assert.equal(JSON.stringify(payload), original);
    for (const args of [{ product: 'code' }, { ownerId: id }, { projectId: id }, { plan: 'paid' }]) {
      assert.equal((await t.call(name, args)).isError, true);
    }
    assert.equal(t.calls.length, 1, 'bad arguments must not reach the API');
  } finally { await t.close(); }
});

test('plan preserves paid null Free limits without claiming unlimited usage', async () => {
  const payload = { product: plugin.product, plan: 'paid', planKey: 'catalog-paid', metered: false,
    usage: { count: { used: 3, limit: null, remaining: null }, inactive: { used: null, limit: null, remaining: null, unavailable: 'free_meter_not_active' } } };
  const t = await connect(plugin, () => ({ body: payload }));
  try {
    const r = await t.call(name);
    assert.equal(r.data.plan, 'paid'); assert.equal(r.data.metered, false);
    assert.deepEqual(r.data.usage.count, payload.usage.count);
    assert.deepEqual(r.data.usage.inactive, { ...payload.usage.inactive, display: 'not available' });
    assert.ok(!r.raw.includes('unlimited'));
  } finally { await t.close(); }
});

test('plan auth, rate and unavailable errors propagate without retries or fabricated usage', async () => {
  for (const status of [401, 403, 429, 503]) {
    const t = await connect(plugin, () => ({ status, body: { error: 'Unavailable', code: 'FREE_PLAN_NOT_READY' }, headers: { 'retry-after': '30' } }));
    try {
      const r = await t.call(name);
      assert.equal(r.isError, true); assert.equal(r.data.status, status);
      assert.equal(r.data.retryAfterSeconds, '30');
      assert.ok(!('usage' in r.data)); assert.equal(t.calls.length, 1);
    } finally { await t.close(); }
  }
});
