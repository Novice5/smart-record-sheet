import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {decryptDirectConfig} from './lib/direct-config.mjs';
import {FeishuClient} from '../server/sync/feishu.mjs';
const report=JSON.parse(await readFile('output/all-template-demo-results.json','utf8'));
assert.equal(report.items.length,7);
const b='C:/Users/ovv26/Desktop/direct-emulator-test-1792741038777';
const c=decryptDirectConfig(JSON.parse(await readFile(b+'.feishu-sync.json','utf8')),(await readFile(b+'.password.txt','utf8')).trim());
const client=new FeishuClient(c),root=client.tablePath().replace(/\/records$/,'');
const columns=(await client.call(root+'/fields?page_size=100')).data.items;
for(const item of report.items){const id=new URL(item.url).searchParams.get('view');const view=(await client.call(root+'/views/'+id)).data.view;
 const hidden=new Set(view.property.hidden_fields||[]);
 for(const f of item.fields.filter(x=>!['image','sequence'].includes(x.type))){const field=columns.find(x=>x.field_name==='内容｜'+f.label);assert.ok(field);assert.ok(!hidden.has(field.field_id),item.name+': '+f.label);}
 const dept=columns.find(x=>x.field_name==='部门');assert.ok(!dept||hidden.has(dept.field_id));
 assert.equal(view.property.filter_info.conditions[0].value,JSON.stringify([item.name]));
 item.visibilityVerified=true;
}
await writeFile('output/all-template-demo-results.json',JSON.stringify(report,null,2));console.log('7 个视图：全部文字列可见、模板筛选正确、部门隐藏');
