package com.local.voicephoto.test;

import android.content.Context;
import android.os.Bundle;
import android.util.Base64;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.local.voicephoto.DirectSyncCrypto;
import com.local.voicephoto.FeishuDirectPlugin;
import java.io.File;
import java.io.DataInputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Opt-in live integration test. Credentials are supplied separately, never compiled in. */
@RunWith(AndroidJUnit4.class)
public class FeishuDirectSmokeTest {
    private static final String RECORD = "process:feishu-smoke";
    private File directory;
    private TestPlugin plugin;

    private byte[] fixture(String file) throws Exception {
        String transportToken = InstrumentationRegistry.getArguments().getString("transportToken", "");
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress("127.0.0.1", 18767), 10000);
            socket.setSoTimeout(10000);
            socket.getOutputStream().write((new JSONObject().put("token", transportToken).put("file", file).toString() + "\n").getBytes(StandardCharsets.UTF_8));
            DataInputStream input = new DataInputStream(socket.getInputStream());
            int length = input.readInt();
            assertTrue("Invalid fixture length", length > 0 && length < 1048576);
            byte[] bytes = new byte[length]; input.readFully(bytes); return bytes;
        }
    }

    private static final class TestPlugin extends FeishuDirectPlugin {
        private final Context context;
        TestPlugin(Context context) { this.context = context; }
        @Override public Context getContext() { return context; }
    }

    private static final class Result extends PluginCall {
        private final CountDownLatch latch = new CountDownLatch(1);
        private JSONObject value;
        private String error;
        Result(String name, JSONObject data) throws Exception {
            super(null, "FeishuDirect", "smoke", name, new JSObject(data.toString()));
        }
        @Override public void resolve(JSObject data) { value = data; latch.countDown(); }
        @Override public void reject(String message) { error = message; latch.countDown(); }
        JSONObject await(boolean expectFailure) throws Exception {
            assertTrue("Native callback timed out", latch.await(240, TimeUnit.SECONDS));
            if (expectFailure) assertNotNull("Expected a rejected native call", error);
            else assertNull("Native call failed: " + error, error);
            return value;
        }
    }

    private Object invoke(String name, Class<?>[] types, Object... args) throws Exception {
        Method method = FeishuDirectPlugin.class.getDeclaredMethod(name, types);
        method.setAccessible(true);
        return method.invoke(plugin, args);
    }

    private JSONObject config() throws Exception {
        return (JSONObject) invoke("loadConfig", new Class<?>[0]);
    }

    private JSONObject status() throws Exception {
        Result result = new Result("status", new JSONObject());
        plugin.status(result);
        return result.await(false);
    }

    private JSONObject row() throws Exception {
        JSONObject c = config();
        String key = (String) invoke("recordKey", new Class<?>[]{JSONObject.class, String.class}, c, RECORD);
        String token = (String) invoke("tokenFor", new Class<?>[]{JSONObject.class}, c);
        return (JSONObject) invoke("find", new Class<?>[]{JSONObject.class, String.class, String.class}, c, key, token);
    }

    private static String text(Object value) throws Exception {
        if (!(value instanceof JSONArray)) return String.valueOf(value);
        StringBuilder result = new StringBuilder();
        JSONArray parts = (JSONArray) value;
        for (int i = 0; i < parts.length(); i++) result.append(parts.getJSONObject(i).optString("text"));
        return result.toString();
    }

    private void report(String step) {
        Bundle message = new Bundle();
        message.putString("stream", "FEISHU_SMOKE " + step + "\n");
        InstrumentationRegistry.getInstrumentation().sendStatus(0, message);
    }

    private JSONObject read(String name) throws Exception {
        return new JSONObject(new String(Files.readAllBytes(new File(directory, name).toPath()), StandardCharsets.UTF_8));
    }

    private void write(String name, JSONObject value) throws Exception {
        Files.write(new File(directory, name).toPath(), value.toString().getBytes(StandardCharsets.UTF_8));
    }

    private long revision(long relative) throws Exception {
        return read("remote.json").optLong("baseVersion", 1) + relative - 1;
    }

    private void initialize() throws Exception {
        JSONObject envelope = new JSONObject(new String(fixture("config.json"), StandardCharsets.UTF_8));
        byte[] passwordBytes = fixture("password.txt");
        char[] password;
        try { password = new String(passwordBytes, StandardCharsets.UTF_8).trim().toCharArray(); }
        finally { Arrays.fill(passwordBytes, (byte) 0); }
        byte[] plain;
        try {
            plain = DirectSyncCrypto.decrypt(password, Base64.decode(envelope.getString("salt"), 0),
                Base64.decode(envelope.getString("iv"), 0), Base64.decode(envelope.getString("data"), 0));
        } finally { Arrays.fill(password, '\0'); }
        JSONObject c;
        try { c = new JSONObject(new String(plain, StandardCharsets.UTF_8)); }
        finally { Arrays.fill(plain, (byte) 0); }
        assertEquals("emulator-test", c.getJSONObject("user").getString("id"));
        invoke("validateConfig", new Class<?>[]{JSONObject.class}, c);
        JSONObject old = config();
        if (old != null) {
            assertEquals(invoke("identity", new Class<?>[]{JSONObject.class}, old), invoke("identity", new Class<?>[]{JSONObject.class}, c));
        }
        c.put("deviceId", old == null ? UUID.randomUUID().toString() : old.getString("deviceId"));
        c.put("receiptKey", old == null ? Base64.encodeToString(DirectSyncCrypto.random(32), Base64.NO_WRAP) : old.getString("receiptKey"));
        String token = (String) invoke("tokenFor", new Class<?>[]{JSONObject.class}, c);
        String path = (String) invoke("tableRoot", new Class<?>[]{JSONObject.class}, c);
        JSONObject fields = (JSONObject) invoke("callApi", new Class<?>[]{String.class, String.class, JSONObject.class, String.class}, path + "/fields?page_size=100", "GET", null, token);
        assertTrue(fields.getJSONObject("data").getJSONArray("items").length() >= 18);
        invoke("find", new Class<?>[]{JSONObject.class, String.class, String.class}, c, "configuration-probe", token);
        invoke("saveConfig", new Class<?>[]{JSONObject.class}, c);
        JSONObject exposed = status();
        assertTrue(exposed.getBoolean("connected"));
        assertFalse(exposed.has("appSecret"));
        byte[] packet = Files.readAllBytes(new File(plugin.getContext().getNoBackupFilesDir(), "feishu-direct.enc").toPath());
        assertFalse(new String(packet, StandardCharsets.ISO_8859_1).contains(c.getString("appSecret")));
        Files.write(new File(directory, "fixture.json").toPath(), fixture("fixture.json"));
        Files.write(new File(directory, "photo.png").toPath(), fixture("photo.png"));
        report("encrypted import, preflight and Android Keystore persistence passed");
    }

    private JSONObject save(long version, String state, boolean photos, boolean fail, boolean tamper) throws Exception {
        version = revision(version);
        JSONObject fixture = read("fixture.json");
        JSONObject fields = fixture.getJSONObject("fields");
        JSONObject saved = read("state.json");
        JSONObject receipt = saved.getJSONObject("receipt");
        JSONArray receipts = new JSONArray();
        JSONArray attachments = new JSONArray();
        if (photos) {
            attachments.put(new JSONObject().put("file_token", receipt.getString("fileToken")));
            if (tamper) receipt.put("signature", "tampered");
            receipts.put(receipt);
        }
        fields.put("照片", attachments).put("照片数量", photos ? 1 : 0).put("状态", state);
        fields.put("问题描述", "[自动联调测试] Android 11 记录与图片上传，版本 " + version);
        JSONArray details = new JSONArray(fields.getString("字段明细"));
        JSONArray positions = new JSONArray();
        JSONArray references = new JSONArray();
        if (photos) references.put(new JSONObject().put("index", 0).put("hash", receipt.getString("hash")));
        details.getJSONObject(1).put("photos", references);
        if (photos) positions.put(new JSONObject().put("key", "photo").put("label", "问题图片").put("photos", references));
        fields.put("字段明细", details.toString()).put("图片位置", positions.toString());
        JSONObject body = new JSONObject().put("binding", status().getString("binding")).put("recordId", RECORD)
            .put("submitterName", "模拟器测试员").put("version", version).put("fields", fields).put("receipts", receipts);
        Result result = new Result("saveRecord", body);
        plugin.saveRecord(result);
        JSONObject response = result.await(fail);
        if (tamper) assertTrue("Expected photo ownership rejection", result.error.contains("照片归属"));
        if (!fail) assertEquals(version, response.getLong("version"));
        return response;
    }

    @Test public void liveNativeSync() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertTrue("Use the dedicated emulator only", android.os.Build.MODEL.startsWith("sdk_gphone"));
        directory = new File(context.getExternalFilesDir(null), "sync-smoke");
        assertTrue(directory.isDirectory() || directory.mkdirs());
        plugin = new TestPlugin(context);
        String phase = InstrumentationRegistry.getArguments().getString("phase", "");
        try {
            if (phase.equals("init")) {
                initialize();
            } else {
                assertEquals("emulator-test", config().getJSONObject("user").getString("id"));
                assertTrue(status().getBoolean("connected"));
                if (phase.equals("online")) {
                    JSONObject previous = row();
                    long baseline = previous == null ? 1 : previous.getJSONObject("fields").optLong("同步版本") + 1;
                    write("remote.json", new JSONObject().put("baseVersion", baseline));
                    byte[] image = Files.readAllBytes(new File(directory, "photo.png").toPath());
                    if (!new File(directory, "state.json").isFile()) {
                        Result result = new Result("uploadPhoto", new JSONObject().put("binding", status().getString("binding"))
                            .put("recordId", RECORD).put("dataUrl", "data:image/png;base64," + Base64.encodeToString(image, Base64.NO_WRAP)));
                        plugin.uploadPhoto(result);
                        write("state.json", new JSONObject().put("receipt", result.await(false)));
                    }
                    assertEquals(DirectSyncCrypto.hash(image), read("state.json").getJSONObject("receipt").getString("hash"));
                    save(1, "已记录", true, false, false);
                    JSONObject first = row();
                    write("remote.json", new JSONObject().put("baseVersion", baseline).put("recordId", first.getString("record_id")));
                    save(1, "已记录", true, false, false);
                    assertEquals(first.getString("record_id"), row().getString("record_id"));
                    assertEquals(1, row().getJSONObject("fields").getJSONArray("照片").length());
                    report("real photo upload, record create and duplicate retry passed");
                } else if (phase.equals("offline")) {
                    save(2, "已记录", true, true, false);
                    report("offline upload rejected; encrypted local config and cached receipt retained");
                } else if (phase.equals("retry")) {
                    long progress = row().getJSONObject("fields").optLong("同步版本");
                    if (progress <= revision(2)) {
                        save(2, "已记录", true, false, false);
                        save(2, "已记录", true, false, false);
                    }
                    assertEquals(read("remote.json").getString("recordId"), row().getString("record_id"));
                    if (progress <= revision(3)) {
                        save(3, "已归档", true, false, false);
                        assertEquals("已归档", text(row().getJSONObject("fields").get("状态")));
                    }
                    if (progress < revision(4)) save(4, "已记录", true, false, false);
                    if (progress < revision(5)) save(5, "已删除", false, false, false);
                    if (progress <= revision(5)) {
                        JSONArray deletedPhotos = row().getJSONObject("fields").optJSONArray("照片");
                        assertTrue(deletedPhotos == null || deletedPhotos.length() == 0);
                    }
                    save(6, "已记录", true, true, true);
                    save(6, "已记录", true, false, false);
                    JSONObject finalRow = row();
                    assertEquals(read("remote.json").getString("recordId"), finalRow.getString("record_id"));
                    assertEquals(revision(6), finalRow.getJSONObject("fields").getLong("同步版本"));
                    assertEquals(1, finalRow.getJSONObject("fields").getJSONArray("照片").length());
                    report("network recovery, update, archive, delete, restore and invalid receipt rejection passed");
                } else throw new IllegalArgumentException("Unknown test phase");
            }
        } finally {
            Field worker = FeishuDirectPlugin.class.getDeclaredField("worker");
            worker.setAccessible(true);
            ((ExecutorService) worker.get(plugin)).shutdownNow();
        }
    }
}
