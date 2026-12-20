package com.xf.service;

import com.xf.entity.*;
import com.xf.mapper.MerchantMapper;
import com.xf.mapper.AssistantMapper;
import com.xf.service.assistant.PromotionService;
import com.xf.service.assistant.AssistantData;
import com.alibaba.fastjson2.JSONObject;
import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import java.math.*;
import java.time.*;
import java.util.*;

import static com.xf.service.WeddingStore.*;

/** 活动和档期都属于一项具体服务。报价、下单和本地推荐共用同一计价函数。 */
@Service
@Transactional
public class MarketService {
    private final WeddingStore db;
    private final MerchantMapper merchants;
    private final MerchantService catalog;

    private final AssistantMapper assistant;
    public MarketService(WeddingStore db,MerchantMapper merchants,MerchantService catalog,AssistantMapper assistant) {
        this.assistant=assistant;
        this.db=db;
        this.merchants=merchants;
        this.catalog=catalog;
    }
    public record Quote(BigDecimal original,BigDecimal discount,BigDecimal payable,long campaignId,String title,
                        String promotionId,String rule) {
        public JSONObject assistantPrice() {
            var result=AssistantData.object("original",original,"price",payable,"discount",discount);
            if (!promotionId.isBlank()) result.put("promotionId",promotionId);
            if (campaignId>0) result.put("campaignId",campaignId);
            if (!rule.isBlank()) result.put("rule",rule);
            return result;
        }
    }

    private Merchant manageable(UserInfo actor,long id) {
        var m=merchants.lockPlatform(id);
        Check.require(m!=null && (actor.isAdmin() || actor.isMerchant() && actor.getId().equals(m.getUserId())),
                "只能管理本店服务");
        return m;
    }
    private static final String CAMPAIGNS = """
        SELECT c.*,m.name AS merchant_name,m.category,
            CASE WHEN c.plan_no=0 THEN '全部方案' ELSE s.title END AS plan_title,
            CASE WHEN c.plan_no=0 THEN m.price ELSE m.price+s.extra END AS list_price,
            CASE WHEN LEFT(m.image,5)='data:' THEN 'custom' ELSE m.image END AS image
        FROM campaign c JOIN merchant m ON m.id=c.merchant_id
        JOIN userProfile p ON p.userId=m.userId LEFT JOIN merchantPublication pub ON pub.merchantId=m.id
        LEFT JOIN merchantPlan s ON s.merchantId=m.id AND s.planNo=c.plan_no AND s.revision=c.revision
        """;
    private static final String OPEN = """
        WHERE c.enabled=TRUE AND m.status='已合作' AND p.enabled=TRUE
          AND (p.roleCode='ADMIN' OR (p.roleCode='MERCHANT' AND pub.published=TRUE))
          AND (c.plan_no=0 OR s.planNo IS NOT NULL)
          AND c.starts_on<=? AND c.ends_on>=? AND c.service_to>=?
        """;
    @Transactional(readOnly=true)
    public List<Map<String,Object>> offers(UserInfo actor) {
        LocalDate today=LocalDate.now();
        if (actor.isCustomer()) return publishedOffers(actor,today,today);
        return actor.isAdmin()?db.list(CAMPAIGNS+" ORDER BY c.id DESC"):
                db.list(CAMPAIGNS+" WHERE m.userId=? ORDER BY c.id DESC",actor.getId());
    }

    /** 助手只展示已开放或未来一周开始的公开活动。管理列表仍可查看已停用和过期的记录。 */
    @Transactional(readOnly=true)
    public List<Map<String,Object>> recentOffers(UserInfo actor) {
        var today=AssistantData.today();
        return publishedOffers(actor,today,today.plusDays(7));
    }
    private List<Map<String,Object>> publishedOffers(UserInfo actor,LocalDate today,LocalDate through) {
        var rows=actor.isMerchant()
                ?db.list(CAMPAIGNS+OPEN+" AND m.userId=? ORDER BY c.ends_on,c.id DESC",through,today,today,actor.getId())
                :db.list(CAMPAIGNS+OPEN+" ORDER BY c.ends_on,c.id DESC",through,today,today);
        if (actor.isCustomer()) {
            var prior=priorOrders(actor.getId());
            rows.removeIf(c->flag(c.get("firstOnly")) && prior.contains(num(c,"merchantId")));
        }
        for (var p:assistant.offers(actor.isMerchant()?actor.getId():null,null)) {
            if (!p.current || through.isBefore(p.orderStart) || today.isAfter(p.orderEnd) || p.eventEnd.isBefore(today)) continue;
            // 套餐限时立减来自商家助手，与优惠中心活动共享客户入口和预约核价。
            var row=new LinkedHashMap<String,Object>();
            row.put("id","promo-"+p.promotionId);
            row.put("merchantId",p.merchantId);
            row.put("merchantName",p.name);
            row.put("category",p.category);
            row.put("planNo",p.planNo);
            row.put("planTitle",p.planNo==0?"单项服务":p.title);
            row.put("title","套餐限时立减");
            row.put("image",p.image);
            row.put("startsOn",p.orderStart);
            row.put("endsOn",p.orderEnd);
            row.put("serviceFrom",p.eventStart);
            row.put("serviceTo",p.eventEnd);
            row.put("excluded",p.exclusions);
            row.put("benefit",p.discount);
            row.put("minDays",0);
            row.put("modeCode","REDUCE");
            rows.add(row);
        }
        rows.sort(Comparator.comparing(c->(LocalDate)c.get("endsOn")));
        return rows;
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> services(UserInfo actor) {
        Check.require(actor.isMerchant()||actor.isAdmin(),"无法管理店铺");
        return db.list("""
            SELECT m.id,m.name,m.category,m.price,m.status,pub.published
            FROM merchant m JOIN userProfile p ON p.userId=m.userId
            LEFT JOIN merchantPublication pub ON pub.merchantId=m.id
            WHERE p.roleCode IN ('ADMIN','MERCHANT') AND (m.userId=? OR ?=1) ORDER BY m.id DESC
            """,actor.getId(),actor.isAdmin()?1:0);
    }
    public long create(UserInfo actor,WeddingForm f) {
        Merchant m=manageable(actor,f.id("merchantId"));
        int planNo=f.orZero("planNo",3);
        String revision="";
        BigDecimal price=m.getPrice();
        if (planNo!=0) {
            var plan=merchants.plans(List.of(m.getId())).stream().filter(p->p.getPlanNo()==planNo).findFirst();
            Check.require(plan.isPresent() && Objects.equals(plan.get().getRevision(),f.value("revision")),"方案已经更新，请重新选择");
            revision=plan.get().getRevision();
            price=plan.get().getPrice();
        }
        String title=f.text("title","活动名称",60);
        String mode=f.choice("mode","REDUCE","PERCENT");
        BigDecimal benefit=f.money("benefit",false), threshold=f.money("threshold",true);
        if (mode.equals("PERCENT")) Check.require(benefit.compareTo(BigDecimal.valueOf(100))<0,"减免比例必须小于 100%");
        else Check.require(benefit.compareTo(price.max(threshold))<0,"立减金额应低于适用订单金额");
        LocalDate start=f.day("start"),end=f.day("end"),from=f.day("from"),to=f.day("to");
        int lead=f.orZero("lead",730);
        Check.require(!end.isBefore(LocalDate.now()) && !end.isBefore(start) && !to.isBefore(from)
                && !to.isBefore(start.plusDays(lead)) && !to.isBefore(LocalDate.now().plusDays(lead)),
                "请核对活动期、提前预订天数和适用服务日");
        long id=db.insert("""
            INSERT INTO campaign(merchant_id,plan_no,revision,title,mode_code,benefit,threshold_fee,
            starts_on,ends_on,service_from,service_to,min_days,first_only) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,m.getId(),planNo,revision,title,mode,benefit,threshold,start,end,from,to,lead,f.on("firstOnly"));
        if (!Boolean.FALSE.equals(m.getPublished()) && "已合作".equals(m.getStatus()))
            db.write("""
                INSERT INTO inbox_message(user_id,subject,body,page_code)
                SELECT userId,'收藏服务有新活动',?,'deals' FROM merchantFavorite WHERE merchantId=?
                """,m.getName()+" · "+title+"，可在优惠中心核对适用日期。",m.getId());
        return id;
    }
    public void toggle(UserInfo actor,WeddingForm f) {
        long id=f.id("id");
        long merchantId=num(db.one("SELECT merchant_id FROM campaign WHERE id=?",id),"merchantId");
        manageable(actor,merchantId);
        changed(db.write("UPDATE campaign SET enabled=? WHERE id=? AND enabled<>?",f.on("enabled"),id,f.on("enabled")));
    }

    private Set<Long> priorOrders(long user) {
        Set<Long> ids=new HashSet<>();
        for (var row: db.list("""
          SELECT DISTINCT merchantId AS merchant_id FROM booking WHERE userId=? AND merchantId IS NOT NULL
          AND status IN ('已确认','已完成','待审核')
          """,user)) ids.add(num(row,"merchantId"));
        return ids;
    }
    public record Rates(List<Map<String,Object>> offers,Set<Long> prior,List<Promotion> promotions) {}
    @Transactional(readOnly=true)
    public Rates rates(long user, LocalDate day) {
        var today=LocalDate.now();
        var offers=db.list("""
                SELECT * FROM campaign WHERE enabled=TRUE AND ? BETWEEN starts_on AND ends_on
                AND ? BETWEEN service_from AND service_to ORDER BY id
                """,today,day);
        return new Rates(offers,offers.isEmpty()?Set.of():priorOrders(user),assistant.offers(null,null));
    }
    @Transactional(propagation=Propagation.SUPPORTS,readOnly=true)
    public Quote calculate(Rates rates,Merchant m,ServicePlan plan,LocalDate date) {
        BigDecimal original=plan==null?m.getPrice():plan.getPrice();
        return calculate(rates,m.getId(),plan==null?0:plan.getPlanNo(),plan==null?"":plan.getRevision(),original,date);
    }

    @Transactional(propagation=Propagation.SUPPORTS,readOnly=true)
    public Quote calculate(Rates rates,long merchantId,int planNo,String revision,BigDecimal original,LocalDate date) {
        Quote best=new Quote(original,BigDecimal.ZERO,original,0,"","","");
        // 两种活动不叠加。减免相同时优先使用指定套餐的限时立减，核价和落单共用此顺序。
        var promotion=PromotionService.eligible(rates.promotions(),merchantId,planNo,LocalDate.now(),date);
        if (promotion!=null && original.compareTo(promotion.originalPrice)==0) {
            best=new Quote(original,promotion.discount,original.subtract(promotion.discount),0,
                    "套餐限时立减",promotion.promotionId,promotion.rule());
        }
        for (var c:rates.offers()) {
            if (num(c,"merchantId")!=merchantId || date.isBefore(LocalDate.now().plusDays(num(c,"minDays")))) continue;
            if (flag(c.get("firstOnly")) && rates.prior().contains(merchantId)) continue;
            if (num(c,"planNo")!=0 && (planNo==0 || num(c,"planNo")!=planNo ||
                    !Objects.equals(revision,c.get("revision")))) continue;
            if (original.compareTo((BigDecimal)c.get("thresholdFee"))<0) continue;
            BigDecimal discount=(BigDecimal)c.get("benefit");
            if ("PERCENT".equals(c.get("modeCode"))) discount=original.multiply(discount).movePointLeft(2)
                    .setScale(2,RoundingMode.HALF_UP);
            if (discount.compareTo(original)<0 && discount.compareTo(best.discount())>0)
                best=new Quote(original,discount,original.subtract(discount),num(c,"id"),(String)c.get("title"),"",
                        c.get("startsOn")+" 至 "+c.get("endsOn")+" 下单，"+c.get("serviceFrom")+" 至 "+c.get("serviceTo")+" 服务"
                        +(num(c,"minDays")>0?"，提前至少 "+c.get("minDays")+" 天":"")
                        +(flag(c.get("firstOnly"))?"，仅限首次预约本服务":"")
                        +(((BigDecimal)c.get("thresholdFee")).signum()>0?"，满 "+c.get("thresholdFee")+" 元":"")
                        +"，减 "+c.get("benefit")+("PERCENT".equals(c.get("modeCode"))?"%":" 元")+"，不叠加。");
        }
        return best;
    }
    @Transactional(readOnly=true)
    public Quote quote(long user,long id,int planNo,LocalDate day) {
        Check.require(day!=null && !day.isBefore(LocalDate.now()) && day.getYear()<=9999,"请先选择服务日期");
        var m=catalog.getById(user,id);
        Check.require(m.isPlatform() && "已合作".equals(m.getStatus()),"服务已暂停预约");
        var plan=m.getPlans().stream().filter(p->p.getPlanNo()==planNo).findFirst().orElse(null);
        Check.require(plan!=null || (planNo==0 && m.getPlans().isEmpty()),"方案已更新，请刷新");
        return calculate(rates(user,day),m,plan,day);
    }

    // 核对容量时调用方已持有商家行锁。管理员通过后到客户确认前也要占用名额。
    private int taken(long id, LocalDate day) {
        return db.count("""
            SELECT COUNT(*) FROM booking b LEFT JOIN fulfillment f ON f.booking_id=b.id
            WHERE b.merchantId=? AND b.eventDate=? AND (b.status IN ('已确认','已完成')
            OR (b.status='待审核' AND f.step_code='CUSTOMER'))
            """,id,day);
    }
    public void checkCapacity(long id, LocalDate day) {
        var row=db.find("SELECT capacity FROM service_calendar WHERE merchant_id=? AND served_on=?",id,day);
        int capacity=row==null?1:(int)num(row,"capacity");
        Check.require(capacity>0,"商家已关闭该日期的预约");
        Check.require(taken(id,day)<capacity,"该日期已被预订，请选择其他日期");
    }
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public void calendar(UserInfo actor,WeddingForm f) {
        long id=f.id("merchantId");
        manageable(actor,id);
        LocalDate day=f.day("day");
        Check.require(!day.isBefore(LocalDate.now()),"只能设置今天及以后的档期");
        int capacity=f.number("capacity",0,100);
        Check.require(capacity>=taken(id,day),"容量不能小于已预留的订单数");
        db.write("DELETE FROM service_calendar WHERE merchant_id=? AND served_on=?",id,day);
        if (capacity!=1) db.write("INSERT INTO service_calendar(merchant_id,served_on,capacity) VALUES(?,?,?)",id,day,capacity);
    }

    @Transactional(readOnly=true)
    public Map<String,Object> shop(UserInfo actor) {
        long uid=actor.getId();
        var orders=db.list("""
            SELECT b.id,b.createdAt AS created_at,b.merchantName AS merchant_name,b.eventDate AS event_date,b.status,b.price,b.received,
            b.merchantId AS merchant_id,b.userId AS customer_id,
            b.notes,b.reply,b.versionNo AS version_no,bp.title AS plan_title,f.step_code,f.proposed_price,
            f.seller_note,f.list_price,f.discount,f.offer_title,
            CASE WHEN b.status='已确认' THEN b.contactName ELSE '' END AS contact_name,
            CASE WHEN b.status='已确认' THEN b.phone ELSE '' END AS phone
            FROM fulfillment f JOIN booking b ON b.id=f.booking_id LEFT JOIN bookingPlan bp ON bp.bookingId=b.id
            WHERE f.seller_id=? ORDER BY b.id DESC
            """,uid);
        var calendar=db.list("""
            SELECT c.merchant_id,m.name,c.served_on,c.capacity FROM service_calendar c
            JOIN merchant m ON m.id=c.merchant_id WHERE m.userId=? AND c.served_on>=? ORDER BY c.served_on
            """,uid,LocalDate.now());
        // 现存旧订单也计入余量，只给店铺返回聚合数量。
        var reservations=db.list("""
            SELECT b.merchantId AS merchant_id,b.eventDate AS event_date,COUNT(*) AS taken
            FROM booking b JOIN merchant m ON m.id=b.merchantId LEFT JOIN fulfillment f ON f.booking_id=b.id
            WHERE m.userId=? AND b.eventDate>=? AND (b.status IN ('已确认','已完成')
                OR (b.status='待审核' AND f.step_code='CUSTOMER'))
            GROUP BY b.merchantId,b.eventDate
            """,uid,LocalDate.now());
        var start=YearMonth.now().atDay(1);
        var monthly=db.one("""
            SELECT COALESCE(SUM(p.amount),0) AS receipts FROM bookingPayment p
            JOIN fulfillment f ON p.bookingId=f.booking_id WHERE f.seller_id=? AND p.paidOn>=? AND p.paidOn<?
            """,uid,start,start.plusMonths(1));
        return Map.of("orders",orders,"calendar",calendar,"reservations",reservations,"services",services(actor),"receipts",monthly.get("receipts"));
    }
}
