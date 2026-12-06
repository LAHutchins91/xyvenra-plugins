// A tiny in-memory stand-in for the Xyvenra platform API, used by the end-to-end
// test that runs the bundled dist/server.mjs over stdio. It mirrors the request
// contract of lib/platform/http.js and lib/platform/mcp.js (Bearer xyv_plat_ auth,
// GET query params merged into input, POST/PATCH JSON bodies, forced env actions,
// and tools/call envelopes). It is not the real app.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { FAKE_KEY } from './helpers.js';

const AVOID = new Set([55434, 3941, 11434, 55440, 55441, 55442, 55443, 55444, 55445, 55446, 55447, 55448, 55449, 55461, 55462, 39871]);

export interface FakeState {
  sites: any[]; projects: any[]; tables: any[]; records: any[]; env: any[]; requests: Array<{ method: string; path: string; auth: boolean }>;
  siteCap: number;
}

function tool(state: FakeState, name: string, input: any): any {
  const now = new Date().toISOString();
  if (name === 'plan') return { product: input.product, plan: 'free', planKey: null, metered: true,
    usage: input.product === 'data' ? { projects: state.projects.map(project => ({ projectId: project.id, databaseBytes: { used: null, limit: 500000000, remaining: null, unavailable: 'meter_not_readable' } })) }
      : { deploys_daily: { used: null, limit: 100, remaining: null, unavailable: 'meter_not_readable' } }, status: 200 };

  if (name === 'list_projects') return input.product === 'cloud' ? { product: 'cloud', projects: state.sites } : { product: 'data', projects: state.projects };
  if (name === 'create_project') {
    if (input.product === 'cloud') {
      if (state.sites.length >= state.siteCap || state.sites.some(s => s.slug === input.slug)) return { error: 'The site could not be created. You may already have 3 sites or that address may be taken.', status: 503 };
      const site = { id: randomUUID(), name: input.name, slug: input.slug, published: false, created_at: now, updated_at: now };
      state.sites.push(site); return { product: 'cloud', site, status: 201 };
    }
    const project = { id: randomUUID(), name: input.name, created_at: now }; state.projects.push(project); return { product: 'data', project, status: 201 };
  }
  if (name === 'project') { const site = state.sites.find(s => s.id === input.projectId); return site ? { product: 'cloud', site, status: 200 } : { error: 'Site not found.', status: 404 }; }
  if (name === 'deploy') {
    const site = state.sites.find(s => s.id === input.siteId);
    if (!site) return { error: 'Site not found.', status: 404 };
    Object.assign(site, { html: input.html, published: true, updated_at: now });
    return { deployed: true, published: true, deploymentId: randomUUID(), site, url: `https://xyvenra.com/sites/${site.slug}`, status: 200 };
  }
  if (name === 'status') return { ownerId: 'owner', products: { cloud: { available: 'static' } }, sites: state.sites, projects: state.projects, status: 200 };
  if (name === 'env_vars') {
    const scope = (v: any) => v.product === input.product && v.projectId === input.projectId;
    if (input.action === 'list') return { variables: state.env.filter(scope), status: 200 };
    if (!input.name) return { error: 'Name the variable.', status: 400 };
    const existing = state.env.find(v => scope(v) && v.name === input.name);
    if (input.action === 'set') { if (existing) return { error: 'Exists.', status: 409 }; const v = { product: input.product, projectId: input.projectId, name: input.name, value: input.value, exposure: input.exposure || 'secret' }; state.env.push(v); return { variable: v, status: 201 }; }
    if (input.action === 'update') { if (!existing) return { error: 'Not found.', status: 404 }; Object.assign(existing, { value: input.value }); return { variable: existing, status: 200 }; }
    if (input.action === 'delete') { if (!existing) return { error: 'Not found.', status: 404 }; state.env.splice(state.env.indexOf(existing), 1); return { deleted: input.name, status: 200 }; }
  }
  if (name === 'database') {
    if (!state.projects.some(p => p.id === input.projectId)) return { error: 'Project not found.', status: 404 };
    const table = state.tables.find(t => t.project_id === input.projectId && t.name === input.tableName);
    switch (input.action) {
      case 'list_tables': return { tables: state.tables.filter(t => t.project_id === input.projectId), status: 200 };
      case 'create_table': { const t = { id: randomUUID(), project_id: input.projectId, name: input.name, columns_spec: input.columns }; state.tables.push(t); return { table: t, status: 201 }; }
      case 'create_record': {
        if (!table) return { error: 'Project or table not found.', status: 404 };
        const rows = (input.records || [input.data]).map((d: any) => ({ id: randomUUID(), table_id: table.id, data: d, created_at: now, updated_at: now }));
        state.records.push(...rows); return { records: rows, status: 201 };
      }
      case 'list_records': {
        if (!table) return { error: 'Project or table not found.', status: 404 };
        let rows = state.records.filter(r => r.table_id === table.id);
        if (input.filter && input.op === 'greater-than') rows = rows.filter(r => Number(r.data[input.filter]) > Number(input.value));
        return { records: rows.slice(0, input.limit || 100), next_cursor: null, status: 200 };
      }
      case 'delete_table': state.tables.splice(state.tables.indexOf(table), 1); return { deleted: true, status: 200 };
    }
  }
  return { error: `Fake does not implement ${name}.`, status: 400 };
}

export async function startFakeXyvenra(siteCap = 3): Promise<{ url: string; state: FakeState; close: () => Promise<void> }> {
  const state: FakeState = { sites: [], projects: [], tables: [], records: [], env: [], requests: [], siteCap };
  const routes: Record<string, Record<string, [string, any?]>> = {
    plan: { GET: ['plan'] }, status: { GET: ['status'] }, projects: { GET: ['list_projects'], POST: ['create_project'] }, deploy: { POST: ['deploy'] },
    env: { GET: ['env_vars', { action: 'list' }], POST: ['env_vars', { action: 'set' }], PATCH: ['env_vars', { action: 'update' }], DELETE: ['env_vars', { action: 'delete' }] },
    database: { GET: ['database'], POST: ['database'] }
  };
  for (;;) {
    const server: Server = createServer(async (req, res) => {
      const url = new URL(req.url || '/', 'http://x');
      const auth = req.headers.authorization === `Bearer ${FAKE_KEY}`;
      state.requests.push({ method: req.method || '', path: url.pathname, auth });
      const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (url.pathname === '/api/health') return send(200, { ok: true });
      if (!auth) return send(401, { error: 'Provide a Xyvenra platform API key as a Bearer token.' });
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      if (url.pathname === '/api/mcp') {
        const result = tool(state, body.params?.name, body.params?.arguments || {});
        return send(200, { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: JSON.stringify(result) }], isError: Boolean(result.error) && result.status >= 400 } });
      }
      const m = /^\/api\/platform\/v1\/([a-z_]+)$/.exec(url.pathname);
      const route = m && routes[m[1]]?.[req.method || ''];
      if (!route) return send(404, { error: 'Not found.' });
      let input: any = route[1] || {};
      if (req.method === 'GET') input = { ...Object.fromEntries(url.searchParams), ...input };
      else if (req.method !== 'DELETE') input = { ...body, ...input }; // DELETE ignores the body, like lib/platform/http.js
      const { status = 200, ...payload } = tool(state, route[0], input);
      return send(status, payload);
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as AddressInfo;
    if (AVOID.has(port)) { await new Promise(r => server.close(() => r(null))); continue; }
    return { url: `http://127.0.0.1:${port}`, state, close: () => new Promise(r => server.close(() => r())) };
  }
}
