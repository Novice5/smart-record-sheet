package com.local.voicephoto;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OfflineAsrPlugin.class);
        registerPlugin(FileOpenPlugin.class);
        registerPlugin(FeishuDirectPlugin.class);
        // Remove the obsolete APK-embedded statistics credential copy.
        getSharedPreferences("secure_stats_config", MODE_PRIVATE).edit().clear().apply();
        super.onCreate(savedInstanceState);
    }
}
