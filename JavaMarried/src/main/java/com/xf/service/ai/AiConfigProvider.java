package com.xf.service.ai;

import org.springframework.stereotype.Component;

import javax.swing.filechooser.FileSystemView;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

/**
 * 三端在服务端共用的 AI 配置入口。每次调用读取同一份文件快照，不在 Spring 中缓存密钥。
 * 只在真正使用 AI 时检查配置，保证没有桌面配置的机器也能启动原有业务。
 */
@Component
public final class AiConfigProvider {
    private static final String DEFAULT_MODEL = "gpt-6.2-sol";
    private static final int MAX_BYTES = 16 * 1024;
    private static final Set<String> FIELDS = Set.of("endpoint", "model", "apiKey");
    private final Supplier<Path> file;

    public AiConfigProvider() {
        this(AiConfigProvider::desktopConfig);
    }

    // 仅包内离线测试注入临时路径，不允许网页请求指定配置文件。
    AiConfigProvider(Supplier<Path> file) {
        this.file = file;
    }

    private static Path desktopConfig() {
        // Windows 的桌面可以被重定向。使用当前进程所属用户的系统桌面，不拼接用户名。
        if (!System.getProperty("os.name", "").startsWith("Windows")) {
            throw new IllegalStateException("当前系统未配置婚礼 AI 的 Windows 桌面目录");
        }
        var desktop = FileSystemView.getFileSystemView().getHomeDirectory();
        if (desktop == null) throw new IllegalStateException("无法定位当前用户的桌面");
        return desktop.toPath().resolve("婚礼ai智能体配置").resolve("config.txt");
    }

    @FunctionalInterface
    public interface Operation<T> {
        /** 仅在本次调用内使用密钥，不把它作为返回值、日志或网页响应。 */
        T run(URI endpoint, String model, char[] apiKey);
    }

    public <T> T withCurrent(Operation<T> operation) {
        Map<String, String> fields = readFields();
        URI endpoint = checkedEndpoint(fields.get("endpoint"));
        String model = fields.getOrDefault("model", DEFAULT_MODEL);
        if (!model.matches("[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}")) throw invalid();
        String value = fields.remove("apiKey");
        if (value == null || !value.matches("[!-~]+")) throw invalid();
        char[] key = value.toCharArray();
        try {
            return operation.run(endpoint, model, key);
        } finally {
            Arrays.fill(key, '\0');
        }
    }

    private Map<String, String> readFields() {
        byte[] bytes = null;
        try {
            Path path = file.get();
            if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) || Files.isSymbolicLink(path.getParent())) {
                throw unavailable();
            }
            try (InputStream input = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
                bytes = input.readNBytes(MAX_BYTES + 1);
            }
            if (bytes.length > MAX_BYTES) throw invalid();
            String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            if (text.startsWith("\uFEFF")) text = text.substring(1);
            Map<String, String> fields = new HashMap<>();
            // 按第一个等号拆分，保留密钥中可能出现的等号。重复键和拼写错误不静默忽略。
            for (String line : text.split("\\R")) {
                String entry = line.strip();
                if (entry.isEmpty() || entry.startsWith("#")) continue;
                int split = entry.indexOf('=');
                if (split < 1) throw invalid();
                String name = entry.substring(0, split).strip();
                String value = entry.substring(split + 1).strip();
                if (!FIELDS.contains(name) || value.isEmpty() || fields.putIfAbsent(name, value) != null) {
                    throw invalid();
                }
            }
            return fields;
        } catch (IOException | SecurityException e) {
            // 解析异常可能包含原始行或完整路径，不能直接把底层异常放进日志。
            throw unavailable();
        } finally {
            if (bytes != null) Arrays.fill(bytes, (byte) 0);
        }
    }

    private static URI checkedEndpoint(String raw) {
        if (raw == null) throw invalid();
        try {
            URI uri = new URI(raw);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                    || uri.getRawUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null
                    || uri.getPort() == 0 || uri.getPort() > 65535 || uri.getRawAuthority().endsWith(":")) {
                throw invalid();
            }
            return uri;
        } catch (URISyntaxException e) {
            throw invalid();
        }
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("婚礼 AI 配置不可用，请检查桌面目录中的 config.txt 和读取权限");
    }

    private static IllegalStateException invalid() {
        return new IllegalStateException("婚礼 AI 配置格式不正确，请检查 HTTPS 端点、模型和密钥");
    }
}
