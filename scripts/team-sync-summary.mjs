import { readFile, writeFile, mkdir } from "node:fs/promises";
import { apiRequest, validateEndpoint } from "../src/team-sync.js";
import { FeishuClient, fieldText } from "../server/sync/feishu.mjs";
import { summarizeRecords } from "../src/team-sync-core.js";
let summary;
if (process.argv[2] === "--direct") {
  const config = JSON.parse(await readFile(".sync-private/feishu-direct.json", "utf8"));
  if (!config.tableId) throw new Error("请先完成飞书直连建表配置");
  const rows = await new FeishuClient(config).all();
  const records = rows.filter(({ fields }) => fields["同步编号"] && fields["录入时间"] != null && Number.isFinite(Number(fields["录入时间"]))).map(({ fields }) => ({
    userId: fieldText(fields["用户编号"]), userName: fieldText(fields["提交人"]), templateName: fieldText(fields["模板"]),
    category: fieldText(fields["问题分类"]), status: { "已记录": "active", "已归档": "archived", "已删除": "deleted" }[fieldText(fields["状态"])],
    urgent: fieldText(fields["是否紧急"]) === "紧急", photoCount: Number(fields["照片数量"] || 0), createdAt: Number(fields["录入时间"]),
  }));
  summary = { generatedAt: Date.now(), ...summarizeRecords(records) };
} else {
  const endpoint = validateEndpoint(process.argv[2]);
  const admin = JSON.parse(await readFile(".sync-private/admin.json", "utf8"));
  summary = await apiRequest({ endpoint, token: admin.token }, "/summary");
}
await mkdir("output", { recursive: true });
await writeFile("output/team-sync-summary.json", JSON.stringify(summary, null, 2));
const esc = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const tables = [["提交人", summary.byUser], ["模板", summary.byTemplate], ["问题分类", summary.byCategory], ["状态", summary.byStatus], ["录入日期", summary.byDay]].map(([title, values]) => `<h2>${title}</h2><table><tr><th>${title}</th><th>记录数</th></tr>${Object.entries(values).sort((a, b) => b[1] - a[1]).map(([name, count]) => `<tr><td>${esc(name)}</td><td>${count}</td></tr>`).join("")}</table>`).join("");
await writeFile("output/team-sync-summary.html", `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>团队记录汇总</title><style>body{font:17px/1.6 sans-serif;max-width:900px;margin:32px auto;padding:0 20px;color:#152d40}table{border-collapse:collapse;width:100%}th,td{text-align:left;border:1px solid #cad6dd;padding:8px}th{background:#edf4f5}</style><h1>团队记录汇总</h1><p>有效记录 ${summary.total} 条 · 照片 ${summary.photos} 张 · 紧急 ${summary.urgent} 条</p><p>生成于 ${esc(new Date(summary.generatedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }))}。已删除记录不参与统计；已归档不等同于已整改。</p>${tables}</html>`);
console.log("已生成 output/team-sync-summary.html 和 JSON 汇总。报告不包含接入密钥。");
