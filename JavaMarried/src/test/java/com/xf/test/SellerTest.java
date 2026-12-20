package com.xf.test;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.xf.util.Password;
import org.apache.catalina.startup.Tomcat;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable;

import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.DriverManager;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

/** 在独立的旧版双角色数据库中验证商家发布、归属、上下架与客户预约。 */
@DisabledIfEnvironmentVariable(named="JAVAMARRIED_DEMO", matches="(?i)false")
class SellerTest {
    private static final String DB = "jdbc:h2:mem:shopTest;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
    private static final String ADMIN = UUID.randomUUID().toString();
    private static final String SECOND = UUID.randomUUID().toString();
    private static Tomcat server;
    private static String base;

    @BeforeAll
    static void start() throws Exception {
        System.setProperty("JAVAMARRIED_DB_URL", DB);
        System.setProperty("JAVAMARRIED_DB_USER","sa");
        System.setProperty("JAVAMARRIED_DB_PASSWORD","");
        try (var db = DriverManager.getConnection(DB,"sa",""); var sql = db.createStatement()) {
            String old = Files.readString(Path.of("src/main/resources/schema.sql")).replace(
                    "CONSTRAINT chk_profile_roles CHECK (roleCode IN ('ADMIN','CUSTOMER','MERCHANT'))",
                    "CHECK (roleCode IN ('ADMIN','CUSTOMER'))");
            sql.execute(old);
        }
        server = LocalServer.start(0, Password.hash(ADMIN));
        base = "http://127.0.0.1:" + server.getConnector().getLocalPort() + "/JavaMarried/";
        // 仅测试库增设另一家店，验证同角色的跨店写入限制。
        try (var db = DriverManager.getConnection(DB,"sa","");
             var insert = db.prepareStatement("INSERT INTO userInfo(account,passwordHash,recoveryHash) VALUES('other_shop',?,'')");
             var sql = db.createStatement()) {
            insert.setString(1,Password.hash(SECOND));
            insert.executeUpdate();
            sql.executeUpdate("INSERT INTO userProfile(userId,roleCode,displayName) "
                    + "SELECT id,'MERCHANT','另一家店' FROM userInfo WHERE account='other_shop'");
        }
    }

    @AfterAll
    static void stop() throws Exception {
        if (server != null) {
            server.stop();
            server.destroy();
        }
        for (String key : List.of("JAVAMARRIED_DB_URL","JAVAMARRIED_DB_USER","JAVAMARRIED_DB_PASSWORD"))
            System.clearProperty(key);
    }

    private static class Session {
        private final HttpClient http = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();

        HttpResponse<String> exchange(String path, Map<String,String> fields) throws Exception {
            var request = HttpRequest.newBuilder(URI.create(base + path));
            if (fields != null) {
                String body = fields.entrySet().stream()
                        .map(p -> p.getKey()+"="+URLEncoder.encode(p.getValue(), StandardCharsets.UTF_8))
                        .collect(Collectors.joining("&"));
                request.header("Content-Type","application/x-www-form-urlencoded")
                        .header("X-Requested-With","XMLHttpRequest").POST(HttpRequest.BodyPublishers.ofString(body));
            }
            return http.send(request.build(),HttpResponse.BodyHandlers.ofString());
        }
        JSONObject send(String path, Map<String,String> fields, int expected) throws Exception {
            var result = exchange(path,fields);
            assertEquals(expected,result.statusCode(),path);
            return result.body().isBlank() ? new JSONObject() : JSON.parseObject(result.body());
        }
        JSONObject get(String path) throws Exception { return send(path,null,200); }
        JSONObject post(String path, Map<String,String> data) throws Exception { return send(path,data,200); }
    }

    private Session login(String account, String key) throws Exception {
        Session client = new Session();
        client.post("user/login",Map.of("account",account,"password",key));
        return client;
    }
    private Session seller() throws Exception {
        String password = System.getenv("JAVAMARRIED_MERCHANT_PASSWORD");
        return login("ls",password == null || password.isBlank() ? "123" : password);
    }
    private Session customer(String account) throws Exception {
        String key = UUID.randomUUID().toString();
        new Session().post("user/register",Map.of("account",account,"password",key,"role","MERCHANT"));
        return login(account,key);
    }

    @Test
    void catalogBelongsToLsAndNotOtherShops() throws Exception {
        var shop = seller();
        var other = login("other_shop", SECOND);
        var catalog = JSON.parseArray(shop.exchange("merchant/getAll", null).body()).toJavaList(JSONObject.class)
                .stream().filter(m -> !m.getJSONArray("plans").isEmpty() && m.getJSONArray("plans")
                        .getJSONObject(0).getBooleanValue("sample")).toList();
        assertEquals(88, catalog.size());
        String name = shop.get("user/me").getString("displayName");
        for (var service : catalog) {
            assertEquals(name, service.getString("shopName"));
            assertTrue(service.getBooleanValue("published"));
        }
        String query = "seller/services?keyword=%23" + catalog.get(0).getLong("id");
        assertEquals(1, shop.get(query).getIntValue("total"));
        assertEquals(0, other.get(query).getIntValue("total"));
    }
    private Map<String,String> offer(String name) {
        return new HashMap<>(Map.of("name",name,"category","花艺布置","image","bouquet","price","688.55",
                "contact","花艺师","phone","13000000000","address","杭州","notes","含送花上门"));
    }

    @Test
    void rolesAndOwnershipAreAssignedByServer() throws Exception {
        var seller = seller();
        var customer = customer("普通访客");
        var admin = login("admin",ADMIN);
        var other = login("other_shop",SECOND);
        var me = seller.get("user/me");
        assertEquals("MERCHANT",me.getString("role"));
        assertFalse(me.containsKey("budget") || me.containsKey("weddingDate"));
        assertEquals("CUSTOMER",customer.get("user/me").getString("role"));
        new Session().send("user/register",Map.of("account","LS","password",SECOND),400);
        new Session().send("seller/services",null,401);
        for (var browser : List.of(admin,customer)) {
            browser.send("seller/services",null,403);
            for (String path : List.of("publish","update","visibility"))
                browser.send("seller/"+path,Map.of("role","MERCHANT"),403);
        }
        for (String path : List.of("admin/overview","admin/users","planner/getAll","expense/getAll",
                "booking/getAll","booking/getById?id=1","invitation/list")) seller.send(path,null,403);
        for (String action : List.of("add","update","delete"))
            seller.send("invitation/"+action,Map.of("role","CUSTOMER"),403);
        for (String path : List.of("admin/enabled","admin/review","admin/receive","admin/resetPassword",
                "merchant/add","merchant/update","merchant/delete","merchant/favorite","booking/add","booking/cancel"))
            seller.send(path,Map.of("id","1","role","ADMIN"),403);
        var data = offer("春日私享花坛");
        data.put("userId","1");
        data.put("status","待审核");
        String id = seller.post("seller/publish",data).getString("id");
        var created = customer.get("merchant/getById?id="+id);
        assertEquals("已合作",created.getString("status"));
        assertFalse(created.containsKey("userId"));
        assertEquals(me.getString("displayName"),created.getString("shopName"));
        assertEquals(0,other.get("seller/services?keyword=%23"+id).getIntValue("total"));
        data.put("id",id);
        data.put("versionNo","1");
        other.send("seller/update",data,400);
        other.send("seller/visibility",Map.of("id",id,"published","false","versionNo","1"),400);
        String platform = admin.post("merchant/add",Map.of("name","平台作品","image","vow","price","1",
                "status","已合作","category","摄影摄像")).getString("id");
        data.put("id",platform);
        seller.send("seller/update",data,400);
        seller.send("seller/visibility",Map.of("id",platform,"versionNo","1","published","false"),400);
        assertEquals("平台作品",customer.get("merchant/getById?id="+platform).getString("name"));
    }

    @Test
    void loginAndPasswordChangesKeepShopOwnerAndInvalidateSessions() throws Exception {
        String shop = "shop_password";
        String initial = UUID.randomUUID().toString();
        try (var db = DriverManager.getConnection(DB,"sa","");
             var insert = db.prepareStatement("INSERT INTO userInfo(account,passwordHash,recoveryHash) VALUES(?,?,'')");
             var sql = db.createStatement()) {
            insert.setString(1,shop);
            insert.setString(2,Password.hash(initial));
            insert.executeUpdate();
            sql.executeUpdate("INSERT INTO userProfile(userId,roleCode,displayName) "
                    + "SELECT id,'MERCHANT','改密测试店' FROM userInfo WHERE account='shop_password'");
        }
        Session seller = login(shop,initial);
        Session secondDevice = login(shop,initial);
        Session admin = login("admin",ADMIN);
        String item = seller.post("seller/publish",offer("改密测试作品")).getString("id");
        var person = admin.get("admin/users?keyword="+shop).getJSONArray("items").getJSONObject(0);
        assertEquals(shop, person.getString("account"));
        admin.post("admin/resetPassword",Map.of("id",person.getString("id"),"password","ignored"));
        seller.send("seller/services",null,401);
        secondDevice.send("user/me",null,401);
        new Session().send("user/login",Map.of("account",shop,"password",initial),400);
        var reset = login(shop,"123");
        String updated = UUID.randomUUID().toString();
        reset.post("user/password",Map.of("oldPassword","123","newPassword",updated));
        reset.send("seller/services",null,401);
        new Session().send("user/login",Map.of("account",shop,"password","123"),400);
        Session changed = login(shop,updated);
        assertEquals(1,changed.get("seller/services?keyword=%23"+item).getIntValue("total"));
        assertEquals("MERCHANT",changed.get("user/me").getString("role"));
    }

    @Test
    void simultaneousChangesCannotOverwriteTheWinningVersion() throws Exception {
        var shop = seller();
        var anotherWindow = seller();
        var data = offer("并发测试花艺");
        String id = shop.post("seller/publish",data).getString("id");
        data.put("id",id);
        data.put("versionNo","1");
        data.put("price","750.55");
        var gate = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var price = pool.submit(() -> {
                gate.await();
                return shop.exchange("seller/update",data).statusCode();
            });
            var toggle = pool.submit(() -> {
                gate.await();
                return anotherWindow.exchange("seller/visibility",
                        Map.of("id",id,"versionNo","1","published","false")).statusCode();
            });
            gate.countDown();
            int editStatus = price.get(15,TimeUnit.SECONDS);
            int visibilityStatus = toggle.get(15,TimeUnit.SECONDS);
            assertTrue((editStatus == 200 && visibilityStatus == 400) || (editStatus == 400 && visibilityStatus == 200));
            var item = shop.get("merchant/getById?id="+id);
            assertEquals(2,item.getIntValue("versionNo"));
            assertEquals(editStatus == 200,item.getBooleanValue("published"));
            assertEquals(editStatus == 200 ? "750.55" : "688.55",item.getBigDecimal("price").toPlainString());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void invalidOffersDoNotLeavePartialRows() throws Exception {
        var client = seller();
        for (var pair : Map.of("category","非法分类","image","custom","price","0","name"," ",
                "contact","","phone","abc","planData","[{}]").entrySet()) {
            var form = offer("INVALID-SERVICE");
            form.put(pair.getKey(),pair.getValue());
            client.send("seller/publish",form,400);
        }
        var form = offer("INVALID-SERVICE");
        form.put("image","data:image/jpeg;base64,YWJj");
        client.send("seller/publish",form,400);
        assertEquals(0,client.get("seller/services?keyword=INVALID-SERVICE").getIntValue("total"));
    }

    @Test
    void categoryPriceSnapshotAndVisibilityFollowPublication() throws Exception {
        var seller = seller();
        var visitor = customer("选花客户");
        var admin = login("admin",ADMIN);
        var data = offer("春日草坪花境");
        data.put("planData","""
                [{"title":"仪式花门","summary":"单拱门","details":"鲜花与安装","price":688.55},
                 {"title":"长桌花艺","summary":"十桌","details":"鲜花与布置","price":1600.75}]
                """);
        String id = seller.post("seller/publish",data).getString("id");
        String find = "merchant/getAll?page=1&keyword=%23"+id;
        String category = URLEncoder.encode("花艺布置",StandardCharsets.UTF_8);
        var page = visitor.get(find+"&bookable=true&category="+category);
        assertEquals(1,page.getIntValue("total"));
        assertEquals(0,visitor.get(find+"&maxPrice=688").getIntValue("total"));
        var item = page.getJSONArray("items").getJSONObject(0);
        assertEquals("花艺师",item.getString("contact"));
        assertEquals("13000000000",item.getString("phone"));
        var plan = item.getJSONArray("plans").getJSONObject(1);
        var booking = Map.of("merchantId",id,"eventDate",LocalDate.now().plusDays(30).toString(),
                "price","1600.75","contactName","预约客户","phone","13100000000","planNo","2",
                "planRevision",plan.getString("revision"));
        String orderId = visitor.post("booking/add",booking).getString("id");
        visitor.post("merchant/favorite",Map.of("id",id,"value","true"));
        var bill = new HashMap<>(Map.of("merchantId",id,"amount","100","title","定金","category","花艺布置",
                "payDate",LocalDate.now().toString(),"status","已支付"));
        String billId = visitor.post("expense/add",bill).getString("id");
        data.put("id",id);
        data.put("versionNo","1");
        data.put("category","婚礼策划");
        data.put("price","950");
        data.put("planData","[]");
        seller.post("seller/update",data);
        seller.send("seller/update",data,400);
        assertEquals(0,visitor.get(find+"&category="+category).getIntValue("total"));
        assertEquals(1,visitor.get(find+"&category="+URLEncoder.encode("婚礼策划",StandardCharsets.UTF_8)).getIntValue("total"));
        assertEquals(950,visitor.get("merchant/getById?id="+id).getIntValue("price"));
        var previous = visitor.get("booking/getById?id="+orderId).getJSONObject("order");
        assertEquals("长桌花艺",previous.getString("planTitle"));
        assertEquals("1600.75",previous.getBigDecimal("price").toPlainString());
        seller.post("seller/visibility",Map.of("id",id,"versionNo","2","published","false"));
        assertEquals(0,visitor.get(find).getIntValue("total"));
        assertEquals(1,seller.get("seller/services?published=false&keyword=%23"+id).getIntValue("total"));
        assertEquals(0,seller.get(find).getIntValue("total"));
        visitor.send("merchant/getById?id="+id,null,400);
        visitor.send("merchant/image?id="+id,null,400);
        assertTrue(visitor.get("expense/getAll").toJSONString().contains("春日草坪花境"));
        bill.put("id",billId);
        bill.put("notes","保留原关联");
        visitor.post("expense/update",bill);
        var saved = visitor.get("expense/getAll").getJSONArray("items").getJSONObject(0);
        assertEquals(id,saved.getString("merchantId"));
        assertEquals("保留原关联",saved.getString("notes"));
        visitor.send("expense/add",bill,400);
        var unrelated = new HashMap<>(bill);
        unrelated.remove("id");
        unrelated.remove("merchantId");
        String otherId = visitor.post("expense/add",unrelated).getString("id");
        bill.put("id",otherId);
        visitor.send("expense/update",bill,400);
        visitor.send("booking/add",Map.of("merchantId",id,"price","950","eventDate",LocalDate.now().plusDays(33).toString(),
                "contactName","预约客户","phone","13100000000"),400);
        admin.send("admin/review",Map.of("id",orderId,"version","1","action","approve"),400);
        seller.post("market/reply",Map.of("id",orderId,"version","1","accept","true"));
        admin.post("admin/review",Map.of("id",orderId,"version","2","action","approve"));
        visitor.post("market/confirm",Map.of("id",orderId,"version","3"));
        seller.post("seller/visibility",Map.of("id",id,"versionNo","3","published","true"));
        assertEquals(1,visitor.get(find+"&favorite=true").getIntValue("total"));
        assertEquals(0,visitor.get(find+"&availableOn="+booking.get("eventDate")).getIntValue("total"));
        admin.send("merchant/delete",Map.of("id",id),400);
    }

    @Test
    void platformCanPauseBookingsWithoutTakingOwnership() throws Exception {
        var admin = login("admin",ADMIN);
        var merchant = login("other_shop",SECOND);
        var visitor = customer("试妆客户");
        var data = offer("试妆作品");
        String id = merchant.post("seller/publish",data).getString("id");
        data.put("id",id);
        data.put("versionNo","1");
        data.put("status","待审核");
        admin.post("merchant/update",data);
        data.put("versionNo","2");
        data.put("status","已合作");
        merchant.post("seller/update",data);
        assertEquals("待审核",visitor.get("merchant/getById?id="+id).getString("status"));
        var owner = admin.get("admin/users?keyword=other_shop").getJSONArray("items").getJSONObject(0);
        assertEquals("MERCHANT",owner.getString("role"));
        String userId = owner.getString("id");
        admin.post("admin/enabled",Map.of("id",userId,"enabled","false"));
        merchant.send("seller/services",null,401);
        visitor.send("merchant/getById?id="+id,null,400);
        admin.post("admin/enabled",Map.of("id",userId,"enabled","true"));
        assertEquals("试妆作品",visitor.get("merchant/getById?id="+id).getString("name"));
    }
}
