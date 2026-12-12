package com.local.voicephoto;

import android.Manifest;
import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.util.Log;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineParaformerModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizerResult;
import com.k2fsa.sherpa.onnx.OfflineSenseVoiceModelConfig;
import com.k2fsa.sherpa.onnx.OfflineStream;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@CapacitorPlugin(
    name = "OfflineAsr",
    permissions = {
        @Permission(alias = "audio", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class OfflineAsrPlugin extends Plugin {
    private static final String TAG = "OfflineAsr";
    private static final AsrModelSpec SENSE_VOICE_MODEL = new AsrModelSpec(
        "sense-voice-int8",
        "sense-voice"
    );
    private static final AsrModelSpec PARAFORMER_SMALL_MODEL = new AsrModelSpec(
        "paraformer-zh-small-int8",
        "paraformer"
    );
    private static final AsrModelSpec[] MODEL_SPECS = {
        SENSE_VOICE_MODEL,
        PARAFORMER_SMALL_MODEL
    };
    private static final String MODEL_ROOT_DIR = "asr_models";
    private static final long MAX_MODEL_ENTRY_BYTES = 512L * 1024L * 1024L;
    private static final int SAMPLE_RATE = 16000;

    private final Object recorderLock = new Object();
    private final ExecutorService modelExecutor = Executors.newSingleThreadExecutor();

    private OfflineRecognizer recognizer;
    private AudioRecord audioRecord;
    private Thread recordingThread;
    private boolean isRecording = false;
    private boolean isModelLoading = false;
    private String extractedModelPath = null;
    private String extractedTokensPath = null;
    private AsrModelSpec activeModelSpec = null;
    private final List<float[]> audioChunks = new ArrayList<>();
    private int totalSamples = 0;

    private static class AsrModelSpec {
        final String id;
        final String type;

        AsrModelSpec(String id, String type) {
            this.id = id;
            this.type = type;
        }
    }

    @Override
    public void load() {
        super.load();
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject result = new JSObject();
        AsrModelSpec modelSpec = findInstalledModel();
        boolean installed = modelSpec != null;
        result.put("available", installed);
        result.put("installed", installed);
        result.put("needsInstall", !installed);
        result.put("engine", "sherpa-onnx");
        result.put("model", modelSpec != null ? modelSpec.id : "");
        result.put("modelType", modelSpec != null ? modelSpec.type : "");
        result.put("offline", true);
        result.put("androidSdk", Build.VERSION.SDK_INT);
        result.put("abis", android.text.TextUtils.join(",", Build.SUPPORTED_ABIS));
        result.put("manufacturer", Build.MANUFACTURER);
        result.put("modelName", Build.MODEL);

        ActivityManager.MemoryInfo memoryInfo = new ActivityManager.MemoryInfo();
        ActivityManager activityManager = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        if (activityManager != null) {
            activityManager.getMemoryInfo(memoryInfo);
        }
        long availableMemMb = memoryInfo.availMem / (1024 * 1024);
        long totalMemMb = memoryInfo.totalMem / (1024 * 1024);
        result.put("freeMemoryMb", availableMemMb);
        result.put("maxMemoryMb", totalMemMb);

        if (!installed) {
            result.put("reason", "未安装独立离线语音模型包");
            result.put("modelPackage", "sense-voice-int8.zip");
        } else if (availableMemMb > 0 && availableMemMb < 400) {
            result.put("available", false);
            result.put("reason", "设备可用内存不足（需要约400MB），当前可用：" + availableMemMb + "MB");
        }
        call.resolve(result);
    }

    @PluginMethod
    public void pickAndInstallModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        // Some Android 7/8 file providers report ZIP as octet-stream or omit the MIME type.
        // Keep the MIME hints, but use */* so those providers do not hide the model package.
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/zip", "application/octet-stream" });
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "modelPickerResult");
    }

    @ActivityCallback
    private void modelPickerResult(PluginCall call, ActivityResult result) {
        if (result == null || result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            call.resolve(new JSObject().put("status", "cancelled"));
            return;
        }

        android.net.Uri modelUri = result.getData().getData();
        if (modelUri == null) {
            call.reject("没有选择模型包");
            return;
        }

        modelExecutor.execute(() -> {
            try {
                JSObject installed = installModelPackage(modelUri);
                call.resolve(installed);
            } catch (Exception exception) {
                Log.e(TAG, "Model package installation failed", exception);
                call.reject("安装语音模型包失败：" + exception.getMessage(), exception);
            }
        });
    }

    @PluginMethod
    public void prepareModel(PluginCall call) {
        if (isModelLoading) {
            JSObject result = new JSObject();
            result.put("status", "loading");
            call.resolve(result);
            return;
        }

        if (recognizer != null) {
            JSObject result = new JSObject();
            result.put("status", "ready");
            call.resolve(result);
            return;
        }

        modelExecutor.execute(() -> {
            try {
                isModelLoading = true;
                Log.i(TAG, "Starting model preparation...");
                ensureRecognizer();
                isModelLoading = false;

                JSObject result = new JSObject();
                result.put("status", "ready");
                call.resolve(result);
            } catch (Exception exception) {
                isModelLoading = false;
                Log.e(TAG, "Model preparation failed", exception);
                call.reject("模型加载失败：" + exception.getMessage(), exception);
            }
        });
    }

    @PluginMethod
    public void getModelStatus(PluginCall call) {
        JSObject result = new JSObject();
        if (recognizer != null) {
            result.put("status", "ready");
        } else if (isModelLoading) {
            result.put("status", "loading");
        } else {
            result.put("status", "cold");
        }
        call.resolve(result);
    }
    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("audio") != PermissionState.GRANTED) {
            requestAllPermissions(call, "audioPermissionsCallback");
            return;
        }

        startRecording(call);
    }

    @PermissionCallback
    private void audioPermissionsCallback(PluginCall call) {
        if (getPermissionState("audio") != PermissionState.GRANTED) {
            call.reject("请先允许麦克风权限");
            return;
        }

        startRecording(call);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        final AudioRecord currentRecord;
        final Thread currentThread;

        synchronized (recorderLock) {
            if (!isRecording || audioRecord == null) {
                call.reject("当前没有正在进行的离线识别");
                return;
            }

            isRecording = false;
            currentRecord = audioRecord;
            currentThread = recordingThread;
            audioRecord = null;
            recordingThread = null;
        }

        // Must be called from a non-UI thread to avoid blocking
        modelExecutor.execute(() -> {
            try {
                // First wait for the recording thread to finish reading
                if (currentThread != null) {
                    try {
                        currentThread.join(3000);
                    } catch (InterruptedException interruptedException) {
                        Thread.currentThread().interrupt();
                    }
                }

                // Now safe to stop and release the recorder
                try {
                    currentRecord.stop();
                } catch (Exception ignored) {
                }

                currentRecord.release();

                float[] samples = consumeSamples();
                if (samples.length == 0) {
                    notifyState("stopped", false, "");
                    call.reject("没有录到语音，请重试");
                    return;
                }

                try {
                    OfflineRecognizer offlineRecognizer = ensureRecognizer();
                    OfflineStream stream = offlineRecognizer.createStream();
                    try {
                        stream.acceptWaveform(samples, SAMPLE_RATE);
                        offlineRecognizer.decode(stream);
                        OfflineRecognizerResult result = offlineRecognizer.getResult(stream);

                        JSObject payload = new JSObject();
                        payload.put("text", result.getText() == null ? "" : result.getText().trim());
                        payload.put("lang", result.getLang());
                        payload.put("emotion", result.getEmotion());
                        payload.put("event", result.getEvent());
                        notifyState("finished", false, payload.getString("text", ""));
                        call.resolve(payload);
                    } finally {
                        stream.release();
                    }
                } catch (Exception exception) {
                    Log.e(TAG, "Recognition failed", exception);
                    notifyState("error", false, "");
                    call.reject("语音识别失败：" + exception.getMessage(), exception);
                }
            } catch (Exception outerException) {
                Log.e(TAG, "Stop recording failed", outerException);
                notifyState("error", false, "");
                call.reject("停止录音失败：" + outerException.getMessage(), outerException);
            }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        AudioRecord currentRecord;
        synchronized (recorderLock) {
            isRecording = false;
            currentRecord = audioRecord;
            audioRecord = null;
            recordingThread = null;
        }

        if (currentRecord != null) {
            try {
                currentRecord.stop();
            } catch (Exception ignored) {
            }
            currentRecord.release();
        }

        synchronized (audioChunks) {
            audioChunks.clear();
            totalSamples = 0;
        }

        notifyState("cancelled", false, "");
        call.resolve();
    }

    private void startRecording(PluginCall call) {
        // Load model and initialize AudioRecord on a background thread
        // to avoid blocking the main UI thread (critical on Android 11!)
        modelExecutor.execute(() -> {
            try {
                ensureRecognizer();

                int minBufferSize = AudioRecord.getMinBufferSize(
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT
                );

                if (minBufferSize <= 0) {
                    throw new IllegalStateException("无法初始化录音缓冲区（minBufferSize=" + minBufferSize + "）");
                }

                AudioRecord recorder = new AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    Math.max(minBufferSize * 2, 4096)
                );

                if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                    recorder.release();
                    throw new IllegalStateException("离线语音录音器初始化失败（state=" + recorder.getState() + "）");
                }

                synchronized (audioChunks) {
                    audioChunks.clear();
                    totalSamples = 0;
                }

                synchronized (recorderLock) {
                    if (isRecording) {
                        recorder.release();
                        call.reject("已经在录音中了");
                        return;
                    }

                    isRecording = true;
                    audioRecord = recorder;
                }

                recorder.startRecording();
                Thread worker = new Thread(() -> readAudioLoop(recorder, minBufferSize), "offline-asr-recorder");
                synchronized (recorderLock) {
                    recordingThread = worker;
                }
                worker.start();

                Log.i(TAG, "Recording started, sampleRate=" + SAMPLE_RATE + ", bufferSize=" + minBufferSize);
                notifyState("started", true, "");

                JSObject result = new JSObject();
                result.put("started", true);
                result.put("sampleRate", SAMPLE_RATE);
                call.resolve(result);
            } catch (Exception exception) {
                Log.e(TAG, "Failed to start recording", exception);
                synchronized (recorderLock) {
                    isRecording = false;
                    if (audioRecord != null) {
                        try {
                            audioRecord.release();
                        } catch (Exception ignored) {
                        }
                    }
                    audioRecord = null;
                    recordingThread = null;
                }
                notifyState("error", false, "");
                call.reject("启动录音失败：" + exception.getMessage(), exception);
            }
        });
    }

    private void readAudioLoop(AudioRecord recorder, int bufferSize) {
        short[] shortBuffer = new short[bufferSize];

        while (true) {
            synchronized (recorderLock) {
                if (!isRecording || recorder != audioRecord) {
                    break;
                }
            }

            int read = recorder.read(shortBuffer, 0, shortBuffer.length);
            if (read <= 0) {
                // On Android 11, AudioRecord.read() can return:
                //   ERROR_INVALID_OPERATION (-3): recorder not initialized or already released
                //   ERROR_BAD_VALUE (-2): invalid parameters
                //   ERROR_DEAD_OBJECT (-6): recorder died
                // In all cases, we should break to avoid infinite loop / crash
                if (read < 0) {
                    Log.w(TAG, "AudioRecord.read() returned error: " + read);
                    break;
                }
                // read == 0: no data available yet, continue waiting
                continue;
            }

            float[] chunk = new float[read];
            for (int index = 0; index < read; index += 1) {
                chunk[index] = shortBuffer[index] / 32768.0f;
            }

            synchronized (audioChunks) {
                audioChunks.add(chunk);
                totalSamples += read;
            }
        }
    }

    private float[] consumeSamples() {
        synchronized (audioChunks) {
            float[] merged = new float[totalSamples];
            int offset = 0;
            for (float[] chunk : audioChunks) {
                System.arraycopy(chunk, 0, merged, offset, chunk.length);
                offset += chunk.length;
            }
            audioChunks.clear();
            totalSamples = 0;
            return merged;
        }
    }

    private OfflineRecognizer ensureRecognizer() {
        if (recognizer != null) {
            return recognizer;
        }

        activeModelSpec = findInstalledModel();
        if (activeModelSpec == null) {
            throw new IllegalStateException("未安装独立离线语音模型包");
        }

        try {
            // Step 1: Resolve the files installed from the standalone model ZIP.
            extractModelFiles();

            // Step 2: Build config using extracted file paths
            OfflineModelConfig modelConfig = new OfflineModelConfig();
            if ("paraformer".equals(activeModelSpec.type)) {
                OfflineParaformerModelConfig paraformer = new OfflineParaformerModelConfig();
                paraformer.setModel(extractedModelPath);
                modelConfig.setParaformer(paraformer);
            } else {
                OfflineSenseVoiceModelConfig senseVoice = new OfflineSenseVoiceModelConfig();
                senseVoice.setModel(extractedModelPath);
                senseVoice.setLanguage("zh");
                senseVoice.setUseInverseTextNormalization(true);
                modelConfig.setSenseVoice(senseVoice);
            }
            modelConfig.setTokens(extractedTokensPath);
            modelConfig.setProvider("cpu");
            int threads = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2));
            modelConfig.setNumThreads(threads);
            modelConfig.setDebug(false);

            OfflineRecognizerConfig config = new OfflineRecognizerConfig();
            config.setModelConfig(modelConfig);

            Log.i(TAG, "Loading " + activeModelSpec.id + " from " + extractedModelPath + " with " + threads + " threads...");
            long startMs = System.currentTimeMillis();
            recognizer = new OfflineRecognizer(
                new File(extractedModelPath).isAbsolute() ? null : getContext().getAssets(), config);
            long elapsedMs = System.currentTimeMillis() - startMs;
            Log.i(TAG, "Model loaded in " + elapsedMs + "ms");

            return recognizer;
        } catch (UnsatisfiedLinkError linkError) {
            throw new IllegalStateException("离线语音原生库不兼容：" + linkError.getMessage(), linkError);
        } catch (OutOfMemoryError memoryError) {
            throw new IllegalStateException("设备内存不足，无法加载离线语音模型", memoryError);
        } catch (Exception exception) {
            throw new IllegalStateException("离线语音模型初始化失败：" + exception.getMessage(), exception);
        }
    }

    private void extractModelFiles() throws Exception {
        File modelsDir = getModelDirectory(activeModelSpec);
        File modelFile = new File(modelsDir, "model.int8.onnx");
        File tokensFile = new File(modelsDir, "tokens.txt");

        boolean modelExists = modelFile.exists() && modelFile.length() > 0;
        boolean tokensExist = tokensFile.exists() && tokensFile.length() > 0;

        if (!modelExists || !tokensExist) {
            if (hasBundledModel(activeModelSpec)) {
                extractedModelPath = activeModelSpec.id + "/model.int8.onnx";
                extractedTokensPath = activeModelSpec.id + "/tokens.txt";
                return;
            }
            throw new IllegalStateException("独立语音模型包文件不完整");
        }

        extractedModelPath = modelFile.getAbsolutePath();
        extractedTokensPath = tokensFile.getAbsolutePath();
    }

    private JSObject installModelPackage(android.net.Uri modelUri) throws Exception {
        File modelRoot = new File(getContext().getFilesDir(), MODEL_ROOT_DIR);
        if (!modelRoot.exists() && !modelRoot.mkdirs()) {
            throw new IllegalStateException("无法创建模型目录");
        }

        File stagingDir = new File(modelRoot, ".staging-model-" + System.currentTimeMillis());
        if (!stagingDir.mkdirs()) {
            throw new IllegalStateException("无法创建模型临时目录");
        }

        boolean modelFound = false;
        boolean tokensFound = false;
        String manifestModelId = null;
        String inferredModelId = null;
        InputStream inputStream = getContext().getContentResolver().openInputStream(modelUri);
        if (inputStream == null) {
            deleteRecursively(stagingDir);
            throw new IllegalStateException("无法读取模型包");
        }
        try (InputStream input = inputStream;
             ZipInputStream zipInputStream = new ZipInputStream(input)) {

            ZipEntry entry;
            while ((entry = zipInputStream.getNextEntry()) != null) {
                String entryName = entry.getName().replace('\\', '/').toLowerCase(java.util.Locale.ROOT);
                if (!entry.isDirectory() && entryName.endsWith("manifest.json")) {
                    String manifestText = readZipText(zipInputStream);
                    JSONObject manifest = new JSONObject(manifestText);
                    manifestModelId = manifest.optString("modelId", "");
                } else if (!entry.isDirectory() && (entryName.endsWith("/model.int8.onnx") || entryName.equals("model.int8.onnx"))) {
                    copyZipEntry(zipInputStream, new File(stagingDir, "model.int8.onnx"));
                    modelFound = true;
                    if (entryName.contains("paraformer")) {
                        inferredModelId = PARAFORMER_SMALL_MODEL.id;
                    }
                } else if (!entry.isDirectory() && (entryName.endsWith("/tokens.txt") || entryName.equals("tokens.txt"))) {
                    copyZipEntry(zipInputStream, new File(stagingDir, "tokens.txt"));
                    tokensFound = true;
                }
                zipInputStream.closeEntry();
            }
        } catch (Exception exception) {
            deleteRecursively(stagingDir);
            throw exception;
        }

        File stagedModel = new File(stagingDir, "model.int8.onnx");
        File stagedTokens = new File(stagingDir, "tokens.txt");
        if (!modelFound || !tokensFound || stagedModel.length() < 1_000_000 || stagedTokens.length() == 0) {
            deleteRecursively(stagingDir);
            throw new IllegalStateException("模型包中缺少有效的 model.int8.onnx 或 tokens.txt");
        }

        AsrModelSpec packageModel = findModelSpec(manifestModelId);
        if (packageModel == null) {
            packageModel = findModelSpec(inferredModelId);
        }
        if (packageModel == null) {
            packageModel = SENSE_VOICE_MODEL;
        }

        long modelSize = stagedModel.length();
        File targetDir = getModelDirectory(packageModel);
        deleteRecursively(targetDir);
        if (!stagingDir.renameTo(targetDir)) {
            deleteRecursively(stagingDir);
            throw new IllegalStateException("无法保存模型文件");
        }

        if (recognizer != null) {
            recognizer.release();
            recognizer = null;
        }
        extractedModelPath = null;
        extractedTokensPath = null;
        activeModelSpec = null;

        return new JSObject()
            .put("status", "installed")
            .put("model", packageModel.id)
            .put("size", modelSize);
    }

    private String readZipText(ZipInputStream input) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (output.size() + count > 1024 * 1024) {
                throw new IllegalStateException("模型包清单过大");
            }
            output.write(buffer, 0, count);
        }
        return output.toString(java.nio.charset.StandardCharsets.UTF_8.name());
    }

    private void copyZipEntry(ZipInputStream input, File destination) throws Exception {
        try (OutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[65536];
            long total = 0;
            int count;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > MAX_MODEL_ENTRY_BYTES) {
                    throw new IllegalStateException("模型文件过大");
                }
                output.write(buffer, 0, count);
            }
        }
    }

    private AsrModelSpec findInstalledModel() {
        for (AsrModelSpec modelSpec : MODEL_SPECS) {
            File modelDir = getModelDirectory(modelSpec);
            File modelFile = new File(modelDir, "model.int8.onnx");
            File tokensFile = new File(modelDir, "tokens.txt");
            if (modelFile.isFile() && modelFile.length() > 0 && tokensFile.isFile() && tokensFile.length() > 0) {
                return modelSpec;
            }
        }
        for (AsrModelSpec modelSpec : MODEL_SPECS) {
            if (hasBundledModel(modelSpec)) return modelSpec;
        }
        return null;
    }

    private boolean hasBundledModel(AsrModelSpec modelSpec) {
        try {
            String[] files = getContext().getAssets().list(modelSpec.id);
            if (files == null) return false;
            List<String> names = java.util.Arrays.asList(files);
            return names.contains("model.int8.onnx") && names.contains("tokens.txt");
        } catch (java.io.IOException exception) {
            return false;
        }
    }

    private AsrModelSpec findModelSpec(String modelId) {
        if (modelId == null || modelId.trim().isEmpty()) {
            return null;
        }
        for (AsrModelSpec modelSpec : MODEL_SPECS) {
            if (modelSpec.id.equals(modelId.trim())) {
                return modelSpec;
            }
        }
        return null;
    }

    private File getModelDirectory(AsrModelSpec modelSpec) {
        return new File(getContext().getFilesDir(), MODEL_ROOT_DIR + "/" + modelSpec.id);
    }

    private void deleteRecursively(File file) {
        if (file == null || !file.exists()) {
            return;
        }
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        if (!file.delete()) {
            Log.w(TAG, "Unable to delete " + file.getAbsolutePath());
        }
    }

    private void notifyState(String status, boolean listening, String text) {
        JSObject payload = new JSObject();
        payload.put("status", status);
        payload.put("listening", listening);
        payload.put("text", text == null ? "" : text);
        notifyListeners("stateChange", payload);
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        synchronized (recorderLock) {
            isRecording = false;
            if (audioRecord != null) {
                try {
                    audioRecord.stop();
                } catch (Exception ignored) {
                }
                audioRecord.release();
                audioRecord = null;
            }
            recordingThread = null;
        }

        synchronized (audioChunks) {
            audioChunks.clear();
            totalSamples = 0;
        }

        if (recognizer != null) {
            recognizer.release();
            recognizer = null;
        }

        modelExecutor.shutdownNow();
    }
}
