import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createTeamSync } from "../src/team-sync.js";
import { createDirectRequest } from "../src/feishu-direct.js";
import { feishuRecordFields } from "../src/feishu-record.js";
import { encryptDirectConfig, decryptDirectConfig } from "../scripts/lib/direct-config.mjs";

const profile = { id: "user001:device001", name: "测试员", department: "测试部门" };
const status = { connected: true, binding: "binding-1", profile };
const record = () => ({ id: "process:1", version: 1, templateName: "工艺监督", status: "active", createdAt: 1704067200000,
  fields: [{ key: "problem", label: "问题描述", type: "voice", text: "测试问题", images: [], photos: [] }],
});
const config = { type: "voice-photo-feishu-direct", version: 1, appId: "cli_test001", appSecret: "fictional-secret-123456789", appToken: "baseTest001", tableId: "tblTest001", user: { id: "user001", name: "测试员", department: "测试部门" } };
const password = "test-passphrase-only-1234";

test("encrypted configuration round trips without exposing credential text", () => {
  const envelope = encryptDirectConfig(config, password);
  assert.equal(JSON.stringify(envelope).includes(config.appSecret), false);
  assert.equal(JSON.stringify(envelope).includes(config.appId), false);
  assert.deepEqual(decryptDirectConfig(envelope, password), config);
});
test("wrong passwords, tampered ciphertext and unsupported parameters are rejected", () => {
  const envelope = encryptDirectConfig(config, password);
  assert.throws(() => decryptDirectConfig(envelope, "incorrect-password"));
  const encrypted = Buffer.from(envelope.data, "base64"); encrypted[1] ^= 1;
  assert.throws(() => decryptDirectConfig({ ...envelope, data: encrypted.toString("base64") }, password));
  assert.throws(() => decryptDirectConfig({ ...envelope, iterations: 1 }, password));
});
test("config without actual table, user identity or sufficient password cannot be exported", () => {
  assert.throws(() => encryptDirectConfig({ ...config, tableId: "" }, password));
  assert.throws(() => encryptDirectConfig({ ...config, user: { ...config.user, id: "../" } }, password));
  assert.throws(() => encryptDirectConfig(config, "short"));
});
test("record mapping preserves order, image locations and original template without accepting spoofed identity", () => {
  const r = record(); r.templateSnapshot = { name: "试模", fields: [{ key: "image", type: "image" }] };
  r.fields.push({ key: "image", label: "问题图片", type: "image", text: "", photos: [{ fileToken: "file-1", hash: "hash", signature: "sig" }] });
  r.userName = "spoofed";
  const { fields, receipts } = feishuRecordFields(r);
  assert.deepEqual(fields["照片"], [{ file_token: "file-1" }]);
  assert.equal(fields["照片数量"], 1);
  assert.equal(JSON.parse(fields["字段明细"])[1].photos[0].index, 0);
  assert.deepEqual(JSON.parse(fields["模板快照"]), r.templateSnapshot);
  assert.equal(fields["提交人"], undefined);
  assert.equal(receipts[0].signature, "sig");
});
test("deleted records clear photos while archive keeps them and does not claim resolution", () => {
  const r = record(); r.fields[0].photos = [{ fileToken: "file-1", hash: "hash", signature: "sig" }];
  const archived = feishuRecordFields({ ...r, status: "archived" });
  const deleted = feishuRecordFields({ ...r, status: "deleted" });
  assert.equal(archived.fields["照片数量"], 1);
  assert.equal(archived.fields["状态"], "已归档");
  assert.deepEqual(deleted.fields["照片"], []);
  assert.deepEqual(deleted.receipts, []);
});
test("oversize, invalid status and missing receipt records fail instead of silently dropping contents", () => {
  assert.throws(() => feishuRecordFields({ ...record(), status: "__proto__" }));
  assert.throws(() => feishuRecordFields({ ...record(), description: "x".repeat(20001) }));
  assert.throws(() => feishuRecordFields({ ...record(), version: 0 }));
  assert.throws(() => feishuRecordFields({ ...record(), fields: [{ ...record().fields[0], photos: [{ fileToken: "x" }] }] }));
});

async function client(t, store = { entries: {}, config: null }) {
  let value = structuredClone(store), online = true;
  const requests = [];
  const adapter = createDirectRequest({
    uploadPhoto: async input => { requests.push(["photo", input]); return { fileToken: "file-1", hash: "hash", signature: "sig" }; },
    saveRecord: async input => { requests.push(["record", input]); return { version: input.version }; },
  });
  const sync = await createTeamSync({ direct: true, read: async () => value, write: async v => { value = structuredClone(v); },
    online: () => online, request: adapter, digest: async input => createHash("sha256").update(input).digest("hex"),
  });
  t.after(() => sync.close());
  return { sync, requests, stored: () => value, offline: () => { online = false; }, online: () => { online = true; } };
}
test("offline direct queue persists then uploads through native bridge; credentials never enter IndexedDB", async t => {
  const c = await client(t); await c.sync.bindNative(status); c.offline();
  const r = record(); r.fields[0].images = ["data:image/jpeg;base64,/9j/2Q=="];
  await c.sync.reconcile([r]); await c.sync.flush(); assert.equal(c.requests.length, 0);
  c.sync.close();
  const resumed = await client(t, c.stored()); await resumed.sync.bindNative(status); await resumed.sync.flush();
  assert.deepEqual(resumed.requests.map(r => r[0]), ["photo", "record"]);
  assert.deepEqual(Object.keys(resumed.stored().config).sort(), ["binding", "mode", "profile"]);
  await resumed.sync.flush(); assert.equal(resumed.requests.length, 2);
});
test("same native identity keeps acknowledgments while new device resets old photo receipts", async t => {
  const c = await client(t); await c.sync.bindNative(status);
  const r = record(); r.fields[0].images = ["data:image/jpeg;base64,/9j/2Q=="];
  await c.sync.reconcile([r]); await c.sync.flush(); await c.sync.bindNative(status); await c.sync.flush();
  assert.equal(c.requests.length, 2);
  await c.sync.bindNative({ ...status, binding: "binding-2" }); await c.sync.flush();
  assert.equal(c.requests.length, 4);
});
test("missing native Keystore identity disables restored web queue; cloud configs cannot be imported", async t => {
  const c = await client(t); await c.sync.bindNative(status); await c.sync.reconcile([record()]);
  await c.sync.bindNative({ connected: false }); await c.sync.flush(); assert.equal(c.requests.length, 0);
  await assert.rejects(c.sync.connect({ type: "voice-photo-team-sync", token: "x".repeat(64), endpoint: "https://example.com" }, () => true));
});
test("direct bridge has no arbitrary endpoint or usage telemetry and locks the binding parameter", async () => {
  const calls = [];
  const request = createDirectRequest({ uploadPhoto: async args => calls.push(args), saveRecord: async () => {} });
  const c = { mode: "feishu-direct", binding: "original" };
  await request(c, "/photo", { recordId: "record-1", dataUrl: "test", binding: "spoofed" });
  assert.equal(calls[0].binding, "original");
  assert.equal((await request(c, "/event", {})).accepted, false);
  await assert.rejects(request(c, "https://example.com", {}));
  await assert.rejects(request({ endpoint: "https://example.com" }, "/record", record()));
});

test("records deleted before first sync send only a tombstone, never upload their photos", async t => {
  const c = await client(t); await c.sync.bindNative(status);
  const r = record(); r.status = "deleted"; r.fields[0].images = ["data:image/jpeg;base64,/9j/2Q=="];
  await c.sync.reconcile([r]); await c.sync.flush();
  assert.deepEqual(c.requests.map(r => r[0]), ["record"]);
  assert.equal(c.requests[0][1].fields["照片数量"], 0);
});

test("self-entered submitter persists across edits and name changes; historical signatures survive migration", async t => {
  let name = "张三", data;
  const sync = await createTeamSync({direct: true, read: async () => data, write: async v => { data = v; },
    online: () => false, getSubmitterName: () => name });
  t.after(() => sync.close());
  await sync.bindNative(status);
  await sync.reconcile([record()]);
  assert.equal(data.entries['process:1'].record.submitterName, '张三');
  name = '李四';
  await sync.reconcile([{...record(), description: '修改内容'}, {...record(), id: 'process:2'}]);
  assert.equal(data.entries['process:1'].record.submitterName, '张三');
  assert.equal(data.entries['process:2'].record.submitterName, '李四');
  delete data.entries['process:1'].record.submitterName;
  data.entries['process:1'].acknowledged = 1;
  await sync.reconcile([record()]);
  assert.equal(data.entries['process:1'].record.submitterName, profile.name);
});

test("missing self-entered name stops before photo upload", async t => {
  let data;
  const calls=[];
  const sync=await createTeamSync({direct:true,read:async()=>data,write:async v=>{data=v;},online:()=>true,
    getSubmitterName:()=>'',request:async(...args)=>{calls.push(args);return {};},digest:async()=> 'hash'});
  t.after(()=>sync.close());
  await sync.bindNative(status);
  const r=record();r.fields[0].images=['data:image/jpeg;base64,/9j/2Q=='];
  await sync.reconcile([r]);await sync.flush();
  assert.equal(calls.length,0);assert.equal(data.entries[r.id].acknowledged,0);
});

test("same photo in multiple modules shares one attachment and every reference stays valid", () => {
 const r=record(), photo={fileToken:'same-token',hash:'same-hash',signature:'same-signature'};
 r.fields=['总体照片','问题照片','亮点照片'].map((label,i)=>({key:'photo'+i,label,type:'image',text:'',photos:[{...photo}]}));
 const result=feishuRecordFields(r);
 assert.equal(result.fields['照片'].length,1);
 assert.equal(result.fields['照片数量'],1);
 assert.equal(result.receipts.length,1);
 assert.deepEqual(JSON.parse(result.fields['字段明细']).map(f=>f.photos[0].index),[0,0,0]);
 assert.deepEqual(JSON.parse(result.fields['图片位置']).map(f=>f.photos[0].index),[0,0,0]);
 r.fields[1].photos[0].hash='conflicting';
 assert.throws(()=>feishuRecordFields(r),/凭证不一致/);
});
