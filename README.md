# 禧联云 · JavaMarriedPlatform

禧联云是一套婚礼企划与商家协作平台。新人可以比较商家方案、分配预算、预约服务、制作电子喜帖和安排宾客座位。商家可以维护服务与档期，管理员可以处理预约、管理用户和查看经营数据。

![禧联云的婚礼排座界面](JavaMarried/docs/guide-seats.jpg)

## 在本机运行

准备 JDK 17 或更高版本和 Maven 3.9，首次构建需要联网下载依赖。请保留 `JavaMarried` 和 `JavaMarried_front` 两个同级目录，本地服务器会同时提供前端页面和后端接口。

- **Windows** 可双击根目录的 [打开禧联云.cmd](打开禧联云.cmd)。启动窗口保持打开，服务就绪后浏览器会自动打开登录页。
- **命令行** 可在仓库根目录执行以下命令，启动后访问 [本机登录页](http://127.0.0.1:8080/login.html)。

```sh
cd JavaMarried
mvn test-compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java
```

首次体验可在登录页选择「体验示例账号」。Windows 下也可运行 [start-preview.cmd](JavaMarried/start-preview.cmd)，通过 [独立演示入口](http://127.0.0.1:18086/login.html) 试用，演示数据与日常数据分开保存。

默认数据库为本机 H2，可选 MySQL 8。AI 对话需要单独配置模型服务，请将凭据保存在仓库之外。课堂演示账号仅供本机使用，部署前请先查看账号与数据库配置说明。

## 源码与文档

| 入口 | 内容 |
| --- | --- |
| [后端与部署指南](JavaMarried/README.md) | Spring MVC、MyBatis、数据库初始化、测试和 WAR 部署 |
| [前端目录说明](JavaMarried_front/README.md) | HTML、CSS、原生 JavaScript、Axios 与静态资源 |
| [工作台使用指南](JavaMarried/docs/新版工作台指南.md) | 客户、商家和管理员的操作流程 |
| [AI 外部配置](JavaMarried/docs/AI外部配置.md) | 模型接入、配置文件位置与数据范围 |
| [自动化测试](JavaMarried/src/test) | Java 集成测试和 JavaScript 测试 |
