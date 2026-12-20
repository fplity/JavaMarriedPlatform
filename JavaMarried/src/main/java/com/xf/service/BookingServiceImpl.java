package com.xf.service;

import com.xf.entity.*;
import com.xf.mapper.BookingMapper;
import com.xf.mapper.MerchantMapper;
import com.xf.mapper.AssistantMapper;
import com.xf.service.assistant.AssistantData;
import com.xf.service.assistant.PromotionService;
import com.xf.util.Check;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;

@Service
public class BookingServiceImpl implements BookingService {
    @Autowired
    BookingMapper bookingMapper;
    @Autowired
    MerchantMapper merchantMapper;
    @Autowired
    ServiceCatalog catalog;
    @Autowired
    MarketService market;
    @Autowired
    WeddingStore db;
    @Autowired
    PromotionService promotions;
    @Autowired
    AssistantMapper assistant;

    private static final Set<String> STATES = Set.of("", "待审核", "已确认", "已完成", "已拒绝", "已取消");

    private Long owner(UserInfo actor) {
        return actor.isAdmin() ? null : actor.getId();
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String,Object> getPage(UserInfo actor, BookingQuery query) {
        query.setKeyword(Check.text(query.getKeyword(), "搜索内容", 100, false));
        Check.require(STATES.contains(query.getStatus()), "请选择有效的预约状态");
        Check.require(query.getPage() != null && query.getPage() > 0, "页码从 1 开始");
        // 只有管理员可从用户管理定位指定客户，客户的查询始终限定为本人。
        Long userId = actor.isAdmin() ? query.getCustomerId() : actor.getId();
        int total = bookingMapper.count(userId, query);
        int size = query.getPageSize();
        query.setPage(Math.min(query.getPage(), Math.max(1,(total+size-1)/size)));
        return Map.of("page",query.getPage(),"total",total,"pageSize",size,"items",bookingMapper.getAll(userId,query));
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String,Object> details(UserInfo actor, long id) {
        Booking booking = bookingMapper.getById(owner(actor),id);
        Check.require(booking != null, "未找到这笔预约");
        return Map.of("order",booking,"payments",bookingMapper.payments(id));
    }

    private void checkDate(LocalDate date) {
        Check.require(date != null && date.getYear() <= 9999 && !date.isBefore(LocalDate.now()),
                "服务日期不能早于今天");
    }

    // 同一商家的提交与确认在事务内排队，避免两次审核同时占用同一档期。
    private Merchant available(long merchantId, LocalDate date) {
        Merchant m = merchantMapper.lockPlatform(merchantId);
        Check.require(m != null && "已合作".equals(m.getStatus()) && Boolean.TRUE.equals(m.getSellerEnabled()),
                "该商家当前未开放预约");
        market.checkCapacity(merchantId,date);
        return m;
    }

    @Override
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public long add(long userId, Booking input) {
        Check.require(input.getMerchantId() != null, "请选择商家");
        String operation=input.getRequestId();
        String fingerprint=null;
        if (operation!=null) {
            Check.require(operation.matches("[a-fA-F0-9-]{36}"),"预约操作编号无效");
            merchantMapper.lockOwner(userId);
            // 重试必须是同一用户、同一套餐、同一报价和原表单。签名不保存原始联系方式。
            fingerprint=AssistantData.digest(com.alibaba.fastjson2.JSON.toJSONString(Arrays.asList(
                    userId,operation,input.getMerchantId(),input.getPlanNo(),input.getPlanRevision(),input.getEventDate(),
                    input.getPrice()==null?null:input.getPrice().stripTrailingZeros().toPlainString(),
                    Objects.toString(input.getPromotionId(),""),Objects.requireNonNullElse(input.getCampaignId(),0L),
                    input.getContactName(),input.getPhone(),input.getNotes())));
            var prior=assistant.item(userId,"order:"+operation,true);
            if (prior!=null) {
                // 兼容仅记录套餐限时优惠的旧版回执。旧摘要不含通用活动，拒绝套用到新活动。
                boolean matched=fingerprint.equals(prior.get("fingerprint"));
                if (!matched && prior.get("fingerprint")==null && "ORDER".equals(prior.get("kind"))
                        && Objects.requireNonNullElse(input.getCampaignId(),0L)==0L)
                    matched=PromotionService.bookingSignature(input).equals(
                            AssistantData.payload(prior,"ORDER").getString("signature"));
                Check.require("ORDER".equals(prior.get("kind")) && matched,
                        "本次预约已提交过其他内容，请在我的预约核对后重新打开表单");
                return ((Number)prior.get("linkedid")).longValue();
            }
        }
        checkDate(input.getEventDate());
        Merchant m = available(input.getMerchantId(),input.getEventDate());
        // 下架只阻止新提交，平台仍能处理下架前已受理的预约。
        Check.require(!Boolean.FALSE.equals(m.getPublished()), "这项服务已下架，请重新选择");
        // 先锁商家，再核对在售方案。订单中的价格、规格和条款一律由服务端取值。
        var plans = merchantMapper.plans(List.of(m.getId()));
        ServicePlan selected = null;
        if (input.getPlanNo() != null) {
            selected = plans.stream().filter(p -> p.getPlanNo() == input.getPlanNo()).findFirst().orElse(null);
            Check.require(selected != null && selected.getRevision().equals(input.getPlanRevision()),
                    "服务方案已更新，请重新选择后预约");
        } else if (!plans.isEmpty()) {
            // 兼容只提交商家编号和起价的旧版，按首套方案留存。
            selected = plans.get(0);
        }
        var rates=market.rates(userId,input.getEventDate());
        var rate=market.calculate(rates,m,selected,input.getEventDate());
        BigDecimal quote=rate.payable();
        Check.require(rate.campaignId()==Objects.requireNonNullElse(input.getCampaignId(),0L)
                        && rate.promotionId().equals(Objects.toString(input.getPromotionId(),"")),
                "活动已变化，请重新核对优惠后再预约");
        Check.require(input.getPrice() != null && quote.compareTo(input.getPrice()) == 0,
                "商家报价已更新，请刷新后核对");
        Check.require(bookingMapper.submitted(userId,m.getId(),input.getEventDate()) == 0, "你已提交过这一天的预约，请在我的预约中查看");
        Booking order = new Booking();
        order.setUserId(userId);
        order.setMerchantId(m.getId());
        order.setMerchantName(m.getName());
        order.setCategory(m.getCategory());
        order.setPrice(quote);
        order.setEventDate(input.getEventDate());
        order.setContactName(Check.text(input.getContactName(),"联系人",40,true));
        order.setPhone(Check.phone(input.getPhone(),true));
        order.setNotes(Check.text(input.getNotes(),"预约需求",400,false));
        bookingMapper.add(order);
        if (rate.campaignId()>0) db.write("INSERT INTO booking_campaign(booking_id,campaign_id,rule_text) VALUES(?,?,?)",
                order.getId(),rate.campaignId(),rate.rule());
        if (!rate.promotionId().isBlank()) promotions.snapshot(order.getId(),rates.promotions().stream()
                .filter(p->rate.promotionId().equals(p.promotionId)).findFirst().orElseThrow());
        if (operation!=null) {
            var receipt=AssistantData.row(userId,"order:"+operation,"ORDER","预约回执",AssistantData.object());
            receipt.put("linkedid",order.getId());
            receipt.put("fingerprint",fingerprint);
            Check.updated(assistant.insertItem(receipt));
        }
        if (selected != null) {
            order.setPlanNo(selected.getPlanNo());
            order.setPlanTitle(selected.getTitle());
            order.setPlanSummary(selected.getSummary());
            order.setPlanDetails(selected.getDetails());
            order.setPlanNotice(catalog.notice(m, selected));
            Check.updated(bookingMapper.savePlan(order));
        }
        boolean seller=m.getPublished()!=null;
        db.write("""
            INSERT INTO fulfillment(booking_id,seller_id,step_code,list_price,discount,offer_title)
            VALUES(?,?,?,?,?,?)
            """,order.getId(),seller?m.getUserId():null,seller?"SELLER":"ADMIN",rate.original(),rate.discount(),rate.title());
        String body=m.getName()+" · "+order.getEventDate()+" · 预约 #"+order.getId();
        if (seller) db.tell(m.getUserId(),"新预约待接单",body,"shopdesk");
        else db.admins("新预约待审核",body,"bookings");
        return order.getId();
    }

    private Booking current(long id, int version, Long owner) {
        Booking order = bookingMapper.lockById(id);
        Check.require(order != null && (owner == null || owner.equals(order.getUserId())), "未找到这笔预约");
        Check.require(order.getVersionNo() == version, "预约信息已变化，请刷新后重试");
        return order;
    }

    @Override
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void sellerReply(UserInfo actor,long id,int version,boolean accept,BigDecimal proposed,String note) {
        Check.require(actor.isMerchant(),"需要商家身份");
        Booking order=current(id,version,null);
        var flow=db.one("SELECT * FROM fulfillment WHERE booking_id=? AND seller_id=?",id,actor.getId());
        Check.require("SELLER".equals(flow.get("stepCode")) && "待审核".equals(order.getStatus()),"本单已处理");
        if (proposed==null) proposed=order.getPrice();
        Check.money(proposed,false);
        String message=Check.text(note,"接单说明",300,!accept || proposed.compareTo(order.getPrice())!=0);
        if (accept) {
            checkDate(order.getEventDate());
            available(order.getMerchantId(),order.getEventDate());
            db.admins("商家已接单，待审核",order.getMerchantName()+" · 预约 #"+id,"bookings");
        } else {
            order.setStatus("已拒绝");
            order.setReply(message);
        }
        db.write("UPDATE fulfillment SET step_code=?,proposed_price=?,seller_note=? WHERE booking_id=?",
                accept?"ADMIN":"CLOSED",accept?proposed:null,message,id);
        Check.updated(bookingMapper.update(order));
        db.tell(order.getUserId(),accept?"商家已接单":"商家未接单",order.getMerchantName()+" · 预约 #"+id+
                (accept?"，已送交平台审核":"，请查看原因"),"bookings");
    }

    @Override
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void change(UserInfo actor, long id, int version, String action, String reply) {
        Check.require(actor.isAdmin() || Set.of("cancel","accept").contains(action), "客户只能确认或取消自己的预约");
        Booking order = current(id,version,owner(actor));
        var flow=db.find("SELECT * FROM fulfillment WHERE booking_id=?",id);
        String step=flow==null?"ADMIN":(String)flow.get("stepCode");
        Long shop=flow==null || flow.get("sellerId")==null?null:WeddingStore.num(flow,"sellerId");
        boolean pending = "待审核".equals(order.getStatus());
        boolean confirmed = "已确认".equals(order.getStatus());
        String message = Check.text(reply, "处理说明",400,false);
        switch (action) {
            case "approve" -> {
                Check.require(pending && "ADMIN".equals(step), "请等待商家接单或客户确认");
                checkDate(order.getEventDate());
                Check.require(order.getMerchantId() != null, "关联商家不存在");
                available(order.getMerchantId(),order.getEventDate());
                if (shop!=null) {
                    step="CUSTOMER";
                    db.write("UPDATE fulfillment SET step_code=? WHERE booking_id=?",step,id);
                } else order.setStatus("已确认");
            }
            case "accept" -> {
                Check.require(actor.isCustomer() && pending && "CUSTOMER".equals(step),"该预约无需确认");
                checkDate(order.getEventDate());
                BigDecimal proposed=(BigDecimal)flow.get("proposedPrice");
                Check.require(proposed!=null,"商家报价无效");
                order.setPrice(proposed);
                message=order.getReply();
                order.setStatus("已确认");
            }
            case "decline" -> {
                Check.require(pending, "只能拒绝待审核的预约");
                Check.require(!message.isBlank(), "请填写拒绝原因");
                order.setStatus("已拒绝");
            }
            case "cancel" -> {
                Check.require(pending || confirmed, "这笔预约已结束");
                Check.require(order.getReceived().signum() == 0, "已有收款记录，不能直接取消");
                if (actor.isAdmin()) Check.require(!message.isBlank(), "请填写取消原因");
                order.setStatus("已取消");
                if (message.isEmpty()) message = "客户已取消预约";
            }
            case "finish" -> {
                Check.require(confirmed, "只能完成已确认的订单");
                Check.require(!order.getEventDate().isAfter(LocalDate.now()), "服务日期未到，暂不能完成订单");
                Check.require(order.getReceived().compareTo(order.getPrice()) == 0, "还有未收款项，请先核对收款");
                order.setStatus("已完成");
                if (message.isEmpty()) message = order.getReply();
            }
            default -> throw new IllegalArgumentException("不支持的预约操作");
        }
        order.setReply(message);
        Check.updated(bookingMapper.update(order));
        if (!"待审核".equals(order.getStatus())) db.write("UPDATE fulfillment SET step_code=? WHERE booking_id=?",
                "已确认".equals(order.getStatus())?"CONFIRMED":"CLOSED",id);
        String next="待审核".equals(order.getStatus())?"平台已审核，请确认报价":order.getStatus();
        String body=order.getMerchantName()+" · 预约 #"+id;
        db.tell(order.getUserId(),next,body,"bookings");
        if (shop!=null) db.tell(shop,"待审核".equals(order.getStatus())?"等待客户确认":next,body,"shopdesk");
    }

    @Override
    @Transactional
    public void receive(BookingPayment payment, int version) {
        Check.require(payment.getBookingId() != null, "请选择预约");
        Booking order = current(payment.getBookingId(),version,null);
        Check.require("已确认".equals(order.getStatus()), "只有已确认的订单可以登记收款");
        Check.money(payment.getAmount(),false);
        LocalDate date = payment.getPaidOn();
        Check.require(date != null && !date.isAfter(LocalDate.now()) && !date.isBefore(order.getCreatedAt().toLocalDate()),
                "收款日期需在下单日至今天之间");
        payment.setNotes(Check.text(payment.getNotes(),"收款备注",160,false));
        BigDecimal total = order.getReceived().add(payment.getAmount());
        Check.require(total.compareTo(order.getPrice()) <= 0, "本次收款超过订单未收金额");
        order.setReceived(total);
        Check.updated(bookingMapper.update(order));
        Check.updated(bookingMapper.addPayment(payment));
        String body=order.getMerchantName()+" · 预约 #"+order.getId()+" · ¥"+payment.getAmount().toPlainString();
        db.tell(order.getUserId(),"已登记收款",body,"bookings");
        var flow=db.find("SELECT seller_id FROM fulfillment WHERE booking_id=?",order.getId());
        if (flow!=null && flow.get("sellerId")!=null) db.tell(WeddingStore.num(flow,"sellerId"),"平台已登记收款",body,"shopdesk");
    }

    private Number amountFor(List<Map<String,Object>> rows, YearMonth month) {
        for (var item : rows) {
            if (((Number)item.get("yr")).intValue() == month.getYear()
                    && ((Number)item.get("mon")).intValue() == month.getMonthValue()) return (Number)item.get("total");
        }
        return 0;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String,Object> overview() {
        YearMonth first = YearMonth.now().minusMonths(5);
        var orders = bookingMapper.monthlyOrders(first.atDay(1));
        var receipts = bookingMapper.monthlyRevenue(first.atDay(1));
        List<Map<String,Object>> trend = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            YearMonth month = first.plusMonths(i);
            trend.add(Map.of("month",month.toString(),"orders",amountFor(orders,month),
                    "revenue",amountFor(receipts,month)));
        }
        return Map.of("summary",bookingMapper.summary(),"trend",trend,"categories",bookingMapper.categories(),
                "priorities", bookingMapper.priorities());
    }
}
