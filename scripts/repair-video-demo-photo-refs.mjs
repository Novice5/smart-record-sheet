import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {decryptDirectConfig} from './lib/direct-config.mjs';
import {FeishuClient,fieldText} from '../server/sync/feishu.mjs';
const b='C:/Users/ovv26/Desktop/direct-emulator-test-1792741038777';
const c=decryptDirectConfig(JSON.parse(await readFile(b+'.feishu-sync.json','utf8')),(await readFile(b+'.password.txt','utf8')).trim());
const client=new FeishuClient(c),records=await client.all(),report=[];
for(const n of ['04','06']){
 const local=JSON.parse(await readFile(`output/template-videos/template-${n}.before-fix.json`,'utf8'));
 const found=records.filter(r=>fieldText(r.fields['同步编号']).endsWith(':process:'+local.id));assert.equal(found.length,1);const row=found[0];
 assert.equal(fieldText(row.fields['提交人']),'录屏演示用户1030');
 const details=JSON.parse(fieldText(row.fields['字段明细'])),hashes=new Map();
 for(const ref of details.flatMap(f=>f.photos)){if(!hashes.has(ref.hash))hashes.set(ref.hash,hashes.size);ref.index=hashes.get(ref.hash);}
 assert.equal(hashes.size,row.fields['照片'].length);
 const fields={'字段明细':JSON.stringify(details),'图片位置':JSON.stringify(details.filter(f=>f.photos.length).map(({key,label,photos})=>({key,label,photos}))),'照片数量':hashes.size};
 await client.call(client.tablePath()+'/'+row.record_id,{method:'PUT',body:{fields}});
 report.push({recordId:row.record_id,repaired:'同图跨模块索引统一指向现有附件',attachmentCount:hashes.size});
}
await writeFile('output/template-videos/photo-reference-repairs.json',JSON.stringify(report,null,2));console.log('已修正两条初次录屏示例的图片位置；未修改业务记录');
