import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { resolve, join, relative } from "node:path";
import { encryptDirectConfig } from "../scripts/lib/direct-config.mjs";

test("Node encrypted provisioning files decrypt in the actual Android Java crypto implementation", t => {
  const javaRoot = process.env.JAVA_HOME || resolve(".jdk/temurin21");
  const java = join(javaRoot, "bin", process.platform === "win32" ? "java.exe" : "java");
  const javac = join(javaRoot, "bin", process.platform === "win32" ? "javac.exe" : "javac");
  if (!existsSync(java) || !existsSync(javac)) { t.skip("JDK not installed"); return; }
  mkdirSync("output", { recursive: true });
  // Keep Java command-line paths ASCII on Windows locales without Unicode support.
  const dir = relative(process.cwd(), mkdtempSync(resolve("output/java-direct-test-")));
  const compile = spawnSync(javac, ["-encoding", "UTF-8", "-d", dir, "android/app/src/main/java/com/local/voicephoto/DirectSyncCrypto.java", "tests/java/DirectCryptoCheck.java"], { encoding: "utf8", windowsHide: true });
  assert.equal(compile.status, 0, compile.stderr);
  const config = { type: "voice-photo-feishu-direct", version: 1, appId: "cli_test001", appSecret: "fictional-secret-123456789", appToken: "baseTest001", tableId: "tblTest001", user: { id: "user001", name: "测试员", department: "测试部门" } };
  const password = "test-passphrase-only-1234", envelope = encryptDirectConfig(config, password);
  const run = spawnSync(java, ["-cp", dir, "DirectCryptoCheck"], { input: [password, envelope.salt, envelope.iv, envelope.data, Buffer.from(JSON.stringify(config)).toString("base64")].join("\n") + "\n", encoding: "utf8", windowsHide: true });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /PASS/);
});
