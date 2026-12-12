import { createServer } from "node:http";
import { FeishuClient } from "./feishu.mjs";
import { createSyncService } from "./service.mjs";

const env = process.env;
for (const key of ["FEISHU_APP_ID", "FEISHU_APP_SECRET", "FEISHU_APP_TOKEN", "FEISHU_TABLE_ID", "SYNC_USERS_JSON", "SYNC_SIGNING_KEY", "SYNC_ADMIN_TOKEN_HASH"]) {
  if (!env[key]) throw new Error(`Missing environment variable: ${key}`);
}
const service = createSyncService({
  feishu: new FeishuClient({ appId: env.FEISHU_APP_ID, appSecret: env.FEISHU_APP_SECRET, appToken: env.FEISHU_APP_TOKEN, tableId: env.FEISHU_TABLE_ID, usageTableId: env.FEISHU_USAGE_TABLE_ID }),
  users: JSON.parse(env.SYNC_USERS_JSON), signingKey: env.SYNC_SIGNING_KEY, adminTokenHash: env.SYNC_ADMIN_TOKEN_HASH,
});
const allowedOrigins = new Set((env.SYNC_ALLOWED_ORIGINS || "https://localhost,http://localhost,capacitor://localhost,http://127.0.0.1:5173,http://localhost:5173").split(","));
createServer(async (req, res) => {
  const origin = req.headers.origin;
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (origin && allowedOrigins.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers.Vary = "Origin";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
  }
  const respond = (status, body) => { res.writeHead(status, headers); res.end(JSON.stringify(body)); };
  if (origin && !allowedOrigins.has(origin)) { respond(403, { message: "未允许的应用来源" }); return; }
  if (req.method === "OPTIONS") { respond(204, {}); return; }
  try {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) { respond(413, { message: "请求过大，请减少单张照片大小" }); return; }
      chunks.push(chunk);
    }
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    const path = new URL(req.url, "http://localhost").pathname;
    const result = await service.handle(req.method, path, req.headers.authorization, body);
    respond(200, result);
  } catch (error) {
    const status = error instanceof SyntaxError ? 400 : error.status || 500;
    respond(status, { message: status === 500 ? "同步服务暂时不可用，请稍后重试" : error.message });
  }
}).listen(Number(env.PORT || 9000), "0.0.0.0", () => console.log("Record sync service ready"));
