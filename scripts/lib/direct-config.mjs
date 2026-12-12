import { pbkdf2Sync, randomBytes, createCipheriv, createDecipheriv } from "node:crypto";

export const ITERATIONS = 300000;
const aad = Buffer.from("voice-photo-feishu-direct:v1");
export function validateDirectConfig(config) {
  if (config?.type !== "voice-photo-feishu-direct" || config.version !== 1) throw new Error("配置类型或版本不正确");
  for (const key of ["appId", "appToken", "tableId"]) {
    if (!/^[a-zA-Z0-9_]{5,160}$/.test(config[key] || "")) throw new Error(`请先填写 ${key}`);
  }
  if (typeof config.appSecret !== "string" || config.appSecret.length < 16 || config.appSecret.length > 256) throw new Error("请先配置飞书密钥");
  const user = config.user;
  if (!user || !/^[a-zA-Z0-9_-]{1,80}$/.test(user.id) || typeof user.name !== "string" || !user.name.trim() || user.name.length > 100 || typeof user.department !== "string" || user.department.length > 100) throw new Error("请提供有效的使用者编号、姓名和部门");
  return config;
}
export function encryptDirectConfig(config, password, random = randomBytes) {
  validateDirectConfig(config);
  if (typeof password !== "string" || password.length < 12) throw new Error("配置口令至少需要 12 位");
  const salt = random(16), iv = random(12);
  const key = pbkdf2Sync(password, salt, ITERATIONS, 32, "sha1");
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(config), "utf8"), cipher.final(), cipher.getAuthTag()]);
    return { type: "voice-photo-feishu-encrypted", version: 1, iterations: ITERATIONS, salt: salt.toString("base64"), iv: iv.toString("base64"), data: encrypted.toString("base64") };
  } finally { key.fill(0); }
}
export function decryptDirectConfig(envelope, password) {
  if (envelope.type !== "voice-photo-feishu-encrypted" || envelope.version !== 1 || envelope.iterations !== ITERATIONS) throw new Error("不支持的加密配置");
  const salt = Buffer.from(envelope.salt, "base64"), iv = Buffer.from(envelope.iv, "base64"), data = Buffer.from(envelope.data, "base64");
  if (salt.length !== 16 || iv.length !== 12 || data.length < 16 || data.length > 32768) throw new Error("加密配置损坏");
  const key = pbkdf2Sync(password, salt, ITERATIONS, 32, "sha1");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(aad); decipher.setAuthTag(data.subarray(-16));
    const plain = Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]);
    try { return validateDirectConfig(JSON.parse(plain.toString("utf8"))); } finally { plain.fill(0); }
  } finally { key.fill(0); }
}
