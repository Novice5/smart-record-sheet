import {readFile,writeFile} from 'node:fs/promises';
import {decryptDirectConfig} from './lib/direct-config.mjs';
import {FeishuClient,fieldText} from '../server/sync/feishu.mjs';
const base='C:/Users/ovv26/Desktop/direct-emulator-test-1792741038777';
const c=decryptDirectConfig(JSON.parse(await readFile(base+'.feishu-sync.json','utf8')),(await readFile(base+'.password.txt','utf8')).trim());
const client=new FeishuClient(c), root=client.tablePath().replace(/\/records$/,'');
const fields=(await client.call(root+'/fields?page_size=100')).data.items;
const views=(await client.call(root+'/views?page_size=100')).data.items;
const records=await client.all();
const report=[];
for(const v of views){
 const detail=(await client.call(root+'/views/'+v.view_id)).data.view;
 const visible=fields.filter(f=>!detail.property?.hidden_fields?.includes(f.field_id));
 report.push({name:v.view_name,id:v.view_id,visible:visible.map(f=>f.field_name),filter:detail.property?.filter_info});
}
let verified=0;
for(const r of records){if(fieldText(r.fields['模板'])!=='新品试制')continue;
 for(const f of JSON.parse(fieldText(r.fields['字段明细']))){if(f.type==='image')continue;if(fieldText(r.fields['内容｜'+f.label])!==f.text)throw Error('文字不一致');verified++;}
}
console.log(JSON.stringify({verifiedTextFields:verified,views:report}));
await writeFile('output/feishu-layout-verification.json',JSON.stringify({verifiedTextFields:verified,views:report},null,2));
