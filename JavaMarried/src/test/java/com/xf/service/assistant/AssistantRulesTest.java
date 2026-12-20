package com.xf.service.assistant;

import com.alibaba.fastjson2.*;
import com.xf.entity.Promotion;
import com.xf.entity.UserInfo;
import com.xf.entity.Merchant;
import com.xf.entity.ServicePlan;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpTimeoutException;
import java.nio.ByteBuffer;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import static com.xf.service.assistant.AssistantData.*;
import static org.junit.jupiter.api.Assertions.*;

/** 完全离线。测试供给模型的边界、商家决策、运营核算和客户多轮条件。 */
class AssistantRulesTest {
    @Test void retriesOnlyBeforeAConnectionExistsAndOnlyOnce() throws Exception {
        var attempts=new AtomicInteger();
        String reply=AssistantModel.exchange(Duration.ofSeconds(2),()->attempts.incrementAndGet()==1
                ? CompletableFuture.failedFuture(new HttpConnectTimeoutException("connect"))
                : CompletableFuture.completedFuture("同一次提问"));
        assertEquals("同一次提问",reply);
        assertEquals(2,attempts.get());
        for(Exception cause:List.of(new HttpConnectTimeoutException("connect"),new HttpTimeoutException("response"),
                new java.io.IOException("interrupted after request"))){
            attempts.set(0);
            var failure=assertThrows(ExecutionException.class,()->AssistantModel.exchange(Duration.ofSeconds(2),()->{
                attempts.incrementAndGet();
                return CompletableFuture.failedFuture(cause);
            }));
            assertSame(cause,failure.getCause());
            assertEquals(cause instanceof HttpConnectTimeoutException?2:1,attempts.get());
        }
    }
    @Test void aStalledResponseIsCancelledWithoutResubmittingOrLeakingTheConnection() {
        var pending=new CompletableFuture<String>();
        var attempts=new AtomicInteger();
        assertThrows(TimeoutException.class,()->AssistantModel.exchange(Duration.ofMillis(80),()->{
            attempts.incrementAndGet();
            return pending;
        }));
        assertTrue(pending.isCancelled());
        assertEquals(1,attempts.get());
        assertThrows(TimeoutException.class,()->AssistantModel.exchange(Duration.ZERO,()->{
            fail("等待窗口已结束，不应发起新请求");return pending;
        }));
    }
    @Test void connectionFailureGetsOneReconnectButInterruptedBodiesAreNeverResent() throws Exception {
        var attempts=new AtomicInteger();
        String value=AssistantModel.exchange(Duration.ofSeconds(1),()->attempts.incrementAndGet()==1
                ?CompletableFuture.failedFuture(new java.net.ConnectException("internal host"))
                :CompletableFuture.completedFuture("ok"));
        assertEquals("ok",value);assertEquals(2,attempts.get());
        assertTrue(AssistantModel.transportNotice(new java.io.EOFException("internal host")).contains("中断"));
        assertFalse(AssistantModel.transportNotice(new java.net.ConnectException("internal host")).contains("internal"));
        assertTrue(AssistantModel.transportNotice(new javax.net.ssl.SSLException("internal host")).contains("安全连接"));
    }
    @Test void bothProtocolsParseOnlyFinishedJson() {
        var message=object("type","message","content",List.of(object("type","output_text","text","{\"intent\":\"plan\"}")));
        assertEquals("plan",AssistantModel.parse(object("status","completed","output",List.of(message)).toJSONString()).getString("intent"));
        var chat=object("choices",List.of(object("message",object("content","{\"intent\":\"offer\"}"),"finish_reason","stop")));
        assertEquals("offer",AssistantModel.parse(chat.toJSONString()).getString("intent"));
        assertNull(AssistantModel.parse(chat.toJSONString().replace("\"stop\"","\"length\"")));
        for(String invalid:List.of("","null","[]","bad","{\"output_text\":\"some words\"}",
                "{\"status\":\"incomplete\",\"output_text\":\"{}\"}","{\"error\":{},\"output_text\":\"{}\"}"))
            assertNull(AssistantModel.parse(invalid));
        assertEquals("/v1/responses",AssistantModel.target(URI.create("https://example.invalid/")).getPath());
        assertEquals("/v1/responses",AssistantModel.target(URI.create("https://example.invalid/v1/")).getPath());
        assertEquals("/chat/completions",AssistantModel.target(URI.create("https://example.invalid/chat/completions")).getPath());
    }
    @Test void bodyIsBoundedEvenWithoutContentLength() {
        var body=new AssistantModel.BoundedBody();
        boolean[] stopped={false};
        body.onSubscribe(new Flow.Subscription(){
            @Override public void cancel(){stopped[0]=true;}
            @Override public void request(long n){}
        });
        body.onNext(List.of(ByteBuffer.allocate(300000),ByteBuffer.allocate(300000)));
        assertTrue(stopped[0]);
        assertTrue(body.getBody().toCompletableFuture().isCompletedExceptionally());
    }
    @Test void privateMaterialIsRemovedFromText() {
        var s=AssistantModel.privateText("婚礼 32 人，电话 13000000000，邮箱 test@example.invalid，Token=TestOnly，https://example.invalid/path，预算35000元");
        for(var value:List.of("13000000000","example.invalid","TestOnly"))assertFalse(s.contains(value));
        assertTrue(s.contains("32 人")&&s.contains("35000元"));
        assertEquals("",brief(object("x",List.of("越权")),"x",20));
        assertNull(decimal("NaN"));assertNull(decimal("-1"));assertNull(decimal("1.234"));
        assertThrows(IllegalArgumentException.class,()->amount(object("price","0"),"price"));
    }
    @Test void customerPreferencesRespectPreviousChoicesAndNewFacts() {
        var actor=new UserInfo();actor.setBudget(BigDecimal.valueOf(68000));actor.setCity("杭州");actor.setWeddingDate(today().plusDays(20));
        var first=CustomerAssistant.preferences(actor,object(),object(),
                "杭州32人茶园午宴，预算3.5万元，预留3,000元，含婚戒，婚车自备，不计入个人账本，全天跟妆");
        assertEquals(35000,first.getIntValue("budget"));assertEquals(3000,first.getIntValue("reserve"));
        assertEquals(32,first.getIntValue("guests"));assertEquals("杭州",first.get("city"));
        assertFalse(first.getBooleanValue("includeLedger"));assertTrue(first.getBooleanValue("allDay"));
        assertTrue(first.getBooleanValue("rings"));assertFalse(first.getBooleanValue("car"));
        var reverse=CustomerAssistant.preferences(actor,first,object(),"含婚车，婚戒自备");
        assertTrue(reverse.getBooleanValue("car"));assertFalse(reverse.getBooleanValue("rings"));
        var again=CustomerAssistant.preferences(actor,reverse,object(),"含对戒 礼车我们自行准备，婚车自备");
        assertTrue(again.getBooleanValue("rings"));assertFalse(again.getBooleanValue("car"));
        var next=CustomerAssistant.preferences(actor,first,object("guests",4),"再来四位，婚期推迟一周");
        assertEquals(36,next.getIntValue("guests"));assertEquals(today().plusDays(27).toString(),next.get("eventDate"));
        assertFalse(next.getBooleanValue("includeLedger"));
        assertEquals("plan",CustomerAssistant.intent("用有效优惠帮我生成整套婚礼计划","offer"));
        assertEquals("offer",CustomerAssistant.intent("最近有什么优惠活动？","plan"));
        assertEquals("search",CustomerAssistant.intent("推荐两辆婚车，5小时60公里",""));
        var blank=CustomerAssistant.preferences(actor,object("eventDate","","budget","","city",""),object(),"");
        for(String key:List.of("eventDate","budget","city"))assertEquals("",blank.get(key));
        assertThrows(IllegalArgumentException.class,()->CustomerAssistant.preferences(actor,object("guests",5001),object(),""));
        assertThrows(IllegalArgumentException.class,()->CustomerAssistant.preferences(actor,object(),object(),"改到2028年2月31日"));
    }
    @Test void precisePromotionWindowsAndPackageOnly() {
        var p=new Promotion();p.current=true;p.merchantId=7;p.planNo=2;p.promotionId="promo";
        p.orderStart=LocalDate.of(2027,4,1);p.orderEnd=p.orderStart.withDayOfMonth(30);
        p.eventStart=LocalDate.of(2027,5,1);p.eventEnd=p.eventStart.withDayOfMonth(31);p.exclusions="2027-05-20";
        p.discount=BigDecimal.valueOf(300);p.originalPrice=BigDecimal.valueOf(3980);
        assertTrue(p.available(p.orderStart,p.eventStart));assertTrue(p.available(p.orderEnd,p.eventEnd));
        assertFalse(p.available(p.orderStart.minusDays(1),p.eventStart));
        assertFalse(p.available(p.orderEnd.plusDays(1),p.eventEnd));
        assertFalse(p.available(p.orderEnd,p.eventStart.plusDays(19)));
        assertFalse(p.available(p.orderStart,null));
        assertNull(PromotionService.eligible(List.of(p),7,1,p.orderStart,p.eventStart));
        assertNull(PromotionService.eligible(List.of(p),8,2,p.orderStart,p.eventStart));
        assertEquals(3680,PromotionService.quote(p.originalPrice,p).getIntValue("price"));
        assertThrows(IllegalArgumentException.class,()->PromotionService.quote(BigDecimal.valueOf(5000),p));
        p.current=false;assertFalse(p.available(p.orderStart,p.eventStart));
    }
    @Test void budgetAndReserveMustBeGroundedInTheCustomersOwnNumbers() {
        for(var raw:List.of("预算六万元","6 万块钱预算","我只有六万","总预算6w","预算60,000元","六万，午宴",
                "预算６万元","我想要六万元的婚礼，摄影优先","婚礼预算6万32人","预算六万32人","用6万元办婚礼",
                "6万以内，午宴，品质升级","六万元封顶","预算只有6万","一共不超过六万","整场控制在60,000元以内")){
            var p=CustomerAssistant.preferences(new UserInfo(),object("budget",75000),object("budget",120000),raw);
            assertEquals(60000,p.getIntValue("budget"),raw);
        }
        assertEquals(120000,PlanPreferences.budget("预算十二万").intValueExact());
        assertEquals(65000,PlanPreferences.budget("预算六万五千").intValueExact());
        assertEquals(35000,PlanPreferences.budget("三万五的预算").intValueExact());
        assertEquals(65000,PlanPreferences.budget("预算6万5").intValueExact());
        assertEquals(3000,PlanPreferences.reserve("六万，预留三千").intValueExact());
        assertEquals(1000,PlanPreferences.saving("摄影不变，再省一千").intValueExact());
        for(String message:List.of("摄影预算5000","婚车的预算3千","甜品预算2000","礼服从简","再省一千","省下的钱留给布置",
                "摄影1万以内","摄影一万的预算","1万以内的摄影","一共32人，整场婚礼8小时")){
            var p=CustomerAssistant.preferences(new UserInfo(),object("budget",60000,"reserve",3000),object("budget",5000,"reserve",80),message);
            assertEquals(60000,p.getIntValue("budget"),message);
            assertEquals(3000,p.getIntValue("reserve"),message);
        }
    }
    @Test void spokenItemLimitsAndWholeWeddingCeilingsRemainIndependent(){
        var p=CustomerAssistant.preferences(new UserInfo(),object(),object(),"6万以内，摄影1万以内，礼服五千元封顶，花艺合计尽量控制在4千");
        assertEquals(60000,p.getIntValue("budget"));
        var caps=p.getJSONObject("limits");
        assertEquals(10000,caps.getIntValue("摄影摄像"));assertEquals(5000,caps.getIntValue("礼服"));
        assertEquals(4000,caps.getIntValue("花艺布置"));
        assertEquals("plan",CustomerAssistant.intent("拍摄8000元以内","advice"));
        var next=CustomerAssistant.preferences(new UserInfo(),p,object(),"解除摄影上限，礼服不设上限");
        assertEquals(Set.of("花艺布置"),next.getJSONObject("limits").keySet());
        assertEquals(60000,next.getIntValue("budget"));
        var again=CustomerAssistant.preferences(new UserInfo(),next,object(),"想要八千元以内的摄影");
        assertEquals(8000,again.getJSONObject("limits").getIntValue("摄影摄像"));
        assertEquals(60000,again.getIntValue("budget"));
    }
    @Test void fullPlanAmountsCanPrecedeTheWordPlanWithoutOverwritingItemLimits(){
        for(String q:List.of("帮我写出一整套20万的方案","给我一套二十万元的婚礼方案","做个 20 W 的方案",
                "帮我出一套 ￥200,000 元方案","20万左右的婚礼策划方案","来一套２０万的方案")){
            assertEquals(200000,PlanPreferences.budget(q).intValueExact(),q);
            assertEquals("plan",CustomerAssistant.intent(q,"advice"),q);
        }
        assertTrue(PlanPreferences.freshPlan("帮我写出一整套20万的方案"));
        assertFalse(PlanPreferences.freshPlan("沿用上一版，帮我写出一整套20万的方案"));
        for(String q:List.of("摄影1万的方案","礼服一套5000元的方案","婚车5000的方案","预留2万的方案","再省1万的方案","20万的摄影方案")){
            assertNull(PlanPreferences.budget(q),q);
        }
        assertEquals("advice",CustomerAssistant.intent("20万的婚礼方案够不够？","advice"));
        var user=new UserInfo();user.setCity("南京");user.setBudget(BigDecimal.valueOf(80000));user.setWeddingDate(today().plusDays(200));
        var p=CustomerAssistant.preferences(user,object(),object("budget",60000,"guests",32,"city","杭州","style","茶园午宴",
                "eventDate",today().plusDays(100).toString(),"reserve",3000),"帮我写出一整套20万的方案");
        assertEquals(200000,p.getIntValue("budget"));assertEquals("南京",p.get("city"));
        assertEquals(user.getWeddingDate().toString(),p.get("eventDate"));
        assertFalse(p.containsKey("guests")||p.containsKey("style")||p.containsKey("reserve"));
    }
    private static WeddingPlanner.Option option(long merchant,int no,int price,String summary){
        var shop=new Merchant();shop.setId(merchant);shop.setName("测试工作室");
        var plan=new ServicePlan();plan.setPlanNo(no);plan.setPrice(BigDecimal.valueOf(price));
        plan.setTitle("套餐"+no);plan.setSummary(summary);
        return new WeddingPlanner.Option(shop,plan,null);
    }
    @Test void spendingMoreIsNotEvidenceOfBetterService() {
        var original=option(1,1,6000,"双机位 · 8 小时 · 精修 80 张");
        var expensive=option(1,3,18000,"双机位 · 8 小时 · 精修 80 张，不含当晚预告，仪式记录需加价");
        var slot=new PlanOptimizer.Slot("摄影摄像",List.of(expensive,original),false,"");
        var normal=PlanOptimizer.choose(List.of(slot),object(),Map.of(),new BigDecimal("60000"));
        assertSame(original,normal.economy().items().get(0).option());
        assertSame(normal.economy(),normal.premium());
        var improved=option(1,2,6000,"三机位 · 12 小时 · 精修 120 张");
        slot=new PlanOptimizer.Slot("摄影摄像",List.of(original,improved),false,"");
        assertSame(improved,PlanOptimizer.choose(List.of(slot),object(),Map.of(),null).economy().items().get(0).option());
        var fixed=new PlanOptimizer.Slot("摄影摄像",slot.options(),false,"1:1");
        assertSame(original,PlanOptimizer.choose(List.of(fixed),object(),Map.of(),BigDecimal.TEN).economy().items().get(0).option());
    }
    @Test void optimizerComparesCombinationsAndDoesNotUseOneMerchantTwice(){
        var shared=option(1,1,1000,"双机位 · 8 小时");
        var other=option(2,1,1200,"双机位 · 8 小时");
        var required=option(1,2,600,"含彩排");
        var extra=option(3,1,500,"36 份");
        var slots=List.of(new PlanOptimizer.Slot("摄影摄像",List.of(shared,other),false,""),
                new PlanOptimizer.Slot("仪式主持",List.of(required),false,""),
                new PlanOptimizer.Slot("甜品",List.of(extra),true,""));
        var tiers=PlanOptimizer.choose(slots,object(),Map.of(),BigDecimal.valueOf(2300));
        assertFalse(tiers.incomplete());
        assertEquals(1800,tiers.economy().cost().intValueExact());
        assertEquals(2,tiers.economy().items().size());assertEquals(3,tiers.premium().items().size());
        assertEquals(2300,tiers.premium().cost().intValueExact());
        assertEquals(3,tiers.premium().items().stream().map(i->i.option().shop().getId()).distinct().count());
        var paid=PlanOptimizer.choose(slots,object(),Map.of(2L,BigDecimal.valueOf(1600)),BigDecimal.valueOf(1100));
        assertEquals(600,paid.economy().cost().intValueExact());
        assertEquals(1100,paid.premium().cost().intValueExact());
        var missing=new ArrayList<>(slots);
        missing.add(new PlanOptimizer.Slot("婚车",List.of(),false,""));
        var partial=PlanOptimizer.choose(missing,object(),Map.of(),BigDecimal.valueOf(5000));
        assertTrue(partial.incomplete());assertSame(partial.economy(),partial.premium());
    }
    @Test void aPriorityShiftsTheUpgradeAndEconomizingCapsTheCategory(){
        var slots=List.of(new PlanOptimizer.Slot("摄影摄像",List.of(option(1,1,1000,"8 小时"),option(1,2,2000,"12 小时")),false,""),
                new PlanOptimizer.Slot("仪式主持",List.of(option(2,1,500,"基础"),option(2,2,1500,"含彩排，访谈")),false,""));
        var p=object("priorities",JSONArray.of("摄影摄像"));
        var focused=PlanOptimizer.choose(slots,p,Map.of(),BigDecimal.valueOf(2500));
        assertEquals(2,focused.premium().items().get(0).option().no());
        assertEquals(1,focused.premium().items().get(1).option().no());
        var standard=PlanOptimizer.choose(slots,object(),Map.of(),BigDecimal.valueOf(2500));
        assertEquals(2,standard.premium().items().get(1).option().no());
        var basic=PlanOptimizer.choose(slots,object("economize",JSONArray.of("摄影摄像")),Map.of(),BigDecimal.valueOf(5000));
        assertEquals(1,basic.premium().items().get(0).option().no());
    }
    @Test void prioritySavingsAndExclusionsCanChangeIndependentlyBetweenTurns() {
        var actor=new UserInfo();
        var first=CustomerAssistant.preferences(actor,object(),object(),"摄影和花艺优先，礼服从简，甜品和回礼都不需要，婚车自备");
        assertEquals(JSONArray.of("摄影摄像","花艺布置"),first.get("priorities"));
        assertEquals(JSONArray.of("礼服"),first.get("economize"));
        assertTrue(array(first,"omit").containsAll(List.of("甜品","回礼","婚车")));
        var next=CustomerAssistant.preferences(actor,first,object(),"加回回礼，含婚车，也想重点升级妆造");
        assertTrue(next.getBooleanValue("car"));assertEquals(JSONArray.of("甜品"),next.get("omit"));
        assertEquals(JSONArray.of("回礼"),next.get("required"));
        assertTrue(array(next,"priorities").containsAll(List.of("摄影摄像","花艺布置","妆造")));
        var simple=CustomerAssistant.preferences(actor,next,object(),"摄影优先礼服从简，妆造从简，不需要甜品和回礼");
        assertEquals(JSONArray.of("摄影摄像"),simple.get("priorities"));
        assertTrue(array(simple,"economize").containsAll(List.of("礼服","妆造")));
        assertTrue(array(simple,"omit").containsAll(List.of("甜品","回礼")));
        assertTrue(array(simple,"required").isEmpty());
        var noFocus=CustomerAssistant.preferences(actor,simple,object("priorities",JSONArray.of("摄影摄像")),"取消摄影优先");
        assertTrue(array(noFocus,"priorities").isEmpty());
        assertFalse(array(noFocus,"omit").contains("摄影摄像"));
        assertTrue(array(CustomerAssistant.preferences(actor,noFocus,object(),"取消偏好"),"economize").isEmpty());
        assertEquals("plan",CustomerAssistant.intent("总预算6万，摄影和花艺优先","search"));
        assertEquals("offer",CustomerAssistant.intent("优先查近期摄影优惠","plan"));
        assertEquals("search",CustomerAssistant.intent("哪个摄影套餐性价比最高？","plan"));
        assertEquals("summary",CustomerAssistant.intent("优先总结筹备进度","plan"));
    }
    @Test void photoMinimumsAreIndependentFromTheCarAndCanBeRemoved(){
        var v=CustomerAssistant.preferences(new UserInfo(),object(),object(),
                "摄影至少12小时，要三机位，精修不少于120张，婚车要两辆，5小时60公里");
        assertEquals(5,v.getIntValue("hours"));assertEquals(2,v.getIntValue("cars"));assertTrue(v.getBooleanValue("car"));
        assertTrue(PlanPreferences.meetsPhotoRequirements(v,"三机位，12 小时，精修 120 张"));
        assertFalse(PlanPreferences.meetsPhotoRequirements(v,"双机位，12 小时，精修 120 张"));
        assertFalse(PlanPreferences.meetsPhotoRequirements(v,"四机位，8 小时，精修 120 张"));
        assertFalse(PlanPreferences.meetsPhotoRequirements(v,"四机位，14 小时，精修 100 张"));
        var next=CustomerAssistant.preferences(new UserInfo(),v,object(),"取消摄影要求，摄影和花艺优先，其余从简");
        assertTrue(next.getJSONObject("photoNeeds").isEmpty());assertFalse(array(next,"omit").contains("摄影摄像"));
        assertTrue(array(next,"economize").containsAll(List.of("礼服","甜品","妆造","回礼","婚车")));
        assertFalse(array(next,"economize").contains("摄影摄像"));
    }
    private JSONObject profile(boolean enabled) {
        return object("contact","测试店铺","phone","00000000","address","杭州","revision",2,
                "templates",JSONArray.of(object("name","复古婚车","category","婚车租赁","scope","单车 4 小时 50 公里",
                        "price",2380,"automatic",enabled)));
    }
    private JSONObject car() {return object("name","复古墨绿礼车","category","婚车租赁","copy","白花与缎带点亮墨绿车身","description","湖畔复古婚车");}
    @Test void oneAuthorizedTemplateCanPublishWithoutAnotherForm() {
        var request=object("profileVersion",2);
        var d=MerchantAssistant.prepare(profile(true),request,car());
        assertTrue(d.getBooleanValue("canPublish"));assertEquals("单车 4 小时 50 公里",d.get("scope"));
        assertEquals(2380,d.getIntValue("price"));assertEquals("00000000",d.get("phone"));
        assertFalse(MerchantAssistant.prepare(profile(false),request,car()).getBooleanValue("canPublish"));
        assertFalse(MerchantAssistant.prepare(profile(true),object("profileVersion",1),car()).getBooleanValue("canPublish"));
        var two=profile(true);two.getJSONArray("templates").add(profile(true).getJSONArray("templates").get(0));
        assertFalse(MerchantAssistant.prepare(two,request,car()).getBooleanValue("canPublish"));
    }
    @Test void manualCategoryAmbiguityAndPosterNeedReview() {
        var raw=object("profileVersion",2);
        var ai=car();ai.put("ambiguous",true);ai.put("candidates",JSONArray.of("花艺布置","婚礼场地","外部分类"));
        var d=MerchantAssistant.prepare(profile(true),raw,ai);
        assertEquals("",d.getString("category"));assertFalse(d.getBooleanValue("canPublish"));
        assertFalse(d.getJSONArray("candidates").contains("外部分类"));
        raw.put("category","摄影摄像");
        assertEquals("摄影摄像",MerchantAssistant.prepare(profile(true),raw,ai).get("category"));
        var poster=car();poster.put("poster",true);poster.put("price",3980);poster.put("sensitive",true);poster.put("phone","11111111");
        var check=MerchantAssistant.prepare(profile(true),object("profileVersion",2),poster);
        assertFalse(check.getBooleanValue("canPublish"));assertEquals("00000000",check.get("phone"));
        poster.put("warning","定金或起价，不能核定总价");
        assertFalse(MerchantAssistant.prepare(profile(true),raw,poster).containsKey("price"));
        assertThrows(IllegalArgumentException.class,()->MerchantAssistant.validateImage("data:image/jpeg;base64,AA=="));
    }
    @Test void ordinaryPhotosCannotInventDeliveryOrPrice() {
        var fruit=object("category","婚礼甜品","name","花园果挞","copy","保证免费配送36份","scope","含芝士馅料","poster",false);
        var d=MerchantAssistant.prepare(profile(true),object("profileVersion",2),fruit);
        assertEquals("",d.get("scope"));assertEquals("",d.get("copy"));assertFalse(d.containsKey("price"));
        assertFalse(d.getBooleanValue("canPublish"));
        var impersonation=car();impersonation.put("automatic",true);impersonation.put("owner",77);
        var guarded=MerchantAssistant.prepare(profile(false),object("profileVersion",2),impersonation);
        assertFalse(guarded.getBooleanValue("canPublish"));assertFalse(guarded.containsKey("owner"));
    }
    @Test void deltasCountActualChangesAndZeroBasis() {
        assertEquals("增加 2 笔（25%）",AdminAssistant.change(BigDecimal.TEN,BigDecimal.valueOf(8)," 笔"));
        assertEquals("增加 600 元（10%）",AdminAssistant.change(BigDecimal.valueOf(6600),BigDecimal.valueOf(6000)," 元"));
        assertFalse(AdminAssistant.change(BigDecimal.ONE,BigDecimal.ZERO," 笔").contains("%"));
        assertEquals("与前期持平",AdminAssistant.change(BigDecimal.ZERO,BigDecimal.ZERO," 元"));
    }
    @Test void diagnosticsDeduplicateAndCorrelateWithoutGuessingUsers() {
        List<Map<String,Object>> events=new ArrayList<>();
        for(int i=0;i<3;i++)events.add(object("eventkey","error"+i,"intentkey",i<2?"R1":"R2",
                "kind","数据库不可用","route","Booking.add","timekey",today().atTime(10,i)));
        events.add(events.get(0));events.add(object("eventkey","ok","intentkey","R1","kind","提交成功","route","Booking.add"));
        for(int i=0;i<8;i++)events.add(object("eventkey","v"+i,"kind","表单校验","route","Booking.add"));
        events.add(object("eventkey","denied","kind","身份校验","route","AssistantController.shop"));
        var report=IncidentJournal.summarize(events);
        assertEquals(3,report.getIntValue("errors"));assertEquals(1,report.getJSONArray("groups").size());
        assertEquals(2,report.getIntValue("intents"));assertEquals(1,report.getIntValue("recovered"));
        assertEquals(1,report.getIntValue("unresolved"));assertEquals(8,report.getIntValue("validation"));
        assertEquals(1,report.getIntValue("auth"));assertFalse(report.toJSONString().contains("R1"));
    }
}
