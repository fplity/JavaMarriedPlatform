package com.xf.service.ai;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

/** 不连接网络，不写真实桌面。临时目录中的值仅用于验证读取、换值和出错行为。 */
class AiConfigProviderTest {
    @TempDir Path temp;
    private final String sample = UUID.randomUUID().toString();
    private static final String ORIGIN = "https://wedding.invalid";

    private Path config() {
        return temp.resolve("婚礼ai智能体配置").resolve("config.txt");
    }

    private void write(String contents) throws IOException {
        Files.createDirectories(config().getParent());
        Files.writeString(config(), contents);
    }

    private String valid() {
        return "endpoint=" + ORIGIN + "\napiKey=" + sample + "\n";
    }

    private void expectRejected(AiConfigProvider provider) {
        AtomicBoolean invoked = new AtomicBoolean();
        var error = assertThrows(IllegalStateException.class, () -> provider.withCurrent((url, model, key) -> {
            invoked.set(true);
            return false;
        }));
        assertFalse(invoked.get());
        assertFalse(error.toString().contains(sample));
        assertFalse(error.toString().contains(temp.toString()));
        assertNull(error.getCause());
    }

    @Test
    void springDiscoversProviderWithoutReadingConfigAtStartup() {
        try (var context = new AnnotationConfigApplicationContext("com.xf.service.ai")) {
            assertNotNull(context.getBean(AiConfigProvider.class));
        }
        AtomicInteger reads = new AtomicInteger();
        var provider = new AiConfigProvider(() -> { reads.incrementAndGet(); return config(); });
        assertEquals(0, reads.get());
        expectRejected(provider);
        assertEquals(1, reads.get());
    }

    @Test
    void defaultsToSolAndReadsOnlyWhenCalled() throws IOException {
        write(valid());
        var provider = new AiConfigProvider(this::config);
        String result = provider.withCurrent((endpoint, model, key) -> {
            assertEquals(URI.create(ORIGIN), endpoint);
            assertTrue(Arrays.equals(key, sample.toCharArray()));
            return model;
        });
        assertEquals("gpt-6.2-sol", result);
    }

    @Test
    void supportsBomCrlfChineseCommentsAndEqualsInKey() throws IOException {
        write("\uFEFF# 店铺测试\r\n\r\nmodel = custom-v2\r\nendpoint = " + ORIGIN
                + "/v1\r\napiKey=" + sample + "==\r\n");
        new AiConfigProvider(this::config).withCurrent((endpoint, model, key) -> {
            assertEquals("/v1", endpoint.getPath());
            assertEquals("custom-v2", model);
            assertTrue(Arrays.equals(key, (sample + "==").toCharArray()));
            return null;
        });
    }

    @Test
    void rereadsEvenWithSameLengthAndTimestampAndNeverReusesStaleValues() throws IOException {
        var provider = new AiConfigProvider(this::config);
        write(valid() + "model=variant-a\n");
        long length = Files.size(config());
        FileTime time = Files.getLastModifiedTime(config());
        assertEquals("variant-a", provider.withCurrent((u, m, k) -> m));
        String rotated = UUID.randomUUID().toString();
        write("endpoint=https://another.invalid\napiKey=" + rotated + "\nmodel=variant-b\n");
        Files.setLastModifiedTime(config(), time);
        assertEquals(length, Files.size(config()));
        provider.withCurrent((endpoint, model, key) -> {
            assertEquals("another.invalid", endpoint.getHost());
            assertEquals("variant-b", model);
            assertTrue(Arrays.equals(key, rotated.toCharArray()));
            return null;
        });
        write("endpoint=" + ORIGIN);
        expectRejected(provider);
        Files.delete(config());
        expectRejected(provider);
        write(valid());
        assertEquals("gpt-6.2-sol", provider.withCurrent((u, m, k) -> m));
    }

    @Test
    void rejectsMissingOrAmbiguousFieldsWithoutEchoingInput() throws IOException {
        var provider = new AiConfigProvider(this::config);
        for (String contents : List.of("", "# 仅注释\n", "apiKey=" + sample, "endpoint=" + ORIGIN,
                valid() + "apiKey=" + sample, valid() + "endpoint=" + ORIGIN, valid() + "model=\n",
                valid() + "model=bad name", valid() + "model=a\nmodel=b", valid() + "extra=" + sample,
                valid() + "typo", "endpoint=" + ORIGIN + "\napiKey=   ",
                "endpoint=" + ORIGIN + "\napiKey=" + sample + " extra", valid() + "blank=")) {
            write(contents);
            expectRejected(provider);
        }
    }

    @Test
    void rejectsUnsafeOrMalformedEndpointsWithoutEchoingUrls() throws IOException {
        var provider = new AiConfigProvider(this::config);
        for (String url : List.of("http://wedding.invalid", "file:///example", "https:///no-host",
                "https://" + sample + "@wedding.invalid", ORIGIN + "?value=" + sample,
                ORIGIN + "#" + sample, ORIGIN + ":0", ORIGIN + ":65536", ORIGIN + ":",
                ORIGIN + "/invalid path/" + sample, "not-a-url")) {
            write("endpoint=" + url + "\napiKey=" + sample);
            expectRejected(provider);
        }
    }

    @Test
    void rejectsInvalidUtf8OverlongAndNonRegularFiles() throws IOException {
        var provider = new AiConfigProvider(this::config);
        Files.createDirectories(config());
        expectRejected(provider);
        Files.delete(config());
        Files.write(config(), new byte[] {(byte) 0xC3, (byte) 0x28});
        expectRejected(provider);
        write(valid() + "#" + "x".repeat(16384));
        expectRejected(provider);
    }

    @Test
    void clearsTemporaryKeyAfterReturnAndAfterFailedOperation() throws IOException {
        write(valid());
        var provider = new AiConfigProvider(this::config);
        var copy = new AtomicReference<char[]>();
        provider.withCurrent((endpoint, model, key) -> { copy.set(key); return null; });
        assertArrayEquals(new char[sample.length()], copy.get());
        assertThrows(IllegalArgumentException.class, () -> provider.withCurrent((endpoint, model, key) -> {
            copy.set(key);
            throw new IllegalArgumentException("模拟业务失败");
        }));
        assertArrayEquals(new char[sample.length()], copy.get());
        assertFalse(provider.toString().contains(sample));
    }

    @Test
    void simultaneousCallersUseIndependentSnapshots() throws Exception {
        var provider = new AiConfigProvider(this::config);
        write(valid());
        var pool = Executors.newFixedThreadPool(4);
        try {
            var barrier = new java.util.concurrent.CyclicBarrier(4);
            var futures = new java.util.ArrayList<java.util.concurrent.Future<Boolean>>();
            for (int i = 0; i < 4; i++) {
                futures.add(pool.submit(() -> provider.withCurrent((u, m, k) -> {
                    try { barrier.await(5, java.util.concurrent.TimeUnit.SECONDS); }
                    catch (Exception e) { throw new IllegalStateException("离线并发测试未就绪"); }
                    return Arrays.equals(k, sample.toCharArray()) && "gpt-6.2-sol".equals(m);
                })));
            }
            for (var future : futures) assertTrue(future.get(10, java.util.concurrent.TimeUnit.SECONDS));
        } finally {
            pool.shutdownNow();
        }
    }
}
