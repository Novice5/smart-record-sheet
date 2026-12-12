package com.local.voicephoto;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.text.InputType;
import android.util.AtomicFile;
import android.util.Base64;
import android.widget.EditText;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "FeishuDirect")
public class FeishuDirectPlugin extends Plugin {
    private static final String HOST = "https://open.feishu.cn/open-apis";
    private static final String KEY_ALIAS = "voice_photo_feishu_direct_v1";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private JSONObject config;
    private String accessToken;
    private long expiresAt;
    private volatile boolean configuring;
    private final java.util.Map<String, Long> preparedLayouts = new java.util.HashMap<>();
    private final java.util.Set<String> preparedColumns = new java.util.HashSet<>();
    private interface Job { JSONObject run() throws Exception; }
    private static class SafeError extends Exception { SafeError(String message) { super(message); } }

    private void execute(PluginCall call, Job job) {
        worker.execute(() -> {
            try { call.resolve(new JSObject(job.run().toString())); }
            catch (SafeError error) { call.reject(error.getMessage()); }
            catch (Exception error) { call.reject("飞书同步失败，请检查网络或重新导入配置；本地记录已保留"); }
        });
    }

    private static byte[] bytes(String text) { return text.getBytes(StandardCharsets.UTF_8); }
    private static String b64(byte[] value) { return Base64.encodeToString(value, Base64.NO_WRAP); }
    private static byte[] decode(String value) { return Base64.decode(value, Base64.DEFAULT); }
    private static JSONObject object(String key, Object value) throws Exception { return new JSONObject().put(key, value); }
    private AtomicFile storage() { return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "feishu-direct.enc")); }

    private SecretKey deviceKey(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(KEY_ALIAS)) {
            if (!create) throw new SafeError("设备加密密钥不可用，请联系管理员重新配置");
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            generator.generateKey();
        }
        return (SecretKey) store.getKey(KEY_ALIAS, null);
    }

    private JSONObject loadConfig() throws Exception {
        if (config != null) return config;
        if (!storage().getBaseFile().exists()) return null;
        byte[] packet = storage().readFully();
        if (packet.length < 29) throw new SafeError("本机同步配置损坏，请联系管理员");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, deviceKey(false), new GCMParameterSpec(128, Arrays.copyOfRange(packet, 0, 12)));
        byte[] plain = cipher.doFinal(Arrays.copyOfRange(packet, 12, packet.length));
        try { config = new JSONObject(new String(plain, StandardCharsets.UTF_8)); }
        finally { Arrays.fill(plain, (byte) 0); }
        return config;
    }

    private void saveConfig(JSONObject value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, deviceKey(true));
        byte[] plain = bytes(value.toString());
        byte[] encrypted;
        try { encrypted = cipher.doFinal(plain); } finally { Arrays.fill(plain, (byte) 0); }
        AtomicFile file = storage();
        FileOutputStream stream = file.startWrite();
        try {
            stream.write(cipher.getIV()); stream.write(encrypted); file.finishWrite(stream);
        } catch (Exception error) { file.failWrite(stream); throw error; }
        config = value;
        accessToken = null;
    }

    private String identity(JSONObject c) throws Exception {
        return c.getString("appId") + ":" + c.getString("appToken") + ":" + c.getString("tableId") + ":" + c.getJSONObject("user").getString("id");
    }
    private String binding(JSONObject c) throws Exception { return DirectSyncCrypto.hash(bytes(identity(c) + ":" + c.getString("deviceId"))); }
    private JSONObject publicStatus(JSONObject c) throws Exception {
        if (c == null) return object("connected", false);
        JSONObject user = c.getJSONObject("user");
        JSONObject profile = new JSONObject().put("id", user.getString("id") + ":" + c.getString("deviceId"))
            .put("name", user.getString("name")).put("department", user.optString("department", ""));
        return new JSONObject().put("connected", true).put("binding", binding(c)).put("profile", profile);
    }
    private JSONObject requireConfig(PluginCall call) throws Exception {
        JSONObject c = loadConfig();
        if (c == null || !binding(c).equals(call.getString("binding"))) throw new SafeError("同步身份已变更，请重新打开 App");
        return c;
    }
    @PluginMethod public void status(PluginCall call) { execute(call, () -> publicStatus(loadConfig())); }
    @PluginMethod public void digest(PluginCall call) { execute(call, () -> {
        String value = call.getString("value", "");
        if (value.length() > 4200000) throw new SafeError("照片超过 3 MB");
        return object("hash", DirectSyncCrypto.hash(bytes(value)));
    }); }

    @PluginMethod public void configure(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (configuring) { call.reject("配置导入已打开"); return; }
            configuring = true;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
            try { startActivityForResult(call, intent, "configSelected"); }
            catch (Exception error) { configuring = false; call.reject("无法打开系统文件选择器"); }
        });
    }

    @ActivityCallback private void configSelected(PluginCall call, ActivityResult result) {
        if (call == null) { configuring = false; return; }
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            configuring = false; call.resolve(new JSObject().put("cancelled", true)); return;
        }
        worker.execute(() -> {
            try (InputStream stream = getContext().getContentResolver().openInputStream(result.getData().getData())) {
                JSONObject envelope = new JSONObject(new String(readLimited(stream, 65536), StandardCharsets.UTF_8));
                if (!"voice-photo-feishu-encrypted".equals(envelope.optString("type")) || envelope.optInt("version") != 1
                    || envelope.optInt("iterations") != DirectSyncCrypto.ITERATIONS) throw new SafeError("请选择管理员生成的加密配置文件");
                getActivity().runOnUiThread(() -> askPassword(call, envelope));
            } catch (Exception error) { configuring = false; call.reject("无法读取加密配置文件，请重新选择"); }
        });
    }

    private void askPassword(PluginCall call, JSONObject envelope) {
        EditText input = new EditText(getContext());
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        AlertDialog dialog = new AlertDialog.Builder(getActivity()).setTitle("导入飞书直连配置")
            .setMessage("输入管理员提供的配置口令。口令和飞书密钥不会显示在网页中。")
            .setView(input).setPositiveButton("解密", null)
            .setNegativeButton("取消", (d, which) -> cancelled(call)).setOnCancelListener(d -> cancelled(call)).create();
        dialog.setOnShowListener(d -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            if (input.length() < 12) { input.setError("请输入完整的配置口令"); return; }
            char[] password = input.getText().toString().toCharArray(); input.setText(""); dialog.dismiss();
            worker.execute(() -> {
                try {
                    byte[] plain = DirectSyncCrypto.decrypt(password, decode(envelope.getString("salt")), decode(envelope.getString("iv")), decode(envelope.getString("data")));
                    JSONObject candidate;
                    try { candidate = new JSONObject(new String(plain, StandardCharsets.UTF_8)); } finally { Arrays.fill(plain, (byte) 0); }
                    validateConfig(candidate);
                    JSONObject old = loadConfig();
                    if (old != null && !identity(old).equals(identity(candidate))) throw new SafeError("本机已绑定另一身份或表格，不能直接更换以免混淆记录");
                    candidate.put("deviceId", old == null ? UUID.randomUUID().toString() : old.getString("deviceId"));
                    candidate.put("receiptKey", old == null ? b64(DirectSyncCrypto.random(32)) : old.getString("receiptKey"));
                    getActivity().runOnUiThread(() -> confirmImport(call, candidate));
                } catch (SafeError error) { configuring = false; call.reject(error.getMessage()); }
                catch (Exception error) { configuring = false; call.reject("口令不正确或配置文件已损坏"); }
                finally { Arrays.fill(password, '\0'); }
            });
        }));
        dialog.show();
    }

    private void cancelled(PluginCall call) { configuring = false; call.resolve(new JSObject().put("cancelled", true)); }
    private void confirmImport(PluginCall call, JSONObject candidate) {
        JSONObject user = candidate.optJSONObject("user");
        new AlertDialog.Builder(getActivity()).setTitle("确认开启飞书同步")
            .setMessage("身份：" + user.optString("name") + " / " + user.optString("department")
                + "\n本机现有和后续的记录、模板、照片将上传至团队飞书表格，不上传原始录音。"
                + "\n直连不使用云函数，设备会保存加密凭证，无法完全防止设备持有者提取。仅适合可信的内部使用者。")
            .setNegativeButton("取消", (d, which) -> cancelled(call)).setOnCancelListener(d -> cancelled(call))
            .setPositiveButton("确认并连接", (d, which) -> execute(call, () -> {
                try {
                    // Check access without submitting local records before saving credentials.
                    accessToken = null;
                    String token = tokenFor(candidate);
                    JSONArray fields = callApi(tableRoot(candidate) + "/fields?page_size=100", "GET", null, token).getJSONObject("data").getJSONArray("items");
                    java.util.Map<String, Integer> types = new java.util.HashMap<>();
                    for (int i = 0; i < fields.length(); i++) types.put(fields.getJSONObject(i).getString("field_name"), fields.getJSONObject(i).getInt("type"));
                    for (String name : new String[] {"同步编号", "用户编号", "提交人", "部门", "模板", "问题分类", "是否紧急", "状态", "归档分类", "问题描述", "字段明细", "模板快照", "图片位置"}) {
                        if (!Integer.valueOf(1).equals(types.get(name))) throw new SafeError("汇总表字段不匹配，请管理员完成建表");
                    }
                    for (String name : new String[] {"录入时间", "同步时间"}) if (!Integer.valueOf(5).equals(types.get(name))) throw new SafeError("汇总表日期字段不匹配");
                    if (!Integer.valueOf(17).equals(types.get("照片")) || !Integer.valueOf(2).equals(types.get("照片数量")) || !Integer.valueOf(2).equals(types.get("同步版本"))) throw new SafeError("汇总表附件或数字字段不匹配");
                    find(candidate, "configuration-probe", token);
                    saveConfig(candidate);
                    return publicStatus(candidate);
                } finally { configuring = false; accessToken = null; }
            })).show();
    }

    private void validateConfig(JSONObject c) throws Exception {
        if (!"voice-photo-feishu-direct".equals(c.optString("type")) || c.optInt("version") != 1) throw new SafeError("配置版本不支持");
        for (String key : new String[] {"appId", "appToken", "tableId"}) if (!c.optString(key).matches("[a-zA-Z0-9_]{5,160}")) throw new SafeError("配置缺少飞书应用或表格编号");
        if (c.optString("appSecret").length() < 16 || c.optString("appSecret").length() > 256) throw new SafeError("配置缺少有效密钥");
        JSONObject u = c.getJSONObject("user");
        if (!u.optString("id").matches("[a-zA-Z0-9_-]{1,80}") || u.optString("name").trim().isEmpty() || u.optString("name").length() > 100 || u.optString("department").length() > 100) throw new SafeError("配置缺少使用者身份");
    }

    private String tableRoot(JSONObject c) throws Exception { return "/bitable/v1/apps/" + c.getString("appToken") + "/tables/" + c.getString("tableId"); }
    private String recordKey(JSONObject c, String id) throws Exception {
        if (id == null || !id.matches("[a-zA-Z0-9_:-]{1,160}")) throw new SafeError("记录编号不正确");
        return c.getJSONObject("user").getString("id") + ":" + c.getString("deviceId") + ":" + id;
    }
    private String tokenFor(JSONObject c) throws Exception {
        if (c == config && accessToken != null && System.currentTimeMillis() < expiresAt) return accessToken;
        JSONObject r = callApi("/auth/v3/tenant_access_token/internal", "POST", new JSONObject().put("app_id", c.getString("appId")).put("app_secret", c.getString("appSecret")), null);
        String token = r.getString("tenant_access_token");
        if (c == config) { accessToken = token; expiresAt = System.currentTimeMillis() + Math.max(0, r.getLong("expire") - 120) * 1000; }
        return token;
    }

    private HttpURLConnection connection(String path, String method, String token) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(HOST + path).openConnection();
        c.setRequestMethod(method); c.setConnectTimeout(20000); c.setReadTimeout(45000);
        c.setInstanceFollowRedirects(false); c.setUseCaches(false);
        if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
        return c;
    }
    private JSONObject response(HttpURLConnection c) throws Exception {
        int http = c.getResponseCode();
        if (http >= 300 && http < 400) throw new SafeError("飞书接口重定向已拒绝");
        JSONObject r;
        try (InputStream input = http < 400 ? c.getInputStream() : c.getErrorStream()) { r = new JSONObject(new String(readLimited(input, 2097152), StandardCharsets.UTF_8)); }
        int code = r.optInt("code", -1);
        if (http >= 400 || code != 0) {
            if (http == 401) accessToken = null;
            if (code == 99991403) throw new SafeError("飞书本月接口额度已用完，本地记录已保留");
            throw new SafeError("飞书接口失败（" + code + "），请管理员检查权限、表格容量及密钥");
        }
        return r;
    }
    private JSONObject callApi(String path, String method, JSONObject body, String token) throws Exception {
        HttpURLConnection c = connection(path, method, token);
        try {
            if (body != null) {
                byte[] content = bytes(body.toString());
                c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json; charset=utf-8"); c.setFixedLengthStreamingMode(content.length);
                try (OutputStream output = c.getOutputStream()) { output.write(content); }
            }
            return response(c);
        } finally { c.disconnect(); }
    }
    private static byte[] readLimited(InputStream input, int max) throws Exception {
        if (input == null) throw new SafeError("无法读取文件或服务器响应");
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buffer = new byte[8192]; int n;
        while ((n = input.read(buffer)) != -1) { if (out.size() + n > max) throw new SafeError("文件或响应超过大小限制"); out.write(buffer, 0, n); }
        return out.toByteArray();
    }

    private String signature(JSONObject c, String recordId, JSONObject receipt) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(decode(c.getString("receiptKey")), "HmacSHA256"));
        return b64(mac.doFinal(bytes(recordKey(c, recordId) + "|" + receipt.getString("fileToken") + "|" + receipt.getString("hash"))));
    }
    @PluginMethod public void uploadPhoto(PluginCall call) { execute(call, () -> {
        JSONObject c = requireConfig(call); String id = call.getString("recordId"); recordKey(c, id);
        String data = call.getString("dataUrl", "");
        if (data.length() > 4200000 || !data.matches("^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$")) throw new SafeError("照片格式不支持或超过 3 MB");
        int comma = data.indexOf(','); String mime = data.substring(5, data.indexOf(';'));
        byte[] file = decode(data.substring(comma + 1));
        boolean valid = mime.equals("image/jpeg") ? file.length >= 2 && file[0] == (byte) 255 && file[1] == (byte) 216
            : mime.equals("image/png") ? file.length >= 8 && Arrays.equals(Arrays.copyOf(file, 8), new byte[] {(byte)137,80,78,71,13,10,26,10})
            : file.length >= 12 && new String(file, 0, 4, StandardCharsets.US_ASCII).equals("RIFF") && new String(file, 8, 4, StandardCharsets.US_ASCII).equals("WEBP");
        if (!valid || file.length > 3 * 1024 * 1024) throw new SafeError("照片内容不正确或超过 3 MB");
        String hash = DirectSyncCrypto.hash(file), boundary = "VoicePhoto" + UUID.randomUUID().toString().replace("-", "");
        String filename = hash.substring(0, 24) + "." + mime.substring(6);
        ByteArrayOutputStream payload = new ByteArrayOutputStream();
        String[][] values = {{"file_name", filename}, {"parent_type", "bitable_image"}, {"parent_node", c.getString("appToken")}, {"size", String.valueOf(file.length)}};
        for (String[] value : values) payload.write(bytes("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + value[0] + "\"\r\n\r\n" + value[1] + "\r\n"));
        payload.write(bytes("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + filename + "\"\r\nContent-Type: " + mime + "\r\n\r\n"));
        payload.write(file); payload.write(bytes("\r\n--" + boundary + "--\r\n"));
        HttpURLConnection request = connection("/drive/v1/medias/upload_all", "POST", tokenFor(c));
        try {
            request.setDoOutput(true); request.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary); request.setFixedLengthStreamingMode(payload.size());
            try (OutputStream out = request.getOutputStream()) { payload.writeTo(out); }
            JSONObject receipt = new JSONObject().put("fileToken", response(request).getJSONObject("data").getString("file_token")).put("hash", hash);
            receipt.put("signature", signature(c, id, receipt)); return receipt;
        } finally { request.disconnect(); }
    }); }

    private JSONObject find(JSONObject c, String key, String token) throws Exception {
        JSONObject condition = new JSONObject().put("field_name", "同步编号").put("operator", "is").put("value", new JSONArray().put(key));
        JSONObject body = new JSONObject().put("filter", new JSONObject().put("conjunction", "and").put("conditions", new JSONArray().put(condition))).put("automatic_fields", false);
        JSONArray items = callApi(tableRoot(c) + "/records/search?page_size=2", "POST", body, token).getJSONObject("data").getJSONArray("items");
        if (items.length() > 1) throw new SafeError("飞书中存在重复同步编号，请管理员处理");
        return items.length() == 0 ? null : items.getJSONObject(0);
    }
    @PluginMethod public void saveRecord(PluginCall call) { execute(call, () -> {
        JSONObject c = requireConfig(call); String id = call.getString("recordId"), key = recordKey(c, id);
        String submitterName = call.getString("submitterName", "").trim();
        if (submitterName.isEmpty() || submitterName.length() > 100) throw new SafeError("请先在同步设置中填写提交姓名");
        long version = call.getData().getLong("version");
        if (version < 1 || version > 9007199254740991L) throw new SafeError("记录版本不正确");
        JSONObject fields = call.getData().getJSONObject("fields"), user = c.getJSONObject("user");
        JSONArray receipts = call.getData().getJSONArray("receipts"), attachments = fields.getJSONArray("照片");
        if (attachments.length() != receipts.length()) throw new SafeError("照片凭证不完整");
        for (int i = 0; i < receipts.length(); i++) {
            JSONObject receipt = receipts.getJSONObject(i);
            if (!attachments.getJSONObject(i).getString("file_token").equals(receipt.getString("fileToken"))
                || !MessageDigest.isEqual(bytes(signature(c, id, receipt)), bytes(receipt.getString("signature")))) throw new SafeError("照片归属验证失败");
        }
        fields.put("同步编号", key).put("用户编号", user.getString("id") + ":" + c.getString("deviceId"))
            .put("提交人", submitterName)
            .put("同步时间", System.currentTimeMillis()).put("同步版本", version);
        String token = tokenFor(c);
        JSONObject existing = find(c, key, token);
        long remoteVersion = existing == null ? 0 : existing.getJSONObject("fields").optLong("同步版本", 0);
        if (remoteVersion > version) return object("version", remoteVersion);
        java.util.LinkedHashMap<String,String> columns = FeishuLayout.columns(fields);
        String layoutKey = tableRoot(c) + ":" + new JSONArray().put(fields.getString("模板")).put(new JSONArray(columns.keySet())).toString();
        Long preparedAt = preparedLayouts.get(layoutKey);
        if (preparedAt == null || System.currentTimeMillis() - preparedAt > 300000) {
            try {
                new FeishuLayout((path, method, body) -> callApi(tableRoot(c) + path, method, body, token)).ensure(fields);
                preparedLayouts.put(layoutKey, System.currentTimeMillis());
                java.util.Iterator<String> names = fields.keys();
                while (names.hasNext()) { String name = names.next(); if (name.startsWith("内容｜")) preparedColumns.add(name); }
            } catch (SafeError error) { throw error; }
            catch (Exception error) { throw new SafeError("模板列或视图整理失败（" + error.getClass().getSimpleName() + "），请检查网络后重试；本地记录已保留"); }
        } else {
            for (String name : preparedColumns) fields.put(name, "");
            for (java.util.Map.Entry<String,String> column : columns.entrySet()) fields.put(column.getKey(), column.getValue());
        }
        if (remoteVersion == version) return object("version", remoteVersion);
        String path = tableRoot(c) + "/records";
        if (existing != null) {
            String remoteId = existing.getString("record_id");
            if (!remoteId.matches("[a-zA-Z0-9_]+")) throw new SafeError("飞书返回了无效记录编号");
            path += "/" + remoteId;
        } else path += "?client_token=" + DirectSyncCrypto.recordToken(key);
        try { callApi(path, existing == null ? "POST" : "PUT", object("fields", fields), token); }
        catch (Exception error) { preparedLayouts.remove(layoutKey); throw error; }
        return object("version", version);
    }); }
}
