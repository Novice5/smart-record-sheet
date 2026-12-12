import { mkdir, writeFile } from "node:fs/promises";
import { feishuRecordFields } from "../src/feishu-record.js";

const fields = [
  { key: "problem", label: "问题描述", type: "voice", text: "[自动联调测试] Android 11 模拟器", photos: [] },
  { key: "photo", label: "问题图片", type: "image", text: "", photos: [] },
];
const record = {
  id: "process:feishu-smoke", version: 1, status: "active", createdAt: Date.now(),
  templateName: "[测试] Android 上传联调", category: "自动测试", description: fields[0].text,
  fields, templateSnapshot: { name: "[测试] Android 上传联调", fields: fields.map(({ photos, ...field }) => field) },
};
await mkdir(".sync-private", { recursive: true });
await writeFile(".sync-private/smoke-fixture.json", JSON.stringify(feishuRecordFields(record)), { mode: 0o600 });
console.log("Prepared synthetic test record; no credentials in fixture.");
