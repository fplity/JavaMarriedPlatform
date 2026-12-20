package com.xf.test;

import org.apache.catalina.Context;
import org.apache.catalina.servlets.DefaultServlet;
import org.apache.catalina.startup.ContextConfig;
import org.apache.catalina.startup.Tomcat;

import java.nio.file.Files;
import java.nio.file.Path;

/** 开发用入口。直接读取课堂项目的 web.xml，前端从相邻文件夹提供。 */
public class LocalServer {
    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(System.getenv().getOrDefault("JAVAMARRIED_PORT", "8080"));
        Tomcat server = start(port);
        System.out.println("禧联云已启动  http://127.0.0.1:" + port + "/login.html");
        server.getServer().await();
    }

    static Tomcat start(int port) throws Exception {
        // 回环开发入口提供课堂演示的初始密码哈希，正式 WAR 不包含此值。
        String configured = System.getenv("JAVAMARRIED_ADMIN_PASSWORD");
        return start(port, configured == null || configured.isBlank() ? "BrHIQ3WJ+onq/ONWCcuw7g==:D+0sB0GIFaePYb2TiH98Y6ib2PzP61u8j8yevtdvW58=" : null);
    }

    static Tomcat start(int port, String localHash) throws Exception {
        Path project = Path.of("").toAbsolutePath();
        if (Files.isDirectory(project.resolve("JavaMarried/src"))) project = project.resolve("JavaMarried");
        Path web = project.resolve("src/main/webapp");
        Path front = project.resolveSibling("JavaMarried_front");
        if (!Files.exists(web.resolve("WEB-INF/web.xml"))) {
            throw new IllegalStateException("请从 JavaMarried 后端项目目录启动");
        }
        Tomcat server = new Tomcat();
        server.setBaseDir(project.resolve("target/tomcat-" + port).toString());
        server.setPort(port);
        server.getConnector().setProperty("address", "127.0.0.1");
        server.getConnector().setThrowOnFailure(true);
        Context api = server.addWebapp("/JavaMarried", web.toString());
        // 浏览器按主机而非端口共享 Cookie，同时运行多个开发副本时分别保存会话。
        api.setSessionCookieName("JAVAMARRIED_" + port);
        if (localHash != null) api.addParameter("localAdminHash", localHash);
        api.setParentClassLoader(LocalServer.class.getClassLoader());
        ((org.apache.catalina.core.StandardContext) api).setFailCtxIfServletStartFails(true);
        for (var listener : api.findLifecycleListeners()) {
            if (listener instanceof ContextConfig config) config.setDefaultWebXml(server.noDefaultWebXmlPath());
            if (listener instanceof Tomcat.DefaultWebXmlListener) api.removeLifecycleListener(listener);
        }
        if (Files.isDirectory(front)) addFront(server, front);
        server.start();
        if (!api.getState().isAvailable()) {
            server.stop();
            throw new IllegalStateException("后端启动失败，请查看上方日志");
        }
        return server;
    }

    private static void addFront(Tomcat server, Path front) {
        Context assets = server.addContext("", front.toString());
        Tomcat.addServlet(assets, "default", new DefaultServlet()).setLoadOnStartup(1);
        assets.addServletMappingDecoded("/", "default");
        assets.addMimeMapping("html", "text/html;charset=UTF-8");
        assets.addMimeMapping("css", "text/css;charset=UTF-8");
        assets.addMimeMapping("js", "text/javascript;charset=UTF-8");
        assets.addMimeMapping("svg", "image/svg+xml");
        assets.addMimeMapping("jpg", "image/jpeg");
        assets.addMimeMapping("webp", "image/webp");
        assets.addMimeMapping("woff2", "font/woff2");
        assets.addWelcomeFile("login.html");
    }
}
