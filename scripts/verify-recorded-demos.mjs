import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {decryptDirectConfig} from './lib/direct-config.mjs';
import {FeishuClient,fieldText} from '../server/sync/feishu.mjs';
const b='C:/Users/ovv26/Desktop/direct-emulator-test-1792741038777';
const cfg=decryptDirectConfig(JSON.parse(await readFile(b+'.feishu-sync.json','utf8')),(await readFile(b+'.password.txt','utf8')).trim());
const client=new FeishuClient(cfg),root=client.tablePath().replace(/\/records$/,'');
const all=await client.all(),views=(await client.call(root+'/views?page_size=100')).data.items;
const lookup=new Map();
for(const v of views){const d=(await client.call(root+'/views/'+v.view_id)).data.view;const cs=d.property?.filter_info?.conditions;if(cs?.length===1&&cs[0].operator==='is'){try{lookup.set(JSON.parse(cs[0].value)[0],v);}catch{}}}
const results=[];
for(let i=1;i<=7;i++){
 const file='template-'+String(i).padStart(2,'0');
 const local=JSON.parse(await readFile('output/template-videos/'+file+'.json','utf8'));
 const matches=all.filter(r=>fieldText(r.fields['同步编号']).endsWith(':process:'+local.id));assert.equal(matches.length,1);
 const row=matches[0],details=JSON.parse(fieldText(row.fields['字段明细']));let texts=0,photos=0;
 for(const f of local.formatSnapshot.fields.filter(f=>f.enabled!==false&&f.type!=='sequence')){
  const actual=details.find(x=>x.key===f.key);assert.ok(actual);
  if(f.type==='image'){const expected=f.key==='images'?local.images:local.custom?.[f.key]?.images;assert.equal(actual.photos.length,expected?.length||0);photos+=actual.photos.length;}
  else{const expected=f.key==='problem'?local.problem:f.key==='content'?local.content:local.custom?.[f.key]?.text||'';assert.equal(actual.text,expected);assert.equal(fieldText(row.fields['内容｜'+f.label]),expected);texts++;}
 }
 const attachments=row.fields['照片']||[];
 const uniqueHashes=new Set(details.flatMap(f=>f.photos.map(p=>p.hash)));
 assert.equal(attachments.length,uniqueHashes.size);
 const indexHashes=new Map();
 for(const ref of details.flatMap(f=>f.photos)){assert.ok(ref.index>=0&&ref.index<attachments.length);if(indexHashes.has(ref.index))assert.equal(indexHashes.get(ref.index),ref.hash);indexHashes.set(ref.index,ref.hash);}
 assert.equal(Number(row.fields['照片数量']),attachments.length);
 assert.equal(fieldText(row.fields['提交人']),'录屏演示用户1030');
 const name=local.formatSnapshot.name,v=lookup.get(name);assert.ok(v);
 results.push({file,name,texts,photos:attachments.length,imageSlots:photos,recordId:row.record_id,localId:local.id,submitter:fieldText(row.fields['提交人']),url:`https://xcnabbtshy49.feishu.cn/base/${cfg.appToken}?table=${cfg.tableId}&view=${v.view_id}`,verified:true,fields:details.map(f=>({label:f.label,type:f.type,text:f.text,photos:f.photos.length}))});
}
await writeFile('output/template-videos/results.json',JSON.stringify({date:'2026-10-30—31',method:'安装的 App 页面操作、真实同步队列及 Android 原生桥接；视频由 Android screenrecord 直接录制，未剪辑。文件输入由测试夹具注入，未操作系统文件选择器。',items:results},null,2));
console.log(JSON.stringify(results));
