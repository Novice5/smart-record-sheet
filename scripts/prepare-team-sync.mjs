import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { FeishuClient, RECORD_FIELDS } from "../server/sync/feishu.mjs";
import { validateEndpoint } from "../src/team-sync.js";

const root = resolve(".sync-private");
const envPath = resolve(root, "cloud-env.json");
const sha = value => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const [action, ...args] = process.argv.slice(2);
const option = key => { const index = args.indexOf(key); return index < 0 ? "" : args[index + 1] || ""; };
const save = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });

try {
  await mkdir(root, { recursive: true });
  if (action === "init") {
    if (await access(envPath).then(() => true, () => false)) throw new Error("私密配置已存在，未覆盖。");
    let properties = {};
    try {
      properties = Object.fromEntries((await readFile("android/stats-secrets.properties", "utf8")).split(/\r?\n/).filter(line => /^feishu\./.test(line)).map(line => { const index = line.indexOf("="); return [line.slice(0, index).trim(), line.slice(index + 1).trim()]; }));
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    const adminToken = secret();
    await save(envPath, {
      FEISHU_APP_ID: properties["feishu.appId"] || "", FEISHU_APP_SECRET: properties["feishu.appSecret"] || "",
      FEISHU_APP_TOKEN: properties["feishu.appToken"] || "", FEISHU_TABLE_ID: "",
      FEISHU_USAGE_TABLE_ID: properties["feishu.tableId"] || "", SYNC_USERS_JSON: "[]",
      SYNC_SIGNING_KEY: secret(), SYNC_ADMIN_TOKEN_HASH: sha(adminToken),
      SYNC_ALLOWED_ORIGINS: "https://localhost,http://localhost,capacitor://localhost,http://localhost:5173,http://127.0.0.1:5173",
    });
    await save(resolve(root, "admin.json"), { token: adminToken });
    console.log("已准备 .sync-private/cloud-env.json 和管理员凭证。未调用云服务，未打印密钥。");
  } else if (action === "add-user") {
    const env = JSON.parse(await readFile(envPath, "utf8"));
    const id = option("--id"), name = option("--name"), department = option("--department");
    const endpoint = validateEndpoint(option("--endpoint"));
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !name || name.length > 100 || department.length > 100) throw new Error("请提供有效的 --id、--name、--department、--endpoint。");
    const users = JSON.parse(env.SYNC_USERS_JSON);
    if (users.some(user => user.id === id)) throw new Error("该用户已存在，未覆盖个人凭证。一个接入身份只用于一台设备。");
    const token = secret();
    users.push({ id, name, department, tokenHash: sha(token) });
    env.SYNC_USERS_JSON = JSON.stringify(users);
    await save(resolve(root, `user-${id}.json`), { type: "voice-photo-team-sync", endpoint, token });
    await save(envPath, env);
    console.log(`已生成 .sync-private/user-${id}.json；还需把更新后的云端环境变量部署到云函数。个人文件只发给对应使用者。`);
  } else if (action === "provision-feishu") {
    const env = JSON.parse(await readFile(envPath, "utf8"));
    if (env.FEISHU_TABLE_ID) throw new Error("业务汇总表已配置，未重复创建。");
    const feishu = new FeishuClient({ appId: env.FEISHU_APP_ID, appSecret: env.FEISHU_APP_SECRET, appToken: env.FEISHU_APP_TOKEN });
    const result = await feishu.call(`/bitable/v1/apps/${encodeURIComponent(env.FEISHU_APP_TOKEN)}/tables`, {
      method: "POST", body: { table: { name: "团队记录汇总", default_view_name: "所有记录", fields: RECORD_FIELDS.map(([field_name, type]) => ({ field_name, type })) } },
    });
    env.FEISHU_TABLE_ID = result.data.table_id;
    if (!env.FEISHU_TABLE_ID) throw new Error("建表接口未返回表格编号，请到飞书确认，勿重复执行。");
    await save(envPath, env);
    console.log(`已创建团队记录汇总表：${env.FEISHU_TABLE_ID}，原使用统计表保持不变。`);
  } else {
    console.log("Usage: node scripts/prepare-team-sync.mjs init | provision-feishu | add-user --id user001 --name NAME --department DEPT --endpoint HTTPS_URL");
    process.exitCode = 1;
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
