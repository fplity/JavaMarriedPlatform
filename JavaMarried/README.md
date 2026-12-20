# 禧联云 · 婚礼企划与资源协同云平台

用 IDEA 打开 `JavaMarried`，用 VS Code 打开同级的 `JavaMarried_front`。项目沿用课堂的 Spring MVC、Spring、MyBatis XML 和 Fastjson2 结构，前端使用 HTML、CSS、原生 JavaScript 与本地 Axios。编译目标为 Java 17，已用 JDK 25、Maven 3.9 和 Tomcat 11 运行。前端无需 npm 或 CDN。

[页面管理指南](docs/页面管理指南.md) · [新版工作台指南](docs/新版工作台指南.md) · [从排座开始看图](docs/界面导览.html#45) · [打开界面导览](docs/界面导览.html) · [操作与设计说明](docs/工作台使用指南.md) · [视觉素材](docs/视觉素材.md)

**管理员设置页面**　电脑点侧栏「页面管理」，手机点「更多 → 页面管理」。可分别调整客户端 8 项、商户端 4 项扩展功能，或发布新图文和嵌入网页。首次升级保留原有入口，核心业务始终开放。[查看六张实景图](docs/界面导览.html#59)。

**按方案看图**　[并排浏览 88 家商家的 264 套方案](docs/方案配图一览.html)。完整解压后可以离线使用，支持按商家、方案或规格搜索。点照片看大图，按左右方向键切换同一商家的方案。所有配图均为 AI 生成的示意图。[查看图片来源与创作记录](docs/方案配图创作记录.md)。

**打开成品**　完整解压后双击项目根目录的 [打开禧联云.cmd](../打开禧联云.cmd)，使用 [8080 日常版](http://127.0.0.1:8080/login.html)。原账号可继续登录。点「体验示例账号 → 商家资源库」，可在雾森玻璃花房的照片上切换三套方案，核对图片、人数、时长和报价。

**体验卡片轻倾**　在商家资源库的卡片视图中，将鼠标从照片左侧移到右侧，再移出卡片。用本机地址 `127.0.0.1` 或 `localhost` 打开时，首次访问默认开启轻倾。点头像可选择「跟随系统」「开启」或「关闭」。每个浏览器按站点分别保存选择，其他动效仍遵从系统设置。触屏可左右滑动切换方案。

**独立演示**　如需试填整场婚礼，双击 `start-preview.cmd`，打开 [18086 独立体验](http://127.0.0.1:18086/login.html)。点「体验示例账号 → 共同备婚 → 载入示例婚礼」，即可操作 17 户宾客、8 张餐桌和当天执行单。两种入口运行同一套代码，账号和业务数据相互隔离。

![湖畔婚礼排座](docs/guide-seats.jpg)

## 客户、商家和管理员

[打开登录页](http://127.0.0.1:8080/login.html)。登录后按账号身份进入相应工作台。公开注册的账号始终是客户。商家用预置账号 `ls` 进入「我的服务」，管理员用 `admin` 进入「经营概览」。点击账号头像可以编辑资料、修改密码或退出。

| 功能 | 客户 | 商家 | 管理员 |
| --- | --- | --- | --- |
| 工作台 | 婚期、待办、付款提醒、个人日程与日历导出 | 发布、编辑、上下架本店服务 | 待处理预约、收款与经营趋势 |
| 页面管理 | 使用面向客户发布的页面 | 使用面向商户发布的页面 | 设置内置功能，编辑、预览、排序、发布和撤下自定义页面 |
| 电子喜帖 | 选模板、编辑、预览、保存和导出独立 HTML | 无权访问 | 无权访问 |
| 资源库 | 查档期、按预算找方案、收藏、跨页对比 | 预览公开服务，核对分类、图片和报价 | 管理资源、套餐、合作状态与预约权限 |
| 预算与预约 | 登记支出、导出 CSV、预约服务及查看进度 | 查看本店预约、接单报价和档期，无权读取客户私人账本 | 审核、登记实收及完成订单，无权读取私人账本 |
| 共同备婚 | 伴侣配对、心选、回执、排座、当天流程、礼金与相册 | 无权访问 | 无权访问 |
| 服务咨询 | 从商家详情或预约连续发消息，查看待回复对话 | 回复本店咨询，也可以从本店预约主动联系客户 | 回复平台自营服务的咨询 |
| 意见反馈 | 提交使用建议、查看自己的回复 | 提交使用建议、查看自己的回复 | 手动回复、让助手代回或开启新反馈自动回复 |
| 优惠与评价 | 查优惠、完成后图文评价 | 设活动、回复本店评价 | 管理活动、处理评价 |
| 助手 | AI 策划与婚礼试算 | AI 上新与快速上新 | AI 运营与履约简报 |
| 账号 | 编辑个人资料、自助改密、用恢复码找回 | 编辑店铺资料、自助改密 | 编辑资料、重置普通客户和商家密码、停用或启用账号 |

## 管理功能页面

在「内置页面」中搜索电子喜帖，点击客户端的开关并确认下架，工作台快速入口和喜帖菜单会一起隐藏。历史内容保留，已发出的宾客链接仍可使用和撤销。下架后直接访问对应页面或接口也会被拦截。重新上架即可继续使用。

在「新增页面」中选择嵌入网页或站内图文，填写名称、可见角色、内容和图标。先保存草稿，预览后上架。所选角色可在侧栏「更多服务」或手机「更多」中打开。[内置页面](docs/pages-admin.jpg) · [新增网页](docs/pages-editor.jpg) · [图文编辑](docs/pages-article-editor.jpg) · [详细说明](docs/页面管理指南.md)

## 制作电子喜帖

客户可从「电子喜帖」选择模板，也可以从「筹备工作台 → 快速添加 → 制作喜帖」进入。填两位新人姓名、婚礼日期和地点即可生成。已设置个人婚期时会自动带入，时间、详细地址、邀请语和照片都可以留空。

- **保存并导出 HTML** 将喜帖存到本账号，同时下载可直接分享的单个文件。**保存喜帖** 只保存到账号。**仅导出文件** 在浏览器内生成文件，不将本次填写的内容和照片提交到账号。
- 收件人保存文件后用浏览器打开，无需启动后端或登录。文件包含照片、字体、邀请内容和可下载的日历事件。发出后不会跟随账号同步，改期后要重新导出并发送。
- [查看四套独立示例](docs/喜帖样例/选看喜帖.html) · [查看编辑器](docs/invitation-editor.jpg) · [使用与分享说明](docs/工作台使用指南.md#制作与分享电子喜帖)

## 商家服务管理

预置商家 `ls` 的「我的服务」包含全部 88 项内置服务、264 套方案。首次升级时，系统将仍由平台持有且带有内置方案的服务转给该商家，保留原编号和合作状态。已下架的服务不会因重启而重新上架。内置服务没有预填电话，首次编辑时请补全公开联系人和电话。

1. 本机课堂演示用 `ls` 和初始密码 `123` 登录。点「店铺资料」可修改公开店名，并为新服务预填城市和业务电话。已有服务的电话不会随之改动。
2. 在「我的服务」点「发布服务」，填写名称，亲自选择 11 个分类中的一个。可上传一张 10 MB 以内的 JPG、PNG 或 WebP 作品图，也可以用分类图库。报价须大于零，最多两位小数。填写可公开的联系人和联系电话，按需填写服务介绍、地址和最多三套方案。
3. 点击「确认发布」后服务直接上架，客户可在对应分类搜索店名或服务名、查看联系方式和申请预约。商家在详情点「在资源库查看」可定位这项服务。本店新订单在「接单与档期」处理。接单后由平台管理员审核，再由客户确认最终报价。
4. 编辑时可更换分类与报价。下架后，客户不能浏览或新约该服务，原预约、收藏关系与已有支出关联保留。重新上架后按当前合作状态开放预约。一个店铺可以发布多项服务，资源库按项目计数。

查看[发布表单](docs/seller-publish.jpg)、[本店服务](docs/seller-services.jpg)、[顾客看到的卡片](docs/seller-public.jpg)和[手机端](docs/seller-mobile.jpg)。操作细节见[工作台使用指南](docs/工作台使用指南.md)。

## 密码修改与找回

- 记得当前密码时，在账号菜单选择「修改密码」，输入当前密码和两遍新密码。新密码须为 8 至 64 位，修改成功后重新登录。
- 普通客户忘记密码时，可在登录页点「忘记密码？」，用账号和恢复码设置新密码。请保存新发的恢复码，旧码随即失效。
- 没有恢复码的客户或商家可请管理员核实身份，在「用户管理」中点对应账号的「重置密码」，核对账号再确认。课堂演示采用固定密码 `123`。原登录会话失效，原恢复码和账号启停状态保留。登录后直接进入对应工作台，需要改密时从头像菜单进入。共享体验账号和管理员账号均不能通过此入口重置。

固定密码容易被猜到，仅适合课堂演示。公开部署前，建议按 [OWASP 密码找回指南](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)为每位用户生成有时效、只能使用一次的随机重置凭证。

## 快速启动

1. Windows 下双击上一级的 `打开禧联云.cmd`，保留启动窗口。需要 JDK 17 或更高版本和 Maven 3.9。脚本也会查找本机已有的 Maven Wrapper 缓存，其他电脑首次拉取依赖需要联网。
2. 脚本核对当前页面和后端的优惠、宾客、助手核价、未读答复和页面菜单接口，服务就绪后打开[登录页](http://127.0.0.1:8080/login.html)。已有匹配服务时直接打开。若端口被旧版占用，先关闭对应旧服务再双击。只需启动服务可用后端 `start.cmd`。普通客户注册时请保存一次性恢复码，使用恢复码重置密码后请保存新码。
3. 点击「体验示例账号」进入筹备工作台。全新库含 88 家示例商家，11 个分类各 8 家，每家 3 套服务方案，共 264 套，其中 81 家可提交预约。商家、场景和报价为虚构演示资料。首次创建体验账号时设置 128 天后的婚期、4 项待办、68,000 元预算、7 笔示例支出，并按现有商家添加收藏。旧账号的婚期与日程保持原样。该账号多人共享，数据会保留，请使用虚构信息。新注册客户可看平台商家，预算、收藏、待办和预约从空白开始。
4. 在本机开发入口用 `admin` 和约定的课堂初始密码登录，进入「经营概览」。本机初始密码只在首次建号时生效，重启不会覆盖已修改的密码。结束演示时，可在启动窗口按 Ctrl+C 或在 IDEA 点停止。

同一时间选择一种启动方式。同一台机器上如需并行运行副本，必须分别指定数据库和端口。开发服务按端口区分登录会话。端口占用时可用以下命令，随后打开 [备用入口](http://127.0.0.1:8088/login.html)。

```powershell
$env:JAVAMARRIED_PORT = '8088'
.\start.cmd
```

## 课堂演示顺序

先用客户账号打开「筹备工作台」。通过婚期卡片设置日期，在「快速添加」里按清单挑选待办。勾选完成后可撤销。点击月历日期筛选当天安排，再到「筹备日程」导出日历。客户在电脑侧栏底部、手机顶部的账号菜单中进入个人资料或退出系统。

1. 用管理员进入「商家管理」，新增一家商家，按分类选择封面、填写报价，按需添加 1 至 3 套方案，并将合作状态设为「已合作」。记下商家编号。待合作、待审核商家只供浏览。
2. 在同一浏览器新建标签页，打开[同一个登录页](http://127.0.0.1:8080/login.html)登录客户。可再开一页登录其他账号。刷新保留当前登录，退出只影响所在标签页。客户按 `#编号` 找到商家并收藏，或用「查档期」筛选候选商家。点击天平图标可跨页对照服务和报价，从详情选择方案后点「预约此方案」，也可在对比表中直接预约。提交前可以修改自动带入的联系人、电话和婚期。
3. 管理员可从「经营概览」的待处理预约直接核对并审核，也可刷新「预约管理」，按 `#0001` 这样的完整单号查找预约。确认档期后，打开详情登记一笔定金。拒绝时必须填原因。同一服务每天默认接 1 单，商家可以按日期调整容量。以上演示为平台自营服务。入驻店铺的订单先由店铺接单，平台审核后预留名额，客户确认才能登记实收。
4. 客户刷新「我的预约」，查看进度、处理说明、已付与待付金额。在商家详情点「记录支出」可以独立管理私人账目。预约或收款不会自动增加支出，便于客户选择实际的记账方式。
5. 管理员查看经营概览。营业额按登记的实收金额和收款日期计算，订单量按提交日期统计，含取消和拒绝。累计成交金额仅计已确认及已完成订单。体验账号提交的预约和相应收款也会进入平台统计。系统只记录款项，没有线上扣款、退款功能。
6. 服务日期到达且款项结清后可完成订单。待审核或已确认的订单会阻止删除商家。已有收款的预约无法直接取消。已结束订单保留原名称、报价、服务规格和预约时的商家说明，删除商家也不会删除个人支出。停用客户会使已有会话失效，启用后可用原账号登录，管理员本人无法被停用。

## 商家方案与图片

- 案例见[婚车租赁](docs/catalog-cars.jpg)、[服务详情](docs/merchant-detail.png)、[手机对比](docs/catalog-pairs.jpg)和[完整商家与封面索引](docs/商家方案与封面.md)。通过「更多」可选婚礼甜品、婚礼策划、主持演艺、婚车租赁、珠宝首饰和其他分类。
- [catalog.json](src/main/resources/catalog.json) 收录 12 家原始样例和 76 家新增样例。[ServiceCatalog](src/main/java/com/xf/service/ServiceCatalog.java) 在启动事务中登记目录版本，后续重启不会重复插入，管理员主动删改的商家不会被恢复。旧平台仅给内容仍与原样例匹配的商家补方案，保留编号和合作状态。自定义、已删除或同名记录会使旧库的数量与全新库不同。
- 商家起价等于首套总价。管理员可以在[方案编辑区](docs/catalog-plan-editor.jpg)填写总价、规格、服务范围与交付内容。金额按非降序排列，未配置方案的商家仍可使用单一报价。选择图片时按类别分组，可在 88 张本地封面中自由切换。
- 新订单保存提交时的服务内容。商家改价、更换方案或删除后，预约详情仍可核对原方案。旧订单继续展示当时记录，不回填未经选择的套餐。

## IDEA、VS Code 与部署

- **IDEA 日常版**　打开包含 `pom.xml` 的 `JavaMarried` 目录，等 Maven 导入完成，在右上角选择「禧联云日常版 (8080)」并点运行。看到「禧联云已启动」后打开 [登录页](http://127.0.0.1:8080/login.html)。若桌面脚本已经启动日常版，先在启动窗口按 Ctrl+C 停止，释放 8080 和原数据库。两种启动方式共用原账号和数据。
- **找不到运行配置时**　直接运行 [LocalServer.java](src/test/java/com/xf/test/LocalServer.java) 的 `main` 方法，模块选 `JavaMarried`，工作目录为该模块根目录。它自带嵌入式 Tomcat，加载 `WEB-INF/web.xml` 和同级的 `JavaMarried_front`，无需另建 Smart Tomcat 配置。
- **VS Code**　保存前端文件后刷新浏览器即可。可选用 Live Server 5500 或 5501 端口提供前端，后端保持 8080。单个会话的前后端应使用相同主机名。
- **独立 Tomcat 11**　运行 `mvn package`，将 `target/JavaMarried.war` 部署为 `/JavaMarried`，前端另行提供。首次部署空库时，在启动 Tomcat 的进程中配置 `JAVAMARRIED_ADMIN_PASSWORD`。WAR 不提供本机管理员的初始密码。公开环境应设置 `JAVAMARRIED_DEMO=false`，关闭共享体验入口和默认商家建号。需要预置商家时，在首次启动前单独设置 `JAVAMARRIED_MERCHANT_PASSWORD`。两个配置密码各用独立的 8 至 64 位强密码。
- **账号升级**　启动只创建缺少的预置账号，不覆写现有密码、停用状态或店名，也不会将同名客户自动改为商家。若沿用演示库，迁移前先修改管理员和商家初始密码。禁止演示建号不会停用已有账号。由双角色版本升级时，[ProfileRoles](src/main/java/com/xf/service/ProfileRoles.java) 仅替换旧版角色检查约束，需要数据库账户具备相应的 `ALTER` 权限。
- **升级旧项目**　先停服务、备份数据库，再启动新版。旧表和记录会保留。旧客户自建的商家作为「私人存档」仅本人可见，可记账，不参与公开预约。仅原体验账号中内容完全符合内置样本的商家会转为平台商家。若旧库有同名的普通 `admin` 账号，初始化会停止，需先妥善处理旧账号，程序不会自动提权。

## 数据库

默认使用磁盘版 H2 的 MySQL 兼容模式，数据保存在当前用户主目录下的 `.JavaMarried/wedding.mv.db`。同一数据库只运行一个服务实例。启动时依次执行 [schema.sql](src/main/resources/schema.sql)、[assistant.sql](src/main/resources/assistant.sql)、[suite.sql](src/main/resources/suite.sql) 和 [pages.sql](src/main/resources/pages.sql) 创建缺少的表，已有数据不会被示例覆盖。升级前先关闭服务并备份数据库文件。新增的 `weddingTask` 独立保存客户待办，付款、预约和婚期继续从各自原始记录读取。

页面管理使用 `page_hidden` 保存被下架的角色与内置功能组合，`custom_page` 保存自定义内容、可见范围、顺序和上架状态，`page_revision` 在同一事务中校验配置版本。可调整的功能范围见 [PageService](src/main/java/com/xf/service/PageService.java)。[PageController](src/main/java/com/xf/controller/PageController.java) 的管理操作限管理员，客户与商户只可读取本人角色的菜单和已上架页面。外部网页由浏览器直接访问。

### 接入课堂使用的 MySQL 8

1. 在 MySQL 客户端执行 [mysql.sql](mysql.sql) 创建 `JavaMarried` 库。为项目使用有该库建表和读写权限的账户。
2. 在 IDEA 的运行配置里设置下列环境变量，或者在当前 PowerShell 窗口设置后运行 `.\start.cmd`。示例通过交互式提示读取数据库密码，避免写入源码。

```powershell
$env:JAVAMARRIED_DB_URL = 'jdbc:mysql://127.0.0.1:3306/JavaMarried?characterEncoding=UTF-8&serverTimezone=Asia/Shanghai'
$env:JAVAMARRIED_DB_USER = Read-Host 'MySQL user'
$env:JAVAMARRIED_DB_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'MySQL password' -AsSecureString)).Password
try { .\start.cmd } finally { Remove-Item Env:JAVAMARRIED_DB_PASSWORD }
```

3. 用管理员账号新增商家。执行以下查询核对平台按合作状态划分的公开资源数和已登记收款。

```sql
USE JavaMarried;
SELECT m.status, COUNT(*) AS total
FROM merchant m JOIN userProfile p ON m.userId = p.userId
LEFT JOIN merchantPublication pub ON pub.merchantId = m.id
WHERE p.roleCode = 'ADMIN' OR (p.roleCode = 'MERCHANT' AND p.enabled AND pub.published)
GROUP BY m.status;
SELECT COALESCE(SUM(amount), 0) AS revenue FROM bookingPayment;
```

H2 和 MySQL 是独立的数据源，切换连接不会自动迁移数据。

| 表 | 用途 |
| --- | --- |
| userInfo | 账号、密码与恢复码哈希、个人总预算、会话版本 |
| userProfile | 角色、启用状态、个人资料、本机登录限制 |
| merchant | 商家编号、所属账号、名称、分类、报价、图片、合作状态和联系方式 |
| merchantPublication | 商家自营服务的上架状态和编辑版本，关联 merchant 主键 |
| catalogEdition | 已发布的内置目录版本，仅在首次升级时导入 |
| merchantPlan | 商家编号、方案序号、标题、规格、明细、相对起价的差额和版本 |
| bookingPlan | 预约时的方案名称、规格、明细和商家说明，随订单留存 |
| merchantFavorite | 客户与商家的收藏关系，两列组成唯一主键 |
| expense | 客户支出、关联商家、支付状态、日期与备注 |
| booking | 预约人、档期、订单状态、成交报价快照、已收金额和更新版本 |
| bookingPayment | 分次登记的实收金额、收款日期与备注 |
| weddingTask | 本人待办、计划日期、备注、完成状态和并发更新版本 |
| weddingInvitation | 每份喜帖的两位新人、日期与可选时间、场地、地址、邀请语、模板、照片、取景位置与并发更新版本 |

## 三端 AI 助手

三个身份的正式账号在聊天中均由配置的模型生成答复，模型不可用时仅提示失败。共享体验账号可用试算与核价按钮，使用对话需登录个人账号。问「查一下近期有没有优惠」会直接查活动记录，客户按个人条件核价，商家只看本店，管理员看全平台。普通新闻等无关话题会收到婚礼提问示例。上一轮咨询摘要仅在当前对话内帮助理解追问。范围与示例见[三端 AI 使用指南](docs/三端AI使用指南.md)。

登录后从导航进入[当前账号的助手](http://127.0.0.1:8080/main.html#assistant)。客户可以查优惠、对比整套报价、保存方案和导入日程。商家可以从作品照提取分类与宣传词、复用本店模板并发布限时立减。管理员可以查看经营日报、上周复盘、待审事项和脱敏接口异常。操作示例见[三端 AI 使用指南](docs/三端AI使用指南.md)。

客户可以说「预算六万，午宴，摄影和花艺优先，礼服从简」，也可用表单多选重点。后台先核对可预约商家、套餐规格、婚期活动、已确认订单、已付费用和备用金，再按偏好比较组合。经济版、品质版、臻享版显示费用、差价与服务变化。固定套餐、逐项限价、修改需求和重新核价均保留其他已选条件。表单和改配使用客户专用的 `POST /ai/customer/plan`，无需在线模型。

站内切页不会取消聊天、试算或识图。收到提问后，服务器在当前标签页的登录会话中暂存一条任务。刷新时通过 `/user/me` 取得任务编号，再用 `POST /ai/reply` 查询原结果。未读答复最多保留 15 分钟，确认已读后清除，不写入对话历史表。注销、换号或服务重启后不恢复。

管理员在「AI 运营」问「给我看一下意见反馈记录有什么」，模型会结合全部反馈的状态统计和最近三条记录作答。只查待回复或已回复时可在问题中指定。查询不发送消息。发送「帮我回复客户和商家的意见反馈」后，后端会为每条适合代回的反馈单独调用桌面配置的模型，根据身份、分类和反馈正文撰写完整答复。聊天显示实际收件账号、反馈编号和答复原话，追问「刚才给谁回复了什么」可回看。「先拟反馈回复」只预览，下一条发「确认发送」会原样发送预览过的草稿。自动回复默认关闭，开启后新反馈先保存，再由模型在后台生成。模型失败、校验不通过、涉及退款、投诉或敏感信息时保留待回复。每次调用可能产生费用。正式答复与人工回复共用 `site_feedback` 和未读提醒。详见[使用指南](docs/三端AI使用指南.md)。

助手使用五张表保存方案、店铺草稿、活动、订单优惠快照及脱敏诊断。协作、履约和沟通使用 20 张扩展表。旧库缺少喜帖取景字段时会按需补充。首次升级前请停服并备份原库。重新启动时保留旧账号、喜帖、服务、预约、账本和日程。

后端 [AiConfigProvider](src/main/java/com/xf/service/ai/AiConfigProvider.java) 每次调用模型前从运行 Java 的 Windows 用户桌面「婚礼ai智能体配置」读取 `config.txt`，模型未指定时默认选用 `gpt-6.2-sol`。配置不进入工程、前端或 WAR。无配置时仍能手动办理业务、查询和核价。

配置格式、文件位置、换值与离线测试见 [AI 外部配置](docs/AI外部配置.md)。

## 代码导读

`merchant.js` 用 Axios 请求 `/merchant/getAll`。Spring MVC 将请求交给 `MerchantController`，经 `MerchantService`、`MerchantServiceImpl` 调用 `MerchantMapper`。SQL 位于 [MerchantMapper.xml](src/main/resources/mapper/MerchantMapper.xml)。MyBatis 将结果映射为实体，控制器通过 Fastjson2 返回 JSON。

[LoginInterceptor](src/main/java/com/xf/controller/LoginInterceptor.java) 通过 [TabSessions](src/main/java/com/xf/controller/TabSessions.java) 在当前 HttpSession 中查找本标签页的登录记录，再按记录中的用户编号读取数据库，检查启用状态、会话版本和 [RequireRole](src/main/java/com/xf/controller/RequireRole.java)。前端隐藏按钮只负责界面呈现。未登录请求返回 401，跨角色调用返回 403，修改提交的角色或用户编号无法改变权限。

浏览器共用 HttpOnly 会话 Cookie，每个标签页只在 sessionStorage 保存服务器分配的登录编号和封面编号。Axios 通过 `X-Wedding-Tab` 发送当前编号，首次登录使用 `new`。封面编号仅供当前浏览器的上传图片接口使用。各页按 60 分钟无操作分别过期。修改密码、重置密码或停用会使该账号所有旧登录失效。未携带该请求头的课堂 HTTP 客户端使用单独的默认登录记录。

| 模块 | 接口，均相对 `/JavaMarried` |
| --- | --- |
| 登录与资料 | POST `/user/register`、`/user/login`、`/user/demo`、`/user/logout`、`/user/reset`、`/user/password`、`/user/profile`，GET `/user/me` |
| 筹备 | GET `/planner/getAll`，POST `/planner/add`、`/planner/checklist`、`/planner/update`、`/planner/done`、`/planner/delete` |
| 客户电子喜帖 | GET `/invitation/list`，POST `/invitation/add`、`/invitation/update`、`/invitation/delete` |
| 商家与收藏 | GET `/merchant/getAll`、`/merchant/getById`、`/merchant/image`，POST `/merchant/add`、`/merchant/update`、`/merchant/delete`、`/merchant/favorite` |
| 商家发布 | GET `/seller/services`，POST `/seller/publish`、`/seller/update`、`/seller/visibility` |
| 客户账本 | GET `/expense/getAll`，POST `/expense/setBudget`、`/expense/add`、`/expense/update`、`/expense/delete` |
| 共同空间 | GET `/wedding/room`、`/wedding/pulse`、`/wedding/banquet`、`/wedding/timeline`，写入按空间成员与记录版本校验 |
| 匿名宾客 | POST `/guest/view`、`/guest/reply`、`/guest/checkIn`、`/guest/photo`，仅以高熵随机码访问本户 |
| 交易与沟通 | `/market` 下的报价、接单、确认、活动和容量，`/community` 下的咨询、待回复提醒、站内消息与图文评价 |
| 使用建议 | `/community/feedback` 接收和查询反馈，`/reply` 仅管理员可用，`/seen` 只更新提交人自己的回复阅读状态 |
| 运营助手 | `POST /ai/admin/chat` 根据管理员原话区分查询、拟稿、直接发送和自动回复设置，`GET /ai/admin/briefing` 返回汇总和当前自动回复范围 |
| 两类助手 | `/ai` 下的客户、店铺与运营功能，`/estimate/ask` 和 `/estimate/checklist` 提供快捷工具 |
| 预约 | GET `/booking/getAll`、`/booking/getById`，POST `/booking/add`、`/booking/cancel` |
| 管理 | GET `/admin/overview`、`/admin/users`，POST `/admin/profile`、`/admin/resetPassword`、`/admin/enabled`、`/admin/review`、`/admin/receive` |

### 查询、分页与付款登记

- [InvitationController](src/main/java/com/xf/controller/InvitationController.java) 只允许客户操作。`GET /invitation/list?page=1&keyword=湖畔` 按会话中的客户编号查询本人记录，每页 6 份。支持按任一姓名、场地或地址搜索。编辑时带 `id` 和 `versionNo`，删除时带 `id` 和 `version`，旧页面无法覆盖新修改。保存前检查模板、日期、时间和 JPEG 照片。独立 HTML 在浏览器中生成。只有主动将喜帖复制到共同空间并为某户生成专属链接后，才会开放该户的在线回执。

- 工作台请求 `GET /planner/getAll`，一次取得当前客户的个人待办、预约简表、支出和总预算。管理员无权调用。单项更新和勾选需要匹配所属客户与版本号。批量清单使用成对的 `title` 与 `dueDate` 表单字段，每批最多 8 项，使用同一事务处理并跳过同名事项。
- [SellerController](src/main/java/com/xf/controller/SellerController.java) 只接收商家请求。列表支持 `page`、`category`、`keyword` 和 `published`，店铺编号取自会话。发布与编辑复用资源库的分类、图片和方案校验，所属账号与合作状态由服务端决定。修改和上下架必须传 `id` 与当前 `versionNo`，防止旧页面覆盖新改动。
- 通过 `GET /merchant/getAll?page=1&keyword=林荫双车&maxPrice=3480` 组合筛选方案和金额。搜索覆盖店名、服务名、分类、地址、联系人、电话和方案标题、规格、明细。纯数字保留原有编号、电话等匹配习惯。按方案关键词搜索时，同一套方案须同时满足限价。列表和详情的 `plans` 仍保留该商家的全部方案，支持切换与对比。
- 提交 `/merchant/add` 或 `/merchant/update` 时，表单字段 `planData` 是 JSON 数组，每套填 `title`、`price`、`summary`、`details`。更新时省略该字段保留原有价差，显式传 `[]` 移除全部方案。编辑报价和服务内容后会更新版本。
- `POST /booking/add` 提交选中的 `planNo`、`planRevision`、核价结果 `price`、适用的活动编号以及本次 `requestId`。同一账号原样重试返回原订单，改变表单后不得复用该编号。后端加锁检查档期、版本和价格，再按库中内容保存预约。未传方案序号的旧表单使用首套，未设方案的商家仍按原报价预约。
- 商家查询传入 `bookable=true` 可只看开放预约的商家。`availableOn=2027-05-08` 为日期示例，实际填写今天或将来的日期。筛选在分页前排除放假、容量已满以及本人已申请的同日档期。已确认、已完成和待客户确认报价的订单计入已用容量。提交和审核仍会核验商家和档期。
- 经营概览 `priorities` 最多返回 4 笔待跟进的预约。管理员从用户列表点击预约数时，通过 `/booking/getAll?customerId=2` 精确过滤。客户请求始终限定本人。

- 商家页将条件封装为 [MerchantQuery](src/main/java/com/xf/entity/MerchantQuery.java)。调用 `GET /merchant/getAll?page=1&favorite=true&sort=priceAsc`，即可按报价升序查看收藏的商家。可再传 `keyword`、`category` 和 `status`。输入 `#12` 精确搜索编号 12，在地址栏中应写成 `keyword=%2312`。
- SQL 统计和查询使用同一组条件，按每页 8 条返回 `items`、`page`、`pageSize` 和 `total`。排序支持 `newest`、`priceAsc`、`priceDesc`。同价按编号倒序排列，删除最后一页唯一的商家后会自动回到上一页。省略 `page` 时沿用课堂接口，直接返回数组。
- 预算页只在打开支出表单时调用 `GET /merchant/getAll?brief=true` 获取编号、名称、分类和报价。商家详情调用 `GET /expense/getAll?merchantId=12` 读取该商家的支出。数据库连接由 MyBatis 自带的连接池管理。
- 在支出行点绿色勾号可登记付款。前端向 `POST /expense/update` 提交 `markPaid=true`、原金额、编号和实际日期。数据库核对账号、金额与未付款状态，仅更新状态和日期，避免重复登记。该功能只记账，不连接支付平台。实际支付日不能晚于今天。

## 测试与页面预览

三端助手的[离线规则测试](src/test/java/com/xf/service/assistant/AssistantRulesTest.java)、[隔离集成测试](src/test/java/com/xf/test/AssistantTest.java)和[前端测试](src/test/javascript/assistant.test.cjs)覆盖预算分配、服务升级、优惠窗口、固定与限价、已确认订单、切页和恢复，以及识图、权限、收款、经营统计和页面转义。自动测试可在已缓存依赖、无外部模型的条件下执行。可单独运行 `node --test src/test/javascript/assistant.test.cjs`。

后端执行 `mvn clean package`，用 Tomcat 与独立 H2 内存库跑测试并构建 WAR。覆盖登录恢复、角色隔离、旧库升级、商家方案与档期、收款与账本、喜帖、宾客链接、并发配对和排座、活动核价及三端助手。模型测试使用本地替身。关闭体验入口时，依赖演示账号的用例会跳过。可从[协作交易测试](src/test/java/com/xf/test/CollaborationTest.java)和[三端助手测试](src/test/java/com/xf/test/AssistantTest.java)查看完整的 HTTP 调用顺序。

页面管理的 [HTTP 集成测试](src/test/java/com/xf/test/PageManagementTest.java) 覆盖管理员权限、核心业务保护、页面读写、既有邀请、排序、并发写入和输入校验。[前端测试](src/test/javascript/pages.test.cjs) 还覆盖路由、筛选、图文排版、冲突副本和菜单故障恢复。

安装了 Node.js 18 或更高版本时，可在后端目录运行 `node --test src/test/javascript/assistant.test.cjs src/test/javascript/card-feedback.test.cjs src/test/javascript/catalog.test.cjs src/test/javascript/invitation.test.cjs src/test/javascript/pages.test.cjs src/test/javascript/planning-tools.test.cjs src/test/javascript/suite-tools.test.cjs`。正常使用页面无需 Node.js。

[离线界面导览](docs/界面导览.html) 收录 64 张独立测试库截图。双击该文件即可逐页浏览，和前端目录保持相邻即可显示本地字体与标志。测试过程中新增过示例商家、客户和订单，图中数字随操作变化，实际内容以当前数据库为准。

- 客户可查看[登录](docs/login.png)、[首次筹备](docs/studio-start.jpg)、[工作台](docs/studio-home.jpg)、[清单](docs/studio-checklist.jpg)、[日程](docs/studio-planner.jpg)、[商家库](docs/interaction-catalog.jpg)、[商家对比](docs/studio-compare.jpg)、[详情](docs/merchant-detail.png)、[首次预约](docs/studio-first-booking.jpg)、[预约列表](docs/studio-bookings.jpg)、[个人预算](docs/budget.png)和[付款进度](docs/payments.png)。
- 商家可查看[首次发布](docs/seller-start.jpg)、[发布表单](docs/seller-publish.jpg)、[多套报价](docs/seller-plans.jpg)、[服务管理](docs/seller-services.jpg)和[手机发布](docs/seller-publish-mobile.jpg)。
- 管理员可查看[经营概览](docs/admin-overview.png)、[商家管理](docs/admin-merchants.png)、[封面选择](docs/studio-covers.jpg)、[预约审核与收款](docs/admin-bookings.png)和[用户管理](docs/admin-users.png)。
- 手机可查看[登录](docs/studio-mobile-login.jpg)、[工作台](docs/studio-mobile.jpg)、[日程](docs/studio-mobile-planner.jpg)和[预约](docs/phone.png)。
