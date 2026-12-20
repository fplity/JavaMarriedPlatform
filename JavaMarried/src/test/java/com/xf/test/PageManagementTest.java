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
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;

/** 用真实 HTTP、三个独立会话和单独的内存库验证页面发布。 */
@DisabledIfEnvironmentVariable(named="JAVAMARRIED_DEMO",matches="(?i)false")
class PageManagementTest {
    static final String KEY=UUID.randomUUID().toString();
    static Tomcat server;
    static String base;
    static Client admin,customer,shop;
    static class Client {
        private final HttpClient client=HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
        HttpResponse<String> request(String path,String... fields) throws Exception {
            var req=HttpRequest.newBuilder(URI.create(base+path));
            if (fields!=null) {
                var body=new StringJoiner("&");
                for (int i=0;i<fields.length;i+=2) body.add(fields[i]+"="+URLEncoder.encode(fields[i+1],StandardCharsets.UTF_8));
                req.header("Content-Type","application/x-www-form-urlencoded").header("X-Requested-With","XMLHttpRequest")
                        .POST(HttpRequest.BodyPublishers.ofString(body.toString()));
            }
            return client.send(req.build(),HttpResponse.BodyHandlers.ofString());
        }
        String expect(int status,String path,String... fields) throws Exception {
            var res=request(path,fields);
            assertEquals(status,res.statusCode(),()->path+" "+res.body().substring(0,Math.min(200,res.body().length())));
            return res.body();
        }
        JSONObject get(String path) throws Exception { return JSON.parseObject(expect(200,path,(String[])null)); }
        JSONObject post(String path,String... fields) throws Exception { return JSON.parseObject(expect(200,path,fields)); }
        void blocked(String path) throws Exception {
            assertTrue(JSON.parseObject(expect(403,path,(String[])null)).getBooleanValue("pageUnavailable"));
        }
        String id(String path,String... fields) throws Exception { return post(path,fields).getString("id"); }
    }
    @BeforeAll static void start() throws Exception {
        System.setProperty("JAVAMARRIED_DB_URL","jdbc:h2:mem:pages;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        System.setProperty("JAVAMARRIED_DB_USER","sa");
        System.setProperty("JAVAMARRIED_DB_PASSWORD","");
        server=LocalServer.start(0,Password.hash(KEY));
        base="http://127.0.0.1:"+server.getConnector().getLocalPort()+"/JavaMarried/";
        admin=new Client(); customer=new Client(); shop=new Client();
        admin.post("user/login","account","admin","password",KEY);
        customer.post("user/register","account","菜单客户","password",KEY);
        customer.post("user/login","account","菜单客户","password",KEY);
        String sellerKey=System.getenv("JAVAMARRIED_MERCHANT_PASSWORD");
        shop.post("user/login","account","ls","password",sellerKey==null||sellerKey.isBlank()?"123":sellerKey);
    }
    @AfterAll static void stop() throws Exception {
        if (server!=null) { server.stop();server.destroy(); }
        for (String key:List.of("URL","USER","PASSWORD")) System.clearProperty("JAVAMARRIED_DB_"+key);
    }
    static String version() throws Exception { return admin.get("pages/admin").getString("revision"); }
    static void set(String role,String key,boolean on) throws Exception {
        admin.post("pages/builtin","revision",version(),"role",role,"code",key,"published",String.valueOf(on));
    }
    static String article(String id,String title,String audience,boolean live) throws Exception {
        return admin.post("pages/save","revision",version(),"id",id,"title",title,"audience",audience,"pageType","ARTICLE",
                "articleBody","## 正文\n按原文显示 <b>说明</b>","iconCode","book-heart","published",String.valueOf(live)).getString("savedId");
    }
    static void change(String id,String action) throws Exception {
        admin.post("pages/change","revision",version(),"id",id,"action",action);
    }
    @AfterEach void restore() throws Exception {
        var state=admin.get("pages/admin");
        for (String role:List.of("CUSTOMER","MERCHANT"))
            for (String key:state.getJSONObject("hidden").getJSONArray(role).toJavaList(String.class)) set(role,key,true);
        for (var row:state.getJSONArray("custom").toJavaList(JSONObject.class)) {
            var id=row.getString("id");
            if (row.getBooleanValue("published")) change(id,"unpublish");
            change(id,"delete");
        }
    }
    @Test void endpointsRequireAdminAndCannotChangeCoreOrInventRoles() throws Exception {
        new Client().expect(401,"pages/admin",(String[])null);
        for (var client:List.of(customer,shop)) {
            for (String path:List.of("admin","edit?id=1")) client.expect(403,"pages/"+path,(String[])null);
            for (String path:List.of("builtin","save","change","icon","preview")) client.expect(403,"pages/"+path,"role","ADMIN");
        }
        String before=version();
        for (String code:List.of("bookings","services","users","home","merchants","shopdesk","budget","inbox","pages","unknown"))
            admin.expect(400,"pages/builtin","revision",before,"role","CUSTOMER","code",code,"published","false");
        for (String role:List.of("ADMIN","BOTH","MERCHANT"))
            admin.expect(400,"pages/builtin","revision",before,"role",role,"code","invitations","published","false");
        assertEquals(before,version());
        assertTrue(customer.get("pages/menu").getJSONArray("hidden").isEmpty());
    }
    @Test void everyOptionalPageCanBeHiddenWithoutBreakingCoreAndRestored() throws Exception {
        var defs=admin.get("pages/admin").getJSONArray("builtins");
        assertEquals(8,defs.size());
        for (var row:defs.toJavaList(JSONObject.class)) {
            set("CUSTOMER",row.getString("code"),false);
            if (!row.getString("merchant").isEmpty()) set("MERCHANT",row.getString("code"),false);
        }
        assertEquals(8,customer.get("pages/menu").getJSONArray("hidden").size());
        assertEquals(4,shop.get("pages/menu").getJSONArray("hidden").size());
        for (String path:List.of("invitation/list","market/offers","community/reviews","ai/customer/home","wedding/timeline"))
            customer.blocked(path);
        for (String path:List.of("market/offers","market/services","ai/seller/home","community/reviews")) shop.blocked(path);
        for (String path:List.of("estimate/ask","wedding/banquet/table","wedding/timeline/save","community/review","invitation/add"))
            customer.expect(403,path);
        for (String path:List.of("estimate/ask","market/campaign","community/reply","ai/seller/photo")) shop.expect(403,path);
        for (String path:List.of("planner/getAll","booking/getAll","expense/getAll","community/unread","wedding/room"))
            customer.expect(200,path,(String[])null);
        for (String path:List.of("seller/services","market/shop","community/unread")) shop.expect(200,path,(String[])null);
        admin.expect(200,"market/offers",(String[])null);
        admin.expect(200,"community/reviews",(String[])null);
        set("CUSTOMER","deals",true);
        customer.expect(200,"market/offers",(String[])null);
        shop.blocked("market/offers");
        assertEquals(1,customer.get("pages/menu?revision="+version()).size());
    }
    @Test void invitationHistoryExistingRepliesAndSharedRecordsSurvive() throws Exception {
        String day=LocalDate.now().toString();
        String room=customer.id("wedding/room/create","name","独立婚礼","day",day);
        String letter=customer.id("invitation/add","partnerOne","甲","partnerTwo","乙","weddingDate",day,
                "venue","湖畔","templateId","lake");
        customer.post("wedding/room/letter","room",room,"id",letter);
        String id=customer.id("wedding/banquet/save","room",room,"name","亲友","circle","家人","invited","2");
        String token=customer.post("wedding/banquet/issue","room",room,"id",id,"version","1").getString("token");
        String gift=customer.id("wedding/room/card","room",room,"kind","gift","title","亲友礼金","amount","80");
        set("CUSTOMER","invitations",false);
        set("CUSTOMER","keepsakes",false);
        customer.expect(403,"wedding/room/letter","room",room,"id",letter);
        customer.expect(403,"wedding/banquet/issue","room",room,"id",id,"version","2");
        customer.expect(403,"wedding/room/cardAction","room",room,"id",gift,"version","1","remove","true");
        customer.expect(403,"wedding/room/card","room",room,"kind","album");
        customer.blocked("wedding/photo?id="+gift);
        customer.id("wedding/room/card","room",room,"kind","task","day",day,"title","共同待办");
        var state=customer.get("wedding/room");
        assertTrue(state.getJSONArray("letters").isEmpty());
        assertEquals(1,state.getJSONArray("cards").size());
        var guest=new Client();
        guest.post("guest/view","token",token);
        guest.post("guest/reply","token",token,"version","2","attendance","参加","total","2");
        customer.post("wedding/banquet/issue","room",room,"id",id,"version","3","revoke","true");
        guest.expect(400,"guest/view","token",token);
        set("CUSTOMER","invitations",true);set("CUSTOMER","keepsakes",true);
        assertEquals(1,customer.get("invitation/list").getIntValue("total"));
        assertEquals(2,customer.get("wedding/room").getJSONArray("cards").size());
    }
    @Test void customDraftPublicationRoleChangeOrderAndDeletion() throws Exception {
        String first=article("","婚礼手册","CUSTOMER",false);
        String detail="pages/view?id="+first;
        assertTrue(customer.get("pages/menu").getJSONArray("custom").isEmpty());
        customer.blocked(detail);shop.blocked(detail);
        change(first,"publish");
        assertTrue(customer.get(detail).getString("articleBody").contains("<b>说明</b>"));
        shop.blocked(detail+"&role=CUSTOMER");
        admin.expect(400,"pages/change","revision",version(),"id",first,"action","delete");
        String second=article("","交通指引","BOTH",true);
        change(second,"up");
        assertEquals(second,customer.get("pages/menu").getJSONArray("custom").getJSONObject(0).getString("id"));
        assertEquals(1,shop.get("pages/menu").getJSONArray("custom").size());
        article(first,"商户手册","MERCHANT",true);
        customer.blocked(detail);
        assertEquals("商户手册",shop.get(detail).getString("title"));
        assertFalse(customer.get("pages/menu").toJSONString().contains("商户手册"));
        change(first,"unpublish");shop.blocked(detail);
        assertEquals("商户手册",admin.get("pages/edit?id="+first).getJSONObject("item").getString("title"));
        change(first,"delete");
        admin.expect(400,"pages/edit?id="+first,(String[])null);
    }
    @Test void webUrlSvgAndTitleValidationNeverPublishBadInput() throws Exception {
        String before=version();
        for (String url:List.of("javascript:void(0)","data:text/html,hi","file:///C:/test","//example.com",
                "https://admin@example.com","http://example.com","https://example.com:99999","https://a\\b.test"))
            admin.expect(400,"pages/save","revision",before,"title","使用说明","pageType","WEB","pageUrl",url,
                    "audience","BOTH","iconCode","file-text","published","true");
        for (String svg:List.of("<svg/>","<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"foo()\"/>",
                "<svg xmlns=\"http://www.w3.org/2000/svg\"><script/></svg>",
                "<svg xmlns=\"http://www.w3.org/2000/svg\"><image href=\"test\"/></svg>",
                "<!DOCTYPE svg><svg xmlns=\"http://www.w3.org/2000/svg\"/>","x".repeat(17000)))
            admin.expect(400,"pages/icon","iconSvg",svg);
        String icon="<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\"><path d=\"M0 0L20 20\"/></svg>";
        assertEquals(icon,admin.post("pages/icon","iconSvg",icon).getString("iconSvg"));
        assertEquals(before,version());
        var response=admin.post("pages/save","revision",before,"title","查看场地","pageType","WEB","pageUrl","https://example.org/map?a=1&b=2",
                "audience","BOTH","iconCode","map-pin","iconSvg",icon,"published","true","hideOpen","on");
        String id=response.getString("savedId");
        assertTrue(shop.get("pages/view?id="+id).getBooleanValue("hideOpen"));
        assertFalse(shop.get("pages/menu").toJSONString().contains("example.org"));
        assertEquals(icon,customer.get("pages/menu").getJSONArray("custom").getJSONObject(0).getString("iconSvg"));
        String now=version();
        for (String name:List.of("电子喜帖","商家资源库","我的服务","查看场地","页面管理","   "))
            admin.expect(400,"pages/save","revision",now,"title",name,"pageType","ARTICLE","articleBody","测试",
                    "audience","BOTH","iconCode","file-text","published","false");
        assertEquals(now,version());
    }
    @Test void twoEditorsCanOnlyPublishOneBodyPerRevision() throws Exception {
        Client other=new Client();
        other.post("user/login","account","admin","password",KEY);
        String id=article("","现场指引","BOTH",true);
        var pool=Executors.newFixedThreadPool(2);
        try {
            for (int round=1;round<=6;round++) {
                String expected=version();
                var barrier=new CyclicBarrier(2);
                var submissions=new ArrayList<Future<HttpResponse<String>>>();
                var bodies=List.of("东门签到 "+round,"南门集合 "+round);
                for (int i=0;i<2;i++) {
                    Client editor=i==0?admin:other;
                    String body=bodies.get(i);
                    submissions.add(pool.submit(()->{
                        barrier.await(10,TimeUnit.SECONDS);
                        return editor.request("pages/save","revision",expected,"id",id,"title","现场指引",
                                "audience","BOTH","pageType","ARTICLE","articleBody",body,
                                "iconCode","book-heart","published","true");
                    }));
                }
                var first=submissions.get(0).get(20,TimeUnit.SECONDS);
                var second=submissions.get(1).get(20,TimeUnit.SECONDS);
                assertEquals(Set.of(200,409),new HashSet<>(List.of(first.statusCode(),second.statusCode())));
                int winner=first.statusCode()==200?0:1;
                var conflict=winner==0?second:first;
                assertTrue(JSON.parseObject(conflict.body()).getString("message").contains("其他管理员"));
                assertEquals(Integer.parseInt(expected)+1,Integer.parseInt(version()));
                assertEquals(bodies.get(winner),customer.get("pages/view?id="+id).getString("articleBody"));
                assertEquals(bodies.get(winner),other.get("pages/edit?id="+id).getJSONObject("item").getString("articleBody"));
            }
        } finally {pool.shutdownNow();}
    }
    @Test void concurrentChangesRejectStaleRevisionsAndRollback() throws Exception {
        String expected=version();
        ExecutorService executor=Executors.newFixedThreadPool(2);
        try {
            var gate=new CountDownLatch(1);
            List<Future<Integer>> results=new ArrayList<>();
            for (String role:List.of("CUSTOMER","MERCHANT")) results.add(executor.submit(()->{
                gate.await();
                return admin.request("pages/builtin","role",role,"code","assistant","revision",expected,"published","false").statusCode();
            }));
            gate.countDown();
            assertEquals(Set.of(200,409),new HashSet<>(List.of(results.get(0).get(),results.get(1).get())));
        } finally {executor.shutdownNow();}
        assertEquals(Integer.parseInt(expected)+1,Integer.parseInt(version()));
        admin.expect(409,"pages/builtin","role","CUSTOMER","code","reviews","revision",expected,"published","false");
    }
}
