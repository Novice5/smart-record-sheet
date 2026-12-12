import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createTeamSync, validateEndpoint } from "../src/team-sync.js";
import { reconcileEntries, summarizeRecords } from "../src/team-sync-core.js";
import { createSyncService } from "../server/sync/service.mjs";
import { FeishuClient } from "../server/sync/feishu.mjs";

const sha = value => createHash("sha256").update(value).digest("hex");
const aliceToken = "a".repeat(64), bobToken = "b".repeat(64), adminToken = "c".repeat(64);
const aliceAuth = `Bearer ${aliceToken}`, bobAuth = `Bearer ${bobToken}`;
const photo = "data:image/jpeg;base64,/9j/2Q==";
const record = (overrides = {}) => ({
  id: "process:record-1", templateName: "工艺监督", createdAt: 1704067200000,
  status: "active", description: "海绵起翘", category: "工艺问题", urgent: false, templateSnapshot: { name: "工艺监督", fields: [] },
  fields: [{ key: "problem", label: "问题描述", type: "voice", text: "海绵起翘", images: [] }], ...overrides,
});
const serverRecord = (overrides = {}) => ({ ...record(overrides), version: overrides.version || 1, fields: (overrides.fields || record().fields).map(({ images, ...field }) => ({ ...field, photos: field.photos || [] })) });

function mockBackend() {
  const rows = new Map();
  const calls = { creates: 0, updates: 0, uploads: 0 };
  const feishu = {
    async find(key) { return rows.get(key); },
    async upsert(existing, fields) {
      existing ? calls.updates++ : calls.creates++;
      rows.set(fields["同步编号"], { record_id: `rec-${rows.size}`, fields: structuredClone(fields) });
    },
    async upload() { calls.uploads++; return `file-${calls.uploads}`; },
    async all() { return [...rows.values()]; },
    async event() {},
  };
  const config = { feishu, signingKey: "s".repeat(64), adminTokenHash: sha(adminToken), users: [{ id: "alice", name: "张三", tokenHash: sha(aliceToken) }, { id: "bob", name: "李四", tokenHash: sha(bobToken) }] };
  return { rows, calls, config, service: createSyncService(config) };
}

async function clientHarness(t, { online = true, stored, request } = {}) {
  const backend = mockBackend();
  const states = [];
  const store = { value: stored || { config: { endpoint: "https://sync.example", token: aliceToken }, entries: {} } };
  let isOnline = online;
  const sync = await createTeamSync({
    read: async () => structuredClone(store.value), write: async value => { store.value = structuredClone(value); },
    online: () => isOnline, digest: async value => sha(value), onStatus: value => states.push(value),
    request: request || (async (config, path, body) => backend.service.handle(body === undefined ? "GET" : "POST", path, `Bearer ${config.token}`, body)),
  });
  t.after(() => sync.close());
  return { sync, store, states, backend, setOnline: value => { isOnline = value; } };
}

test("unchanged saves do not enqueue a new revision; archive, delete and restore do", () => {
  const r = record();
  let entries = reconcileEntries({}, [r]);
  entries = reconcileEntries(entries, [r]);
  assert.equal(entries[r.id].version, 1);
  entries = reconcileEntries(entries, [{ ...r, status: "archived" }]);
  assert.equal(entries[r.id].version, 2);
  entries = reconcileEntries(entries, []);
  assert.equal(entries[r.id].record.status, "deleted");
  assert.equal(entries[r.id].version, 3);
  entries = reconcileEntries(entries, []);
  assert.equal(entries[r.id].version, 3);
  entries = reconcileEntries(entries, [r]);
  assert.equal(entries[r.id].version, 4);
});

test("offline save persists queue, restart and reconnect upload exactly one row", async t => {
  const client = await clientHarness(t, { online: false });
  await client.sync.reconcile([record()]);
  await client.sync.flush();
  assert.equal(client.backend.calls.creates, 0);
  client.sync.close();
  const resumed = await clientHarness(t, { stored: client.store.value });
  await resumed.sync.flush();
  await resumed.sync.flush();
  assert.equal(resumed.backend.calls.creates, 1);
  assert.equal(resumed.states.at(-1).pending, 0);
});

test("photos are uploaded once and reused on text edits, no raw photos in row JSON", async t => {
  const client = await clientHarness(t);
  const r = record({ fields: [{ key: "photos", label: "问题图片", type: "image", text: "", images: [photo] }] });
  await client.sync.reconcile([r]); await client.sync.flush();
  await client.sync.reconcile([{ ...r, description: "更新描述" }]); await client.sync.flush();
  assert.equal(client.backend.calls.uploads, 1);
  assert.equal(client.backend.calls.creates, 1);
  assert.equal(client.backend.calls.updates, 1);
  const fields = [...client.backend.rows.values()][0].fields;
  assert.equal(fields["照片数量"], 1);
  assert.ok(!JSON.stringify(fields).includes("base64"));
});

test("failed upload keeps local queue unacknowledged and succeeds after retry", async t => {
  let attempts = 0;
  const backend = mockBackend();
  const client = await clientHarness(t, { request: async (config, path, body) => {
    if (++attempts === 1) throw new Error("network unavailable");
    return backend.service.handle("POST", path, aliceAuth, body);
  } });
  await client.sync.reconcile([record()]); await client.sync.flush();
  assert.equal(client.store.value.entries[record().id].acknowledged, 0);
  await client.sync.flush();
  assert.equal(client.store.value.entries[record().id].acknowledged, 1);
});

test("lost response retries against persistent remote row even after service restart", async t => {
  const backend = mockBackend();
  let service = backend.service, first = true;
  const client = await clientHarness(t, { request: async (config, path, body) => {
    const result = await service.handle("POST", path, aliceAuth, body);
    if (first) { first = false; service = createSyncService(backend.config); throw new Error("response lost"); }
    return result;
  } });
  await client.sync.reconcile([record()]); await client.sync.flush(); await client.sync.flush();
  assert.equal(backend.calls.creates, 1);
  assert.equal(client.states.at(-1).pending, 0);
});

test("edit during an in-flight request is not accidentally acknowledged", async t => {
  let release, started;
  const startedPromise = new Promise(resolve => { started = resolve; });
  const wait = new Promise(resolve => { release = resolve; });
  const client = await clientHarness(t, { request: async (config, path, body) => { started(); await wait; return { version: body.version }; } });
  await client.sync.reconcile([record()]);
  const running = client.sync.flush();
  await startedPromise;
  await client.sync.reconcile([record({ description: "新内容" })]);
  release(); await running;
  const item = client.store.value.entries[record().id];
  assert.equal(item.version, 2);
  assert.equal(item.acknowledged, 1);
  assert.equal(client.states.at(-1).pending, 1);
});

test("multiple users with identical local IDs are isolated; client cannot spoof owner", async () => {
  const backend = mockBackend();
  await backend.service.handle("POST", "/record", aliceAuth, serverRecord({ userId: "bob" }));
  await backend.service.handle("POST", "/record", bobAuth, serverRecord());
  assert.equal(backend.rows.size, 2);
  assert.equal(backend.rows.get("alice:process:record-1").fields["提交人"], "张三");
});

test("simultaneous identical submissions create one row; stale revision never overwrites", async () => {
  const { service, calls, rows } = mockBackend();
  await Promise.all([1, 2, 3].map(() => service.handle("POST", "/record", aliceAuth, serverRecord())));
  assert.equal(calls.creates, 1);
  await service.handle("POST", "/record", aliceAuth, serverRecord({ version: 3, description: "最新描述" }));
  const stale = await service.handle("POST", "/record", aliceAuth, serverRecord({ version: 2, description: "旧描述" }));
  assert.equal(stale.version, 3);
  assert.equal([...rows.values()][0].fields["问题描述"], "最新描述");
});

test("a photo receipt cannot be moved to another owner or record", async () => {
  const { service } = mockBackend();
  const receipt = await service.handle("POST", "/photo", aliceAuth, { recordId: record().id, dataUrl: photo });
  const body = serverRecord({ fields: [{ key: "images", label: "照片", type: "image", photos: [receipt] }] });
  await service.handle("POST", "/record", aliceAuth, body);
  await assert.rejects(service.handle("POST", "/record", bobAuth, body), { status: 403 });
  await assert.rejects(service.handle("POST", "/record", aliceAuth, { ...body, id: "process:other" }), { status: 403 });
});

test("anonymous and normal users cannot obtain the administrator summary", async () => {
  const { service } = mockBackend();
  await assert.rejects(service.handle("GET", "/summary", ""), { status: 401 });
  await assert.rejects(service.handle("GET", "/summary", aliceAuth), { status: 403 });
  await assert.rejects(service.handle("POST", "/record", `Bearer ${adminToken}`, serverRecord()), { status: 403 });
});

test("archive is counted, deletion excluded, restore updates the same row", async () => {
  const { service, calls } = mockBackend();
  for (const [index, status] of ["active", "archived", "deleted", "active"].entries()) {
    await service.handle("POST", "/record", aliceAuth, serverRecord({ version: index + 1, status, urgent: true }));
    const summary = await service.handle("GET", "/summary", `Bearer ${adminToken}`);
    assert.equal(summary.total, status === "deleted" ? 0 : 1);
    assert.equal(summary.urgent, status === "deleted" ? 0 : 1);
  }
  assert.equal(calls.creates, 1);
  assert.equal(calls.updates, 3);
});

test("invalid and over-size photos are rejected before any Feishu call", async () => {
  const { service, calls } = mockBackend();
  await assert.rejects(service.handle("POST", "/photo", aliceAuth, { recordId: record().id, dataUrl: "data:image/jpeg;base64,SGVsbG8=" }), { status: 400 });
  await assert.rejects(service.handle("POST", "/photo", aliceAuth, { recordId: record().id, dataUrl: `data:image/jpeg;base64,${Buffer.alloc(3 * 1024 * 1024 + 1).toString("base64")}` }), { status: 413 });
  assert.equal(calls.uploads, 0);
});

test("cloud API caches tenant token and multipart uploads contain the target base", async () => {
  const requests = [];
  const client = new FeishuClient({ appId: "id", appSecret: "secret", appToken: "base", tableId: "table" }, async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => url.includes("tenant_access_token") ? { code: 0, tenant_access_token: "server-token", expire: 7200 } : url.includes("upload_all") ? { code: 0, data: { file_token: "photo-token" } } : { code: 0, data: { items: [] } } };
  });
  await client.find("alice:record"); await client.find("alice:record");
  await client.upload(Buffer.from([255, 216, 255, 217]), "image/jpeg", "photo.jpeg");
  assert.equal(requests.filter(item => item.url.includes("tenant_access_token")).length, 1);
  const upload = requests.at(-1).options.body;
  assert.equal(upload.get("parent_node"), "base");
  assert.equal(upload.get("parent_type"), "bitable_image");
  assert.equal(upload.get("file").size, 4);
});

test("HTTP or credential-bearing remote endpoints are rejected", () => {
  assert.throws(() => validateEndpoint("http://example.com"));
  assert.throws(() => validateEndpoint("https://token@example.com"));
  assert.throws(() => validateEndpoint("https://example.com?secret=1"));
  assert.equal(validateEndpoint("http://localhost:9000/"), "http://localhost:9000");
});

test("statistics use China business day and do not equate archive with resolution", () => {
  const summary = summarizeRecords([{ userId: "a", userName: "张三", templateName: "工艺", category: "设备", status: "archived", urgent: true, photoCount: 2, createdAt: Date.parse("2026-10-21T17:00:00Z") }]);
  assert.equal(summary.byDay["2026-10-22"], 1);
  assert.equal(summary.byStatus.archived, 1);
  assert.equal(summary.photos, 2);
});

test("one invalid row does not prevent other records from synchronizing", async t => {
  const client = await clientHarness(t);
  await client.sync.reconcile([record({ createdAt: -1 }), record({ id: "process:valid-2" })]);
  await client.sync.flush();
  assert.equal(client.backend.calls.creates, 1);
  assert.equal(client.states.at(-1).pending, 1);
});

test("special category names cannot collide with object prototype properties", () => {
  const summary = summarizeRecords([{ userId: "a", userName: "a", status: "active", category: "__proto__", templateName: "constructor", createdAt: 0 }]);
  assert.equal(summary.byCategory.__proto__, 1);
  assert.equal(summary.byTemplate.constructor, 1);
});

test("refusing initial team connection uploads nothing", async t => {
  const client = await clientHarness(t, { stored: { entries: {}, config: null } });
  await client.sync.reconcile([record()]);
  await client.sync.connect({ type: "voice-photo-team-sync", endpoint: "https://sync.example", token: aliceToken }, async () => false);
  await client.sync.flush();
  assert.equal(client.backend.calls.creates, 0);
  assert.equal(client.store.value.config, null);
});
