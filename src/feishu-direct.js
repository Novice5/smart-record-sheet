import { feishuRecordFields } from "./feishu-record.js";

export function createDirectRequest(plugin) {
  return async (config, path, body) => {
    if (config?.mode !== "feishu-direct" || !config.binding) throw new Error("请先导入飞书直连配置");
    const binding = config.binding;
    if (path === "/photo") return plugin.uploadPhoto({ ...body, binding });
    if (path === "/record") return plugin.saveRecord({ binding, recordId: body.id, submitterName: body.submitterName, version: body.version, ...feishuRecordFields(body) });
    // Usage telemetry is not necessary for business-record sync and consumes API quota.
    if (path === "/event") return { accepted: false };
    throw new Error("直连模式不支持此操作");
  };
}

