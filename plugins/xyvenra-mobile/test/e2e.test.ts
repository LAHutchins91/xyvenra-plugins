import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {startFakeXyvenra} from './fake-xyvenra.js';
import {FAKE_KEY} from './helpers.js';
import {PRODUCT} from '../src/tools.js';
test('committed dependency-free bundle completes the product lifecycle against local HTTP',async()=>{
  const fake=await startFakeXyvenra(PRODUCT),client=new Client({name:'bundle-test',version:'0.1.0'});
  const transport=new StdioClientTransport({command:process.execPath,args:[resolve(import.meta.dirname,'../dist/server.mjs')],env:{PATH:process.env.PATH||'',XYVENRA_API_KEY:FAKE_KEY,XYVENRA_API_URL:fake.url},stderr:'pipe'});
  await client.connect(transport);
  const call=(name:string,args:Record<string,unknown>={})=>client.callTool({name:PRODUCT+'_'+name,arguments:args});
  const parse=(r:any)=>JSON.parse(r.content[0].text);
  try{
    assert.ok((await client.listTools()).tools.length>=6);
    const plan=parse(await call('plan'));assert.equal(plan.product,PRODUCT);assert.equal(plan.usage.requests.used,null);
    let scope:Record<string,unknown>={};
    if(PRODUCT!=='code'){
      const created=parse(await call('create_project',{name:'Test'}));scope={projectId:created.project.id};
      assert.equal((await call('create_project',{name:'Duplicate'})).isError,true);
      const before=parse(await call('get_project',scope));
      const args=PRODUCT==='mobile'?{draft:{...before.project.draft,appName:'Updated'},expectedUpdatedAt:before.expectedUpdatedAt}:{html:'<!doctype html><html><body>Updated</body></html>'};
      assert.notEqual((await call('save_project',{...scope,...args})).isError,true);
      if(PRODUCT==='mobile')assert.equal((await call('save_project',{...scope,...args})).isError,true);
      const after=parse(await call('get_project',scope));
      assert.ok(JSON.stringify(after.project).includes('Updated'));
      assert.equal(parse(await call('export_project',scope)).format,'zip');
    }else{assert.match(JSON.stringify(parse(await call('workspace_info'))),/Browser-local/);}
    await call('env_set',{...scope,name:'SETTING',value:'secret-value'});
    assert.ok(!JSON.stringify(await call('env_list',scope)).includes('secret-value'));
    await call('env_update',{...scope,name:'SETTING',value:'new-value'});
    assert.equal(fake.state.variables[0].value,'new-value');
    assert.equal(parse(await call('env_delete',{...scope,name:'SETTING'})).deleted,'SETTING');
    assert.equal(fake.state.variables.length,0);
    assert.equal(parse(await call('guidance_read',scope)).pending,true);
    assert.ok(fake.state.requests.every(r=>r.auth));
    assert.ok(fake.state.requests.every(r=>r.path==='/api/mcp'||r.path==='/api/platform/v1/projects'||r.path==='/api/platform/v1/plan'));
  }finally{await client.close();await fake.close();}
});
