import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {decryptDirectConfig} from './lib/direct-config.mjs';
import {FeishuClient,fieldText} from '../server/sync/feishu.mjs';
import {feishuRecordFields} from '../src/feishu-record.js';
const report={date:new Date().toISOString(),checks:[],limitations:['未连接实体手机；未验证系统文件选择器、相机或实际录音识别','原生整理类直接以 JVM 运行；照片签名仍由既有原生逻辑负责']};
const ok=(name)=>{report.checks.push({name,passed:true});console.log('PASS '+name);};
const source=await readFile('src/main.js','utf8');
const constants=source.slice(source.indexOf('const PROCESS_FIELD_DEFINITIONS ='),source.indexOf('const installBtn ='));
function fn(name){const start=source.indexOf('function '+name+'('),rest=source.slice(start),end=rest.slice(10).search(/\n(?:async )?function /);return rest.slice(0,end+10);}
const ctx=vm.createContext({state:{processFormats:[]},createId:randomUUID});
vm.runInContext(constants+'\n'+fn('normalizeProcessField')+'\n'+fn('normalizeImportedProcessFormat')+'\n'+fn('createProcessFormatSharePayload')+'\nglobalThis.presets=DEFAULT_PROCESS_FORMATS; globalThis.run=f=>normalizeImportedProcessFormat(createProcessFormatSharePayload(f));',ctx);
for(const p of ctx.presets){const imported=ctx.run(p);assert.equal(imported.fields.length,p.fields.length);assert.deepEqual(Array.from(imported.fields,f=>f.label),Array.from(p.fields,f=>f.label));}
ok('6 个内置模板导出再导入：字段完整');
const base='C:/Users/ovv26/Desktop/direct-emulator-test-1792741038777';
const c=decryptDirectConfig(JSON.parse(await readFile(base+'.feishu-sync.json','utf8')),(await readFile(base+'.password.txt','utf8')).trim());
const client=new FeishuClient(c),root=client.tablePath().replace(/\/records$/,'');
const token=await client.token();
function native(fields){return JSON.parse(execFileSync('C:/Program Files/Android/Android Studio/jbr/bin/java.exe',['-cp','C:/temp/feishu-layout-tests;C:/temp/feishu-layout-tests/json.jar','com.local.voicephoto.LayoutLiveCheck'],{input:JSON.stringify({token,root:'https://open.feishu.cn/open-apis'+root,fields})+'\n',encoding:'utf8',windowsHide:true,timeout:180000,maxBuffer:4e6}));}
const nameA='联调-自建模板完整字段验证-相同长前缀甲',nameB='联调-自建模板完整字段验证-相同长前缀乙';
const detailsA=[{label:'同名项目',text:'第一项'},{label:'同名项目',text:'第二项'},{label:'同名项目（2）',text:'第三项不能覆盖第二项'},{label:'空白项目',text:''},{label:'长文字',text:'【非业务测试】\n'+('中文长文字与换行验证。'.repeat(60))}].map((f,i)=>({...f,key:'custom_'+i,type:'voice',photos:[]}));
const oldPhoto=(await client.find('template-import-verification-20261028'))?.fields['照片']?.[0]?.file_token;
assert.ok(oldPhoto,'使用此前明确标注的测试图片');
async function save(name,details,key){
 const old=await client.find(key),version=Number(old?.fields['同步版本']||0)+1;
 const rec={id:'process:'+key,version,createdAt:Date.now(),status:'active',templateName:name,templateSnapshot:{name,fields:details},fields:[...details,{key:'images',label:'测试照片',type:'image',text:'',photos:[{fileToken:oldPhoto,hash:'fixture',signature:'fixture'}]}]};
 const {fields}=feishuRecordFields(rec);Object.assign(fields,{'同步编号':key,'用户编号':'native-layout-test','提交人':'自建模板测试员（模拟）','同步时间':Date.now()});
 const expanded=native(fields);await client.upsert(old,expanded,randomUUID());return {expanded,saved:await client.find(key)};
}
await save(nameA,detailsA,'native-layout-test-a');
ok('实际原生整理代码：自建模板自动建列和视图');
await save(nameB,[{key:'b1',label:'乙模板专用字段',type:'voice',text:'不可出现在甲模板',photos:[]}],'native-layout-test-b');
ok('长名称及同前缀模板分别建视图');
const updated=[...detailsA,{key:'new',label:'后加字段',type:'voice',text:'修改模板后自动出现',photos:[]}];
const a=await save(nameA,updated,'native-layout-test-a');
for(const [column,value]of Object.entries({'内容｜同名项目':'第一项','内容｜同名项目（2）':'第二项','内容｜同名项目（2）（2）':'第三项不能覆盖第二项','内容｜空白项目':'','内容｜后加字段':'修改模板后自动出现'})) assert.equal(fieldText(a.saved.fields[column]),value);
assert.equal(fieldText(a.saved.fields['内容｜长文字']),detailsA[4].text);
assert.equal(a.saved.fields['照片'][0].file_token,oldPhoto);
ok('同名列不覆盖、空值和长文字保留、图片关联、模板新增字段');
const views=(await client.call(root+'/views?page_size=100')).data.items;
const count=views.length;
native(a.expanded);assert.equal((await client.call(root+'/views?page_size=100')).data.items.length,count);
ok('重复调用不创建重复视图');
// Simulate syncing an older record snapshot after a newer record has been saved.
native({...a.expanded,'字段明细':JSON.stringify(detailsA)});
const fields=(await client.call(root+'/fields?page_size=100')).data.items;
const checked=[];
for(const v of views){
 const d=(await client.call(root+'/views/'+v.view_id)).data.view;
 const conditions=d.property?.filter_info?.conditions;
 if(!conditions?.length)continue;
 const owner=JSON.parse(conditions[0].value)[0];
 if(![nameA,nameB,'新品试制'].includes(owner))continue;
 const visible=fields.filter(f=>!d.property.hidden_fields?.includes(f.field_id)).map(f=>f.field_name);
 assert.ok(!visible.includes('部门'));
 if(owner===nameA){assert.ok(visible.includes('内容｜后加字段'));assert.ok(!visible.includes('内容｜乙模板专用字段'));}
 if(owner===nameB){assert.ok(!visible.includes('内容｜后加字段'));assert.ok(visible.includes('内容｜乙模板专用字段'));}
 if(owner==='新品试制')assert.ok(!visible.includes('内容｜同名项目'));
 checked.push({template:owner,view:v.view_name,id:v.view_id,visible});
}
assert.equal(checked.length,3);ok('旧快照不隐藏新增列；其他模板无串列；部门隐藏');
report.status='passed';report.views=checked;report.testRecords=['native-layout-test-a','native-layout-test-b'];
await writeFile('output/app-1.2.2-live-test.json',JSON.stringify(report,null,2));
