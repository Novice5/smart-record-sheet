import { createServer } from "node:net";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";

const token = process.env.FEISHU_SMOKE_TOKEN;
if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new Error("Missing temporary test transport token");
const files = {
  "config.json": process.env.FEISHU_SMOKE_CONFIG,
  "password.txt": process.env.FEISHU_SMOKE_CONFIG?.replace(/\.feishu-sync\.json$/, ".password.txt"),
  "fixture.json": ".sync-private/smoke-fixture.json",
  "photo.png": "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
};
const server = createServer(socket => {
  socket.setTimeout(10000, () => socket.destroy());
  let input = "";
  socket.on("error", () => {});
  socket.on("data", async chunk => {
    input += chunk.toString("utf8");
    if (input.length > 2048) { socket.destroy(); return; }
    if (!input.includes("\n")) return;
    socket.removeAllListeners("data");
    try {
      const request = JSON.parse(input.trim());
      const supplied = Buffer.from(String(request.token || ""));
      if (supplied.length !== 64 || !timingSafeEqual(supplied, Buffer.from(token)) || !Object.hasOwn(files, request.file)) throw new Error("Denied");
      const data = await readFile(files[request.file]);
      const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
      socket.end(Buffer.concat([length, data]));
    } catch { socket.destroy(); }
  });
});
server.listen(18767, "127.0.0.1", () => console.log("Temporary emulator fixture transport ready on loopback"));
setTimeout(() => server.close(), 15 * 60 * 1000).unref();
