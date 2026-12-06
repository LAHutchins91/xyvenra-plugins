import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plugin } from './plugin-under-test.js';
import { definitions, PRODUCT, maskSecrets } from '../src/tools.js';
import { connect, hostedEnvelope, FAKE_KEY } from './helpers.js';
const id = '00000000-0000-4000-8000-000000000001';
const scope = PRODUCT === 'code' ? {} : { projectId: id };
const prefix = `${PRODUCT}_`;
const html = '<!doctype html><html><body>Test</body></html>';
const draft = { version:1,appName:'Test',slug:'test',bundleId:'com.example.test',accent:'#112233',starter:'checklist',sdk:'58',previewItems:[] };

test('discovery is product-specific and does not advertise unavailable execution or publishing',async()=>{
  const t=await connect(plugin,()=>({body:{}}));
  try{
    const {tools}=await t.mcp.listTools();assert.equal(tools.length,PRODUCT==='code'?7:11);
    assert.ok(tools.every(tool=>tool.name.startsWith(prefix)));
    assert.ok(!tools.some(tool=>/deploy|generate|terminal|eas/.test(tool.name)));
    assert.equal(tools.find(tool=>tool.name.endsWith('env_delete'))!.annotations!.destructiveHint,true);
    assert.equal(tools.find(tool=>tool.name.endsWith('env_list'))!.annotations!.readOnlyHint,true);
    assert.equal(t.calls.length,0);
  }finally{await t.close();}
});

test('project list uses the real platform GET route and fixes the product',async()=>{
  const t=await connect(plugin,()=>({body:{product:PRODUCT,projects:[]}}));
  try{
    const name=prefix+(PRODUCT==='code'?'workspace_info':'list_projects');
    assert.equal((await t.call(name)).isError,false);
    assert.equal(t.calls[0].method,'GET');assert.equal(new URL(t.calls[0].url).pathname,'/api/platform/v1/projects');
    assert.equal(new URL(t.calls[0].url).searchParams.get('product'),PRODUCT);
    for(const input of [{product:'data'},{ownerId:id},{action:'delete'},{url:'https://evil.example'}]) assert.equal((await t.call(name,input)).isError,true);
    assert.equal(t.calls.length,1);
  }finally{await t.close();}
});

test('env changes are bounded, scope-fixed, secret-masked and default to secret exposure',async()=>{
  const t=await connect(plugin,req=>({body:hostedEnvelope(req.body.id,{status:200,variable:{name:'SETTING',value:'private-content',exposure:'secret'},note:FAKE_KEY})}));
  try{
    const result=await t.call(prefix+'env_set',{...scope,name:'SETTING',value:'private-content'});
    assert.equal(result.isError,false);assert.ok(!result.raw.includes('private-content'));assert.ok(!result.raw.includes(FAKE_KEY));
    assert.deepEqual(t.calls[0].body.params,{name:'env_vars',arguments:{...scope,name:'SETTING',value:'private-content',exposure:'secret',action:'set',product:PRODUCT}});
    assert.equal((await t.call(prefix+'env_set',{...scope,name:'SETTING',value:'é'.repeat(2049)})).isError,true);
    assert.equal(t.calls.length,1);
    assert.equal((await t.call(prefix+'env_delete',{...scope,name:'SETTING'})).isError,false);
    assert.equal(t.calls[1].method,'POST');assert.equal(new URL(t.calls[1].url).pathname,'/api/mcp');
    assert.equal(t.calls[1].body.params.arguments.action,'delete');
  }finally{await t.close();}
});

test('secret values stay hidden and reveal arguments are rejected before any request',async()=>{
  const t=await connect(plugin,req=>({body:hostedEnvelope(req.body.id,{status:200,variables:[{name:'S',value:'private-content',exposure:'secret'}]})}));
  try{
    assert.ok(!(await t.call(prefix+'env_list',scope)).raw.includes('private-content'));
    assert.equal((await t.call(prefix+'env_list',{...scope,revealSecrets:true})).isError,true);
    assert.equal(t.calls.length,1);
    assert.deepEqual(maskSecrets({variables:[{name:'P',value:'public-value',exposure:'public'}]}),{variables:[{name:'P',value:'public-value',exposure:'public'}]});
  }finally{await t.close();}
});

test('every discovered tool annotation matches whether its action changes state',async()=>{
  const reads=new Set(['plan','workspace_info','list_projects','get_project','export_project','env_list','guidance_read']);
  const t=await connect(plugin,()=>({body:{}}));
  try{
    const {tools}=await t.mcp.listTools();
    for(const tool of tools){
      const read=reads.has(tool.name.slice(prefix.length));
      assert.equal(tool.annotations?.readOnlyHint,read,tool.name);
      assert.equal(tool.annotations?.idempotentHint,read,tool.name);
      assert.equal(tool.annotations?.destructiveHint,!read,tool.name);
    }
    assert.equal(t.calls.length,0);
  }finally{await t.close();}
});

test('guidance is read-only and never records a choice or creates another product',async()=>{
  const t=await connect(plugin,req=>({body:hostedEnvelope(req.body.id,{status:200,pending:true})}));
  try{
    assert.equal((await t.call(prefix+'guidance_read',scope)).isError,false);
    assert.deepEqual(t.calls[0].body.params,{name:'guidance',arguments:{...scope,action:'read',product:PRODUCT}});
    assert.equal((await t.call(prefix+'guidance_read',{...scope,action:'continue',path:'cloud-site'})).isError,true);
    assert.equal(t.calls.length,1);
  }finally{await t.close();}
});

test('Free plan refusal and conflict remain errors and are not retried',async()=>{
  for(const status of [403,409]){
    const t=await connect(plugin,req=>({body:hostedEnvelope(req.body.id,{status,error:'Refused',...(status===403?{code:'FREE_LIMIT_REACHED'}:{})})}));
    try{
      const r=await t.call(prefix+'env_update',{...scope,name:'SETTING',value:'x'});
      assert.equal(r.isError,true);assert.equal(r.data.status,status);assert.equal(t.calls.length,1);
      if(status===403)assert.match(r.raw,/Do not retry/);
    }finally{await t.close();}
  }
});

test('save/create/export map only to supported hosted contracts with replacement safeguards',async()=>{
  if(PRODUCT==='code'){assert.ok(!definitions.some(d=>/create_project|save_project|export_project/.test(d.name)));return;}
  const t=await connect(plugin,req=>({body:hostedEnvelope(req.body.id,{status:200,product:PRODUCT})}));
  try{
    assert.equal((await t.call(prefix+'create_project',{name:'New project'})).isError,false);
    assert.deepEqual(t.calls[0].body.params,{name:'create_project',arguments:{name:'New project',product:PRODUCT}});
    assert.equal((await t.call(prefix+'get_project',{projectId:id})).isError,false);
    assert.equal(t.calls[1].body.params.arguments.action,'get');
    const invalid=PRODUCT==='mobile'?{projectId:id,draft}:{projectId:id};
    assert.equal((await t.call(prefix+'save_project',invalid)).isError,true);assert.equal(t.calls.length,2);
    const args=PRODUCT==='mobile'?{projectId:id,draft,expectedUpdatedAt:'2026-12-05T12:00:00.000Z'}:{projectId:id,html,files:{'index.html':html}};
    assert.equal((await t.call(prefix+'save_project',args)).isError,false);assert.equal(t.calls[2].body.params.arguments.action,'save');
    assert.deepEqual(t.calls[2].body.params.arguments,{...args,action:'save',product:PRODUCT});
    assert.equal((await t.call(prefix+'export_project',{projectId:id})).isError,false);assert.equal(t.calls[3].body.params.name,'export');
  }finally{await t.close();}
});


test('plan uses a fixed-product GET, preserves null meters and refuses overrides without retrying errors',async()=>{
  const payload={product:PRODUCT,plan:'free',planKey:null,metered:true,usage:{sample:{used:null,limit:20,remaining:null,unavailable:'meter_not_readable'}}};
  const t=await connect(plugin,()=>({body:payload}));
  try{
    const response=await t.call(prefix+'plan');assert.equal(response.isError,false);assert.deepEqual(response.data,payload);
    assert.equal(t.calls[0].method,'GET');assert.equal(new URL(t.calls[0].url).pathname,'/api/platform/v1/plan');
    assert.equal(new URL(t.calls[0].url).searchParams.get('product'),PRODUCT);
    for(const input of [{product:'cloud'},{ownerId:id},{plan:'paid'},{projectId:id}])assert.equal((await t.call(prefix+'plan',input)).isError,true);
    assert.equal(t.calls.length,1);
  }finally{await t.close();}
  for(const status of [401,403,503]){
    const t=await connect(plugin,()=>({status,body:{error:'Unavailable',code:'FREE_PLAN_NOT_READY'}}));
    try{assert.equal((await t.call(prefix+'plan')).isError,true);assert.equal(t.calls.length,1);}finally{await t.close();}
  }
});
