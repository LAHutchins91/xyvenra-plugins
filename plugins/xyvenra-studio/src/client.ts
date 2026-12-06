// Xyvenra platform API client shared by the Xyvenra Cloud and Xyvenra Data plugins.
// It only calls routes that accept a user's platform API key (xyv_plat_):
//   - REST:   /api/platform/v1/*   (lib/platform/http.js, handlePlatformToolRequest)
//   - JSON-RPC tools/call on /api/mcp (lib/platform/mcp.js), for actions the REST
//     routes cannot express (for example env var delete and reading one Cloud site).
// The key is read from the environment and is never logged or echoed back.

export const PLATFORM_KEY_PATTERN = /^xyv_plat_[A-Za-z0-9_-]{43}$/;
export const DEFAULT_BASE_URL = 'https://xyvenra.com';
export const DEFAULT_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const TOKEN_LIKE = /xyv_(?:plat|cloud|data|user|mcp)_[A-Za-z0-9_-]{20,}/g;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface XyvenraConfig {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  userAgent: string;
}

export interface ApiResult {
  ok: boolean;
  status: number;
  data: unknown;
  retryAfter?: string;
}

export class ConfigError extends Error {}

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

export function normalizeBaseUrl(value: string | undefined): string {
  const raw = (value || '').trim() || DEFAULT_BASE_URL;
  let url: URL;
  try { url = new URL(raw); } catch { throw new ConfigError('XYVENRA_API_URL must be a full URL such as https://xyvenra.com.'); }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback(url.hostname))) {
    throw new ConfigError('XYVENRA_API_URL must use https (plain http is allowed only for localhost).');
  }
  if (url.username || url.password) throw new ConfigError('XYVENRA_API_URL must not contain credentials.');
  return url.origin;
}

export function validateApiKey(value: string | undefined): string {
  const key = (value || '').trim();
  if (!key) throw new ConfigError('Set XYVENRA_API_KEY to a Xyvenra platform API key (create one at https://xyvenra.com/app/keys).');
  if (!PLATFORM_KEY_PATTERN.test(key)) throw new ConfigError('XYVENRA_API_KEY is not a Xyvenra platform API key. It should start with xyv_plat_.');
  return key;
}

/** Plugin hosts may pass an unexpanded placeholder such as "${XYVENRA_API_URL}" when a variable is unset. */
function setting(value: string | undefined): string | undefined {
  const v = (value || '').trim();
  return !v || /^\$\{[^}]*\}$/.test(v) ? undefined : v;
}

export function loadConfig(env: Record<string, string | undefined>, product: string, version: string): XyvenraConfig {
  const timeout = Number(env.XYVENRA_TIMEOUT_MS || 30_000);
  return {
    apiKey: validateApiKey(setting(env.XYVENRA_API_KEY)),
    baseUrl: normalizeBaseUrl(setting(env.XYVENRA_API_URL)),
    timeoutMs: Number.isFinite(timeout) && timeout >= 1_000 && timeout <= 120_000 ? timeout : 30_000,
    userAgent: `xyvenra-${product}-mcp/${version}`
  };
}

/** Replace anything that looks like a Xyvenra credential before it reaches a model or a log. */
export function redactTokens<T>(value: T): T {
  if (typeof value === 'string') return value.replace(TOKEN_LIKE, '[redacted]') as unknown as T;
  if (Array.isArray(value)) return value.map(item => redactTokens(item)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = redactTokens(v);
    return out as T;
  }
  return value;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength; }
  return out;
}

/** Read a response body in chunks and fail closed once it exceeds maxBytes, without buffering the rest. */
async function readBodyCapped(response: Response, maxBytes: number, signal: AbortSignal): Promise<{ text: string } | { tooLarge: true }> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    try { await response.body?.cancel(); } catch { /* already closed */ }
    return { tooLarge: true };
  }
  const body = response.body;
  if (!body) return { text: '' };
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  const abortError = Object.assign(new Error('timeout'), { name: 'AbortError' });
  const onAbort = () => { void reader.cancel().catch(() => undefined); };
  if (signal.aborted) { onAbort(); throw abortError; }
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw abortError;
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        try { await reader.cancel(); } catch { /* ignore */ }
        return { tooLarge: true };
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener('abort', onAbort);
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  return { text: new TextDecoder().decode(concatBytes(chunks)) };
}

export class XyvenraClient {
  private requestId = 0;
  private readonly maxResponseBytes: number;
  constructor(private readonly config: XyvenraConfig, private readonly fetchImpl: FetchLike = globalThis.fetch.bind(globalThis), maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES) {
    this.maxResponseBytes = Number.isFinite(maxResponseBytes) && maxResponseBytes >= 1 ? Math.floor(maxResponseBytes) : DEFAULT_MAX_RESPONSE_BYTES;
  }

  get baseUrl(): string { return this.config.baseUrl; }

  private headers(json: boolean): Record<string, string> {
    return {
      authorization: `Bearer ${this.config.apiKey}`,
      accept: 'application/json',
      'user-agent': this.config.userAgent,
      ...(json ? { 'content-type': 'application/json' } : {})
    };
  }

  private async send(url: string, init: RequestInit): Promise<ApiResult> {
    // One deadline covers the whole exchange: connecting, headers, and reading the body.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    const timedOut = { ok: false, status: 0, data: { error: `Xyvenra did not answer within ${this.config.timeoutMs} ms.` } };
    let response: Response;
    let text: string;
    try {
      try {
        response = await this.fetchImpl(url, { ...init, signal: controller.signal, redirect: 'error' });
      } catch {
        return controller.signal.aborted ? timedOut : { ok: false, status: 0, data: { error: 'Xyvenra could not be reached. Check your network and XYVENRA_API_URL.' } };
      }
      try {
        const body = await readBodyCapped(response, this.maxResponseBytes, controller.signal);
        if ('tooLarge' in body) return { ok: false, status: 502, data: { error: 'Xyvenra returned a response that was too large.' } };
        text = body.text;
      } catch {
        // fetch() received controller.signal, so aborting it also tears down the body stream.
        if (controller.signal.aborted) return timedOut;
        return { ok: false, status: response.status || 0, data: { error: 'The Xyvenra response could not be read.' } };
      }
    } finally {
      clearTimeout(timer);
    }
    let data: unknown = null;
    let malformed = !text;
    if (text) {
      try { data = JSON.parse(text); } catch { malformed = true; data = { error: `Xyvenra returned a non-JSON response (HTTP ${response.status}).` }; }
    }
    const retryAfter = response.headers.get('retry-after') || undefined;
    // 2xx with an empty, non-JSON, or non-object body must not look like success to toToolResult.
    if (response.ok && (malformed || !isPlainObject(data))) {
      return { ok: false, status: 502, data: { error: 'Xyvenra returned an empty or malformed response' }, ...(retryAfter ? { retryAfter } : {}) };
    }
    return { ok: response.ok, status: response.status, data: redactTokens(data), ...(retryAfter ? { retryAfter } : {}) };
  }

  /** Call a /api/platform/v1 route. */
  async platform(method: 'GET' | 'POST' | 'PATCH', route: string, options: { query?: Record<string, string | undefined>; body?: Record<string, unknown> } = {}): Promise<ApiResult> {
    if (!/^[a-z_]+$/.test(route)) throw new Error(`Invalid platform route: ${route}`);
    const url = new URL(`/api/platform/v1/${route}`, this.config.baseUrl);
    for (const [k, v] of Object.entries(options.query || {})) if (v !== undefined && v !== '') url.searchParams.set(k, v);
    const hasBody = method !== 'GET' && options.body !== undefined;
    return this.send(url.toString(), { method, headers: this.headers(hasBody), ...(hasBody ? { body: JSON.stringify(options.body) } : {}) });
  }

  /** Call one tool on the hosted Xyvenra MCP (/api/mcp, JSON-RPC tools/call) with the same platform key. */
  async hostedTool(name: string, args: Record<string, unknown>): Promise<ApiResult> {
    const url = new URL('/api/mcp', this.config.baseUrl).toString();
    const id = ++this.requestId;
    const result = await this.send(url, { method: 'POST', headers: this.headers(true), body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) });
    if (!result.ok) return result;
    return parseHostedToolResponse(result.data, id);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validate a hosted MCP tools/call response and fail closed. Success requires
 * jsonrpc "2.0", the request id, a result whose content has a text item that
 * parses to a JSON object, isError not true, and any status below 400.
 */
export function parseHostedToolResponse(rpc: unknown, expectedId: number): ApiResult {
  const invalid = (detail: string): ApiResult => ({ ok: false, status: 502, data: { error: `The hosted Xyvenra MCP returned an invalid response (${detail}). Nothing is confirmed; re-read before retrying.` } });
  if (!isPlainObject(rpc)) return invalid('not a JSON-RPC object');
  if (rpc.jsonrpc !== '2.0') return invalid('jsonrpc is not 2.0');
  if (rpc.id !== expectedId) return invalid('id mismatch');
  if (rpc.error !== undefined) {
    const message = isPlainObject(rpc.error) && typeof rpc.error.message === 'string' ? rpc.error.message : 'JSON-RPC error';
    return { ok: false, status: 502, data: { error: message } };
  }
  const res = rpc.result;
  if (!isPlainObject(res)) return invalid('missing result');
  if (res.isError !== undefined && typeof res.isError !== 'boolean') return invalid('isError is not a boolean');
  if (!Array.isArray(res.content)) return invalid('missing content');
  const part = res.content.find(item => isPlainObject(item) && item.type === 'text' && typeof item.text === 'string') as { text: string } | undefined;
  if (!part) return invalid('no text content');
  let payload: unknown;
  try { payload = JSON.parse(part.text); } catch { payload = undefined; }
  if (!isPlainObject(payload)) {
    if (res.isError === true) return { ok: false, status: 502, data: { error: 'The hosted Xyvenra MCP reported an error without details.' } };
    return invalid('tool output is not a JSON object');
  }
  const { status: rawStatus, ...rest } = payload;
  if (rawStatus !== undefined && !(typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599)) return invalid('bad status');
  const isError = res.isError === true;
  const status = typeof rawStatus === 'number' ? rawStatus : (isError ? 400 : 200);
  if (isError && status < 400) return { ok: false, status: 400, data: redactTokens(rest) };
  return { ok: !isError && status < 400, status, data: redactTokens(rest) };
}

const STATUS_HINTS: Record<number, string> = {
  401: 'The platform API key is missing, invalid, or revoked. Create a new key at https://xyvenra.com/app/keys and update XYVENRA_API_KEY.',
  402: 'This needs a paid Xyvenra plan.',
  403: 'Xyvenra refused this action for this account.',
  404: 'Not found on this account. Use a list tool to find the right id.',
  409: 'Conflict: the resource changed or already exists. Re-read it and try again.',
  413: 'The request is too large for Xyvenra.',
  429: 'Rate limited. Platform API keys allow 60 requests per minute.',
  503: 'Xyvenra could not complete this right now. Nothing may have been written; re-read before retrying.'
};

const FREE_CODES = new Set(['FREE_LIMIT_REACHED', 'FREE_RATE_LIMITED', 'FREE_PLAN_NOT_READY', 'FREE_EMAIL_UNCONFIRMED', 'FREE_WORKSPACE_TAKEN', 'FREE_CAPACITY_FULL', 'FREE_EMAIL_NOT_ALLOWED']);

export interface ToolText { [key: string]: unknown; content: Array<{ type: 'text'; text: string }>; isError?: boolean }

/** Turn an API result into MCP tool output. Errors carry the server message plus a short hint. */
export function toToolResult(result: ApiResult, transform?: (data: unknown) => unknown): ToolText {
  if (result.ok) {
    const data = transform ? transform(result.data) : result.data;
    return { content: [{ type: 'text', text: JSON.stringify(data ?? {}, null, 2) }] };
  }
  const body = (result.data && typeof result.data === 'object' ? result.data : {}) as Record<string, unknown>;
  const code = typeof body.code === 'string' ? body.code : undefined;
  const error: Record<string, unknown> = {
    status: result.status,
    error: typeof body.error === 'string' ? body.error : `Xyvenra returned HTTP ${result.status}.`,
    ...(code ? { code } : {}),
    ...(STATUS_HINTS[result.status] ? { hint: STATUS_HINTS[result.status] } : {}),
    ...(result.retryAfter ? { retryAfterSeconds: result.retryAfter } : {})
  };
  if (code && FREE_CODES.has(code)) error.freePlan = 'This is a Xyvenra Free plan limit. Do not retry in a loop; tell the user and suggest upgrading at https://xyvenra.com/pricing.';
  for (const k of ['upgrade', 'limit', 'used', 'remaining', 'deploymentId']) if (k in body) error[k] = body[k];
  return { content: [{ type: 'text', text: JSON.stringify(error, null, 2) }], isError: true };
}

export function textResult(value: unknown, isError = false): ToolText {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) };
}
