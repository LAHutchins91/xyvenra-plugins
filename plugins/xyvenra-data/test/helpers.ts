import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { XyvenraClient, loadConfig, type FetchLike } from '../src/client.js';
import { buildServer, type PluginDefinition } from '../src/runtime.js';

// A syntactically valid but fake platform key. It is never sent anywhere real.
export const FAKE_KEY = 'xyv_plat_' + 'A'.repeat(43);
export const BASE = 'https://xyvenra.test';

export interface Captured { method: string; url: string; headers: Record<string, string>; body: any }

export type Responder = (req: Captured) => { status?: number; body?: unknown; headers?: Record<string, string> };

export function mockFetch(responder: Responder): { fetch: FetchLike; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetch: FetchLike = async (input, init = {}) => {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries((init.headers || {}) as Record<string, string>)) headers[k.toLowerCase()] = v;
    const req: Captured = { method: init.method || 'GET', url: String(input), headers, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(req);
    const out = responder(req);
    return new Response(out.body === undefined ? '' : JSON.stringify(out.body), { status: out.status ?? 200, headers: { 'content-type': 'application/json', ...(out.headers || {}) } });
  };
  return { fetch, calls };
}

/** JSON-RPC tools/call envelope like lib/platform/mcp.js returns. */
export function hostedEnvelope(id: number, payload: Record<string, unknown>) {
  const isError = Boolean(payload.error) && typeof payload.status === 'number' && payload.status >= 400;
  return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }], isError } };
}

export async function connect(def: PluginDefinition, responder: Responder) {
  const { fetch, calls } = mockFetch(responder);
  const client = new XyvenraClient(loadConfig({ XYVENRA_API_KEY: FAKE_KEY, XYVENRA_API_URL: BASE }, def.product, def.version), fetch);
  const server = buildServer(def, client);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(a), mcp.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await mcp.callTool({ name, arguments: args }) as { content: Array<{ text: string }>; isError?: boolean };
    const raw = res.content[0].text;
    let data: any;
    try { data = JSON.parse(raw); } catch { data = { text: raw }; }
    return { isError: res.isError === true, data, raw };
  };
  return { mcp, call, calls, close: async () => { await mcp.close(); await server.close(); } };
}
