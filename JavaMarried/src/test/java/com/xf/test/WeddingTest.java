package com.xf.test;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.xf.util.Password;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.math.BigDecimal;
import java.util.ArrayList;
import org.apache.catalina.startup.Tomcat;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable;

import java.net.CookieManager;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

/** 从 HTTP 请求测试到 MyBatis 落库。随机端口和内存库只在测试进程内生效。 */
class WeddingTest {
    private static Tomcat server;
    private static String base;
    private static final String ADMIN_KEY = UUID.randomUUID().toString();
    private static final String OLD_KEY = UUID.randomUUID().toString();

    @BeforeAll
    static void start() throws Exception {
        System.setProperty("JAVAMARRIED_DB_URL", "jdbc:h2:mem:weddingTest;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        System.setProperty("JAVAMARRIED_DB_USER", "sa");
        System.setProperty("JAVAMARRIED_DB_PASSWORD", "");
        // 模拟旧版已有一位客户、一家私人商家和一笔关联支出。
        try (var db = DriverManager.getConnection(System.getProperty("JAVAMARRIED_DB_URL"),"sa","");
             var sql = db.createStatement()) {
            String schema = Files.readString(Path.of("src/main/resources/schema.sql"));
            sql.execute(schema.substring(0,schema.indexOf("CREATE TABLE IF NOT EXISTS userProfile")));
            try (var insert = db.prepareStatement("INSERT INTO userInfo(account,passwordHash,recoveryHash,budget) VALUES(?,?,?,?)")) {
                insert.setString(1,"老客户");
                insert.setString(2, Password.hash(OLD_KEY));
                insert.setString(3, "");
                insert.setBigDecimal(4,new BigDecimal("6611.99"));
                insert.executeUpdate();
            }
            sql.execute("INSERT INTO merchant(userId,name,category,price,image,status,favorite) VALUES(1,'旧商家','花艺布置',320,'bouquet','已合作',TRUE)");
            sql.execute("INSERT INTO expense(userId,merchantId,title,category,amount,status,payDate) VALUES(1,1,'旧定金','花艺布置',100,'已支付',CURRENT_DATE)");
        }
        server = LocalServer.start(0, Password.hash(ADMIN_KEY));
        base = "http://127.0.0.1:" + server.getConnector().getLocalPort() + "/JavaMarried/";
    }

    @AfterAll
    static void stop() throws Exception {
        if (server != null) {
            server.stop();
            server.destroy();
        }
        for (String key : new String[]{"JAVAMARRIED_DB_URL","JAVAMARRIED_DB_USER","JAVAMARRIED_DB_PASSWORD"}) System.clearProperty(key);
    }

    private static class Browser {
        final HttpClient client;
        String tabId;

        Browser() {
            client = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
        }

        Browser(Browser shared) {
            client = shared.client;
            tabId = "new";
        }

        String request(String path, Map<String,String> fields, int status) throws Exception {
            String body = fields == null ? null : fields.entrySet().stream().map(pair -> pair.getKey() + "=" +
                    URLEncoder.encode(pair.getValue(), StandardCharsets.UTF_8)).collect(Collectors.joining("&"));
            return encoded(path,body,status);
        }

        String encoded(String path, String body, int status) throws Exception {
            var builder = HttpRequest.newBuilder(URI.create(base + path));
            if (tabId != null) builder.header("X-Wedding-Tab", tabId);
            if (body != null) {
                builder.header("Content-Type", "application/x-www-form-urlencoded")
                        .header("X-Requested-With","XMLHttpRequest")
                        .POST(HttpRequest.BodyPublishers.ofString(body));
            }
            var response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(status, response.statusCode(), path);
            return response.body();
        }

        JSONObject post(String path, Map<String,String> fields) throws Exception {
            JSONObject result = JSON.parseObject(request(path,fields,200));
            if (tabId != null && (path.equals("user/login") || path.equals("user/demo"))) {
                tabId = result.getString("tabId");
                assertNotNull(tabId);
            }
            return result;
        }

        String get(String path) throws Exception {
            return request(path,null,200);
        }

        void signUp(String name) throws Exception {
            var data = Map.of("account",name,"password",UUID.randomUUID().toString());
            post("user/register",data);
            post("user/login",data);
        }
    }

    private Browser administrator() throws Exception {
        var browser = new Browser();
        var me = browser.post("user/login", Map.of("account","admin","password",ADMIN_KEY));
        assertEquals("ADMIN",me.getString("role"));
        assertFalse(me.containsKey("budget"));
        return browser;
    }

    @Test
    @DisabledIfEnvironmentVariable(named="JAVAMARRIED_DEMO",matches="(?i)false")
    void firstDemoSessionAndSecondVisit() throws Exception {
        Browser demo = new Browser();
        demo.post("user/demo", Map.of());
        assertEquals(88, JSON.parseArray(demo.get("merchant/getAll")).size());
        demo.post("user/demo", Map.of());
        assertEquals(88, JSON.parseArray(demo.get("merchant/getAll")).size());
        assertEquals(7, JSON.parseObject(demo.get("expense/getAll")).getJSONArray("items").size());
        assertEquals(4, JSON.parseObject(demo.get("planner/getAll")).getJSONArray("tasks").size());
        assertNotNull(JSON.parseObject(demo.get("user/me")).getString("weddingDate"));
        var admin = administrator();
        String demoId = userId(admin, "体验账号");
        admin.request("admin/resetPassword",Map.of("id",demoId),400);
        demo.request("user/login",Map.of("account","体验账号","password","123"),400);
        assertEquals("体验账号",JSON.parseObject(demo.get("user/me")).getString("account"));
    }

    private Map<String, String> invitation() {
        return new HashMap<>(Map.of("partnerOne", "  林知远 ", "partnerTwo", "陈安琪",
                "weddingDate", "2028-02-29", "venue", "西湖 · 湖畔厅", "templateId", "lake"));
    }

    @Test
    void invitationsArePrivateVersionedAndIndependentFromProfiles() throws Exception {
        var owner = new Browser();
        var other = new Browser();
        var admin = administrator();
        owner.request("invitation/list", null, 401);
        admin.request("invitation/list", null, 403);
        for (String method : new String[]{"add", "update", "delete"}) {
            owner.request("invitation/" + method, Map.of(), 401);
            admin.request("invitation/" + method, Map.of("role", "CUSTOMER"), 403);
        }
        owner.signUp("喜帖创建者");
        other.signUp("喜帖访客");
        var form = invitation();
        form.put("userId", "1");
        form.put("versionNo", "88");
        form.put("id", "789");
        var id = owner.post("invitation/add", form).getString("id");
        assertNotEquals("789", id);
        var first = JSON.parseObject(owner.get("invitation/list")).getJSONArray("items").getJSONObject(0);
        assertEquals("林知远", first.getString("partnerOne"));
        assertEquals("2028-02-29", first.getString("weddingDate"));
        assertEquals(1, first.getIntValue("versionNo"));
        for (String field : new String[]{"photo", "address", "message", "startTime"})
            assertEquals("", first.getString(field));
        assertFalse(first.containsKey("userId"));
        assertEquals(0, JSON.parseObject(other.get("invitation/list?userId=1")).getIntValue("total"));
        form.put("id", id);
        form.put("versionNo", "1");
        form.put("templateId", "joy");
        form.put("startTime", "18:08");
        form.put("address", "杭州·湖滨路 12 号");
        form.put("message", "亲爱的朋友们，\n欢迎来喝喜酒。");
        var removal = Map.of("id", id, "version", "1");
        other.request("invitation/update", form, 400);
        other.request("invitation/delete", removal, 400);
        owner.post("invitation/update", form);
        owner.request("invitation/update", form, 400);
        owner.request("invitation/delete", removal, 400);
        var latest = JSON.parseObject(owner.get("invitation/list")).getJSONArray("items").getJSONObject(0);
        assertEquals(2, latest.getIntValue("versionNo"));
        for (String field : new String[]{"templateId", "startTime", "message", "address"})
            assertEquals(form.get(field), latest.getString(field));
        assertNull(JSON.parseObject(owner.get("user/me")).getString("weddingDate"));
        owner.post("invitation/delete", Map.of("id", id, "version", "2"));
        assertTrue(JSON.parseObject(owner.get("invitation/list")).getJSONArray("items").isEmpty());
    }

    @Test
    void invitationsValidateDateTimeTemplatePhotoAndText() throws Exception {
        var owner = new Browser();
        owner.signUp("喜帖校验");
        for (String key : invitation().keySet()) {
            var form = invitation();
            form.remove(key);
            owner.request("invitation/add", form, 400);
        }
        var invalid = Map.of("partnerOne", "　 ", "partnerTwo", "甲".repeat(41),
                "venue", "席".repeat(101), "weddingDate", "2027-02-29", "startTime", "24:01",
                "address", "址".repeat(161), "message", "字".repeat(301), "templateId", "../lake",
                "photo", "data:image/jpeg;base64,ZmFrZQ==", "photoPosition", "101");
        for (var entry : invalid.entrySet()) {
            var form = invitation();
            form.put(entry.getKey(), entry.getValue());
            owner.request("invitation/add", form, 400);
        }
        var form = invitation();
        form.put("photo", "https://example.invalid/cover.jpg");
        owner.request("invitation/add", form, 400);
        owner.request("invitation/list?page=0", null, 400);
        assertEquals(0, JSON.parseObject(owner.get("invitation/list")).getIntValue("total"));
        var bytes = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(32, 24,
                java.awt.image.BufferedImage.TYPE_INT_RGB), "jpeg", bytes);
        form.put("photo", "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(bytes.toByteArray()));
        form.put("startTime", "00:00");
        form.put("photoPosition", "85");
        owner.post("invitation/add", form);
        var item = JSON.parseObject(owner.get("invitation/list")).getJSONArray("items").getJSONObject(0);
        assertEquals(form.get("photo"), item.getString("photo"));
        assertEquals(85, item.getIntValue("photoPosition"));
        assertEquals("00:00", item.getString("startTime"));
    }

    @Test
    void invitationsSearchNamesAndAddressesLiterallyAndPageByOwner() throws Exception {
        var owner = new Browser();
        owner.signUp("喜帖分页");
        var form = invitation();
        for (int i = 0; i < 8; i++) {
            form.put("partnerOne", "Robin" + i);
            form.put("templateId", i % 2 == 0 ? "ridge" : "garden");
            form.put("address", i == 0 ? "HALL_1%" : "Rose Garden");
            owner.post("invitation/add", form);
        }
        var page = JSON.parseObject(owner.get("invitation/list?keyword=robin&page=100"));
        assertEquals(2, page.getIntValue("page"));
        assertEquals(8, page.getIntValue("total"));
        assertEquals(2, page.getJSONArray("items").size());
        for (String key : new String[]{"hall", "%25", "_", "robin0"})
            assertEquals(1, JSON.parseObject(owner.get("invitation/list?keyword=" + key)).getIntValue("total"));
    }

    @Test
    void planningSessionUsesConfiguredHour() {
        var api = (org.apache.catalina.Context) server.getHost().findChild("/JavaMarried");
        assertEquals(60, api.getSessionTimeout());
        assertEquals("JAVAMARRIED_0", api.getSessionCookieName());
        var session = api.getManager().createSession(null);
        try {
            assertEquals(3600, session.getMaxInactiveInterval());
        } finally {
            session.expire();
        }
    }

    @Test
    void checklistIsAtomicAndDoesNotRewriteExistingTasks() throws Exception {
        var client = new Browser();
        String path = "planner/checklist";
        String day = LocalDate.now().plusDays(2).toString();
        String first = "title=" + URLEncoder.encode("确认宾客人数",StandardCharsets.UTF_8) + "&dueDate=" + day;
        String second = "title=" + URLEncoder.encode("预约试纱",StandardCharsets.UTF_8) + "&dueDate=" + day;
        client.encoded(path,first,401);
        administrator().encoded(path,first,403);
        client.signUp("清单测试");
        client.encoded(path,"",400);
        client.encoded(path,first+"&title=miss",400);
        client.encoded(path,first+"&title=bad&dueDate=2027-02-29",400);
        client.encoded(path,first+"&title=+&dueDate="+day,400);
        client.encoded(path,first+("&"+second).repeat(8),400);
        assertTrue(JSON.parseObject(client.get("planner/getAll")).getJSONArray("tasks").isEmpty());
        String form = first+"&"+second+"&"+first+"&done=true&userId=1";
        var result = JSON.parseObject(client.encoded(path,form,200));
        assertEquals(2,result.getIntValue("added"));
        assertEquals(2,result.getJSONArray("tasks").size());
        var task = result.getJSONArray("tasks").getJSONObject(0);
        assertFalse(task.getBooleanValue("done"));
        client.post("planner/done",Map.of("id",task.getString("id"),"version","1","done","true"));
        result = JSON.parseObject(client.encoded(path,form.replace(day,LocalDate.now().toString()),200));
        assertEquals(0,result.getIntValue("added"));
        task = result.getJSONArray("tasks").getJSONObject(0);
        assertTrue(task.getBooleanValue("done"));
        assertEquals(day,task.getString("dueDate"));
        assertEquals(2,task.getIntValue("versionNo"));
        var other = new Browser();
        other.signUp("另一个清单");
        assertEquals(2,JSON.parseObject(other.encoded(path,form,200)).getIntValue("added"));
    }

    @Test
    void plannerIsPrivateAndPreservesConcurrentChanges() throws Exception {
        Browser client = new Browser(), other = new Browser(), admin = administrator();
        client.request("planner/getAll", null, 401);
        admin.request("planner/getAll", null, 403);
        for (String route : new String[]{"add","update","done","delete"})
            admin.request("planner/" + route, Map.of(), 403);
        client.signUp("筹备甲");
        other.signUp("筹备乙");
        String day = LocalDate.now().plusDays(3).toString();
        client.request("planner/add", Map.of("title"," ","dueDate",day), 400);
        client.request("planner/add", Map.of("title","试穿礼服","dueDate","2026-15-40"), 400);
        client.request("planner/add", Map.of("title","超".repeat(81),"dueDate",day), 400);
        var form = new HashMap<>(Map.of("title","  寄出请柬  ","dueDate",day,"notes","一并确认人数",
                "userId","1","done","true","versionNo","1"));
        String id = client.post("planner/add", form).getString("id");
        form.put("id",id);
        var task = JSON.parseObject(client.get("planner/getAll")).getJSONArray("tasks").getJSONObject(0);
        assertEquals("寄出请柬", task.getString("title"));
        assertEquals(day, task.getString("dueDate"));
        assertFalse(task.getBooleanValue("done"));
        assertTrue(JSON.parseObject(other.get("planner/getAll")).getJSONArray("tasks").isEmpty());
        var done = Map.of("id",id,"version","1","done","true");
        other.request("planner/update", form, 400);
        other.request("planner/done", done, 400);
        other.request("planner/delete", done, 400);
        client.post("planner/done",done);
        client.request("planner/done",done,400);
        client.request("planner/update",form,400);
        client.request("planner/delete",done,400);
        form.put("versionNo","2");
        form.put("title","确认宾客回执");
        client.post("planner/update",form);
        task = JSON.parseObject(client.get("planner/getAll")).getJSONArray("tasks").getJSONObject(0);
        assertEquals("确认宾客回执", task.getString("title"));
        assertTrue(task.getBooleanValue("done"));
        client.post("planner/done",Map.of("id",id,"version","3","done","false"));
        client.post("planner/delete",Map.of("id",id,"version","4"));
        assertTrue(JSON.parseObject(client.get("planner/getAll")).getJSONArray("tasks").isEmpty());
    }

    @Test
    void registrationRecoveryAndLogout() throws Exception {
        Browser a = new Browser();
        a.request("merchant/getAll",null,401);
        var login = Map.of("account","婚礼测试","password",UUID.randomUUID().toString());
        String code = a.post("user/register",login).getString("code");
        a.request("user/register",login,400);
        a.post("user/login",login);
        var next = Map.of("account","婚礼测试","password",UUID.randomUUID().toString());
        var reset = new HashMap<>(next);
        reset.put("code",code);
        assertNotEquals(code,a.post("user/reset",reset).getString("code"));
        a.request("user/me",null,401);
        a.request("user/reset",reset,400);
        a.request("user/login",login,400);
        a.post("user/login",next);
        a.post("user/logout",Map.of());
        a.request("user/me",null,401);
    }

    @Test
    void adminResetRevokesSessionsAndCustomerCanChangePassword() throws Exception {
        var admin = administrator();
        var customer = new Browser();
        var otherDevice = new Browser();
        String account = "reset_customer";
        var original = Map.of("account",account,"password",UUID.randomUUID().toString());
        var temporary = Map.of("account",account,"password","123");
        customer.request("user/register",temporary,400);
        String code = customer.post("user/register",original).getString("code");
        customer.post("user/login",original);
        otherDevice.post("user/login",original);
        customer.post("user/profile",Map.of("displayName","婚礼客户","city","杭州"));
        customer.post("expense/setBudget",Map.of("budget","12000"));
        String id = userId(admin,account);
        String path = "admin/resetPassword";
        var target = Map.of("id",id);
        new Browser().request(path,target,401);
        customer.request(path,target,403);
        admin.request(path,Map.of("id","-1"),400);
        admin.request(path,Map.of("id",userId(admin,"admin")),400);
        assertTrue(admin.post(path,Map.of("id",id,"password","ignored-value")).isEmpty());
        customer.request("user/me",null,401);
        otherDevice.request("expense/getAll",null,401);
        customer.request("user/login",original,400);
        var profile = customer.post("user/login",temporary);
        assertEquals("婚礼客户",profile.getString("displayName"));
        assertEquals("杭州",profile.getString("city"));
        assertEquals(12000,profile.getIntValue("budget"));
        String next = UUID.randomUUID().toString();
        customer.request("user/password",Map.of("oldPassword","123","newPassword","456"),400);
        customer.request("user/password",Map.of("oldPassword","wrong","newPassword",next),400);
        customer.post("user/password",Map.of("oldPassword","123","newPassword",next));
        customer.request("user/me",null,401);
        customer.request("user/login",temporary,400);
        customer.post("user/login",Map.of("account",account,"password",next));
        customer.request("user/reset",Map.of("account",account,"code",code,"password","123"),400);
        var recovery = Map.of("account",account,"code",code,"password",UUID.randomUUID().toString());
        assertNotEquals(code,customer.post("user/reset",recovery).getString("code"));
        customer.request("user/reset",recovery,400);
        assertEquals("ADMIN",JSON.parseObject(admin.get("user/me")).getString("role"));
    }

    @Test
    void adminResetDoesNotEnableSuspendedCustomer() throws Exception {
        var admin = administrator();
        var client = new Browser();
        String account = "reset_suspended";
        client.signUp(account);
        String id = userId(admin,account);
        admin.post("admin/enabled",Map.of("id",id,"enabled","false"));
        admin.post("admin/resetPassword",Map.of("id",id));
        var login = Map.of("account",account,"password","123");
        assertTrue(client.request("user/login",login,400).contains("停用"));
        admin.post("admin/enabled",Map.of("id",id,"enabled","true"));
        assertEquals(account,client.post("user/login",login).getString("account"));
    }

    private String userId(Browser admin, String account) throws Exception {
        String keyword = URLEncoder.encode(account,StandardCharsets.UTF_8);
        var items = JSON.parseObject(admin.get("admin/users?keyword=" + keyword)).getJSONArray("items");
        assertEquals(1,items.size());
        assertEquals(account,items.getJSONObject(0).getString("account"));
        return items.getJSONObject(0).getString("id");
    }

    @Test
    void sameBrowserKeepsThreeIndependentLogins() throws Exception {
        Browser shared = new Browser();
        Browser admin = new Browser(shared), a = new Browser(shared), b = new Browser(shared);
        admin.post("user/login", Map.of("account","admin","password",ADMIN_KEY));
        a.signUp("多开甲");
        b.signUp("多开乙");
        shared.request("user/me",null,401);
        assertNotEquals(a.tabId,b.tabId);
        assertEquals("ADMIN",JSON.parseObject(admin.get("user/me")).getString("role"));
        a.request("admin/users",null,403);
        a.request("expense/setBudget",Map.of("budget","99","expectedAccount","多开乙"),401);
        a.post("expense/setBudget",Map.of("budget","111"));
        b.post("expense/setBudget",Map.of("budget","222"));
        assertEquals(111,JSON.parseObject(a.get("expense/getAll")).getIntValue("budget"));
        assertEquals(222,JSON.parseObject(b.get("expense/getAll")).getIntValue("budget"));
        Browser wrongBrowser = new Browser();
        wrongBrowser.tabId = admin.tabId;
        wrongBrowser.request("user/me",null,401);
        Browser stale = new Browser(shared);
        stale.tabId = a.tabId;
        a.signUp("多开丙");
        stale.request("user/me",null,401);
        a.post("user/logout",Map.of("expectedAccount","多开丙"));
        a.request("user/me",null,401);
        assertEquals("多开乙",JSON.parseObject(b.get("user/me")).getString("account"));
        admin.post("admin/resetPassword",Map.of("id",userId(admin,"多开乙")));
        b.request("user/me",null,401);
        assertEquals("admin",JSON.parseObject(admin.get("user/me")).getString("account"));
    }

    @Test
    void tabImageKeyDoesNotAuthorizeOtherEndpointsOrSurviveLogout() throws Exception {
        Browser shared = new Browser();
        Browser admin = new Browser(shared);
        var profile = admin.post("user/login",Map.of("account","admin","password",ADMIN_KEY));
        String imageKey = profile.getString("imageKey");
        assertNotNull(imageKey);
        shared.request("user/me?imageKey="+imageKey,null,401);
        shared.request("merchant/image?id=1&imageKey="+imageKey,null,400);
        shared.request("merchant/image?id=1&imageKey="+admin.tabId,null,401);
        admin.post("user/logout",Map.of());
        shared.request("merchant/image?id=1&imageKey="+imageKey,null,401);
    }

    @Test
    void oldTabCannotWriteUnderNewLogin() throws Exception {
        Browser tab = new Browser();
        tab.signUp("旧页面");
        tab.signUp("新页面");
        String response = tab.request("expense/setBudget", Map.of("expectedAccount","旧页面","budget","888"),401);
        assertTrue(JSON.parseObject(response).getBooleanValue("changed"));
        tab.request("user/logout", Map.of("expectedAccount","旧页面"),401);
        var profile = JSON.parseObject(tab.get("user/me"));
        assertEquals("新页面",profile.getString("account"));
        assertEquals(0,profile.getIntValue("budget"));
        tab.post("expense/setBudget", Map.of("expectedAccount","新页面","budget","888"));
        assertEquals(888,JSON.parseObject(tab.get("user/me")).getIntValue("budget"));
    }

    @Test
    void pagingSortingLiteralSearchAndChoices() throws Exception {
        Browser client = new Browser();
        client.signUp("比价测试");
        Browser admin = administrator();
        int catalogSize = JSON.parseArray(client.get("merchant/getAll?brief=true")).size();
        var ids = new ArrayList<String>();
        var values = new HashMap<>(Map.of("name","PageTest 花艺","price","100","category","花艺布置",
                "status","已合作","image","bouquet","phone","18800000000","notes","内部备注"));
        int firstId = admin.post("merchant/add", values).getIntValue("id");
        for (int i = 1; i <= 16; i++) {
            values.put("name", "PageTest Rose %_ " + firstId + "号门店 " + i);
            values.put("price", String.valueOf(100 + (i / 2)));
            values.put("status", i == 2 ? "待审核" : "已合作");
            var id = admin.post("merchant/add", values).getString("id");
            ids.add(id);
            if (i % 2 == 0) client.post("merchant/favorite", Map.of("id",id,"value","true"));
        }
        var first = JSON.parseObject(client.get("merchant/getAll?page=1&keyword=pagetest&sort=priceAsc"));
        assertEquals(17,first.getIntValue("total"));
        assertEquals(8,first.getJSONArray("items").size());
        // 相同报价用编号倒序决胜，不会在相邻页随机换位。
        assertEquals(firstId,first.getJSONArray("items").getJSONObject(1).getIntValue("id"));
        var last = JSON.parseObject(client.get("merchant/getAll?page=999&keyword=pagetest&sort=priceDesc"));
        assertEquals(3,last.getIntValue("page"));
        assertEquals(1,last.getJSONArray("items").size());
        assertEquals(firstId,last.getJSONArray("items").getJSONObject(0).getIntValue("id"));
        var exact = JSON.parseObject(client.get("merchant/getAll?page=1&keyword=%23" + firstId));
        assertEquals(1,exact.getIntValue("total"));
        String query = "merchant/getAll?page=1&keyword=rose%20%25_&favorite=true&status=" +
                URLEncoder.encode("已合作",StandardCharsets.UTF_8) + "&category=" +
                URLEncoder.encode("花艺布置",StandardCharsets.UTF_8) + "&sort=priceDesc";
        var filtered = JSON.parseObject(client.get(query));
        assertEquals(7,filtered.getIntValue("total"));
        assertEquals(108,filtered.getJSONArray("items").getJSONObject(0).getIntValue("price"));
        var options = JSON.parseArray(client.get("merchant/getAll?brief=true"));
        assertEquals(catalogSize + 17,options.size());
        assertEquals(java.util.Set.of("id","name","category","price"),options.getJSONObject(0).keySet());
        client.request("merchant/getAll?page=0",null,400);
        client.request("merchant/getAll?page=1&sort=unknown",null,400);
        admin.post("merchant/delete",Map.of("id",String.valueOf(firstId)));
        assertEquals(2,JSON.parseObject(client.get("merchant/getAll?page=3&keyword=pagetest")).getIntValue("page"));
        for (String id : ids) admin.post("merchant/delete",Map.of("id",id));
    }

    @Test
    void paymentOnlyChangesTheSelectedUnpaidBill() throws Exception {
        Browser client = new Browser();
        client.signUp("尾款测试");
        Browser admin = administrator();
        String merchant = admin.post("merchant/add",Map.of("name","花园","price","900.00",
                "category","婚礼场地","status","已合作","image","garden")).getString("id");
        String id = client.post("expense/add",Map.of("title","尾款","category","婚礼场地","merchantId",merchant,
                "status","待结算","amount","450.05","payDate","2027-04-03","notes","保留此备注")).getString("id");
        client.post("expense/add",Map.of("title","喜糖","category","其他","amount","25.00",
                "status","待支付","payDate","2027-04-03"));
        var payment = new HashMap<>(Map.of("id",id,"markPaid","true","payDate",LocalDate.now().toString(),
                "amount","450.06","title","不应覆盖原项目"));
        client.request("expense/update",payment,400);
        payment.put("amount","450.05");
        payment.put("payDate",LocalDate.now().plusDays(1).toString());
        client.request("expense/update",payment,400);
        payment.put("payDate",LocalDate.now().toString());
        client.post("expense/update",payment);
        client.request("expense/update",payment,400);
        var items = JSON.parseObject(client.get("expense/getAll?merchantId=" + merchant)).getJSONArray("items");
        assertEquals(1,items.size());
        assertEquals("尾款",items.getJSONObject(0).getString("title"));
        assertEquals("保留此备注",items.getJSONObject(0).getString("notes"));
        assertEquals("已支付",items.getJSONObject(0).getString("status"));
        assertEquals(LocalDate.now().toString(),items.getJSONObject(0).getString("payDate"));
        admin.post("merchant/delete",Map.of("id",merchant));
    }

    @Test
    void publicMerchantHasPrivateFavoritesAndExpenses() throws Exception {
        Browser admin = administrator();
        Browser a = new Browser();
        Browser b = new Browser();
        for (Browser browser : new Browser[]{a,b}) {
            var login = Map.of("account",browser == a ? "花艺" : "婚纱","password",UUID.randomUUID().toString());
            browser.post("user/register",login);
            browser.post("user/login",login);
        }
        var merchant = new HashMap<>(Map.of("name","Rose 100%","price","120.50","category","花艺布置",
                "status","已合作","image","bouquet"));
        a.request("merchant/add",merchant,403);
        String id = admin.post("merchant/add",merchant).getString("id");
        assertEquals(1,JSON.parseArray(a.get("merchant/getAll?keyword=rose")).size());
        assertEquals(1,JSON.parseArray(a.get("merchant/getAll?keyword=" + id)).size());
        merchant.put("id",id);
        merchant.put("name","紫藤花园");
        a.request("merchant/update",merchant,403);
        admin.post("merchant/update",merchant);
        a.post("merchant/favorite",Map.of("id",id,"value","true"));
        var detail = JSON.parseObject(a.get("merchant/getById?id=" + id));
        assertEquals("紫藤花园",detail.getString("name"));
        assertTrue(detail.getBooleanValue("favorite"));
        merchant.put("price","-1");
        admin.request("merchant/update",merchant,400);
        var other = JSON.parseObject(b.get("merchant/getById?id=" + id));
        assertTrue(other.getBooleanValue("platform"));
        assertFalse(other.getBooleanValue("favorite"));
        assertTrue(b.get("merchant/getAll?brief=true").contains("紫藤花园"));
        assertEquals(0,JSON.parseObject(b.get("merchant/getAll?page=1&favorite=true")).getIntValue("total"));
        b.request("merchant/delete",Map.of("id",id),403);

        var bill = new HashMap<>(Map.of("title","定金","merchantId",id,"category","花艺布置",
                "amount","10.05","status","待支付","payDate","2026-12-20"));
        a.post("expense/setBudget",Map.of("budget","100"));
        String billId = a.post("expense/add",bill).getString("id");
        assertTrue(JSON.parseObject(b.get("expense/getAll?merchantId=" + id)).getJSONArray("items").isEmpty());
        b.request("expense/update",Map.of("id",billId,"amount","10.05","markPaid","true",
                "payDate",LocalDate.now().toString()),400);
        bill.put("id",billId);
        bill.put("status","已支付");
        bill.put("payDate",LocalDate.now().plusDays(1).toString());
        a.request("expense/update",bill,400);
        a.request("expense/add",bill,400);
        bill.put("payDate",LocalDate.now().toString());
        a.post("expense/update",bill);
        bill.put("amount","0.001");
        a.request("expense/update",bill,400);
        b.request("expense/delete",Map.of("id",billId),400);
        assertTrue(a.get("expense/getAll").contains("紫藤花园"));
        admin.post("merchant/delete",Map.of("id",id));
        var overview = JSON.parseObject(a.get("expense/getAll"));
        var row = overview.getJSONArray("items").getJSONObject(0);
        assertEquals(100,overview.getIntValue("budget"));
        assertNull(row.getLong("merchantId"));
        assertEquals("已支付",row.getString("status"));
        assertEquals("10.05",row.getBigDecimal("amount").toPlainString());
        a.post("expense/delete",Map.of("id",billId));
        assertTrue(JSON.parseObject(a.get("expense/getAll")).getJSONArray("items").isEmpty());
    }

    @Test
    void legacyCatalogAndBudgetStayPrivate() throws Exception {
        var old = new Browser();
        var me = old.post("user/login",Map.of("account","老客户","password",OLD_KEY));
        assertEquals("CUSTOMER",me.getString("role"));
        assertEquals("6611.99",me.getBigDecimal("budget").toPlainString());
        var shop = JSON.parseObject(old.get("merchant/getById?id=1"));
        assertFalse(shop.getBooleanValue("platform"));
        assertTrue(shop.getBooleanValue("favorite"));
        assertTrue(JSON.parseArray(old.get("merchant/getAll?keyword=%231&bookable=true")).isEmpty());
        var bill = JSON.parseObject(old.get("expense/getAll")).getJSONArray("items").getJSONObject(0);
        assertEquals("旧商家",bill.getString("merchantName"));
        assertEquals(100,bill.getIntValue("amount"));
        old.request("booking/add", Map.of("merchantId","1","eventDate",LocalDate.now().toString(),
                "contactName","联系人","phone","13000000000","price","320"),400);
        old.post("merchant/favorite",Map.of("id","1","value","false"));
        assertFalse(JSON.parseObject(old.get("merchant/getById?id=1")).getBooleanValue("favorite"));

        var guest = new Browser();
        guest.signUp("其他客户");
        for (var browser : new Browser[]{guest,administrator()}) {
            browser.request("merchant/getById?id=1",null,400);
            browser.request("merchant/image?id=1",null,400);
            assertFalse(browser.get("merchant/getAll?brief=true").contains("旧商家"));
        }
        guest.request("expense/add",Map.of("merchantId","1","category","花艺布置","title","他人的商家",
                "amount","10","payDate",LocalDate.now().toString(),"status","已支付"),400);
    }

    @Test
    void rolesProfilesAndSuspendedSessions() throws Exception {
        var admin = administrator();
        var client = new Browser();
        var login = Map.of("account","customer_test","password",UUID.randomUUID().toString(),"role","ADMIN");
        client.request("admin/overview",null,401);
        client.request("user/register",Map.of("account","AdMiN","password",UUID.randomUUID().toString()),400);
        client.post("user/register",login);
        assertEquals("CUSTOMER",client.post("user/login",login).getString("role"));
        for (String path : new String[]{"admin/overview","admin/users"}) client.request(path,null,403);
        for (String path : new String[]{"admin/profile","admin/enabled","admin/review","admin/receive",
                "merchant/add","merchant/update","merchant/delete"}) client.request(path,Map.of("role","ADMIN"),403);
        admin.request("expense/getAll",null,403);
        for (String path : new String[]{"expense/setBudget","expense/add","expense/update","expense/delete",
                "booking/add","booking/cancel","merchant/favorite"}) admin.request(path,Map.of(),403);

        String adminId = JSON.parseObject(admin.get("admin/users?keyword=admin")).getJSONArray("items").getJSONObject(0).getString("id");
        admin.request("admin/enabled",Map.of("id",adminId,"enabled","false"),400);
        var profile = client.post("user/profile",Map.of("id",adminId,"role","ADMIN","enabled","false",
                "displayName","客户昵称","city","杭州","phone","13000000001","weddingDate",LocalDate.now().toString()));
        assertEquals("CUSTOMER",profile.getString("role"));
        assertEquals("系统管理员",JSON.parseObject(admin.get("user/me")).getString("displayName"));
        var users = JSON.parseObject(admin.get("admin/users?keyword=customer_test"));
        assertEquals(1,users.getIntValue("total"));
        var customer = users.getJSONArray("items").getJSONObject(0);
        for (String key : new String[]{"budget","recoveryHash","passwordHash","versionNo","localOnly"}) assertFalse(customer.containsKey(key),key);
        String id = customer.getString("id");
        admin.post("admin/profile",Map.of("id",id,"displayName","用户甲","role","ADMIN"));
        assertEquals("用户甲",JSON.parseObject(client.get("user/me")).getString("displayName"));
        admin.post("admin/enabled",Map.of("id",id,"enabled","false"));
        assertTrue(JSON.parseObject(client.request("user/me",null,401)).getBooleanValue("disabled"));
        client.request("user/login",login,400);
        assertTrue(admin.get("admin/users?state=disabled").contains("customer_test"));
        admin.post("admin/enabled",Map.of("id",id,"enabled","true"));
        assertEquals("CUSTOMER",client.post("user/login",login).getString("role"));
        String next = UUID.randomUUID().toString();
        client.post("user/password",Map.of("oldPassword",login.get("password"),"newPassword",next));
        client.request("user/me",null,401);
        client.request("user/login",login,400);
        client.post("user/login",Map.of("account","customer_test","password",next));
    }

    @Test
    void bookingReviewReceiptsAndRevenue() throws Exception {
        Browser admin = administrator(), first = new Browser(), second = new Browser();
        first.signUp("预约客户甲");
        second.signUp("预约客户乙");
        var vendor = new HashMap<>(Map.of("name","测试宴会厅","category","婚礼场地","status","已合作",
                "price","888.08","image","hall"));
        String mid = admin.post("merchant/add",vendor).getString("id");
        var before = JSON.parseObject(admin.get("admin/overview")).getJSONObject("summary");
        String today = LocalDate.now().toString();
        String slots = "merchant/getAll?page=1&keyword=%23"+mid+"&availableOn=";
        assertEquals(1, JSON.parseObject(first.get(slots+today)).getIntValue("total"));
        first.request(slots+LocalDate.now().minusDays(1), null, 400);
        first.request(slots+"2026-02-30", null, 400);
        first.post("expense/add",Map.of("merchantId",mid,"category","婚礼场地","title","私人支出",
                "amount","123.45","status","已支付","payDate",today));
        var request = new HashMap<>(Map.of("merchantId",mid,"eventDate",today,"contactName","客户甲",
                "phone","13000000001","price","888.08","status","已完成","received","888.08"));
        String a = first.post("booking/add",request).getString("id");
        assertEquals(0, JSON.parseObject(first.get(slots+today)).getIntValue("total"));
        assertEquals(1, JSON.parseObject(second.get(slots+today)).getIntValue("total"));
        var event = JSON.parseObject(first.get("planner/getAll")).getJSONArray("bookings").getJSONObject(0);
        assertEquals(a, event.getString("id"));
        assertEquals(today, event.getString("daykey"));
        assertFalse(event.containsKey("phone"));
        assertTrue(JSON.parseObject(second.get("planner/getAll")).getJSONArray("bookings").isEmpty());
        var priority = JSON.parseObject(admin.get("admin/overview")).getJSONArray("priorities").getJSONObject(0);
        assertEquals("测试宴会厅",priority.getString("title"));
        assertEquals("待审核",priority.getString("status"));
        assertEquals(today,priority.getString("daykey"));
        assertFalse(priority.containsKey("phone"));
        first.request("booking/add",request,400);
        String b = second.post("booking/add",request).getString("id");
        String firstId = JSON.parseObject(admin.get("booking/getById?id="+a)).getJSONObject("order").getString("userId");
        assertNotNull(firstId);
        String forFirst = "booking/getAll?customerId="+firstId;
        var byPerson = JSON.parseObject(admin.get(forFirst));
        assertEquals(1,byPerson.getIntValue("total"));
        assertEquals(a,byPerson.getJSONArray("items").getJSONObject(0).getString("id"));
        assertEquals(b,JSON.parseObject(second.get(forFirst)).getJSONArray("items").getJSONObject(0).getString("id"));
        var exact = JSON.parseObject(admin.get("booking/getAll?keyword=%23000" + a));
        assertEquals(1,exact.getIntValue("total"));
        assertEquals(a,exact.getJSONArray("items").getJSONObject(0).getString("id"));
        assertEquals(0,JSON.parseObject(second.get("booking/getAll?keyword=%23000" + a)).getIntValue("total"));
        second.request("booking/getById?id=" + a,null,400);
        second.request("booking/cancel",Map.of("id",a,"version","1"),400);
        assertEquals(1,JSON.parseObject(second.get("booking/getAll")).getIntValue("total"));
        vendor.put("id",mid);
        vendor.put("price","990.00");
        vendor.put("name","更新后的名称");
        admin.post("merchant/update",vendor);
        admin.request("merchant/delete",Map.of("id",mid),400);
        var snapshot = JSON.parseObject(first.get("booking/getById?id=" + a)).getJSONObject("order");
        assertEquals("待审核",snapshot.getString("status"));
        assertEquals("888.08",snapshot.getBigDecimal("price").toPlainString());
        assertEquals(0,snapshot.getIntValue("received"));
        admin.post("admin/review",Map.of("id",a,"version","1","action","approve"));
        admin.request("admin/review",Map.of("id",b,"version","1","action","approve"),400);
        admin.request("admin/review",Map.of("id",b,"version","1","action","decline"),400);
        admin.post("admin/review",Map.of("id",b,"version","1","action","decline","reply","档期已满"));
        assertTrue(second.get("booking/getById?id="+b).contains("档期已满"));
        assertEquals(0,JSON.parseObject(second.get(slots+today)).getIntValue("total"));
        assertEquals(1,JSON.parseObject(second.get(slots+LocalDate.now().plusDays(1))).getIntValue("total"));
        admin.request("admin/review",Map.of("id",a,"version","2","action","finish"),400);
        var receipt = new HashMap<>(Map.of("bookingId",a,"version","2","amount","380.02","paidOn",today));
        admin.post("admin/receive",receipt);
        priority = JSON.parseObject(admin.get("admin/overview")).getJSONArray("priorities").getJSONObject(0);
        assertEquals(a,priority.getString("id"));
        assertEquals("已确认",priority.getString("status"));
        assertEquals(0,new BigDecimal("508.06").compareTo(priority.getBigDecimal("balance")));
        admin.request("admin/receive",receipt,400);
        first.request("booking/cancel",Map.of("id",a,"version","3"),400);
        receipt.put("version","3");
        receipt.put("amount","508.07");
        admin.request("admin/receive",receipt,400);
        receipt.put("amount","508.06");
        admin.post("admin/receive",receipt);
        admin.post("admin/review",Map.of("id",a,"version","4","action","finish"));
        request.put("eventDate",LocalDate.now().plusDays(3).toString());
        first.request("booking/add",request,400);
        request.put("price","990");
        String cancel = first.post("booking/add",request).getString("id");
        first.post("booking/cancel",Map.of("id",cancel,"version","1"));
        assertEquals(1,JSON.parseObject(first.get(slots+request.get("eventDate"))).getIntValue("total"));
        assertEquals(1,JSON.parseObject(first.get("planner/getAll")).getJSONArray("bookings").size());
        assertTrue(JSON.parseObject(second.get("planner/getAll")).getJSONArray("bookings").isEmpty());
        assertFalse(admin.get("admin/overview").contains("测试宴会厅"));
        assertTrue(first.get("booking/getById?id=" + cancel).contains("已取消"));
        admin.post("merchant/delete",Map.of("id",mid));
        var history = JSON.parseObject(first.get("booking/getById?id=" + a));
        assertEquals(2,history.getJSONArray("payments").size());
        assertEquals("测试宴会厅",history.getJSONObject("order").getString("merchantName"));
        assertEquals("已完成",history.getJSONObject("order").getString("status"));
        var overview = JSON.parseObject(admin.get("admin/overview"));
        var after = overview.getJSONObject("summary");
        assertEquals(6,overview.getJSONArray("trend").size());
        assertEquals(before.getIntValue("orders")+3,after.getIntValue("orders"));
        assertEquals(0,new BigDecimal("888.08").compareTo(after.getBigDecimal("revenue").subtract(before.getBigDecimal("revenue"))));
    }

    @Test
    void allCategoriesHaveDistinctOffersAndSearchRespectsTheCeiling() throws Exception {
        var viewer = new Browser();
        viewer.signUp("方案选购");
        var counts = new HashMap<String,Integer>();
        var bookable = new HashMap<String,Integer>();
        var revisions = new java.util.HashSet<String>();
        var covers = new java.util.HashSet<String>();
        var shops = JSON.parseArray(viewer.get("merchant/getAll")).toJavaList(JSONObject.class);
        assertEquals(88, shops.size());
        for (var shop : shops) {
            String category = shop.getString("category");
            counts.merge(category,1,Integer::sum);
            if ("已合作".equals(shop.getString("status"))) bookable.merge(category,1,Integer::sum);
            assertTrue(shop.getBooleanValue("platform"));
            assertTrue(covers.add(shop.getString("image")));
            var offers = shop.getJSONArray("plans");
            assertEquals(3,offers.size());
            var amount = shop.getBigDecimal("price");
            var titles = new java.util.HashSet<String>();
            for (int i = 0; i < offers.size(); i++) {
                var offer = offers.getJSONObject(i);
                assertEquals(shop.getLong("id"),offer.getLong("merchantId"));
                assertEquals(i+1,offer.getIntValue("planNo"));
                assertTrue(offer.getBooleanValue("sample"));
                assertTrue(revisions.add(offer.getString("revision")));
                assertTrue(titles.add(offer.getString("title")));
                assertFalse(offer.getString("summary").isBlank());
                assertFalse(offer.getString("details").isBlank());
                assertEquals(i == 0 ? 0 : 1,offer.getBigDecimal("price").compareTo(amount));
                amount = offer.getBigDecimal("price");
            }
            assertFalse(shop.getString("planNotice").isBlank());
        }
        assertEquals(11,counts.size());
        assertEquals(264,revisions.size());
        assertEquals(81,bookable.values().stream().mapToInt(Integer::intValue).sum());
        for (var category : counts.keySet()) {
            assertEquals(8,counts.get(category));
            assertTrue(bookable.getOrDefault(category,0) >= 6);
            var group = JSON.parseObject(viewer.get("merchant/getAll?page=1&category=" +
                    URLEncoder.encode(category,StandardCharsets.UTF_8)));
            assertEquals(8,group.getIntValue("total"));
            assertEquals(8,group.getJSONArray("items").size());
        }
        String search="merchant/getAll?page=1&bookable=true&keyword="+URLEncoder.encode("林荫双车",StandardCharsets.UTF_8);
        var matched = JSON.parseObject(viewer.get(search+"&maxPrice=3480"));
        assertEquals(1,matched.getIntValue("total"));
        var car = matched.getJSONArray("items").getJSONObject(0);
        assertEquals("青梧老爷车社",car.getString("name"));
        assertEquals(2280,car.getIntValue("price"));
        assertEquals(0,JSON.parseObject(viewer.get(search+"&maxPrice=3479.99")).getIntValue("total"));
        assertEquals(3,car.getJSONArray("plans").size());
        assertEquals(0,JSON.parseObject(viewer.get("merchant/getAll?page=1&keyword=%23"+car.getLong("id")+
                "&maxPrice=2279")).getIntValue("total"));
        viewer.request(search+"&maxPrice=-1",null,400);
        viewer.request(search+"&maxPrice=0.001",null,400);
        viewer.request(search+"&maxPrice=wrong",null,400);
        viewer.request("merchant/getById?id=1",null,400);
    }

    private static final String TWO_PLANS = """
            [{"title":"试乘单车","price":100.25,"summary":"1 辆 · 1 小时","details":"含司乘及线路沟通"},
             {"title":"试乘双车","price":240.75,"summary":"2 辆 · 2 小时","details":"含两位司机、停车及过路费"}]
            """;

    private HashMap<String,String> catalogForm() {
        return new HashMap<>(Map.of("name","套餐验证商户","category","婚车租赁","price","100.25","status","已合作",
                "image","roadster","notes","提前确认出发地点","planData",TWO_PLANS));
    }

    @Test
    void onlyAdminCanMaintainPlansAndInvalidChangesAreAtomic() throws Exception {
        Browser admin = administrator(), client = new Browser();
        client.signUp("方案维护隔离");
        var form = catalogForm();
        client.request("merchant/add",form,403);
        int before = JSON.parseArray(client.get("merchant/getAll?brief=true")).size();
        for (String bad : java.util.List.of("null", "{}", "[null]", "[", "[{}]", "[1]",
                TWO_PLANS.replace("试乘双车","试乘单车"), TWO_PLANS.replace("100.25","100.24"),
                TWO_PLANS.replace("240.75","98"), TWO_PLANS.replace("240.75","240.754"),
                TWO_PLANS.replace("240.75","\"非数字\""), TWO_PLANS.replace("含司乘及线路沟通"," "),
                TWO_PLANS.replace("试乘双车","过长".repeat(16)), "[{},{},{},{}]")) {
            form.put("planData",bad);
            admin.request("merchant/add",form,400);
        }
        assertEquals(before,JSON.parseArray(client.get("merchant/getAll?brief=true")).size());
        form.put("planData",TWO_PLANS);
        String id=admin.post("merchant/add",form).getString("id");
        form.put("id",id);
        String detail="merchant/getById?id="+id;
        var old=JSON.parseObject(client.get(detail)).getJSONArray("plans");
        assertEquals(2,old.size());
        assertFalse(old.getJSONObject(0).getBooleanValue("sample"));
        client.request("merchant/update",form,403);
        form.put("name","应该回滚的店名");
        form.put("planData","[{}]");
        admin.request("merchant/update",form,400);
        var restored=JSON.parseObject(client.get(detail));
        assertEquals("套餐验证商户",restored.getString("name"));
        assertEquals(old,restored.getJSONArray("plans"));
        form.put("name","套餐验证商户");
        form.put("planData",TWO_PLANS);
        form.put("status","待审核");
        admin.post("merchant/update",form);
        assertEquals(old,JSON.parseObject(client.get(detail)).getJSONArray("plans"));
        form.remove("planData");
        form.put("price","110.25");
        admin.post("merchant/update",form);
        var adjusted=JSON.parseObject(client.get(detail)).getJSONArray("plans");
        assertEquals(2,adjusted.size());
        assertEquals(0,new BigDecimal("250.75").compareTo(adjusted.getJSONObject(1).getBigDecimal("price")));
        assertNotEquals(old.getJSONObject(0).getString("revision"),adjusted.getJSONObject(0).getString("revision"));
        form.put("planData","[]");
        admin.post("merchant/update",form);
        assertTrue(JSON.parseObject(client.get(detail)).getJSONArray("plans").isEmpty());
        admin.post("merchant/delete",Map.of("id",id));
    }

    @Test
    void bookingUsesServerPlanAndPreservesItThroughEditAndDeletion() throws Exception {
        Browser admin=administrator(), buyer=new Browser(), other=new Browser();
        buyer.signUp("双车方案预约");
        other.signUp("方案隐私验证");
        var form=catalogForm();
        String id=admin.post("merchant/add",form).getString("id");
        form.put("id",id);
        String detail="merchant/getById?id="+id;
        var second=JSON.parseObject(buyer.get(detail)).getJSONArray("plans").getJSONObject(1);
        String revision=second.getString("revision");
        var req=new HashMap<>(Map.of("merchantId",id,"eventDate",LocalDate.now().plusDays(2).toString(),
                "contactName","方案预约示例","phone","13000000000","price","100.25","planNo","2",
                "planRevision",revision,"planTitle","表单自填","planDetails","自填明细"));
        buyer.request("booking/add",req,400);
        req.put("price","240.75");
        req.put("planNo","4");
        buyer.request("booking/add",req,400);
        req.put("planNo","2");
        req.remove("planRevision");
        buyer.request("booking/add",req,400);
        req.put("planRevision",revision);
        String booked=buyer.post("booking/add",req).getString("id");
        String orderPath="booking/getById?id="+booked;
        other.request(orderPath,null,400);
        String search="booking/getAll?keyword="+URLEncoder.encode("试乘双车",StandardCharsets.UTF_8);
        assertEquals(0,JSON.parseObject(other.get(search)).getIntValue("total"));
        var row=JSON.parseObject(buyer.get(search)).getJSONArray("items").getJSONObject(0);
        assertEquals("试乘双车",row.getString("planTitle"));
        assertFalse(row.containsKey("planDetails"));
        var current=JSON.parseObject(admin.get(orderPath)).getJSONObject("order");
        assertEquals(2,current.getIntValue("planNo"));
        assertEquals(second.getString("details"),current.getString("planDetails"));
        assertEquals(second.getString("summary"),current.getString("planSummary"));
        assertEquals("提前确认出发地点",current.getString("planNotice"));
        form.put("planData",TWO_PLANS.replace("试乘双车","改版双车").replace("含两位司机、停车及过路费","新服务范围"));
        form.put("notes","新说明");
        admin.post("merchant/update",form);
        req.put("eventDate",LocalDate.now().plusDays(3).toString());
        buyer.request("booking/add",req,400); // 总价不变、内容变化也须重新确认。
        req.remove("planNo");
        req.remove("planRevision");
        req.put("price","100.25");
        String legacy=buyer.post("booking/add",req).getString("id");
        assertEquals("试乘单车",JSON.parseObject(buyer.get("booking/getById?id="+legacy))
                .getJSONObject("order").getString("planTitle"));
        buyer.post("booking/cancel",Map.of("id",legacy,"version","1"));
        buyer.post("booking/cancel",Map.of("id",booked,"version","1"));
        admin.post("merchant/delete",Map.of("id",id));
        var history=JSON.parseObject(buyer.get(orderPath)).getJSONObject("order");
        assertNull(history.getLong("merchantId"));
        assertEquals("已取消",history.getString("status"));
        for (var key : java.util.List.of("merchantName","price","planNo","planTitle","planSummary","planDetails","planNotice")) {
            assertEquals(current.get(key),history.get(key));
        }
        assertEquals(1,JSON.parseObject(buyer.get(search)).getIntValue("total"));
    }

    @Test
    void builtInArtworkCanBeSavedAndServed() throws Exception {
        var admin = administrator();
        var artwork = new java.util.HashSet<String>();
        for (var shop : JSON.parseArray(admin.get("merchant/getAll")).toJavaList(JSONObject.class)) {
            if (!shop.getJSONArray("plans").isEmpty()) artwork.add(shop.getString("image"));
        }
        assertEquals(88, artwork.size());
        for (var key : artwork) {
            var record = Map.of("name","封面测试"+key,"category","其他","price","101","status","待合作","image",key);
            String id = admin.post("merchant/add", record).getString("id");
            assertEquals(key,JSON.parseObject(admin.get("merchant/getById?id="+id)).getString("image"));
            admin.post("merchant/delete",Map.of("id",id));
            if (Files.isDirectory(Path.of("../JavaMarried_front"))) {
                var request = HttpRequest.newBuilder(URI.create(base).resolve("/images/atelier/"+key+".webp")).build();
                var image = admin.client.send(request,HttpResponse.BodyHandlers.ofByteArray());
                assertEquals(200,image.statusCode());
                assertEquals("image/webp",image.headers().firstValue("Content-Type").orElse(""));
                assertEquals("WEBP",new String(image.body(),8,4,StandardCharsets.US_ASCII));
            }
        }
    }
}
