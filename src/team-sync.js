import { reconcileEntries, pendingEntries, acknowledge } from "./team-sync-core.js";

export function validateEndpoint(value) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error("同步地址必须使用 HTTPS");
  if (url.username || url.password || url.search || url.hash) throw new Error("同步地址格式不正确");
  return url.href.replace(/\/$/, "");
}

export async function apiRequest(config, path, body, fetchImpl = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetchImpl(`${config.endpoint}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${config.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal, cache: "no-store", redirect: "error",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || `同步失败 (${response.status})`);
    return result;
  } finally { clearTimeout(timeout); }
}

export async function createTeamSync({ read, write, onStatus = () => {}, online = () => navigator.onLine, request = apiRequest, digest, getSubmitterName, direct = false }) {
  let data = await read() || { entries: {}, config: null };
  let serial = Promise.resolve();
  let running = false;
  let timer;
  let failures = 0;
  let lastError = "";
  const notify = () => onStatus({ connected: Boolean(data.config), profile: data.config?.profile, pending: pendingEntries(data.entries).length, running, online: online(), lastError, lastSuccess: data.lastSuccess });
  const change = fn => {
    const operation = serial.then(async () => { const next = fn(data); await write(next); data = next; notify(); });
    serial = operation.catch(() => {});
    return operation;
  };
  const schedule = (delay = 800) => { clearTimeout(timer); timer = setTimeout(() => flush(), delay); };

  async function reconcile(records) {
    await change(current => ({ ...current, entries: reconcileEntries(current.entries, getSubmitterName ? records.map(record => ({
      ...record, submitterName: current.entries[record.id]?.record.submitterName ||
        (current.entries[record.id]?.acknowledged ? current.config?.profile?.name : "") || getSubmitterName().trim(),
    })) : records) }));
    schedule();
  }

  async function flush() {
    clearTimeout(timer);
    await serial;
    if (running || !data.config || !online()) { notify(); return; }
    running = true;
    lastError = "";
    notify();
    try {
      let hadError = false;
      for (const initial of pendingEntries(data.entries)) {
        try {
        const item = data.entries[initial.record.id];
        if (item.version <= item.acknowledged) continue;
        if (getSubmitterName && !item.record.submitterName?.trim()) throw new Error("请先在同步设置中填写提交姓名");
        const config = data.config;
        const fields = [];
        for (const field of item.record.fields) {
          const photos = [];
          for (const dataUrl of item.record.status === "deleted" ? [] : field.images || []) {
            const hash = await digest(dataUrl);
            let receipt = data.entries[item.record.id].photos[hash];
            if (!receipt) {
              receipt = await request(config, "/photo", { recordId: item.record.id, dataUrl });
              await change(current => ({ ...current, entries: { ...current.entries, [item.record.id]: { ...current.entries[item.record.id], photos: { ...current.entries[item.record.id].photos, [hash]: receipt } } } }));
            }
            photos.push(receipt);
          }
          const { images, ...textField } = field;
          fields.push({ ...textField, photos });
        }
        // A local edit during upload gets a later pass; never acknowledge an unsent revision.
        if (data.entries[item.record.id].version !== item.version) continue;
        const result = await request(config, "/record", { ...item.record, fields, version: item.version });
        if (result.version !== item.version) throw new Error("云端版本与本机不一致，请联系管理员，勿重复导入旧备份");
        await change(current => ({ ...current, entries: acknowledge(current.entries, item.record.id, item.version), lastSuccess: Date.now() }));
        } catch (error) {
          hadError = true;
          lastError = error.name === "AbortError" ? "网络超时，稍后自动重试" : error.message;
          if (!online()) break;
        }
      }
      failures = hadError ? failures + 1 : 0;
    } catch (error) {
      failures++;
      lastError = error.name === "AbortError" ? "网络超时，稍后自动重试" : error.message;
    } finally {
      running = false;
      notify();
      if (pendingEntries(data.entries).length) schedule(Math.min(300000, failures ? 5000 * 2 ** Math.min(failures - 1, 6) : 1000));
    }
  }

  async function connect(raw, confirmProfile) {
    if (direct) throw new Error("请在 Android App 中导入飞书直连配置");
    if (raw.type !== "voice-photo-team-sync" || typeof raw.token !== "string" || raw.token.length < 32) throw new Error("请选择管理员发给你的个人同步配置文件");
    const config = { endpoint: validateEndpoint(raw.endpoint), token: raw.token };
    if (data.config && (config.endpoint !== data.config.endpoint || config.token !== data.config.token)) throw new Error("本机已绑定其他同步身份，请联系管理员迁移，避免记录混入他人名下");
    config.profile = await request(config, "/me");
    if (!await confirmProfile(config.profile)) return;
    await change(current => ({ ...current, config }));
    schedule(0);
  }

  async function bindNative(status) {
    if (!direct) throw new Error("当前不是飞书直连模式");
    if (running) throw new Error("正在同步，请稍后再导入配置");
    if (!status?.connected) {
      // A restored web database must not upload using a missing Android Keystore identity.
      await change(current => ({ ...current, config: null }));
      return;
    }
    if (typeof status.binding !== "string" || !status.profile?.id) throw new Error("手机同步配置不完整");
    const changed = data.config?.binding !== status.binding;
    const config = { mode: "feishu-direct", binding: status.binding, profile: status.profile };
    await change(current => ({ ...current, config,
      entries: changed ? Object.keys(current.entries).reduce((result, id) => {
        result[id] = { ...current.entries[id], acknowledged: 0, photos: {} };
        return result;
      }, {}) : current.entries,
    }));
  }

  notify();
  return {
    reconcile, flush, connect, bindNative,
    status: notify,
    sendEvent: event => data.config && online() ? request(data.config, "/event", event).catch(() => {}) : Promise.resolve(),
    close: () => clearTimeout(timer),
  };
}
