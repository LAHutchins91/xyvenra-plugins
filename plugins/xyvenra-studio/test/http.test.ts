import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpHandler, parseCli } from '../src/runtime.js';
import { plugin } from './plugin-under-test.js';
import { BASE, FAKE_KEY, mockFetch } from './helpers.js';

// Ports other services on the shared box use; never bind them.
const AVOID = new Set([55434, 3941, 11434, 55440, 55441, 55442, 55443, 55444, 55445, 55446, 55447, 55448, 55449, 55461, 55462, 39871]);

async function listen(handler: Parameters<typeof createServer>[1]): Promise<{ server: Server; url: string }> {
  for (;;) {
    const server = createServer(handler);
    await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as AddressInfo;
    if (!AVOID.has(port)) return { server, url: `http://127.0.0.1:${port}` };
    await new Promise(r => server.close(() => r(null)));
  }
}

test('parseCli defaults to stdio on 127.0.0.1', () => {
  assert.deepEqual(parseCli([], {}), { transport: 'stdio', port: 8931, host: '127.0.0.1', allowRemote: false });
  assert.equal(parseCli(['--http', '--port', '9100'], {}).port, 9100);
  assert.equal(parseCli([], { XYVENRA_MCP_TRANSPORT: 'http' }).transport, 'http');
  assert.throws(() => parseCli(['--port', '0'], {}));
  assert.throws(() => parseCli(['--host', '0.0.0.0'], {}), /loopback|--allow-remote/);
  assert.equal(parseCli(['--host', '0.0.0.0', '--allow-remote'], {}).allowRemote, true);
  assert.equal(parseCli(['--host', 'localhost'], {}).host, 'localhost');
});

test('streamable HTTP: lists tools, forwards caller key, rejects missing key and foreign origins', async () => {
  const upstream = mockFetch(() => ({ body: { projects: [] } }));
  const env = { XYVENRA_API_URL: BASE };
  const { server, url } = await listen(createHttpHandler(plugin, env, upstream.fetch));
  try {
    const health = await fetch(`${url}/healthz`);
    assert.equal(health.status, 200);

    const noKey = await fetch(`${url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
    assert.equal(noKey.status, 401);
    assert.ok(!(await noKey.text()).includes('xyv_plat_A'));

    const foreign = await fetch(`${url}/mcp`, { method: 'POST', headers: { origin: 'https://evil.example', authorization: `Bearer ${FAKE_KEY}` }, body: '{}' });
    assert.equal(foreign.status, 403);

    const client = new Client({ name: 'http-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${FAKE_KEY}` } } }));
    const { tools } = await client.listTools();
    assert.ok(tools.length >= 5);
    const listTool = tools.find(t => /_(list_projects|workspace_info)$/.test(t.name))!;
    const res = await client.callTool({ name: listTool.name, arguments: {} }) as { isError?: boolean };
    assert.notEqual(res.isError, true);
    assert.equal(upstream.calls.at(-1)!.headers.authorization, `Bearer ${FAKE_KEY}`);
    assert.ok(upstream.calls.at(-1)!.url.startsWith(`${BASE}/api/platform/v1/projects`));
    await client.close();
  } finally {
    await new Promise(r => server.close(() => r(null)));
  }
});


function rawPost(url: string, headers: Record<string, string>, body = '{}'): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = httpRequest({ hostname: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...headers } }, res => {
      const chunks: Buffer[] = [];
      res.on('data', c => chunks.push(c as Buffer));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

test('HTTP mode rejects a non-local or mismatched Host header', async () => {
  const upstream = mockFetch(() => ({ body: { projects: [] } }));
  const { server, url } = await listen(createHttpHandler(plugin, { XYVENRA_API_URL: BASE }, upstream.fetch));
  try {
    const evilHost = await rawPost(`${url}/mcp`, { host: 'evil.example', authorization: `Bearer ${FAKE_KEY}` });
    assert.equal(evilHost.status, 403);
    const mismatch = await rawPost(`${url}/mcp`, { origin: 'http://localhost', authorization: `Bearer ${FAKE_KEY}` });
    assert.equal(mismatch.status, 403);
    const ok = await rawPost(`${url}/mcp`, { authorization: `Bearer ${FAKE_KEY}` }, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
    assert.notEqual(ok.status, 403);
  } finally {
    await new Promise(r => server.close(() => r(null)));
  }
});
