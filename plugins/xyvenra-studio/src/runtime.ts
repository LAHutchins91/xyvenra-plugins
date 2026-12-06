// Transport runner shared by the Xyvenra Cloud and Xyvenra Data plugins.
// stdio is the default. `--http` (or XYVENRA_MCP_TRANSPORT=http) starts a stateless
// streamable HTTP endpoint at POST /mcp on 127.0.0.1.
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ConfigError, PLATFORM_KEY_PATTERN, XyvenraClient, loadConfig, type FetchLike } from './client.js';

export interface PluginDefinition {
  product: 'cloud' | 'data' | 'code' | 'mobile' | 'studio';
  name: string;
  version: string;
  instructions: string;
  register: (server: McpServer, client: XyvenraClient) => void;
}

export function buildServer(def: PluginDefinition, client: XyvenraClient): McpServer {
  const server = new McpServer({ name: def.name, version: def.version }, { instructions: def.instructions });
  def.register(server, client);
  return server;
}

export interface CliOptions { transport: 'stdio' | 'http'; port: number; host: string; allowRemote: boolean }

function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
}

export function parseCli(argv: string[], env: Record<string, string | undefined>): CliOptions {
  const flag = (name: string) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const transport = argv.includes('--http') || env.XYVENRA_MCP_TRANSPORT === 'http' ? 'http' : 'stdio';
  const port = Number(flag('--port') || env.XYVENRA_MCP_PORT || 8931);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ConfigError('Use a port from 1 to 65535.');
  const host = flag('--host') || env.XYVENRA_MCP_HOST || '127.0.0.1';
  const allowRemote = argv.includes('--allow-remote');
  if (!isLoopbackHost(host) && !allowRemote) throw new ConfigError('Use a loopback --host such as 127.0.0.1, or pass --allow-remote.');
  return { transport, port, host, allowRemote };
}

function bearer(req: IncomingMessage): string | undefined {
  const match = /^Bearer (\S+)$/.exec(String(req.headers.authorization || ''));
  return match && PLATFORM_KEY_PATTERN.test(match[1]) ? match[1] : undefined;
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}

function hostnameOf(value: string, asAbsoluteUrl: boolean): string | undefined {
  try { return new URL(asAbsoluteUrl ? value : `http://${value}`).hostname; } catch { return undefined; }
}

/** Allow a request only from a loopback Host (and Origin, when present), unless --allow-remote was set. */
function requestHostAllowed(req: IncomingMessage, allowRemote: boolean): boolean {
  const hostName = hostnameOf(String(req.headers.host || ''), false);
  if (!hostName) return false;
  if (!allowRemote && !isLoopbackHostname(hostName)) return false;
  const origin = req.headers.origin as string | undefined;
  if (!origin) return true;
  const originHost = hostnameOf(origin, true);
  if (!originHost) return false;
  if (!allowRemote && !isLoopbackHostname(originHost)) return false;
  return originHost === hostName;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * Stateless streamable HTTP handler. Each request gets a fresh server.
 * The caller may send its own `Authorization: Bearer xyv_plat_...`; otherwise XYVENRA_API_KEY is used.
 */
export function createHttpHandler(def: PluginDefinition, env: Record<string, string | undefined>, fetchImpl?: FetchLike, options: { allowRemote?: boolean } = {}) {
  const allowRemote = options.allowRemote === true;
  return async (req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url || '/').split('?')[0];
    if (path === '/healthz' && req.method === 'GET') return sendJson(res, 200, { ok: true, name: def.name, version: def.version });
    if (path !== '/mcp') return sendJson(res, 404, { error: 'Not found. The MCP endpoint is POST /mcp.' });
    if (!requestHostAllowed(req, allowRemote)) return sendJson(res, 403, { error: 'Requests from this host are not allowed.' });
    if (req.method !== 'POST') return sendJson(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. This server is stateless; use POST.' }, id: null });
    let client: XyvenraClient;
    try {
      const config = loadConfig({ ...env, XYVENRA_API_KEY: bearer(req) || env.XYVENRA_API_KEY }, def.product, def.version);
      client = new XyvenraClient(config, fetchImpl);
    } catch (error) {
      res.setHeader('www-authenticate', 'Bearer');
      return sendJson(res, 401, { jsonrpc: '2.0', error: { code: -32001, message: (error as Error).message }, id: null });
    }
    const server = buildServer(def, client);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void transport.close(); void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  };
}

export async function main(def: PluginDefinition, argv = process.argv.slice(2), env: Record<string, string | undefined> = process.env): Promise<void> {
  try {
    const options = parseCli(argv, env);
    if (options.transport === 'http') {
      const http = createHttpServer(createHttpHandler(def, env, undefined, { allowRemote: options.allowRemote }));
      await new Promise<void>((resolve, reject) => { http.once('error', reject); http.listen(options.port, options.host, () => resolve()); });
      process.stderr.write(`${def.name} ${def.version} listening on http://${options.host}:${options.port}/mcp\n`);
      return;
    }
    const client = new XyvenraClient(loadConfig(env, def.product, def.version));
    const server = buildServer(def, client);
    await server.connect(new StdioServerTransport());
  } catch (error) {
    process.stderr.write(`${def.name}: ${error instanceof ConfigError ? error.message : 'failed to start.'}\n`);
    process.exit(1);
  }
}
