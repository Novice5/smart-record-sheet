// Run with: node scripts/organize-feishu-templates.mjs <encrypted-config> <password-file>
// Reads credentials only into memory; never prints them.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { decryptDirectConfig } from './lib/direct-config.mjs';
import { FeishuClient, fieldText } from '../server/sync/feishu.mjs';
const [configFile, passwordFile] = process.argv.slice(2);
if (!configFile || !passwordFile) throw new Error('请提供加密配置和口令文件路径');
const config = decryptDirectConfig(JSON.parse(await readFile(configFile, 'utf8')), (await readFile(passwordFile, 'utf8')).trim());
const client = new FeishuClient(config);
const root = client.tablePath().replace(/\/records$/, '');
async function list(part) {
  const items = []; let page = '';
  do {
    const {data} = await client.call(`${root}/${part}?page_size=100${page}`);
    items.push(...data.items);
    page = data.has_more ? `&page_token=${encodeURIComponent(data.page_token)}` : '';
  } while (page);
  return items;
}
// Read views before making any changes: existing configurations may lack this scope.
const views = await list('views');
const fields = await list('fields');
const records = await client.all();
await mkdir('output', {recursive:true});
const backup = `output/feishu-before-layout-${Date.now()}.json`;
await writeFile(backup, JSON.stringify({fields, views, records}, null, 2));
const templates = new Map(), updates = [];
for (const record of records) {
  const name = fieldText(record.fields['模板']);
  const raw = fieldText(record.fields['字段明细']);
  if (!name || !raw || (/测试|配置验证|联调/.test(name) && name !== process.argv[4])) continue;
  const details = JSON.parse(raw), values = {};
  for (const field of details) {
    if (field.type === 'image') continue;
    const base = `内容｜${field.label}`;
    let column = base, n = 2;
    while (Object.hasOwn(values, column)) column = `${base}（${n++}）`;
    values[column] = field.text || '';
    if (!templates.has(name)) templates.set(name, new Set());
    templates.get(name).add(column);
  }
  updates.push({record, values});
}
for (const name of new Set([...templates.values()].flatMap(set => [...set]))) {
  if (fields.some(f => f.field_name === name)) continue;
  const {data} = await client.call(`${root}/fields`, {method:'POST', body:{field_name:name, type:1}});
  fields.push(data.field);
}
for (const {record, values} of updates) {
  await client.call(`${root}/records/${record.record_id}`, {method:'PUT', body:{fields:values}});
}
for (const [template, columns] of templates) {
  const viewName = template.slice(0, 20);
  let view = views.find(v => v.view_name === viewName);
  if (!view) view = (await client.call(`${root}/views`, {method:'POST', body:{view_name:viewName,view_type:'grid'}})).data.view;
  const visible = new Set(['提交人','录入时间','模板','状态','照片', ...columns]);
  const hidden = fields.filter(f => !f.is_primary && !visible.has(f.field_name)).map(f => f.field_id);
  await client.call(`${root}/views/${view.view_id}`, {method:'PATCH', body:{property:{hidden_fields:hidden,
    filter_info:{conjunction:'and',conditions:[{field_id:fields.find(f=>f.field_name==='模板').field_id,operator:'is',value:JSON.stringify([template])}]}}}});
}
const original = views.find(v => v.view_name === '全部记录');
if (original) await client.call(`${root}/views/${original.view_id}`, {method:'PATCH',body:{view_name:'同步明细',property:{hidden_fields:fields.filter(f=>f.field_name==='部门').map(f=>f.field_id)}}});
console.log(`已整理 ${templates.size} 个模板视图、${updates.length} 条记录。备份：${backup}`);
