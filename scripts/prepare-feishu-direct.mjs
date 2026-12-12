import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { FeishuClient, RECORD_FIELDS } from "../server/sync/feishu.mjs";
import { encryptDirectConfig, validateDirectConfig } from "./lib/direct-config.mjs";

const path = ".sync-private/feishu-direct.json";
const [action, ...args] = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i < 0 ? "" : args[i + 1] || ""; };
const save = (name, data, exclusive = false) => writeFile(name, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600, flag: exclusive ? "wx" : "w" });
try {
  await mkdir(".sync-private", { recursive: true });
  if (action === "init") {
    const old = JSON.parse(await readFile(".sync-private/cloud-env.json", "utf8"));
    await save(path, { appId: old.FEISHU_APP_ID, appSecret: old.FEISHU_APP_SECRET, appToken: old.FEISHU_APP_TOKEN, tableId: "" }, true);
    console.log(`已准备 ${path}，未联网，未显示密钥。完成飞书权限和建表后再生成配置。`);
  } else if (action === "schema") {
    console.log(JSON.stringify(RECORD_FIELDS.map(([field_name, type]) => ({ field_name, type })), null, 2));
  } else if (action === "package") {
    const config = validateDirectConfig({ ...JSON.parse(await readFile(path, "utf8")), type: "voice-photo-feishu-direct", version: 1,
      user: { id: option("--id"), name: option("--name"), department: option("--department") },
    });
    const password = randomBytes(18).toString("base64url");
    const stem = `.sync-private/direct-${config.user.id}-${Date.now()}`;
    await save(`${stem}.feishu-sync.json`, encryptDirectConfig(config, password), true);
    await writeFile(`${stem}.password.txt`, `${password}\n`, { mode: 0o600, flag: "wx" });
    console.log(`加密配置：${stem}.feishu-sync.json\n配置口令：${stem}.password.txt\n请分别交给管理员导入，不要上传到 Gitee 或其他公开地址。`);
  } else if (action === "provision" || action === "check") {
    const config = JSON.parse(await readFile(path, "utf8"));
    if (!config.appId || !config.appSecret || !config.appToken) throw new Error("本地飞书配置不完整");
    const feishu = new FeishuClient(config);
    if (action === "provision" && !config.tableId) {
      const name = "团队记录汇总（直连）";
      const found = [];
      let page = "";
      do {
        const result = await feishu.call(`/bitable/v1/apps/${config.appToken}/tables?page_size=100${page ? `&page_token=${encodeURIComponent(page)}` : ""}`);
        found.push(...(result.data.items || []).filter(table => table.name === name));
        page = result.data.has_more ? result.data.page_token : "";
      } while (page);
      if (found.length > 1) throw new Error("存在同名表格，请管理员确认 tableId，未重复创建");
      if (found.length === 1) config.tableId = found[0].table_id;
      else {
        const result = await feishu.call(`/bitable/v1/apps/${config.appToken}/tables`, { method: "POST",
          body: { table: { name, default_view_name: "全部记录", fields: RECORD_FIELDS.map(([field_name, type]) => ({ field_name, type })) } },
        });
        config.tableId = result.data.table_id;
      }
      if (!config.tableId) throw new Error("飞书未返回表格编号，请人工检查，勿重复建表");
      await save(path, config);
    }
    if (!config.tableId) throw new Error("尚未建业务汇总表；不修改旧使用统计表");
    const result = await feishu.call(`/bitable/v1/apps/${config.appToken}/tables/${config.tableId}/fields?page_size=100`);
    for (const [name, type] of RECORD_FIELDS) {
      if (!result.data.items.some(field => field.field_name === name && field.type === type)) throw new Error(`汇总表缺少正确类型的字段：${name}`);
    }
    await feishu.find("configuration-probe");
    console.log("飞书字段及查重权限检查通过。尚需实际测试新增、修改和照片上传。");
  } else throw new Error("Usage: node scripts/prepare-feishu-direct.mjs init | schema | provision | check | package --id user001 --name NAME --department DEPT");
} catch (error) { console.error(error.code === "EEXIST" ? "私密配置已存在，未覆盖。" : error.message); process.exitCode = 1; }
