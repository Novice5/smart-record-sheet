import {readFile,writeFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {decryptDirectConfig} from './lib/direct-config.mjs';
import {FeishuClient,fieldText} from '../server/sync/feishu.mjs';
import {feishuRecordFields} from '../src/feishu-record.js';
const source=await readFile('src/main.js','utf8'),context=vm.createContext({});
vm.runInContext(source.slice(source.indexOf('const PROCESS_FIELD_DEFINITIONS ='),source.indexOf('const installBtn ='))+'\nglobalThis.formats=DEFAULT_PROCESS_FORMATS;',context);
const formats=JSON.parse(JSON.stringify(context.formats));
formats.push({id:'demo-custom-device',name:'演示-设备巡检1029',fields:[{key:'device',label:'设备编号',type:'voice',enabled:true},{key:'result',label:'检查结果',type:'option',enabled:true,options:['正常','需要维护']},{key:'advice',label:'处理建议',type:'voice',enabled:true}]});
const common={'工装编号':'DEMO-MJ-001','一致性评价':'不合格','原因分析':'【演示】定位间隙偏大，复核工装尺寸。','整改方案':'【演示】调整定位块并复测。','整改措施':'【演示】临时加装定位垫片，复测确认。','整改单位':'试制小组（演示）','试模时间':'2026-10-29 09:00（演示）','分厂':'试制中心','车间':'演示装配车间','工序':'【演示】定位装配','工艺文件要求':'【演示】按作业指导书完成定位与复核。','一级类别':'J设备','二级类别':'J04设备参数','问题类型':'结构问题','科室':'工艺科（演示）','门牌':'【演示】门牌完整清晰','桌面':'【演示】物品定置，发现一处标签缺失','岗位标识牌':'【演示】已配备','电脑主机':'【演示】线缆需重新绑扎','侧柜标识':'【演示】抽屉标签完整','坐位要求':'【演示】离岗椅子归位','地面':'【演示】区域标识清晰','家电电器':'【演示】责任人标识齐全','天花板':'【演示】未见积尘','墙面':'【演示】宣传板高度统一','办公区域卫生':'【演示】窗台有少量积尘，建议清理','亮点加分':'【演示】工具分类标识清晰','亮点':'【演示】工具按使用频率分区摆放','备注':'【演示数据，非真实业务】仅展示模板字段及同步结果。','检查日期':'2026-10-29（演示）','责任单位':'演示装配小组','隐患描述':'【演示】消防器材前有周转箱遮挡。','隐患类别':'消防器材、设施','隐患性质':'一般隐患','整改负责人':'演示负责人','整改情况':'现场整改','设备编号':'DEMO-A-001','检查结果':'需要维护','处理建议':'【演示】检查连接部位并安排保养。'};
const problems={'新品试制':'【演示】新产品外壳与定位支架装配存在间隙。','试模通报':'【演示】试模样件定位尺寸偏差，需调整工装。','工艺监督':'【演示】设备参数与作业指导书要求不一致。','6S检查':'【演示】工具区有一处定置标签缺失。'};
const base='C:/Users/ovv26/Desktop/direct-emulator-test-1792741038777';
const config=decryptDirectConfig(JSON.parse(await readFile(base+'.feishu-sync.json','utf8')),(await readFile(base+'.password.txt','utf8')).trim());
const client=new FeishuClient(config),root=client.tablePath().replace(/\/records$/,'');
const report={date:'2026-10-29',method:'使用 App 相同的模板定义、字段映射和 FeishuLayout 原生整理类，在电脑上调用真实飞书接口。不是手机逐步录屏。',items:[]};
const token=await client.token(),photo=await readFile('public/icon-192.png');
async function persist(){await writeFile('output/all-template-demo-results.json',JSON.stringify(report,null,2));}
for(const format of formats){
 const key='all-template-demo-20261029-'+format.id,old=await client.find(key);
 const stages=[{step:'读取模板定义',time:new Date().toISOString(),details:format.fields.length+' 项模块'}];
 const display=[],details=[];
 for(const field of format.fields.filter(f=>f.enabled!==false).sort((a,b)=>(a.order||0)-(b.order||0))){
  if(field.type==='sequence'){display.push({label:field.label,type:field.type,value:'1（本地自动序号，不上传飞书）'});continue;}
  let value=field.label==='问题描述'?problems[format.name]||'【演示】检查发现一项待处理问题。':common[field.label]||field.options?.[0]||'【演示】'+field.label+'示例';
  let photos=[];
  if(field.type==='image'){
   const savedPhotos=JSON.parse(fieldText(old?.fields?.['字段明细'])||'[]').find(f=>f.key===field.key)?.photos;
   const oldIndex=savedPhotos?.[0]?.index;
   const fileToken=oldIndex!==undefined?old.fields['照片']?.[oldIndex]?.file_token:null;
   photos=[{fileToken:fileToken||await client.upload(photo,'image/png',`演示图标-${format.id}-${field.key}.png`),hash:'demo-icon',signature:'script-fixture'}];value='示例图标 1 张（非现场照片）';
  }
  display.push({label:field.label,type:field.type,value});
  details.push({key:field.key,label:field.label,type:field.type,text:field.type==='image'?'':value,photos});
 }
 stages.push({step:'填写演示内容',time:new Date().toISOString(),details:`${details.filter(f=>f.type!=='image').length} 个文字字段，${details.filter(f=>f.type==='image').length} 个图片模块`});
 const record={id:'process:'+key,version:Number(old?.fields['同步版本']||0)+1,status:'active',createdAt:Date.now(),templateName:format.name,templateSnapshot:format,fields:details};
 const row=feishuRecordFields(record).fields;Object.assign(row,{'同步编号':key,'用户编号':'all-template-demo','提交人':'模板演示用户（模拟）','同步时间':Date.now()});
 const expanded=JSON.parse(execFileSync('C:/Program Files/Android/Android Studio/jbr/bin/java.exe',['-cp','C:/temp/feishu-layout-tests;C:/temp/feishu-layout-tests/json.jar','com.local.voicephoto.LayoutLiveCheck'],{input:JSON.stringify({token,root:'https://open.feishu.cn/open-apis'+root,fields:row})+'\n',encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:4e6}));
 stages.push({step:'自动整理模板列和专属视图',time:new Date().toISOString()});
 await client.upsert(old,expanded,randomUUID());
 const saved=await client.find(key);
 for(const f of details.filter(f=>f.type!=='image'))assert.equal(fieldText(saved.fields['内容｜'+f.label]),f.text);
 assert.equal(saved.fields['照片']?.length||0,details.filter(f=>f.type==='image').length);
 const views=(await client.call(root+'/views?page_size=100')).data.items;let target;
 for(const v of views){const d=(await client.call(root+'/views/'+v.view_id)).data.view;if(d.property?.filter_info?.conditions?.some(x=>x.value===JSON.stringify([format.name])))target=v;}
 assert.ok(target);
 stages.push({step:'飞书回读核对通过',time:new Date().toISOString(),details:'全部文字、照片数量和模板视图匹配'});
 report.items.push({name:format.name,kind:format.id==='demo-custom-device'?'自建模板':'内置模板',modules:format.fields.length,textCount:details.filter(f=>f.type!=='image').length,photoCount:details.filter(f=>f.type==='image').length,fields:display,stages,view:target.view_name,recordId:saved.record_id,url:`https://xcnabbtshy49.feishu.cn/base/${config.appToken}?table=${config.tableId}&view=${target.view_id}`,status:'passed'});
 await persist();console.log('完成 '+format.name+'：文字 '+report.items.at(-1).textCount+' 列，图片 '+report.items.at(-1).photoCount+' 张');
}
report.status='passed';await persist();console.log('全部 7 个实例已完成');
