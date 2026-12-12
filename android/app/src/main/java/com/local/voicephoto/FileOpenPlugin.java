package com.local.voicephoto;

import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

@CapacitorPlugin(name = "FileOpen")
public class FileOpenPlugin extends Plugin {
    @PluginMethod
    public void openFile(PluginCall call) {
        String path = call.getString("path");
        String mimeType = call.getString("mimeType", "*/*");

        if (path == null || path.trim().isEmpty()) {
            call.reject("缺少文件路径");
            return;
        }

        try {
            Uri fileUri = Uri.parse(path);
            File file = new File(fileUri.getPath());
            Uri contentUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                file
            );

            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(contentUri, mimeType);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            Intent chooser = Intent.createChooser(intent, "打开文件");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception exception) {
            call.reject("打开文件失败", exception);
        }
    }
}
