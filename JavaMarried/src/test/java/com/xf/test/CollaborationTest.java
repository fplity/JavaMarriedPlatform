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
import java.util.stream.Collectors;
import static org.junit.jupiter.api.Assertions.*;

/** 通过真实 Tomcat 和独立数据库贯穿三端，断言公开回执和共享空间的数据边界。 */
@DisabledIfEnvironmentVariable(named="JAVAMARRIED_DEMO",matches="(?i)false")
class CollaborationTest {
    static final String KEY=UUID.randomUUID().toString();
    static final String TODAY=LocalDate.now().toString();
    static final String LATER=LocalDate.now().plusDays(20).toString();
    static Tomcat app;
    static String base;

    @BeforeAll static void start() throws Exception {
        System.setProperty("JAVAMARRIED_PREVIEW","true");
        System.setProperty("JAVAMARRIED_DB_URL","jdbc:h2:mem:rooms;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        System.setProperty("JAVAMARRIED_DB_USER","sa");
        System.setProperty("JAVAMARRIED_DB_PASSWORD","");
        app=LocalServer.start(0,Password.hash(KEY));
        base="http://127.0.0.1:"+app.getConnector().getLocalPort()+"/JavaMarried/";
    }
    @AfterAll static void stop() throws Exception {
        System.clearProperty("JAVAMARRIED_PREVIEW");
        if (app!=null) { app.stop();app.destroy(); }
        for (String key:List.of("URL","USER","PASSWORD")) System.clearProperty("JAVAMARRIED_DB_"+key);
    }
    static class Browser {
        final HttpClient http=HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
        String room;
        Browser() {}
        Browser(String account) throws Exception {
            boolean seller=account.equals("ls");
            String sellerKey=System.getenv("JAVAMARRIED_MERCHANT_PASSWORD");
            String key=seller?(sellerKey==null || sellerKey.isBlank()?"123":sellerKey):KEY;
            if (!seller && !account.equals("admin")) send("user/register","account",account,"password",key);
            send("user/login","account",account,"password",key);
        }
        HttpResponse<String> call(String path,String... args) throws Exception {
            var req=HttpRequest.newBuilder(URI.create(base+path));
            if (args!=null) {
                var fields=new LinkedHashMap<String,String>();
                if (room!=null) fields.put("room",room);
                for (int i=0;i<args.length;i+=2) fields.put(args[i],args[i+1]);
                String body=fields.entrySet().stream().map(e->e.getKey()+"="+URLEncoder.encode(e.getValue(),StandardCharsets.UTF_8))
                        .collect(Collectors.joining("&"));
                req.header("Content-Type","application/x-www-form-urlencoded").header("X-Requested-With","XMLHttpRequest")
                        .POST(HttpRequest.BodyPublishers.ofString(body));
            }
            return http.send(req.build(),HttpResponse.BodyHandlers.ofString());
        }
        String check(String path,int status,String... args) throws Exception {
            var res=call(path,args);
            assertEquals(status,res.statusCode(),()->path+" "+res.body().substring(0,Math.min(res.body().length(),230)));
            return res.body();
        }
        JSONObject send(String path,String... args) throws Exception {return JSON.parseObject(check(path,200,args));}
        JSONObject get(String path) throws Exception {return send(path,(String[])null);}
        String id(String path,String... args) throws Exception {return send(path,args).getString("id");}
        void create() throws Exception {
            room=id("wedding/room/create","name","晴日午宴","day",TODAY,"budget","30000","capacity","60");
        }
        String guest(String name) throws Exception {
            return id("wedding/banquet/save","name",name,"circle","家人","invited","3");
        }
        String service() throws Exception {
            return id("seller/publish","name","花园迎宾","category","花艺布置","price","1680","image","bouquet",
                    "contact","花艺师","phone","13000000000");
        }
        String order(String id,String price,String campaign) throws Exception {
            return id("booking/add","merchantId",id,"eventDate",TODAY,"price",price,"campaignId",campaign,
                    "contactName","测试客户","phone","13200000000");
        }
    }
    @Test void previewSampleIsOptInAndMayOnlyCreateOneSharedRoom() throws Exception {
        var other=new Browser("独立个人客户");
        assertFalse(other.get("wedding/room").getBooleanValue("sampleAvailable"));
        other.check("wedding/room/sample",400,"confirm","true");
        assertFalse(other.get("wedding/room").getBooleanValue("joined"));
        var demo=new Browser();
        demo.send("user/demo");
        assertTrue(demo.get("wedding/room").getBooleanValue("sampleAvailable"));
        demo.check("wedding/room/sample",400);
        assertFalse(demo.get("wedding/room").getBooleanValue("joined"));
        demo.send("wedding/room/sample","confirm","true");
        demo.check("wedding/room/sample",400,"confirm","true");
        var room=demo.get("wedding/room");
        assertEquals(1,room.getJSONArray("letters").size());
        assertEquals(5,room.getJSONArray("cards").size());
        var seating=demo.get("wedding/banquet");
        assertEquals(8,seating.getJSONArray("tables").size());
        assertEquals(17,seating.getJSONArray("guests").size());
        assertEquals(2,seating.getJSONArray("guests").toJavaList(JSONObject.class).stream()
                .filter(r->"参加".equals(r.getString("attendance")) && r.get("tableId")==null).count());
        assertEquals(9,JSON.parseArray(demo.check("wedding/timeline",200,(String[])null)).size());
        var result=demo.send("ai/customer/chat","data",JSON.toJSONString(Map.of("message","最近有什么优惠活动？")));
        assertFalse(result.getBooleanValue("online"));
        assertEquals("login-required",result.get("source"));
        assertFalse(result.containsKey("topic") || result.containsKey("options"));
        var query=demo.send("ai/customer/chat","data",JSON.toJSONString(Map.of("action","offer")));
        assertTrue(query.containsKey("options"));assertFalse(query.getBooleanValue("online"));
    }
    @Test void membersJoinOnceAndCanLeaveWithoutLeakingPrivateData() throws Exception {
        var host=new Browser("主空间成员");
        var partner=new Browser("副空间成员");
        var outsider=new Browser("无关成员");
        host.create();partner.create();
        String previous=partner.room;
        String code=host.send("wedding/room/invite").getString("code");
        partner.send("wedding/room/join","code",code);
        outsider.check("wedding/room/join",400,"code",code);
        partner.check("wedding/room/card",400,"kind","gift","title","错误表单","amount","88");
        partner.room=host.room;
        String id=partner.id("wedding/room/card","kind","gift","title","长辈礼金","amount","800.62");
        assertEquals(1,host.get("wedding/room").getJSONArray("cards").size());
        outsider.room=host.room;
        outsider.check("wedding/room/cardAction",400,"id",id,"version","1","remove","true");
        assertFalse(outsider.get("wedding/room").getBooleanValue("joined"));
        host.send("wedding/room/cardAction","id",id,"version","1");
        partner.check("wedding/room/cardAction",400,"id",id,"version","1");
        host.send("wedding/room/leave");
        assertEquals(previous,partner.get("wedding/room").getString("hostId"));
        assertFalse(partner.get("wedding/room").toJSONString().contains("长辈礼金"));
        partner.check("wedding/room/cardAction",400,"id",id,"version","2","remove","true");
    }
    @Test void invitationRsvpSeatingAndRevocation() throws Exception {
        var h=new Browser("请柬新人"); h.create();
        var guest=new Browser();
        String letter=h.id("invitation/add","partnerOne","林知远","partnerTwo","陈安琪","weddingDate",TODAY,
                "venue","湖畔","templateId","lake");
        h.send("wedding/room/letter","id",letter);
        String a=h.guest("亲友一"),b=h.guest("亲友二");
        String token=h.send("wedding/banquet/issue","id",a,"version","1").getString("token");
        var pub=guest.send("guest/view","token",token);
        assertFalse(pub.toJSONString().contains("亲友二"));
        assertFalse(pub.getJSONObject("guest").containsKey("id"));
        assertFalse(pub.toJSONString().contains("hostId"));
        guest.check("guest/view",400,"token","invalid");
        guest.check("guest/reply",400,"token",token,"version","2","attendance","参加","total","2","hotel","3");
        guest.send("guest/reply","token",token,"version","2","attendance","参加","total","2","children","1","wishes","百年好合");
        guest.check("guest/reply",400,"token",token,"version","2","attendance","无法参加");
        h.send("wedding/banquet/reply","id",b,"version","1","attendance","参加","total","2");
        String table=h.id("wedding/banquet/table","title","主桌","x","0","y","0","seats","3");
        h.send("wedding/banquet/seat","id",a,"version","3","table",table);
        h.check("wedding/banquet/seat",400,"id",b,"version","2","table",table);
        assertEquals(1,h.send("wedding/banquet/arrange").getIntValue("remaining"));
        assertEquals("主桌",guest.send("guest/view","token",token).getJSONObject("guest").getString("tableName"));
        guest.send("guest/reply","token",token,"version","4","attendance","参加","total","4");
        assertNull(guest.send("guest/view","token",token).getJSONObject("guest").getString("tableName"));
        guest.send("guest/checkIn","token",token,"version","5");
        guest.check("guest/reply",400,"token",token,"version","6","attendance","无法参加");
        h.send("wedding/banquet/issue","id",a,"version","6","revoke","true");
        guest.check("guest/view",400,"token",token);
        guest.check("wedding/banquet",401,(String[])null);
    }
    @Test void simultaneousSeatingCannotOverfill() throws Exception {
        var h=new Browser("并发排座");h.create();
        String a=h.guest("一"),b=h.guest("二");
        for (String id:List.of(a,b)) h.send("wedding/banquet/reply","id",id,"version","1","attendance","参加","total","3");
        String t=h.id("wedding/banquet/table","title","同学桌","seats","5","x","2","y","0");
        ExecutorService executor=Executors.newFixedThreadPool(2);
        try {
            var gate=new CountDownLatch(1);
            List<Future<Integer>> results=new ArrayList<>();
            for (String id:List.of(a,b)) results.add(executor.submit(()->{
                gate.await();
                return h.call("wedding/banquet/seat","table",t,"id",id,"version","2").statusCode();
            }));
            gate.countDown();
            assertEquals(Set.of(200,400),new HashSet<>(List.of(results.get(0).get(),results.get(1).get())));
        } finally {executor.shutdownNow();}
    }
    @Test void itineraryRejectsOverlapsAndCrossMidnight() throws Exception {
        var h=new Browser("婚礼流程");h.create();
        h.check("wedding/timeline/generate",400,"style","户外","day",LATER);
        h.send("wedding/timeline/generate","style","户外","day",TODAY);
        h.check("wedding/timeline/generate",400,"style","午宴");
        var rows=JSON.parseArray(h.check("wedding/timeline",200,(String[])null));
        assertEquals(9,rows.size());
        String id=rows.getJSONObject(1).getString("id");
        h.check("wedding/timeline/save",400,"start","07:32","duration","30","title","冲突","lead","新人");
        for (String offset:List.of("-30","700")) h.check("wedding/timeline/action",400,"action","shift",
                "offset",offset,"id",id,"version","1");
        h.send("wedding/timeline/action","action","shift","offset","20","id",id,"version","1");
        var moved=JSON.parseArray(h.check("wedding/timeline",200,(String[])null));
        assertEquals(470,moved.getJSONObject(1).getIntValue("startMin"));
        assertEquals(360,moved.getJSONObject(0).getIntValue("startMin"));
    }
    @Test void approvedAssistantItineraryMatchesThePreviewExactly() throws Exception {
        var c=new Browser("执行单预览");c.create();
        var prefs=Map.of("eventDate",TODAY,"style","草坪晚宴","guests",32,"allDay",true);
        var data=JSON.toJSONString(Map.of("prefs",prefs,"action","plan"));
        var preview=c.send("ai/customer/chat","data",data).getJSONObject("plan").getJSONArray("timeline");
        c.check("wedding/timeline/generate",400,"style","晚宴","fromPlan","true");
        c.send("wedding/timeline/generate","style","晚宴","day",TODAY,"fromPlan","true","allDay","true");
        var rows=JSON.parseArray(c.check("wedding/timeline",200,(String[])null));
        assertEquals(5,rows.size());
        assertEquals(5,preview.size());
        assertEquals(810,rows.getJSONObject(0).getIntValue("startMin"));
        for (int i=0;i<rows.size();i++) {
            var row=rows.getJSONObject(i);
            var start=java.time.LocalTime.ofSecondOfDay(row.getLongValue("startMin")*60);
            assertEquals(preview.getJSONObject(i).getString("time"),start+" – "+start.plusMinutes(row.getIntValue("durationMin")));
            assertEquals(preview.getJSONObject(i).getString("who"),row.getString("leadName"));
            assertEquals(preview.getJSONObject(i).getString("text"),row.getString("backup"));
        }
        c.check("wedding/timeline/generate",400,"style","午宴","day",TODAY);
    }
    @Test void discountRepricePaymentAndVerifiedReview() throws Exception {
        var s=new Browser("ls");var a=new Browser("admin");var c=new Browser("预订客户");
        String m=s.service();
        String deal=s.id("market/campaign","merchantId",m,"title","早春","mode","PERCENT","benefit","15",
                "start",TODAY,"end",LATER,"from",TODAY,"to",LATER);
        var quote=c.get("market/quote?merchantId="+m+"&planNo=0&date="+TODAY);
        assertEquals(1428,quote.getIntValue("payable"));
        c.check("booking/add",400,"merchantId",m,"eventDate",TODAY,"price","1","campaignId",deal,"contactName","甲","phone","13000000000");
        String id=c.order(m,"1428",deal);
        s.send("market/toggle","id",deal,"enabled","false");
        assertFalse(s.get("market/shop").toJSONString().contains("13200000000"));
        s.send("market/reply","id",id,"accept","true","version","1","price","1400","note","免运费");
        a.send("admin/review","id",id,"action","approve","version","2");
        s.check("market/calendar",400,"merchantId",m,"day",TODAY,"capacity","0");
        c.send("market/confirm","id",id,"version","3");
        assertTrue(s.get("market/shop").toJSONString().contains("13200000000"));
        c.check("community/review",400,"id",id,"stars","5","comment","尚未完成");
        a.send("admin/receive","bookingId",id,"amount","1400","version","4","paidOn",TODAY);
        a.send("admin/review","id",id,"action","finish","version","5");
        var saved=c.get("booking/getById?id="+id).getJSONObject("order");
        assertEquals(252,saved.getIntValue("discount"));
        assertEquals(1400,saved.getIntValue("price"));
        c.send("community/review","id",id,"stars","5","comment","花材清新");
        c.check("community/review",400,"id",id,"stars","5","comment","重复");
        s.send("community/reply","id",id,"reply","谢谢");
        assertTrue(c.check("community/reviews?merchantId="+m,200,(String[])null).contains("谢谢"));
        a.send("community/moderate","id",id,"visible","false");
        assertEquals("[]",c.check("community/reviews?merchantId="+m,200,(String[])null));
        assertTrue(c.get("user/me").getBooleanValue("weddingSuite"));
        var counter=c.get("community/unread");
        assertEquals(Set.of("unread"),counter.keySet());
        assertTrue(counter.getIntValue("unread")>0);
        assertEquals(c.get("community/inbox").getIntValue("unread"),counter.getIntValue("unread"));
        c.send("community/read");
        assertEquals(0,c.get("community/inbox").getIntValue("unread"));
        assertEquals(0,c.get("community/unread").getIntValue("unread"));
    }
    @Test void overlappingCampaignsUseBestValidDealAndRetryKeepsOneReceipt() throws Exception {
        var s=new Browser("ls");var customer=new Browser("优惠组合核对");
        String id=s.service();
        String limited=UUID.randomUUID().toString();
        try (var cn=java.sql.DriverManager.getConnection(System.getProperty("JAVAMARRIED_DB_URL"),"sa","");
             var stmt=cn.prepareStatement("""
                INSERT INTO servicePromotion(promotionId,merchantId,planNo,planRevision,serviceVersion,originalPrice,
                discount,orderStart,orderEnd,eventStart,eventEnd,exclusions)
                SELECT ?,merchantId,0,'',versionNo,1680,300,?,?,?,?,? FROM merchantPublication WHERE merchantId=?
                """)) {
            stmt.setString(1,limited);
            for(int n=2;n<=5;n++) stmt.setObject(n,LocalDate.parse(n%2==0?TODAY:LATER));
            stmt.setString(6,LATER);
            stmt.setLong(7,Long.parseLong(id));
            assertEquals(1,stmt.executeUpdate());
        }
        String campaign=s.id("market/campaign","merchantId",id,"title","初次下单减免","mode","REDUCE","benefit","100",
                "firstOnly","true","start",TODAY,"end",LATER,"from",TODAY,"to",LATER);
        String url="market/quote?merchantId="+id+"&planNo=0&date=";
        assertEquals(campaign,customer.get(url+LATER).getString("campaignId"));
        assertEquals(1380,customer.get(url+TODAY).getIntValue("payable"));
        assertEquals(limited,customer.get(url+TODAY).getString("promotionId"));
        assertTrue(customer.check("market/offers",200,(String[])null).contains("promo-"+limited));
        String op=UUID.randomUUID().toString();
        String[] fields={"requestId",op,"merchantId",id,"promotionId",limited,"eventDate",TODAY,
                "price","1380","contactName","初一","phone","13100000000"};
        String order=customer.id("booking/add",fields);
        assertEquals(order,customer.id("booking/add",fields));
        fields[11]="换一个人";
        customer.check("booking/add",400,fields);
        var saved=customer.get("booking/getById?id="+order).getJSONObject("order");
        assertEquals(300,saved.getIntValue("discount"));
        assertEquals(limited,saved.getString("promotionId"));
        assertTrue(saved.getString("ruleText").contains(LATER));
        assertEquals(1680,customer.get(url+LATER).getIntValue("payable"));
        String better=s.id("market/campaign","merchantId",id,"title","紧急预订","mode","REDUCE","benefit","320",
                "start",TODAY,"end",LATER,"from",TODAY,"to",LATER);
        assertEquals(better,customer.get(url+TODAY).getString("campaignId"));
        assertEquals(1360,customer.get(url+TODAY).getIntValue("payable"));
    }
    @Test void concurrentApprovalsReserveOnePlaceAndCancellationReleasesIt() throws Exception {
        var shop=new Browser("ls");var admin=new Browser("admin");
        var first=new Browser("档期争用甲");var second=new Browser("档期争用乙");
        String service=shop.service();
        String a=first.order(service,"1680","0"),b=second.order(service,"1680","0");
        for(String id:List.of(a,b)) shop.send("market/reply","id",id,"accept","true","version","1");
        var pool=Executors.newFixedThreadPool(2);
        try {
            var gate=new CountDownLatch(1);
            var jobs=new LinkedHashMap<String,Future<Integer>>();
            for(String id:List.of(a,b)) jobs.put(id,pool.submit(()->{
                gate.await();return admin.call("admin/review","id",id,"action","approve","version","2").statusCode();
            }));
            gate.countDown();
            int one=jobs.get(a).get(15,TimeUnit.SECONDS),two=jobs.get(b).get(15,TimeUnit.SECONDS);
            assertEquals(Set.of(200,400),new HashSet<>(List.of(one,two)));
            var reservations=shop.get("market/shop").getJSONArray("reservations");
            assertTrue(reservations.stream().map(JSONObject.class::cast).anyMatch(x->
                    x.getString("merchantId").equals(service) && x.getIntValue("taken")==1));
            (one==200?first:second).send("booking/cancel","id",one==200?a:b,"version","3");
            admin.send("admin/review","id",one==200?b:a,"action","approve","version","2");
        } finally {pool.shutdownNow();}
    }
    @Test void venueCapacityNeedsATotalOrAnExplicitTableCount() {
        assertEquals(0,com.xf.service.WeddingEstimator.capacity("每桌 10 位，含软饮"));
        assertEquals(0,com.xf.service.WeddingEstimator.capacity("露台 5 桌"));
        assertEquals(60,com.xf.service.WeddingEstimator.capacity("短桌 6 桌，每桌 10 位"));
        assertEquals(48,com.xf.service.WeddingEstimator.capacity("每桌 8 人，最多 48 位"));
        assertEquals(32,com.xf.service.WeddingEstimator.capacity("亲友午宴 32 人"));
    }
    @Test void localPlannerFiltersUnrelatedServicesAndChecklistIsIdempotent() throws Exception {
        var c=new Browser("茶园试算"); var s=new Browser("ls");
        var result=c.send("estimate/ask","day",LATER,"categories","婚礼场地,摄影摄像,化妆造型,主持演艺",
                "people","32","style","户外","budget","35000","prompt","茶园午宴");
        assertEquals("local",result.getString("mode"));
        assertEquals(4,result.getJSONArray("plan").size());
        int price=0;
        for (var row:result.getJSONArray("plan").toJavaList(JSONObject.class)) {
            String title=row.getString("planTitle");
            assertFalse(title.contains("四人肖像") || title.contains("男士造型") || title.contains("古筝迎宾"));
            price+=row.getJSONObject("quote").getIntValue("payable");
        }
        assertEquals(price,result.getIntValue("total"));
        assertTrue(price<=35000);
        c.check("estimate/checklist",400,"day",LATER);
        assertEquals(7,c.send("estimate/checklist","day",LATER,"confirm","true").getIntValue("added"));
        assertEquals(0,c.send("estimate/checklist","day",LATER,"confirm","true").getIntValue("added"));
        s.check("estimate/checklist",403,"day",LATER,"confirm","true");
    }
    @Test void plansRespectLedgerOptOutAndNeverSharePrivateVersions() throws Exception {
        var c=new Browser("账本选择");var stranger=new Browser("其他试算者");
        c.send("expense/add","title","亲友接待用品","category","其他","amount","188.57","status","已支付","payDate",TODAY);
        var prefs=new JSONObject();
        prefs.put("eventDate",LATER);prefs.put("guests",32);prefs.put("budget",35000);prefs.put("style","茶园午宴");
        var request=new JSONObject();
        request.put("prefs",prefs);request.put("action","plan");
        prefs.put("includeLedger",false);
        var free=c.send("ai/customer/chat","data",request.toJSONString()).getJSONObject("plan");
        assertEquals(0,free.getJSONObject("essential").getBigDecimal("other").signum());
        prefs.put("includeLedger",true);
        var ledger=c.send("ai/customer/chat","data",request.toJSONString()).getJSONObject("plan");
        assertEquals("188.57",ledger.getJSONObject("essential").getBigDecimal("other").toPlainString());
        var data=JSON.toJSONString(Map.of("key",free.getString("key"),"variant","essential"));
        stranger.check("ai/customer/save",400,"data",data);
        var saved=c.send("ai/customer/save","data",data).getString("saved");
        assertEquals(saved,c.send("ai/customer/save","data",data).getString("saved"));
        var pick=JSON.toJSONString(Map.of("key",saved));
        stranger.check("ai/customer/restore",400,"data",pick);
        var restored=c.send("ai/customer/restore","data",pick).getJSONObject("plan");
        assertEquals(0,restored.getJSONObject("essential").getBigDecimal("other").signum());
        assertEquals(0,c.get("booking/getAll").getIntValue("total"));
        assertEquals(1,c.get("expense/getAll").getJSONArray("items").size());
    }
    @Test void capacityAndConsultationsAreScoped() throws Exception {
        var s=new Browser("ls");var c=new Browser("咨询客户");var stranger=new Browser("路人客户");
        String m=s.service();
        s.send("market/calendar","merchantId",m,"day",TODAY,"capacity","0");
        assertEquals(0,c.get("merchant/getAll?page=1&keyword=%23"+m+"&availableOn="+TODAY).getIntValue("total"));
        c.check("booking/add",400,"merchantId",m,"eventDate",TODAY,"price","1680","contactName","甲","phone","13000000000");
        s.send("market/calendar","merchantId",m,"day",TODAY,"capacity","2");
        c.send("community/send","merchantId",m,"body","可否预约试花");
        var thread=JSON.parseArray(s.check("community/threads",200,(String[])null)).getJSONObject(0);
        String customer=thread.getString("customerId");
        s.send("community/send","merchantId",m,"customerId",customer,"body","可以");
        assertEquals("[]",stranger.check("community/history?merchantId="+m+"&customerId="+customer,200,(String[])null));
        assertTrue(c.check("community/history?merchantId="+m,200,(String[])null).contains("可以"));
        c.check("market/shop",403,(String[])null);
        s.check("wedding/room",403,(String[])null);
    }
    @Test void awaitingReplyIsPerConversationAndIndependentOfNotificationReads() throws Exception {
        var s=new Browser("ls");var c=new Browser("双向聊天客户");var other=new Browser("另一位客户");
        var admin=new Browser("admin");
        String m=s.service();
        int start=s.get("community/badges").getIntValue("chats");
        s.send("community/read");
        String first=c.id("community/send","merchantId",m,"body","请问有场地布置吗？");
        String next=c.id("community/send","merchantId",m,"body","想定白色花艺");
        assertEquals(start+1,s.get("community/badges").getIntValue("chats"));
        var delta=JSON.parseArray(c.check("community/history?merchantId="+m+"&after="+first,200,(String[])null));
        assertEquals(1,delta.size());
        assertEquals(next,delta.getJSONObject(0).getString("id"));
        var notification=s.get("community/inbox").getJSONArray("items").getJSONObject(0);
        String customer=notification.getString("customerId");
        assertEquals(m,notification.getString("merchantId"));
        other.send("community/send","merchantId",m,"body","第二个会话");
        s.send("community/seen","merchantId",m,"customerId",customer,"through",first);
        assertEquals(2,s.get("community/unread").getIntValue("unread"));
        s.send("community/seen","merchantId",m,"customerId",customer,"through",next);
        assertEquals(1,s.get("community/unread").getIntValue("unread"));
        s.send("community/read");
        assertEquals(start+2,s.get("community/badges").getIntValue("chats"));
        admin.check("community/history?merchantId="+m+"&customerId="+customer,400,(String[])null);
        admin.check("community/send",400,"merchantId",m,"customerId",customer,"body","越权");
        s.send("community/send","merchantId",m,"customerId",customer,"body","可以，我们再确认时间。");
        assertEquals(start+1,s.get("community/badges").getIntValue("chats"));
        assertEquals(1,c.get("community/badges").getIntValue("chats"));
        assertEquals(0,other.get("community/badges").getIntValue("chats"));
        assertEquals(first,JSON.parseArray(c.check("community/history?merchantId="+m+"&before="+next,200,(String[])null))
                .getJSONObject(0).getString("id"));
        c.send("community/send","merchantId",m,"body","明天下午方便吗？");
        assertEquals(0,c.get("community/badges").getIntValue("inbox"));
        assertEquals(0,c.get("community/badges").getIntValue("chats"));
        s.check("community/send",400,"merchantId",m,"customerId",customer,"body","   ");
        c.check("community/send",400,"merchantId",m,"body","甲".repeat(501));
    }
    @Test void sellerCanStartOnlyFromItsOwnBookingOrConversation() throws Exception {
        var s=new Browser("ls");var c=new Browser("商家主动联系客户");
        String m=s.service(),other=s.service(),order=c.order(m,"1680","0");
        var row=s.get("market/shop").getJSONArray("orders").getJSONObject(0);
        assertEquals(order,row.getString("id"));
        String customer=row.getString("customerId");
        s.check("community/send",400,"merchantId",other,"customerId",customer,"body","跨服务");
        assertEquals("[]",s.check("community/history?merchantId="+m+"&customerId="+customer,200,(String[])null));
        s.send("community/send","merchantId",m,"customerId",customer,"body","请确认进场时间");
        assertTrue(c.check("community/history?merchantId="+m,200,(String[])null).contains("进场时间"));
        assertEquals(1,c.get("community/badges").getIntValue("chats"));
        c.send("community/send","merchantId",m,"body","下午两点");
        assertTrue(s.check("community/history?merchantId="+m+"&customerId="+customer,200,(String[])null).contains("下午两点"));
    }
    @Test void platformConsultationsReachOnlyTheOwnerAndClosedServicesKeepExistingHistory() throws Exception {
        var a=new Browser("admin");var s=new Browser("ls");var c=new Browser("咨询归属核验");
        var visitor=new Browser("下架后新访客");
        String platform=a.id("merchant/add","name","平台咨询样例","category","摄影摄像",
                "image","vow","price","1680","status","已合作");
        c.send("community/send","merchantId",platform,"body","咨询自营服务");
        var thread=JSON.parseArray(a.check("community/threads",200,(String[])null)).getJSONObject(0);
        assertEquals("ADMIN",thread.getString("ownerRole"));
        String customer=thread.getString("customerId");
        s.check("community/history?merchantId="+platform+"&customerId="+customer,400,(String[])null);
        a.send("community/send","merchantId",platform,"customerId",customer,"body","平台收到");
        assertTrue(c.check("community/history?merchantId="+platform,200,(String[])null).contains("平台收到"));
        String service=s.service();
        c.send("community/send","merchantId",service,"body","商家在吗");
        s.send("seller/visibility","id",service,"versionNo","1","published","false");
        visitor.check("community/send",400,"merchantId",service,"body","新咨询");
        s.send("community/send","merchantId",service,"customerId",customer,"body","当前已下架");
        c.send("community/send","merchantId",service,"body","请问何时恢复");
        assertEquals(3,JSON.parseArray(c.check("community/history?merchantId="+service,200,(String[])null)).size());
    }
    @Test void feedbackIsPrivateAndOnlyAnAdministratorCanAnswer() throws Exception {
        var c=new Browser("反馈客户");var s=new Browser("ls");var a=new Browser("admin");var stranger=new Browser("其他反馈人");
        String url="community/feedback";
        new Browser().check(url,401,(String[])null);
        int pending=a.get("community/badges").getIntValue("feedback");
        String id=c.id(url,"category","功能建议","body","希望增加花艺预算提醒","authorId","1");
        String shop=s.id(url,"category","使用问题","body","希望批量维护档期");
        assertEquals(pending+2,a.get("community/badges").getIntValue("feedback"));
        var all=a.get(url+"?scope=pending").getJSONArray("items").toJSONString();
        assertTrue(all.contains("花艺预算提醒") && all.contains("批量维护档期"));
        assertEquals(1,c.get(url).getIntValue("total"));
        assertFalse(s.get(url).toJSONString().contains("花艺预算提醒"));
        assertEquals(0,stranger.get(url+"?authorId=1").getIntValue("total"));
        a.check(url,403,"category","其他","body","管理员不提交");
        for(var who:List.of(c,s)) who.check(url+"/reply",403,"id",id,"reply","伪造管理员回复");
        c.check(url,400,"category","其他","body","   ");
        s.check(url,400,"category","无效分类","body","建议");
        a.check(url+"/reply",400,"id",id,"reply","字".repeat(1001));
        a.send(url+"/reply","id",id,"reply","会加入下一版评估");
        a.check(url+"/reply",400,"id",id,"reply","不能覆盖");
        a.send(url+"/reply","id",shop,"reply","已登记档期需求");
        assertEquals(pending,a.get("community/badges").getIntValue("feedback"));
        assertEquals(1,c.get("community/badges").getIntValue("feedback"));
        assertTrue(c.get(url+"?scope=replied").toJSONString().contains("下一版评估"));
        assertFalse(c.get(url).toJSONString().contains("已登记档期需求"));
        assertTrue(s.get(url).toJSONString().contains("已登记档期需求"));
        stranger.send(url+"/seen","id",id);
        c.send("community/read");
        assertEquals(1,c.get("community/badges").getIntValue("feedback"));
        c.send(url+"/seen","id",id);
        assertEquals(0,c.get("community/badges").getIntValue("feedback"));
        assertEquals(0,c.get(url+"?scope=pending").getIntValue("total"));
        assertEquals(1,s.get("community/badges").getIntValue("feedback"));
    }
}
