import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { FeishuClient, fieldText } from "../server/sync/feishu.mjs";

const config = JSON.parse(await readFile(".sync-private/feishu-direct.json", "utf8"));
const rows = (await new FeishuClient(config).all()).filter(({ fields }) => {
  const key = fieldText(fields["同步编号"]);
  return key.startsWith("emulator-test:") && key.endsWith(":process:feishu-smoke");
});
assert.equal(rows.length, 1, "Repeated test submissions must keep exactly one remote row");
const { fields, record_id: recordId } = rows[0];
assert.equal(fieldText(fields["提交人"]), "上传联调测试");
assert.equal(fieldText(fields["状态"]), "已记录");
assert.equal(fields["照片"].length, 1);
assert.equal(Number(fields["照片数量"]), 1);
assert.ok(Number(fields["同步版本"]) >= 6);
const details = JSON.parse(fieldText(fields["字段明细"]));
const locations = JSON.parse(fieldText(fields["图片位置"]));
const image = await readFile("android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png");
const hash = createHash("sha256").update(image).digest("hex");
assert.equal(details[1].photos[0].hash, hash);
assert.equal(locations[0].photos[0].index, 0);
assert.equal(locations[0].photos[0].hash, hash);
const report = {
  checkedAt: new Date().toISOString(), environment: "Android 11 / API 30 emulator",
  tableId: config.tableId, recordId, testRows: rows.length, photos: 1,
  version: Number(fields["同步版本"]), state: fieldText(fields["状态"]),
  recordAndPhotoFieldsVerified: true,
  nativeTestPhases: ["config decryption and Keystore", "photo upload and idempotent record write", "offline failure", "retry, archive, deletion, restore and invalid receipt rejection"],
  pendingManualChecks: ["system file picker import UI", "physical-device camera", "automatic offline queue through app UI"],
};
await writeFile("output/feishu-android-verification.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
