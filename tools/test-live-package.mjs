// Optional offline smoke test for an extracted production zip on Windows.
// Run with X4 and all other instances of this assistant closed. No fixture,
// client connection, browser launch or key files are needed for this check.
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {accessSync,statSync} from 'node:fs';

const dir=resolve(process.argv[2]||'dist/X4Markets.Live');
const exe=resolve(dir,'X4Markets.Live.exe');
accessSync(exe);
const origin='http://127.0.0.1:47641';
const key=resolve(process.env.LOCALAPPDATA,'X4Markets/analysis.key');
const modified=()=>statSync(key,{throwIfNoEntry:false})?.mtimeMs;
const previous=modified();
const start=(args=[])=>spawn(exe,args,{cwd:dir,windowsHide:true,stdio:['pipe','pipe','inherit']});
const host=start();
const exited=once(host,'exit');
const lines=createInterface({input:host.stdout});
try{
  const line=await Promise.race([once(lines,'line'),exited]);
  assert.ok(String(line[0]).includes(origin),'Assistant did not start on the expected port. Check for an existing instance.');
  const status=(await (await fetch(origin+'/api/v1/status')).json());
  assert.equal(status.status.state,'offline','Close X4 before running this test.');
  assert.equal(status.status.connected,false);
  assert.equal(status.status.canTrade,false);
  assert.equal(status.authorized,false);
  for(const path of ['/','/app.js','/live.css','/chart.js']){
    const res=await fetch(origin+path);
    assert.ok(res.ok&&res.headers.get('content-security-policy'));
    assert.ok((await res.text()).length>2000);
  }
  for(const name of ['snapshot','portfolio','quotes','regions','instruments/1','bars/1','news']){
    const reply=await fetch(origin+'/api/v1/'+name);
    assert.equal(reply.status,403);
    assert.deepEqual(Object.keys(await reply.json()),['error']);
  }
  const mcp=start(['--mcp']),result=[];
  const finished=once(mcp,'exit');
  const responses=createInterface({input:mcp.stdout});
  const request=(id,method,params={})=>mcp.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  request(1,'initialize',{protocolVersion:'2025-11-25',capabilities:{}});
  request(undefined,'notifications/initialized');
  request(2,'tools/list');
  request(3,'tools/call',{name:'game_status',arguments:{}});
  request(4,'tools/call',{name:'list_quotes',arguments:{}});
  mcp.stdin.end();
  for await(const s of responses)result.push(JSON.parse(s).result);
  assert.equal((await finished)[0],0);
  assert.equal(result.length,4);
  assert.equal(result[0].serverInfo.name,'x4-markets');
  assert.equal(result[0].serverInfo.version.split('.').slice(0,2).join('.'),status.status.version);
  assert.ok(String(line[0]).includes(status.status.version));
  assert.equal(result[1].tools.length,7);
  assert.ok(result[1].tools.every(t=>t.annotations.readOnlyHint));
  assert.equal(JSON.parse(result[2].content[0].text).status.state,'offline');
  assert.ok(result[3].isError);
  assert.equal(modified(),previous,'A local credential changed without player consent');
  console.log('Release '+status.status.version+' verified · offline status, embedded assets, zero data access, read-only MCP, no key file written.');
}finally{
  if(host.exitCode===null)host.stdin.end('q\n');
  const [code]=await exited;
  assert.equal(code,0,'Check the assistant console for the startup error.');
}
