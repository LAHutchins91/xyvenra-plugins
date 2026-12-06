import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigError, XyvenraClient, loadConfig, normalizeBaseUrl, redactTokens, toToolResult, validateApiKey } from '../src/client.js';
import { BASE, FAKE_KEY, hostedEnvelope, mockFetch } from './helpers.js';

test('config requires a xyv_plat_ key and never echoes it', () => {
  assert.throws(() => validateApiKey(undefined), ConfigError);
  assert.throws(() => validateApiKey('xyv_data_' + 'A'.repeat(43)), /xyv_plat_/);
  try { validateApiKey('xyv_plat_short'); } catch (e) { assert.ok(!(e as Error).message.includes('xyv_plat_short')); }
  assert.equal(validateApiKey(` ${FAKE_KEY} `), FAKE_KEY);
});

test('base URL defaults to xyvenra.com, requires https except loopback, rejects credentials', () => {
  assert.equal(normalizeBaseUrl(undefined), 'https://xyvenra.com');
  assert.equal(normalizeBaseUrl('http://127.0.0.1:3000/x'), 'http://127.0.0.1:3000');
  assert.throws(() => normalizeBaseUrl('http://evil.example'), ConfigError);
  assert.throws(() => normalizeBaseUrl('https://u:p@xyvenra.com'), ConfigError);
  assert.equal(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: '${XYVENRA_API_URL}' }, 'cloud', '0.1.0').baseUrl, 'https://xyvenra.com');
  assert.throws(() => loadConfig({ XYVENRA_API_KEY: '${XYVENRA_API_KEY}' }, 'cloud', '0.1.0'), /Set XYVENRA_API_KEY/);
  assert.equal(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_TIMEOUT_MS: '5' }, 'cloud', '0.1.0').timeoutMs, 30000);
});

test('platform requests send Bearer auth, JSON body, and no redirects', async () => {
  const { fetch, calls } = mockFetch(() => ({ body: { ok: true } }));
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'cloud', '0.1.0'), fetch);
  const r = await c.platform('POST', 'projects', { body: { a: 1 } });
  assert.equal(r.ok, true);
  assert.equal(calls[0].url, `${BASE}/api/platform/v1/projects`);
  assert.equal(calls[0].headers.authorization, `Bearer ${FAKE_KEY}`);
  assert.equal(calls[0].headers['content-type'], 'application/json');
  assert.deepEqual(calls[0].body, { a: 1 });
  await assert.rejects(c.platform('GET', '../admin'), /Invalid platform route/);
});

test('hosted tool unwraps the JSON-RPC envelope and maps status', async () => {
  const { fetch, calls } = mockFetch(req => ({ body: hostedEnvelope(req.body.id, { error: 'Site not found.', status: 404 }) }));
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'cloud', '0.1.0'), fetch);
  const r = await c.hostedTool('project', { action: 'get' });
  assert.equal(calls[0].url, `${BASE}/api/mcp`);
  assert.equal(calls[0].body.method, 'tools/call');
  assert.equal(r.ok, false);
  assert.equal(r.status, 404);
});

test('responses are scrubbed of anything token-shaped', async () => {
  const leaked = 'xyv_cloud_' + 'b'.repeat(43);
  assert.equal(redactTokens({ a: [`key ${leaked}`] }).a[0], 'key [redacted]');
  const { fetch } = mockFetch(() => ({ body: { echo: FAKE_KEY } }));
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'data', '0.1.0'), fetch);
  const r = await c.platform('GET', 'status');
  assert.ok(!JSON.stringify(r.data).includes(FAKE_KEY));
});

test('network failure and timeouts become readable errors', async () => {
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'data', '0.1.0'), async () => { throw new TypeError('boom'); });
  const r = await c.platform('GET', 'status');
  assert.equal(r.status, 0);
  assert.match(String((r.data as any).error), /could not be reached/);
});

test('tool errors carry server message, hints, Free plan guidance and Retry-After', () => {
  const free = toToolResult({ ok: false, status: 403, data: { error: 'Free limit reached.', code: 'FREE_LIMIT_REACHED', limit: 1 } });
  assert.equal(free.isError, true);
  const body = JSON.parse(free.content[0].text);
  assert.equal(body.code, 'FREE_LIMIT_REACHED');
  assert.match(body.freePlan, /Do not retry/);
  assert.equal(body.limit, 1);
  const limited = JSON.parse(toToolResult({ ok: false, status: 429, data: { error: 'slow' }, retryAfter: '7' }).content[0].text);
  assert.equal(limited.retryAfterSeconds, '7');
});

test('the timeout also covers a response body that stalls after headers', async () => {
  let aborted = false;
  // Like undici, the body stream errors when the signal given to fetch() aborts.
  const stalled = async (_: string, init?: RequestInit) => new Response(new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode('{"partial":'));
      init?.signal?.addEventListener('abort', () => { aborted = true; c.error(new Error('aborted')); }, { once: true });
    }
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE, XYVENRA_TIMEOUT_MS: '1000' }, 'cloud', '0.1.0'), stalled);
  const started = Date.now();
  const r = await c.platform('GET', 'status');
  assert.equal(r.ok, false);
  assert.equal(r.status, 0);
  assert.match(String((r.data as any).error), /did not answer within 1000 ms/);
  assert.ok(Date.now() - started < 5000);
  assert.equal(aborted, true, 'the same signal passed to fetch() was aborted, ending the body stream');
});

test('the timeout covers a request that never gets headers', async () => {
  const hang = (_: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE, XYVENRA_TIMEOUT_MS: '1000' }, 'cloud', '0.1.0'), hang);
  const r = await c.platform('GET', 'status');
  assert.match(String((r.data as any).error), /did not answer/);
});

test('hostedTool fails closed on malformed JSON-RPC responses', async () => {
  const text = (t: string, extra: Record<string, unknown> = {}) => ({ content: [{ type: 'text', text: t }], ...extra });
  const cases: Array<[string, (id: number) => unknown]> = [
    ['empty object', () => ({})],
    ['null body', () => null],
    ['wrong jsonrpc', id => ({ jsonrpc: '1.0', id, result: text('{"a":1}') })],
    ['id mismatch', id => ({ jsonrpc: '2.0', id: id + 1, result: text('{"a":1}') })],
    ['missing result', id => ({ jsonrpc: '2.0', id })],
    ['no content', id => ({ jsonrpc: '2.0', id, result: {} })],
    ['no text item', id => ({ jsonrpc: '2.0', id, result: { content: [{ type: 'image', data: 'x' }] } })],
    ['non-JSON text', id => ({ jsonrpc: '2.0', id, result: text('not json') })],
    ['array text', id => ({ jsonrpc: '2.0', id, result: text('[1,2]') })],
    ['null text', id => ({ jsonrpc: '2.0', id, result: text('null') })],
    ['bad isError type', id => ({ jsonrpc: '2.0', id, result: text('{"a":1}', { isError: 'yes' }) })],
    ['bad status', id => ({ jsonrpc: '2.0', id, result: text('{"status":"200"}') })],
    ['isError without details', id => ({ jsonrpc: '2.0', id, result: text('oops', { isError: true }) })],
    ['jsonrpc error', id => ({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Unsupported method' } })]
  ];
  for (const [label, make] of cases) {
    const { fetch } = mockFetch(req => ({ body: make(req.body.id) }));
    const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'cloud', '0.1.0'), fetch);
    const r = await c.hostedTool('project', {});
    assert.equal(r.ok, false, label);
    assert.ok(r.status >= 400, label);
    assert.equal(typeof (r.data as any).error, 'string', label);
  }
});

test('hostedTool accepts a well-formed result and honours isError and status', async () => {
  const run = async (payload: Record<string, unknown>, isError?: boolean) => {
    const { fetch } = mockFetch(req => ({ body: { jsonrpc: '2.0', id: req.body.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }], ...(isError === undefined ? {} : { isError }) } } }));
    return new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'cloud', '0.1.0'), fetch).hostedTool('project', {});
  };
  const good = await run({ site: { id: 'x' }, status: 200 }, false);
  assert.deepEqual([good.ok, good.status, good.data], [true, 200, { site: { id: 'x' } }]);
  const err = await run({ error: 'Site not found.', status: 404 }, true);
  assert.deepEqual([err.ok, err.status], [false, 404]);
  const errNoStatus = await run({ error: 'Bad.' }, true);
  assert.deepEqual([errNoStatus.ok, errNoStatus.status], [false, 400]);
  const okNoStatus = await run({ deleted: 'A' });
  assert.deepEqual([okNoStatus.ok, okNoStatus.status], [true, 200]);
});

test('platform treats empty, malformed, or non-object 2xx bodies as 502 failures', async () => {
  const cases: Array<[string, BodyInit | null]> = [
    ['empty body', ''],
    ['non-JSON text', 'not json'],
    ['JSON null', 'null'],
    ['JSON array', '[1,2]'],
    ['JSON string', '"oops"']
  ];
  for (const [label, body] of cases) {
    const response = new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'cloud', '0.1.0'), async () => response);
    const r = await c.platform('GET', 'projects');
    assert.equal(r.ok, false, label);
    assert.equal(r.status, 502, label);
    const tool = toToolResult(r);
    assert.equal(tool.isError, true, label);
    assert.match(JSON.parse(tool.content[0].text).error, /empty or malformed response/, label);
  }
});

test('oversized response bodies fail closed without buffering the whole body', async () => {
  const cap = 1024;
  const chunk = new Uint8Array(256).fill(0x61);
  let pulled = 0;
  let cancelled = false;
  const oversized = async () => new Response(new ReadableStream({
    pull(controller) {
      pulled += chunk.byteLength;
      controller.enqueue(chunk);
    },
    cancel() { cancelled = true; }
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'cloud', '0.1.0'), oversized, cap);
  const r = await c.platform('GET', 'projects');
  assert.equal(r.ok, false);
  assert.equal(r.status, 502);
  assert.match(String((r.data as any).error), /too large/);
  const tool = toToolResult(r);
  assert.equal(tool.isError, true);
  assert.equal(cancelled, true);
  assert.ok(pulled < 8 * 1024, `must stop well before buffering a large body, pulled ${pulled}`);
});

test('a Content-Length over the cap is rejected without reading the body', async () => {
  const cap = 1024;
  let pulled = 0;
  let cancelled = false;
  const oversized = async () => new Response(new ReadableStream({
    pull(controller) {
      const chunk = new Uint8Array(256).fill(0x61);
      pulled += chunk.byteLength;
      controller.enqueue(chunk);
    },
    cancel() { cancelled = true; }
  }), { status: 200, headers: { 'content-type': 'application/json', 'content-length': '10485760' } });
  const c = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, 'cloud', '0.1.0'), oversized, cap);
  const r = await c.platform('GET', 'projects');
  assert.equal(r.ok, false);
  assert.equal(r.status, 502);
  assert.match(String((r.data as any).error), /too large/);
  assert.equal(toToolResult(r).isError, true);
  assert.ok(pulled < cap, `must not read the declared 10 MiB body, pulled ${pulled}`);
  assert.equal(cancelled, true);
});
