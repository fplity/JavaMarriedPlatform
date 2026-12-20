package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONObject;
import com.xf.entity.*;
import com.xf.mapper.AssistantMapper;
import com.xf.mapper.MerchantMapper;
import com.xf.service.MarketService;
import com.xf.util.Check;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import static com.xf.service.assistant.AssistantData.*;

/** 一个套餐同一时间只有一条活动。下单时由 BookingService 持有商家锁再核价。 */
@Service
public class PromotionService {
    private final AssistantMapper db;
    private final MerchantMapper shops;
    private final MarketService market;
    public PromotionService(AssistantMapper db,MerchantMapper shops,MarketService market) {
        this.db=db; this.shops=shops; this.market=market;
    }
    /** 回执只保留摘要。相同操作编号若被用于另一日期、套餐或联系人，必须重新确认。 */
    public static String bookingSignature(Booking b) {
        return digest(com.alibaba.fastjson2.JSON.toJSONString(Arrays.asList(b.getMerchantId(),b.getEventDate(),
                b.getPlanNo(),b.getPlanRevision(),b.getPrice()==null?null:b.getPrice().stripTrailingZeros().toPlainString(),
                Objects.toString(b.getPromotionId(),""),b.getContactName(),b.getPhone(),Objects.toString(b.getNotes(),""))));
    }
    public static Promotion eligible(List<Promotion> list, long id, int plan, LocalDate placed, LocalDate event) {
        for (var p:list) if (p.merchantId==id && p.planNo==plan && p.available(placed,event)) return p;
        return null;
    }
    public static JSONObject quote(BigDecimal price,Promotion offer) {
        var result=object("original",price,"price",price,"discount",BigDecimal.ZERO);
        if (offer!=null) {
            Check.require(price.compareTo(offer.originalPrice)==0,"原价已变，请重新查看报价");
            result.put("price",price.subtract(offer.discount));
            result.put("discount",offer.discount);
            result.put("promotionId",offer.promotionId);
            result.put("rule",offer.rule());
        }
        return result;
    }
    @Transactional(readOnly=true)
    public JSONObject preview(long owner,long id,int plan,LocalDate event) {
        return market.quote(owner,id,plan,event).assistantPrice();
    }
    public void snapshot(long orderId,Promotion offer) {
        if(offer!=null) Check.updated(db.savePrice(orderId,offer,offer.rule()));
    }
    private Merchant own(UserInfo user,long id) {
        Merchant m=shops.lockPlatform(id);
        Check.require(user.isMerchant() && m!=null && user.getId().equals(m.getUserId())
                && m.getVersionNo()!=null,"无权操作该店铺的服务");
        return m;
    }
    @Transactional
    public JSONObject create(UserInfo actor,long service,JSONObject data) {
        Merchant m=own(actor,service);
        Check.require(Boolean.TRUE.equals(m.getPublished()) && "已合作".equals(m.getStatus()),"仅已上架、已合作的服务能参加活动");
        Promotion offer=new Promotion();
        offer.promotionId=UUID.randomUUID().toString();
        offer.merchantId=service;
        offer.planNo=number(data,"planNo",0);
        var plans=shops.plans(List.of(service));
        offer.serviceVersion=m.getVersionNo();
        offer.planRevision="";
        offer.originalPrice=m.getPrice();
        if(!plans.isEmpty() || offer.planNo>0) {
            ServicePlan plan=plans.stream().filter(x->x.getPlanNo()==offer.planNo).findFirst()
                    .orElseThrow(()->new IllegalArgumentException("请选择活动适用的具体套餐"));
            offer.planRevision=plan.getRevision(); offer.originalPrice=plan.getPrice();
        }
        Check.require(number(data,"serviceVersion",-1)==m.getVersionNo() &&
                amount(data,"original").compareTo(offer.originalPrice)==0,"服务已修改，请重新核对套餐和原价");
        offer.discount=amount(data,"discount");
        Check.require(offer.discount.compareTo(offer.originalPrice)<0,"立减金额需小于套餐原价");
        offer.orderStart=date(string(data,"orderStart")); offer.orderEnd=date(string(data,"orderEnd"));
        offer.eventStart=date(string(data,"eventStart")); offer.eventEnd=date(string(data,"eventEnd"));
        Check.require(offer.orderStart!=null && offer.orderEnd!=null && offer.eventStart!=null && offer.eventEnd!=null,
                "请补齐下单和服务的起止日期");
        Check.require(!offer.orderStart.isAfter(offer.orderEnd) && !offer.eventStart.isAfter(offer.eventEnd)
                && !offer.orderEnd.isBefore(today()) && !offer.eventEnd.isBefore(today()) &&
                !offer.eventEnd.isBefore(offer.orderStart),"活动已过期或日期范围无效");
        var excluded=new TreeSet<String>();
        for (String raw:string(data,"exclusions").split("[,，、\\s]+")) if(!raw.isEmpty()) {
            LocalDate day=date(raw);
            Check.require(day!=null && !day.isBefore(offer.eventStart) && !day.isAfter(offer.eventEnd),
                    "排除日期请填写在服务期内，例如 2027-05-20");
            excluded.add(raw);
        }
        Check.require(excluded.size()<=40,"最多排除 40 个日期");
        offer.exclusions=String.join(",",excluded);
        LocalDate usable=List.of(today(),offer.orderStart,offer.eventStart).stream().max(LocalDate::compareTo).orElseThrow();
        while(!usable.isAfter(offer.eventEnd) && excluded.contains(usable.toString())) usable=usable.plusDays(1);
        Check.require(!usable.isAfter(offer.eventEnd),"活动范围内没有可用的服务日");
        for(var old:db.offers(actor.getId(),service)) if(old.planNo==offer.planNo){
            if(old.current && !old.orderEnd.isBefore(today()) && !old.eventEnd.isBefore(today())) {
                if(old.rule().equals(offer.rule()) && old.discount.compareTo(offer.discount)==0)
                    return quote(old.originalPrice,old);
                throw new IllegalArgumentException("该套餐已有活动，请先在活动记录中结束原活动");
            }
            db.disableOffer(old.promotionId,service);
        }
        Check.updated(db.insertOffer(offer));
        return quote(offer.originalPrice,offer);
    }
    @Transactional
    public void end(UserInfo actor,long service,String promotion) {
        own(actor,service);
        Check.updated(db.disableOffer(promotion,service));
    }
}
