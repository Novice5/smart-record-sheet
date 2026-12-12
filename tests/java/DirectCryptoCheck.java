import com.local.voicephoto.DirectSyncCrypto;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;

public class DirectCryptoCheck {
    public static void main(String[] args) throws Exception {
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String password = input.readLine();
        byte[] salt = Base64.getDecoder().decode(input.readLine());
        byte[] iv = Base64.getDecoder().decode(input.readLine());
        byte[] encrypted = Base64.getDecoder().decode(input.readLine());
        byte[] expected = Base64.getDecoder().decode(input.readLine());
        char[] chars = password.toCharArray();
        if (!Arrays.equals(expected, DirectSyncCrypto.decrypt(chars, salt, iv, encrypted))) throw new AssertionError("Cross-language mismatch");
        for (char c : chars) if (c != '\0') throw new AssertionError("Password not cleared");
        boolean rejected = false;
        try { DirectSyncCrypto.decrypt("wrong-password".toCharArray(), salt, iv, encrypted); } catch (Exception ex) { rejected = true; }
        if (!rejected) throw new AssertionError("Wrong password accepted");
        encrypted[1] ^= 1;
        rejected = false;
        try { DirectSyncCrypto.decrypt(password.toCharArray(), salt, iv, encrypted); } catch (Exception ex) { rejected = true; }
        if (!rejected) throw new AssertionError("Modified configuration accepted");
        if (!DirectSyncCrypto.hash("abc".getBytes(StandardCharsets.UTF_8)).equals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")) throw new AssertionError("SHA-256 mismatch");
        String token = DirectSyncCrypto.recordToken("user:device:record");
        if (!token.equals(DirectSyncCrypto.recordToken("user:device:record")) || java.util.UUID.fromString(token).version() != 4
            || token.equals(DirectSyncCrypto.recordToken("user:otherdevice:record"))) throw new AssertionError("Idempotency key mismatch");
        System.out.println("Native crypto interoperability, tamper rejection and SHA-256: PASS");
    }
}
