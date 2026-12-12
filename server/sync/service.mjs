import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { fieldText } from "./feishu.mjs";
import { summarizeRecords } from "../../src/team-sync-core.js";

const hash = value => createHash("sha256").update(value).digest("hex");
const fail = (message, status = 400) => { const error = new Error(message); error.status = status; throw error; };
const text = (value, max = 200) => typeof value === "string" && value.length <= max ? value : fail("字段类型或长度不符合要求");
const validId = value => typeof value === "string" && /^[a-zA-Z0-9_:-]{1,160}$/.test(value);
const equal = (a, b) => typeof a === "string" && typeof b === "string" && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createSyncService({ feishu, users, adminTokenHash, signingKey }) {
  if (!Array.isArray(users) || !users.length || !signingKey || signingKey.length < 32) throw new Error("Missing server authentication configuration");
  if (new Set(users.map(user => user.id)).size !== users.length || users.some(user => !/^[a-zA-Z0-9_-]{1,80}$/.test(user.id) || !user.name || !/^[a-f0-9]{64}$/.test(user.tokenHash))) throw new Error("Invalid user authentication configuration");
  let serial = Promise.resolve();
  const locked = fn => { const next = serial.then(fn); serial = next.catch(() => {}); return next; };
  const signature = (user, recordId, receipt) => createHmac("sha256", signingKey).update(JSON.stringify([user.id, recordId, receipt.fileToken, receipt.hash])).digest("hex");
  const uuid = key => { const h = hash(key); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };

  function authenticate(header) {
    if (!header?.startsWith("Bearer ") || header.length > 512) fail("请导入管理员发放的个人同步配置", 401);
    const tokenHash = hash(header.slice(7));
    if (adminTokenHash && equal(tokenHash, adminTokenHash)) return { admin: true };
    const user = users.find(item => !item.disabled && equal(tokenHash, item.tokenHash));
    if (!user) fail("同步凭证无效或已停用，请联系管理员", 401);
    return user;
  }

  async function photo(user, body) {
    if (!validId(body.recordId)) fail("记录编号不正确");
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(body.dataUrl || "");
    if (!match) fail("仅支持 JPEG、PNG、WebP 照片");
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length || buffer.length > 3 * 1024 * 1024) fail("照片超过 3 MB，请先缩小照片后重试", 413);
    const detected = buffer[0] === 255 && buffer[1] === 216 ? "image/jpeg"
      : buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png"
      : buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : "";
    if (detected !== match[1]) fail("照片格式与文件内容不一致");
    const digest = hash(buffer);
    const fileToken = await feishu.upload(buffer, match[1], `${hash(user.id).slice(0, 10)}-${digest.slice(0, 20)}.${match[1].slice(6)}`);
    const receipt = { fileToken, hash: digest };
    return { ...receipt, signature: signature(user, body.recordId, receipt) };
  }

  async function record(user, body) {
    if (!validId(body.id) || !Number.isSafeInteger(body.version) || body.version < 1) fail("同步编号或版本不正确");
    if (!["active", "archived", "deleted"].includes(body.status)) fail("记录状态不正确");
    if (!Number.isFinite(body.createdAt) || body.createdAt < 0 || body.createdAt > Date.now() + 86400000) fail("录入时间不正确");
    if (!Array.isArray(body.fields)) fail("缺少模板字段");
    const attachments = [];
    const details = body.fields.map(field => {
      const value = { key: text(field.key), label: text(field.label), type: text(field.type, 30), text: text(field.text || "", 20000) };
      if (!Array.isArray(field.photos)) fail("照片数据格式不正确");
      value.photos = field.photos.map(receipt => {
        if (!receipt || typeof receipt.fileToken !== "string" || !equal(receipt.signature, signature(user, body.id, receipt))) fail("照片归属验证失败", 403);
        const index = attachments.length;
        attachments.push({ file_token: receipt.fileToken });
        return { index, hash: receipt.hash };
      });
      return value;
    });
    const detailJson = JSON.stringify(details);
    const snapshot = JSON.stringify(body.templateSnapshot || {});
    // Fail visibly instead of silently truncating fields or dropping photos.
    if (detailJson.length > 20000 || snapshot.length > 20000) fail("这条记录或模板超过飞书单元格容量，请缩短文字或拆分记录", 413);
    const key = `${user.id}:${body.id}`;
    const fields = {
      "同步编号": key, "用户编号": user.id, "提交人": user.name, "部门": user.department || "",
      "模板": text(body.templateName), "问题分类": text(body.category || ""), "是否紧急": body.urgent === true ? "紧急" : "普通",
      "状态": { active: "已记录", archived: "已归档", deleted: "已删除" }[body.status],
      "归档分类": text(body.archiveCategory || ""), "录入时间": body.createdAt, "同步时间": Date.now(),
      "问题描述": text(body.description || "", 20000), "字段明细": detailJson, "模板快照": snapshot,
      "图片位置": JSON.stringify(details.filter(field => field.photos.length).map(field => ({ key: field.key, label: field.label, photos: field.photos }))),
      "照片": body.status === "deleted" ? [] : attachments,
      "照片数量": body.status === "deleted" ? 0 : attachments.length, "同步版本": body.version,
    };
    const existing = await feishu.find(key);
    const remoteVersion = Number(existing?.fields?.["同步版本"] || 0);
    if (remoteVersion >= body.version) return { version: remoteVersion, duplicate: remoteVersion === body.version };
    await feishu.upsert(existing, fields, uuid(key));
    return { version: body.version };
  }

  async function summary() {
    const records = await feishu.all();
    return { generatedAt: Date.now(), ...summarizeRecords(records.filter(({ fields }) => fields["同步编号"] && Number.isFinite(Number(fields["录入时间"])) && fields["录入时间"] !== null).map(({ fields }) => ({
      userId: fieldText(fields["用户编号"]), userName: fieldText(fields["提交人"]),
      templateName: fieldText(fields["模板"]), category: fieldText(fields["问题分类"]),
      status: { "已记录": "active", "已归档": "archived", "已删除": "deleted" }[fieldText(fields["状态"])],
      urgent: fieldText(fields["是否紧急"]) === "紧急", photoCount: Number(fields["照片数量"] || 0), createdAt: Number(fields["录入时间"]),
    }))) };
  }

  return {
    async handle(method, path, authorization, body = {}) {
      const user = authenticate(authorization);
      if (!body || typeof body !== "object" || Array.isArray(body)) fail("请求必须是 JSON 对象");
      if (path === "/summary" && method === "GET") {
        if (!user.admin) fail("仅管理员可查看汇总", 403);
        return locked(summary);
      }
      if (user.admin) fail("管理员凭证不能用于员工录入", 403);
      if (method === "GET" && path === "/me") return { id: user.id, name: user.name, department: user.department || "" };
      if (method === "POST" && path === "/photo") return locked(() => photo(user, body));
      if (method === "POST" && path === "/record") return locked(() => record(user, body));
      if (method === "POST" && path === "/event") return locked(async () => {
        await feishu.event({ "事件时间": new Date().toISOString(), "事件类型": text(body.eventType), "模板名称": text(body.templateName || ""), "应用版本": text(body.appVersion || ""), "系统版本": text(body.systemVersion || ""), "成功/失败": text(body.result || "成功"), "错误信息": text(body.errorMessage || "") });
        return { accepted: true };
      });
      fail("接口不存在", 404);
    },
  };
}
