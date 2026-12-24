import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
// Read only embedded market candles. Do not export identities, holdings or other scripts.
const [file,out]=process.argv.slice(2);
const raw=gunzipSync(readFileSync(file));
function section(start,stop){
  const i=raw.indexOf(start),j=raw.indexOf(stop,i+start.length);
  assert.ok(i>=0&&j>i,'Missing '+start);
  return raw.toString('utf8',i,j);
}
const exchange=section('name="X4M_Exchange"','</script>');
const meta=key=>Number(exchange.match(new RegExp('<value name="\\$'+key+'" type="\\w+" value="(.*?)"'))?.[1]);
const strings=new Map([...section('<refs type="string">','</refs>').matchAll(/<ref id="(\d+)" string="([^"]{1,32})"\/>/g)].map(m=>[m[1],m[2]]));
function refs(kind){
  const txt=section('<refs type="'+kind+'">','</refs>');
  return new Map([...txt.matchAll(/<ref id="(\d+)">([\s\S]*?)<\/ref>/g)].map(m=>[m[1],m[2]]));
}
const lists=refs('list'),tables=refs('table');
const list=id=>[...(lists.get(String(id))||'').matchAll(/<value type="table" value="(\d+)"\/>/g)].map(m=>m[1]);
function table(id){
  const obj=Object.create(null);
  for(const m of (tables.get(id)||'').matchAll(/<key type="string" value="(\d+)"\/>\s*<value type="(\w+)"(?: value="([^"]*)")?\/>/g)){
    const k=strings.get(m[1]);
    if(k)obj[k]=m[2]==='string'?strings.get(m[3]):m[3]??'0';
  }
  return obj;
}
const assets=list(meta('Book')).map(id=>{
  const q=table(id);
  const tape=list(q.$tape).map(key=>{const p=table(key);return [+p.$t,+p.$c]});
  assert.ok(tape.every(([m,p])=>Number.isInteger(m)&&p>0));
  return {code:q.$code,kind:+q.$kind,tape};
});
const ix=assets.find(s=>s.code==='XSE-ALL');
assert.ok(ix?.tape.length>0,'Missing index history');
const report={minute:meta('Minute'),epoch:meta('Epoch'),assets};
console.log(report.minute,report.epoch,assets.length,ix.tape.length,ix.tape.filter(([t])=>t%60<3||t%60>=58));
writeFileSync(out,JSON.stringify(report));
