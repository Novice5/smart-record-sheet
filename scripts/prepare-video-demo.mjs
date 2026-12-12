import {readFile,writeFile} from 'node:fs/promises';
import vm from 'node:vm';
const s=await readFile('src/main.js','utf8'),c=vm.createContext({});vm.runInContext(s.slice(s.indexOf('const PROCESS_FIELD_DEFINITIONS ='),s.indexOf('const installBtn ='))+';globalThis.formats=DEFAULT_PROCESS_FORMATS;',c);
const prior=JSON.parse(await readFile('output/all-template-demo-results.json','utf8'));
const cases=JSON.parse(JSON.stringify(c.formats)).map(f=>({...f,values:prior.items.find(x=>x.name===f.name).fields}));
cases.push({id:'video-custom',name:'录屏自建设备巡检',custom:true,fields:[{key:'custom_device',label:'设备编号',type:'voice',enabled:true},{key:'custom_result',label:'检查结果',type:'option',enabled:true,options:['正常','需要维护']},{key:'custom_advice',label:'处理建议',type:'voice',enabled:true}],values:[{label:'设备编号',value:'【录屏演示】DEMO-A-001'},{label:'检查结果',value:'需要维护'},{label:'处理建议',value:'【录屏演示】检查连接部位并安排保养。'}]});
await writeFile('output/video-demo-fixtures.json',JSON.stringify({cases,photo:(await readFile('public/icon-192.png')).toString('base64')}));
console.log('7 video fixtures ready');
