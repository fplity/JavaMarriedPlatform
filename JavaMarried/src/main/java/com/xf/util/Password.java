package com.xf.util;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;

public final class Password {
    private Password() {}
    private static final SecureRandom RANDOM = new SecureRandom();

    public static String recoveryCode() {
        return HexFormat.of().withUpperCase().formatHex(RANDOM.generateSeed(12));
    }

    private static byte[] derive(String text, byte[] salt) {
        PBEKeySpec spec = new PBEKeySpec(text.toCharArray(), salt, 600000, 256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        } finally {
            spec.clearPassword();
        }
    }

    public static String hash(String text) {
        byte[] salt = RANDOM.generateSeed(16);
        Base64.Encoder encoder = Base64.getEncoder();
        return encoder.encodeToString(salt) + ":" + encoder.encodeToString(derive(text, salt));
    }

    public static boolean matches(String text, String hash) {
        String[] parts = hash.split(":");
        if (parts.length != 2) return false;
        Base64.Decoder decoder = Base64.getDecoder();
        return MessageDigest.isEqual(decoder.decode(parts[1]), derive(text, decoder.decode(parts[0])));
    }
}
