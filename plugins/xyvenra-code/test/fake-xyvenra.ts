// Disposable HTTP fixture, not the production database or an implementation substitute.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
const AVOID = new Set([55434, 3941, 11434, 55440, 55441, 55442, 55443, 55444, 55445, 55446, 55447, 55448, 55449, 55461, 55462, 39871]);
import { FAKE_KEY, hostedEnvelope } from './helpers.js';
export async function startFakeXyvenra(product: string) {
  const state = { requests: [] as any[], projects: [] as any[], variables: [] as any[] };
  const id='00000000-0000-4000-8000-000000000001';
  let revision=0;
  const stamp=()=>`2026-12-05T12:00:${String(revision++).padStart(2,'0')}.000Z`;
  function tool(name:string,args:any):any {
    if(args.product!==product)return {status:400,error:'Wrong product.'};
    if(name==='plan')return {status:200,product,plan:'free',planKey:null,metered:true,usage:{requests:{used:null,limit:20,remaining:null,unavailable:'meter_not_readable'}}};
    if(name==='list_projects')return {status:200,product,projects:state.projects,note:product==='code'?'Browser-local workspace.':undefined};
    if(name==='create_project'){
      if(state.projects.length)return {status:403,error:'Free cap reached.',code:'FREE_LIMIT_REACHED'};
      const project={id,name:args.name,updated_at:stamp(),draft:{version:1,appName:args.name,slug:'test',bundleId:'com.example.test',accent:'#112233',starter:'checklist',sdk:'58',previewItems:[]},html:'<!doctype html><html><body>Initial</body></html>'};
      state.projects.push(project);return {status:201,product,project};
    }
    if(name==='project'){
      const project=state.projects.find(p=>p.id===args.projectId);if(!project)return {status:404,error:'Not found.'};
      if(args.action==='save'){
        if(product==='mobile'&&args.expectedUpdatedAt!==project.updated_at)return {status:409,error:'Draft changed.'};
        for(const k of ['name','draft','html','files','prompt'])if(args[k]!==undefined)project[k]=args[k];project.updated_at=stamp();
      }
      return {status:200,product,project,expectedUpdatedAt:project.updated_at,published:false};
    }
    if(name==='export')return {status:200,product,projectId:args.projectId,format:'zip',zipBase64:'UEs=',bytes:2,fileCount:1,note:'Synthetic fixture bytes only; no build.'};
    if(name==='env_vars'){
      const existing=state.variables.find(v=>v.name===args.name);
      if(args.action==='list')return {status:200,variables:state.variables};
      if(args.action==='delete'){if(!existing)return {status:404,error:'Not found.'};state.variables.splice(state.variables.indexOf(existing),1);return {status:200,deleted:args.name};}
      if(args.action==='update'&&!existing)return {status:404,error:'Not found.'};
      const variable={name:args.name,value:args.value,exposure:args.exposure||'secret',updated_at:stamp()};
      if(existing)Object.assign(existing,variable);else state.variables.push(variable);return {status:200,variable};
    }
    if(name==='guidance')return {status:200,pending:true};
    return {status:400,error:'Unsupported fixture tool.'};
  }
  for (;;) {
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url||'/','http://fixture');
    const send=(status:number,data:unknown)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
    state.requests.push({path:url.pathname,auth:req.headers.authorization===`Bearer ${FAKE_KEY}`});
    if(req.headers.authorization!==`Bearer ${FAKE_KEY}`)return send(401,{error:'Unauthorized.'});
    let raw='';for await(const part of req)raw+=part;const rpc=raw?JSON.parse(raw):{};
    if(url.pathname==='/api/platform/v1/projects'&&req.method==='GET')return send(200,tool('list_projects',Object.fromEntries(url.searchParams)));
    if(url.pathname==='/api/platform/v1/plan'&&req.method==='GET')return send(200,tool('plan',Object.fromEntries(url.searchParams)));
    if(url.pathname==='/api/mcp')return send(200,hostedEnvelope(rpc.id,tool(rpc.params.name,rpc.params.arguments)));
    send(404,{error:'Not found.'});
  });
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve());});
  const {port}=server.address() as AddressInfo;
  if(AVOID.has(port)){await new Promise<void>(resolve=>server.close(()=>resolve()));continue;}
  return {url:`http://127.0.0.1:${port}`,state,close:async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}};
  }
}
