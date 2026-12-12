package com.local.voicephoto;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/** Portable configuration encryption; Keystore storage is handled separately. */
public final class DirectSyncCrypto {
    public static final int ITERATIONS = 300000;
    private DirectSyncCrypto() {}

    public static byte[] decrypt(char[] password, byte[] salt, byte[] iv, byte[] encrypted) throws Exception {
        if (salt.length != 16 || iv.length != 12 || encrypted.length < 16 || encrypted.length > 32768) {
            throw new IllegalArgumentException("Invalid encrypted configuration");
        }
        PBEKeySpec spec = new PBEKeySpec(password, salt, ITERATIONS, 256);
        byte[] key = null;
        try {
            // SHA-1 here is PBKDF2's PRF, not a signature; available on Android 7 / API 24.
            key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(spec).getEncoded();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
            cipher.updateAAD("voice-photo-feishu-direct:v1".getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return cipher.doFinal(encrypted);
        } finally {
            spec.clearPassword();
            Arrays.fill(password, '\0');
            if (key != null) Arrays.fill(key, (byte) 0);
        }
    }

    public static byte[] random(int length) {
        byte[] bytes = new byte[length];
        new SecureRandom().nextBytes(bytes);
        return bytes;
    }

    public static String recordToken(String key) throws Exception {
        byte[] value = MessageDigest.getInstance("SHA-256").digest(key.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        value[6] = (byte) ((value[6] & 15) | 64);
        value[8] = (byte) ((value[8] & 63) | 128);
        java.nio.ByteBuffer buffer = java.nio.ByteBuffer.wrap(value);
        return new java.util.UUID(buffer.getLong(), buffer.getLong()).toString();
    }

    public static String hash(byte[] value) throws Exception {
        StringBuilder out = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(value)) out.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
        return out.toString();
    }
}
