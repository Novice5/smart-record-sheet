export const RECORD_FIELDS = [
  ["同步编号", 1], ["用户编号", 1], ["提交人", 1], ["部门", 1], ["模板", 1],
  ["问题分类", 1], ["是否紧急", 1], ["状态", 1], ["归档分类", 1],
  ["录入时间", 5], ["同步时间", 5], ["问题描述", 1], ["字段明细", 1],
  ["模板快照", 1], ["图片位置", 1], ["照片", 17], ["照片数量", 2], ["同步版本", 2],
];

export class FeishuClient {
  constructor(config, fetchImpl = fetch) { this.config = config; this.fetch = fetchImpl; }
  async token() {
    if (this.accessToken && Date.now() < this.expiresAt) return this.accessToken;
    const result = await this.call("/auth/v3/tenant_access_token/internal", {
      method: "POST", body: { app_id: this.config.appId, app_secret: this.config.appSecret }, anonymous: true,
    });
    this.accessToken = result.tenant_access_token;
    this.expiresAt = Date.now() + (result.expire - 120) * 1000;
    return this.accessToken;
  }
  async call(path, { method = "GET", body, anonymous = false } = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      const form = body instanceof FormData;
      const response = await this.fetch(`https://open.feishu.cn/open-apis${path}`, {
        method, signal: controller.signal, redirect: "error",
        headers: { ...(!anonymous ? { Authorization: `Bearer ${await this.token()}` } : {}), ...(!form && body !== undefined ? { "Content-Type": "application/json" } : {}) },
        body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      });
      const json = await response.json();
      if (!response.ok || json.code !== 0) {
        // Do not forward upstream request bodies, tokens or uploaded content to clients/logs.
        const error = new Error(`飞书接口失败 (${json.code || response.status})，请管理员检查权限、表格容量及调用额度`);
        error.status = response.status === 429 ? 429 : 502;
        throw error;
      }
      return json;
    } finally { clearTimeout(timeout); }
  }
  tablePath() { return `/bitable/v1/apps/${encodeURIComponent(this.config.appToken)}/tables/${encodeURIComponent(this.config.tableId)}/records`; }
  async find(key) {
    const result = await this.call(`${this.tablePath()}/search?page_size=2`, {
      method: "POST", body: { filter: { conjunction: "and", conditions: [{ field_name: "同步编号", operator: "is", value: [key] }] }, automatic_fields: false },
    });
    const items = result.data?.items || [];
    if (items.length > 1) throw new Error("同步编号重复，请管理员处理后重试");
    return items[0];
  }
  async upsert(existing, fields, clientToken) {
    if (existing) return this.call(`${this.tablePath()}/${encodeURIComponent(existing.record_id)}`, { method: "PUT", body: { fields } });
    return this.call(`${this.tablePath()}?client_token=${clientToken}`, { method: "POST", body: { fields } });
  }
  async upload(buffer, mime, fileName) {
    const form = new FormData();
    form.append("file_name", fileName);
    form.append("parent_type", "bitable_image");
    form.append("parent_node", this.config.appToken);
    form.append("size", String(buffer.length));
    form.append("file", new Blob([buffer], { type: mime }), fileName);
    const result = await this.call("/drive/v1/medias/upload_all", { method: "POST", body: form });
    return result.data.file_token;
  }
  async all() {
    const records = [];
    let pageToken = "";
    do {
      const result = await this.call(`${this.tablePath()}?page_size=500${pageToken ? `&page_token=${encodeURIComponent(pageToken)}` : ""}`);
      records.push(...result.data.items);
      pageToken = result.data.has_more ? result.data.page_token : "";
    } while (pageToken);
    return records;
  }
  async event(fields) {
    if (!this.config.usageTableId) return;
    return this.call(`/bitable/v1/apps/${encodeURIComponent(this.config.appToken)}/tables/${encodeURIComponent(this.config.usageTableId)}/records`, { method: "POST", body: { fields } });
  }
}

export function fieldText(value) {
  return Array.isArray(value) ? value.map(part => part.text || "").join("") : String(value ?? "");
}
